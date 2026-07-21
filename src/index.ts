import type { PluginModule, OB11PostSendMsg } from "napcat-types";
import net from "net";
import dns from "dns";
import https from "https";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "fs";
import { dirname, resolve, join } from "path";

// ============ 类型定义 ============

/**
 * 单台 MC 服务器配置
 * 所有带 ? 的字段为可选，不填则继承配置或使用默认值
 */
interface McServerConfig {
  /** 显示名称，如 "主服"、"副服" */
  name: string;
  /** MC 服务器地址（域名或 IP） */
  host: string;
  /** MC 服务器端口，默认 25565 */
  port?: number;

  // 独立 RCON 配置
  /** 是否为此服务器启用 RCON */
  rconEnabled?: boolean;
  /** RCON 地址（留空=使用该服务器的 host） */
  rconHost?: string;
  /** RCON 端口（默认 25575） */
  rconPort?: number;
  /** RCON 密码 */
  rconPassword?: string;
  /** TPS 查询命令（如 neoforge tps、spark tps 等） */
  tpsCommand?: string;
}

/** 开源 GitHub 插件配置 */
interface McQueryConfig {
  /**
   * 服务器列表。
   * - 填 1 个 = 单服模式
   * - 填多个 = 多服模式，并发查询所有服务器并汇总成一张图片
   */
  servers: McServerConfig[];
  /** 允许使用查询命令的群号，多个用逗号分隔（留空表示允许所有群） */
  allowedGroupIds: string;
  /** 查询服务器状态的触发命令 */
  command: string;
  /** 回复模式：image (发送高清图片卡片) 或 text (仅发送纯文本状态) */
  replyMode: string;
  /** uapis.cn API 密钥（可由用户在 NapCat WebUI 配置面板自行修改） */
  uapisApiKey: string;
}

interface RconData {
  tps: string | null;
  playerNames: string[] | null;
  online?: number;
  max?: number;
}

interface McSlpResult {
  online: boolean;
  latency: number;
  players?: { max: number; online: number; sample?: Array<{ name: string; id: string }> };
  version?: { name: string; protocol: number };
  favicon?: string;
}

// ============ 默认配置 ============

const DEFAULT_CONFIG: McQueryConfig = {
  servers: [
    { name: "主服", host: "mc.example.com", port: 25565 },
    { name: "副服", host: "mc2.example.com", port: 25565 },
  ],
  allowedGroupIds: "",
  command: "查询服务器",
  replyMode: "image",
  uapisApiKey: "",
};

let config: McQueryConfig = { ...DEFAULT_CONFIG };
let pluginCtx: any = null;

/** 跨平台持久化路径计算 */
function getPluginConfigPath(): string {
  if (process.platform === "linux" && existsSync("/data")) {
    return "/data/napcat-plugin-mcquery.json";
  }
  const fallbackDir = resolve(__dirname, "../data");
  if (!existsSync(fallbackDir)) {
    try { mkdirSync(fallbackDir, { recursive: true }); } catch { /* ignore */ }
  }
  return join(fallbackDir, "napcat-plugin-mcquery.json");
}

function sanitizeServers(value: any): McServerConfig[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item) => item && typeof item === "object")
    .map((item) => ({
      name: String(item.name ?? "未命名服务器").trim() || "未命名服务器",
      host: String(item.host ?? "").trim(),
      ...(item.port !== undefined ? { port: Number(item.port) || 25565 } : {}),
      ...(item.rconEnabled !== undefined ? { rconEnabled: Boolean(item.rconEnabled) } : {}),
      ...(item.rconHost !== undefined ? { rconHost: String(item.rconHost ?? "").trim() } : {}),
      ...(item.rconPort !== undefined ? { rconPort: Number(item.rconPort) || 25575 } : {}),
      ...(item.rconPassword !== undefined ? { rconPassword: String(item.rconPassword ?? "") } : {}),
      ...(item.tpsCommand !== undefined ? { tpsCommand: String(item.tpsCommand ?? "").trim() } : {}),
    }))
    .filter((item) => item.host);
}

function parseServersInput(value: any): McServerConfig[] | null {
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  return sanitizeServers(value);
}

function normalizeConfig(raw: any): McQueryConfig {
  const servers = parseServersInput(raw?.servers);
  return {
    servers: servers ? (servers.length ? servers : [...DEFAULT_CONFIG.servers]) : [...config.servers],
    allowedGroupIds: String(raw?.allowedGroupIds ?? DEFAULT_CONFIG.allowedGroupIds),
    command: String(raw?.command ?? DEFAULT_CONFIG.command).trim() || DEFAULT_CONFIG.command,
    replyMode: String(raw?.replyMode ?? DEFAULT_CONFIG.replyMode).trim() || "image",
    uapisApiKey: String(raw?.uapisApiKey ?? DEFAULT_CONFIG.uapisApiKey).trim(),
  };
}

function getUiConfig() {
  return {
    servers: JSON.stringify(config.servers, null, 2),
    allowedGroupIds: config.allowedGroupIds,
    command: config.command,
    replyMode: config.replyMode,
    uapisApiKey: config.uapisApiKey,
  };
}

function saveConfig() {
  try {
    const configPath = getPluginConfigPath();
    const dir = dirname(configPath);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    writeFileSync(configPath, JSON.stringify(config, null, 2), "utf-8");
  } catch { /* ignore */ }
}

// ============ 生命周期 ============

export const plugin_init: PluginModule["plugin_init"] = async (ctx: any) => {
  pluginCtx = ctx;
  const configPath = getPluginConfigPath();
  if (existsSync(configPath)) {
    try {
      const saved = JSON.parse(readFileSync(configPath, "utf-8"));
      config = normalizeConfig(saved);
      ctx.logger.log(`[MC查询] 已恢复配置，共 ${config.servers.length} 台服务器，回复模式: ${config.replyMode}`);
    } catch (e: any) {
      ctx.logger.log(`[MC查询] 读取配置失败: ${e.message}，使用默认配置`);
    }
  }
  ctx.logger.log("[MC查询] 插件已初始化");
};

export const plugin_cleanup: PluginModule["plugin_cleanup"] = (ctx: any) => {
  ctx.logger.log("[MC查询] 插件已卸载");
  pluginCtx = null;
};

// ============ 群权限匹配校验 ============

function isGroupAllowed(allowedGroupIdsStr: string, targetGroupId: string): boolean {
  if (!allowedGroupIdsStr || !allowedGroupIdsStr.trim()) {
    return true;
  }
  const allowedGroups = allowedGroupIdsStr
    .split(/[,，\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return allowedGroups.includes(targetGroupId);
}

// ============ 格式化纯文本输出 ============

function formatServerText(serverData: any[]): string {
  const text = serverData
    .map((s) =>
      s.status === "online"
        ? `🟢 ${s.name} | ${s.online}/${s.max}人 | ${s.latency}ms${s.tps !== "N/A" ? ` | TPS: ${s.tps}` : ""}`
        : `🔴 ${s.name} | 离线 (${s.error})`
    )
    .join("\n\n");
  return `📊 MC 服务器状态\n${text}`;
}

// ============ 消息处理 ============

export const plugin_onmessage: PluginModule["plugin_onmessage"] = async (
  ctx: any,
  event: any
) => {
  if (event.post_type !== "message" || event.message_type !== "group") return;

  const rawMsg = (event.raw_message ?? "").trim();
  const groupId = String(event.group_id);
  const userId = String(event.user_id);
  const isAllowed = isGroupAllowed(config.allowedGroupIds, groupId);

  // ----- 管理员远程执行 RCON 命令 -----
  if (rawMsg.startsWith("服务器 ") && userId === "594850008") {
    const mcCmd = rawMsg.substring(4).trim();
    if (!mcCmd) return;
    const targetSrv = config.servers[0];
    if (!targetSrv || !targetSrv.rconEnabled || !targetSrv.rconPassword) {
      await sendGroupMsg(ctx, groupId, "⚠️ 未启用 RCON 或未配置 RCON 密码，无法执行命令");
      return;
    }
    ctx.logger.log(`[MC查询] 管理员 ${userId} 执行命令: ${mcCmd}`);
    try {
      const rconHost = targetSrv.rconHost || targetSrv.host;
      const rconPort = targetSrv.rconPort ?? 25575;
      const result = await rconExecute(rconHost, rconPort, targetSrv.rconPassword, [mcCmd]);
      const output = stripColorCodes(result[0] ?? "").trim() || "(无返回)";
      await sendGroupMsg(ctx, groupId, `📟 执行结果:\n${output}`);
    } catch (e: any) {
      await sendGroupMsg(ctx, groupId, `🔴 执行失败: ${e.message}`);
    }
    return;
  }

  // ----- 查询服务器状态 -----
  if (rawMsg !== config.command) return;
  if (!isAllowed) { await sendGroupMsg(ctx, groupId, "⚠️ 此命令仅限指定群使用"); return; }

  ctx.logger.log(`[MC查询] 群 ${groupId} 用户 ${userId} 查询服务器状态 (模式: ${config.replyMode})`);
  try {
    const serverData = await queryAllServers();

    // 纯文本模式直接输出
    if (config.replyMode === "text") {
      await sendGroupMsg(ctx, groupId, formatServerText(serverData));
      return;
    }

    // 默认 image 图片卡片模式
    const renderApiUrl = "http://127.0.0.1:8000/api/mc/render";
    const imgBase64 = await renderImage(renderApiUrl, { servers: serverData });
    if (imgBase64) {
      await sendGroupImage(ctx, groupId, `base64://${imgBase64}`);
    } else {
      // 渲染失败时自动容错降级发送纯文本
      await sendGroupMsg(ctx, groupId, formatServerText(serverData));
    }
  } catch (e: any) {
    ctx.logger.log(`[MC查询] 查询失败: ${e.message}`);
    await sendGroupMsg(ctx, groupId, `🔴 查询失败: ${e.message}`);
  }
};

// ============ 配置面板 ============

const SERVER_FIELD_DOCS = `
格式为 JSON 数组，支持配置 1 台或多台服务器。
字段说明：
  name         服务器显示名称（如：主服、生存服）
  host         服务器 IP 或域名（必填）
  port         服务器端口（默认 25565）
  rconEnabled  是否开启 RCON（true / false）
  rconHost     RCON 地址（留空默认使用 host）
  rconPort     RCON 端口（默认 25575）
  rconPassword RCON 密码
  tpsCommand   TPS 指令（如 neoforge tps / spark tps）

配置示例：
[
  {
    "name": "主服",
    "host": "mc.example.com",
    "port": 25565,
    "rconEnabled": true,
    "rconPassword": "your_password",
    "tpsCommand": "neoforge tps"
  }
]`;

export const plugin_config_ui = [
  {
    key: "servers",
    label: "服务器列表配置（JSON 数组）",
    type: "string",
    default: JSON.stringify(DEFAULT_CONFIG.servers, null, 2),
    description: SERVER_FIELD_DOCS,
  },
  {
    key: "allowedGroupIds",
    label: "允许使用的群号",
    type: "string",
    default: "",
    description: "多个群号用逗号（中英文均可）或空格分隔。留空则默认允许所有群查询。",
  },
  {
    key: "command",
    label: "查询触发命令",
    type: "string",
    default: "查询服务器",
    description: "发送此文本触发服务器状态查询",
  },
  {
    key: "replyMode",
    label: "回复模式 (image / text)",
    type: "string",
    default: "image",
    description: "回复消息形态：image (发送高清图片卡片) 或 text (仅发送纯文本状态，响应更快且节省流量)",
  },
  {
    key: "uapisApiKey",
    label: "uapis.cn API Key",
    type: "string",
    default: "",
    description: "uapis.cn MC 状态查询 API 密钥（可选。当 SLP 直连超时时，使用此 Key 调用 API 兜底查询）",
  },
];

export const plugin_get_config = () => getUiConfig();

export const plugin_set_config = (_ctx: any, newConfig: any) => {
  config = normalizeConfig(newConfig);
  saveConfig();
};

export const plugin_on_config_change = (_ctx: any, _ui: any, key: string, value: any) => {
  if (key === "servers") {
    const parsed = parseServersInput(value);
    if (parsed === null) {
      return getUiConfig();
    }
    config.servers = parsed.length ? parsed : [...DEFAULT_CONFIG.servers];
    saveConfig();
    return getUiConfig();
  }
  if (key in config) {
    (config as any)[key] = value;
    saveConfig();
  }
  return getUiConfig();
};

// ============ uapis.cn API 查询（SLP 失败时的兜底） ============

interface UapisResult {
  online: boolean;
  ip: string;
  port: number;
  players: number;
  max_players: number;
  version: string;
  online_players?: Array<{ name: string; uuid: string }>;
}

function queryUapisApi(host: string, port?: number): Promise<UapisResult | null> {
  return new Promise((resolve, reject) => {
    const apiKey = config.uapisApiKey ? config.uapisApiKey.trim() : "";
    const server = port && port !== 25565 ? `${host}:${port}` : host;
    const url = `https://uapis.cn/api/v1/game/minecraft/serverstatus?server=${encodeURIComponent(server)}`;
    const headers: Record<string, string> = {};
    if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;
    const req = https.get(url, {
      headers,
      timeout: 6000,
    }, (res) => {
      let body = "";
      res.on("data", (chunk: Buffer) => { body += chunk.toString(); });
      res.on("end", () => {
        if (res.statusCode !== 200) { reject(new Error(`uapis 返回 ${res.statusCode}`)); return; }
        try {
          const data = JSON.parse(body);
          if (!data.online) { reject(new Error("服务器离线")); return; }
          resolve(data as UapisResult);
        } catch { reject(new Error("uapis 返回格式错误")); }
      });
    });
    req.on("error", reject);
    req.on("timeout", () => { req.destroy(); reject(new Error("uapis 请求超时")); });
  });
}

// ============ MC SLP (Server List Ping) 协议实现 ============

function writeVarInt(value: number): Buffer {
  const bytes: number[] = [];
  do {
    let temp = value & 0x7f;
    value >>>= 7;
    if (value !== 0) temp |= 0x80;
    bytes.push(temp);
  } while (value !== 0);
  return Buffer.from(bytes);
}

function buildPacket(id: number, ...fields: Buffer[]): Buffer {
  const data = Buffer.concat([writeVarInt(id), ...fields]);
  return Buffer.concat([writeVarInt(data.length), data]);
}

function readVarInt(buf: Buffer, offset: number): [number, number] {
  let value = 0, shift = 0, pos = offset;
  let byte: number;
  do {
    if (pos >= buf.length) return [-1, -1];
    byte = buf[pos++];
    value |= (byte & 0x7f) << shift;
    shift += 7;
  } while ((byte & 0x80) !== 0);
  return [value, pos - offset];
}

function resolveSrv(host: string): Promise<{ host: string; port: number } | null> {
  return new Promise((resolve) => {
    const timeout = setTimeout(() => resolve(null), 3000);
    dns.resolveSrv(`_minecraft._tcp.${host}`, (err, records) => {
      clearTimeout(timeout);
      if (err || !records?.length) { resolve(null); return; }
      resolve({ host: records[0].name, port: records[0].port });
    });
  });
}

function mcSlpQuery(host: string, port: number, timeout = 4000): Promise<McSlpResult> {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    let buffer = Buffer.alloc(0);
    let statusJson: any = null;
    let pingStart = 0;
    const timer = setTimeout(() => { socket.destroy(); reject(new Error("连接超时")); }, timeout);

    socket.connect(port, host, () => {
      const hostBuf = Buffer.from(host, "utf8");
      const hostField = Buffer.concat([writeVarInt(hostBuf.length), hostBuf]);
      const portBuf = Buffer.alloc(2);
      portBuf.writeUInt16BE(port);
      const handshake = buildPacket(0x00, writeVarInt(-1), hostField, portBuf, writeVarInt(1));
      socket.write(Buffer.concat([handshake, buildPacket(0x00)]));
    });

    socket.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      if (!statusJson) {
        const parsed = tryParseStatusResponse(buffer);
        if (!parsed) return;
        statusJson = parsed.json;
        buffer = buffer.subarray(parsed.consumed);
        pingStart = Date.now();
        const payload = Buffer.alloc(8);
        payload.writeBigInt64BE(BigInt(pingStart));
        socket.write(buildPacket(0x01, payload));
      } else {
        clearTimeout(timer);
        socket.destroy();
        resolve({
          online: true,
          latency: Date.now() - pingStart,
          players: statusJson.players,
          version: statusJson.version,
          favicon: statusJson.favicon,
        });
      }
    });

    socket.on("error", (err) => { clearTimeout(timer); socket.destroy(); reject(err); });
    socket.on("close", () => {
      clearTimeout(timer);
      if (!statusJson) {
        reject(new Error("连接关闭"));
      } else {
        resolve({
          online: true,
          latency: Date.now() - pingStart,
          players: statusJson.players,
          version: statusJson.version,
          favicon: statusJson.favicon,
        });
      }
    });
  });
}

function tryParseStatusResponse(buf: Buffer): { json: any; consumed: number } | null {
  let offset = 0;
  const [pktLen, pktLenSize] = readVarInt(buf, offset);
  if (pktLen < 0 || pktLenSize < 0) return null;
  offset += pktLenSize;
  if (buf.length < offset + pktLen) return null;

  const [pktId, pktIdSize] = readVarInt(buf, offset);
  if (pktId !== 0x00) return null;
  offset += pktIdSize;

  const [strLen, strLenSize] = readVarInt(buf, offset);
  if (strLen < 0) return null;
  offset += strLenSize;
  if (buf.length < offset + strLen) return null;

  return { json: JSON.parse(buf.subarray(offset, offset + strLen).toString("utf8")), consumed: offset + strLen };
}

async function queryAllServers(): Promise<any[]> {
  const results = await Promise.allSettled(
    config.servers.map(async (srv) => {
      try {
        let host = srv.host;
        let port = srv.port ?? 25565;

        // DNS SRV 解析（3s 超时）
        const srvRecord = await resolveSrv(host);
        if (srvRecord) { host = srvRecord.host; port = srvRecord.port; }
        pluginCtx?.logger?.log(`[MC查询] ${srv.name} 开始查询: ${srv.host}:${srv.port ?? 25565}${srvRecord ? ` -> ${host}:${port}` : ""}`);

        const rconEnabled = Boolean(srv.rconEnabled);
        const rconPassword = srv.rconPassword || "";
        const rconPort = srv.rconPort ?? 25575;
        const srvTpsCommand = srv.tpsCommand || "neoforge tps";

        // === 第一步：尝试 SLP 直连（4s 超时） ===
        let slp: McSlpResult | null = null;
        try {
          slp = await mcSlpQuery(host, port, 4000);
        } catch (e: any) {
          pluginCtx?.logger?.log(`[MC查询] ${srv.name} SLP 失败: ${e.message}`);
        }

        if (slp) {
          let rconData: RconData | null = null;
          if (rconEnabled && rconPassword) {
            const effectiveRconHost = srv.rconHost || host;
            try {
              rconData = await queryRconInfo(effectiveRconHost, rconPort, rconPassword, srvTpsCommand);
              pluginCtx?.logger?.log(`[MC查询] ${srv.name} RCON: TPS=${rconData.tps ?? "N/A"}, 玩家=${rconData.playerNames?.length ?? "N/A"}`);
            } catch (e: any) {
              pluginCtx?.logger?.log(`[MC查询] ${srv.name} RCON 失败: ${e.message}`);
            }
          }

          return {
            name: srv.name,
            host: srv.host,
            status: "online",
            online: slp.players?.online ?? 0,
            max: slp.players?.max ?? 0,
            latency: slp.latency,
            tps: (rconEnabled ? rconData?.tps : null) || "N/A",
            version: slp.version?.name || "未知",
            players: (rconEnabled ? rconData?.playerNames : null) || slp.players?.sample?.map((p) => p.name) || [],
            favicon: slp.favicon || null,
          };
        }

        // === 第二步：SLP 失败 → uapis.cn API 兜底 ===
        pluginCtx?.logger?.log(`[MC查询] ${srv.name} SLP 不可达，尝试 uapis API...`);
        try {
          const uapis = await queryUapisApi(srv.host, srv.port ?? 25565);
          if (uapis) {
            pluginCtx?.logger?.log(`[MC查询] ${srv.name} uapis 成功: ${uapis.players}/${uapis.max_players}`);
            return {
              name: srv.name,
              host: srv.host,
              status: "online",
              online: uapis.players,
              max: uapis.max_players,
              latency: 0,
              tps: "N/A",
              version: uapis.version || "未知",
              players: uapis.online_players?.map((p) => p.name) || [],
              favicon: null,
            };
          }
        } catch (e: any) {
          pluginCtx?.logger?.log(`[MC查询] ${srv.name} uapis 失败: ${e.message}`);
        }

        throw new Error("SLP 和 API 均无法连接");
      } catch (e: any) {
        return { name: srv.name, host: srv.host, status: "offline", error: e.message, favicon: null };
      }
    })
  );

  return results.map((r) =>
    r.status === "fulfilled" ? r.value : { status: "error", error: String((r as PromiseRejectedResult).reason) }
  );
}

// ============ 图片渲染（统一入口） ============

async function renderImage(apiUrl: string, body: object): Promise<string | null> {
  try {
    pluginCtx?.logger?.log(`[MC查询] 请求渲染: ${apiUrl}`);
    const resp = await fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!resp.ok) { pluginCtx?.logger?.log(`[MC查询] 渲染接口返回 ${resp.status}`); return null; }
    const result = await resp.json() as any;
    if (result.success && result.base64) return result.base64;
    return null;
  } catch (e: any) {
    pluginCtx?.logger?.log(`[MC查询] 渲染请求失败: ${e.message}`);
    return null;
  }
}

// ============ MC RCON 协议实现 ============

function writeRconPacket(socket: net.Socket, requestId: number, type: number, payload: string) {
  const payloadBuf = Buffer.from(payload, "utf8");
  const length = 4 + 4 + payloadBuf.length + 1 + 1;
  const packet = Buffer.alloc(4 + length);
  packet.writeInt32LE(length, 0);
  packet.writeInt32LE(requestId, 4);
  packet.writeInt32LE(type, 8);
  payloadBuf.copy(packet, 12);
  packet[12 + payloadBuf.length] = 0;
  packet[12 + payloadBuf.length + 1] = 0;
  socket.write(packet);
}

function rconExecute(
  host: string, port: number, password: string,
  commands: string[], timeout = 8000
): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    const results: string[] = [];
    let cmdIndex = 0, requestId = 0, authenticated = false;
    let buffer = Buffer.alloc(0), currentResponse = "";
    let responseTimer: ReturnType<typeof setTimeout> | null = null;
    const RESPONSE_WAIT = 250;

    const timer = setTimeout(() => { socket.destroy(); reject(new Error("RCON 超时")); }, timeout);

    const cleanup = () => {
      clearTimeout(timer);
      if (responseTimer) clearTimeout(responseTimer);
      socket.destroy();
    };
    const sendNext = () => {
      if (cmdIndex < commands.length) { requestId++; writeRconPacket(socket, requestId, 2, commands[cmdIndex]); }
      else { cleanup(); resolve(results); }
    };
    const flush = () => {
      responseTimer = null;
      results.push(currentResponse);
      currentResponse = "";
      cmdIndex++;
      sendNext();
    };

    socket.connect(port, host, () => { requestId++; writeRconPacket(socket, requestId, 3, password); });

    socket.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= 14) {
        if (buffer.length < 4) break;
        const length = buffer.readInt32LE(0);
        if (length < 10 || length > 8192) { cleanup(); reject(new Error("RCON 协议错误")); return; }
        if (buffer.length < 4 + length) break;
        const id = buffer.readInt32LE(4);
        const type = buffer.readInt32LE(8);
        const payload = buffer.subarray(12, 4 + length - 2).toString("utf8");
        buffer = buffer.subarray(4 + length);
        if (!authenticated) {
          if (type === 0) continue;
          if (id === -1) { cleanup(); reject(new Error("RCON 认证失败：密码错误")); return; }
          authenticated = true;
          if (commands.length > 0) sendNext(); else { cleanup(); resolve([]); }
        } else {
          currentResponse = currentResponse ? `${currentResponse}\n${payload}` : payload;
          if (responseTimer) clearTimeout(responseTimer);
          responseTimer = setTimeout(flush, RESPONSE_WAIT);
        }
      }
    });

    socket.on("error", (err) => { cleanup(); reject(err); });
    socket.on("close", () => {
      clearTimeout(timer);
      if (responseTimer) clearTimeout(responseTimer);
      if (currentResponse) { results.push(currentResponse); cmdIndex++; }
      if (!authenticated && results.length === 0) reject(new Error("RCON 连接关闭"));
    });
  });
}

// ============ RCON 辅助 ============

function stripColorCodes(text: string): string {
  return text.replace(/§[0-9a-fk-or]/gi, "");
}

function parseTpsOutput(raw: string): string | null {
  const clean = stripColorCodes(raw).trim();
  if (!clean) return null;
  const m1 = clean.match(/Overall\s*:\s*Mean tick time:\s*([\d.]+)\s*ms\.\s*Mean TPS:\s*([\d.]+)/);
  if (m1) return `${parseFloat(m1[2])} TPS (${parseFloat(m1[1])}ms)`;
  for (const line of clean.split("\n")) {
    const m2 = line.match(/^Overall:\s*([\d.]+)\s*TPS\s*\(([\d.]+)\s*ms\/tick\)/);
    if (m2) return `${parseFloat(m2[1])} TPS (${parseFloat(m2[2])}ms)`;
  }
  return clean.split("\n")[0] || null;
}

function parseListOutput(raw: string): string[] {
  const clean = stripColorCodes(raw).trim();
  const match = clean.match(/players online:\s*(.*)$/i);
  if (!match || !match[1].trim()) return [];
  return match[1].split(",").map((s) => s.trim()).filter(Boolean);
}

async function queryRconInfo(host: string, port: number, password: string, tpsCmd?: string): Promise<RconData> {
  const effectiveTpsCmd = tpsCmd || "neoforge tps";
  const commands: string[] = [];
  if (effectiveTpsCmd) commands.push(effectiveTpsCmd);
  commands.push("list");
  const results = await rconExecute(host, port, password, commands);
  let tps: string | null = null, listIdx = 0;
  if (effectiveTpsCmd) { tps = parseTpsOutput(results[0] ?? ""); listIdx = 1; }
  const listRaw = stripColorCodes(results[listIdx] ?? "").trim();
  const numMatch = listRaw.match(/there\s+are\s+(\d+)\s+of\s+a\s+max\s+of\s+(\d+)/i);
  return {
    tps,
    playerNames: parseListOutput(results[listIdx] ?? ""),
    online: numMatch ? parseInt(numMatch[1]) : undefined,
    max: numMatch ? parseInt(numMatch[2]) : undefined,
  };
}

// ============ 消息发送 ============

async function sendGroupMsg(ctx: any, groupId: string, text: string) {
  const params: OB11PostSendMsg = { message: text, message_type: "group", group_id: groupId };
  await ctx.actions.call("send_msg", params, ctx.adapterName, ctx.pluginManager.config);
}

async function sendGroupImage(ctx: any, groupId: string, fileValue: string) {
  const params = {
    message: [{ type: "image", data: { file: fileValue } }],
    message_type: "group" as const,
    group_id: groupId,
  };
  await ctx.actions.call("send_msg", params, ctx.adapterName, ctx.pluginManager.config);
}
