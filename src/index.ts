import type { PluginModule, OB11PostSendMsg } from "napcat-types";
import net from "net";
import dns from "dns";

// ============ 配置 ============
interface McQueryConfig {
  serverHost: string;
  serverPort: number;
  allowedGroupIds: string;
  command: string;
  fallbackAddress: string;
  rconEnabled: boolean;
  rconHost: string;
  rconPort: number;
  rconPassword: string;
  itemKillThreshold: number;
  adminUserId: string;
}

interface RconData {
  tps: string | null;
  itemCount: number | null;
  itemsKilled: boolean;
  playerNames: string[] | null;
}

const DEFAULT_CONFIG: McQueryConfig = {
  serverHost: "",
  serverPort: 25565,
  allowedGroupIds: "",
  command: "查询服务器",
  fallbackAddress: "",
  rconEnabled: false,
  rconHost: "",
  rconPort: 25575,
  rconPassword: "",
  itemKillThreshold: 1000,
  adminUserId: "",
};

let config: McQueryConfig = { ...DEFAULT_CONFIG };
let pluginCtx: any = null;

// ============ 生命周期：初始化 ============
export const plugin_init: PluginModule["plugin_init"] = async (ctx) => {
  pluginCtx = ctx;
  ctx.logger.log("[MC查询] 插件已初始化");
};

// ============ 生命周期：消息处理 ============
export const plugin_onmessage: PluginModule["plugin_onmessage"] = async (
  ctx,
  event
) => {
  // 仅处理群消息
  if (event.post_type !== "message") return;
  if (event.message_type !== "group") return;

  const rawMsg = event.raw_message ?? "";

  // 管理员远程执行 MC 命令: "服务器 <命令>"
  if (rawMsg.startsWith("服务器 ") && config.adminUserId && String(event.user_id) === config.adminUserId) {
    const mcCmd = rawMsg.substring(4).trim();
    if (!mcCmd) return;

    if (!config.rconEnabled || !config.rconPassword) {
      await sendGroupMsg(ctx, String(event.group_id!), "⚠️ RCON 未启用，无法执行命令");
      return;
    }

    ctx.logger.log(`[MC查询] 管理员 ${event.user_id} 执行命令: ${mcCmd}`);

    try {
      // 解析 RCON 地址
      let rconHost = config.rconHost || config.serverHost;
      const srv = await resolveSrv(config.serverHost);
      if (srv && !config.rconHost) rconHost = srv.host;

      const results = await rconExecute(rconHost, config.rconPort, config.rconPassword, [mcCmd]);
      const output = stripColorCodes(results[0] ?? "").trim() || "(无返回)";
      await sendGroupMsg(ctx, String(event.group_id!), `📟 执行结果:\n${output}`);
    } catch (e: any) {
      ctx.logger.log(`[MC查询] RCON执行失败: ${e.message}`);
      await sendGroupMsg(ctx, String(event.group_id!), `🔴 执行失败: ${e.message}`);
    }
    return;
  }

  if (rawMsg !== config.command) return;

  // 检查群号权限
  const allowedGroups = config.allowedGroupIds
    .split(",")
    .map((s) => s.trim());
  if (!allowedGroups.includes(String(event.group_id))) {
    await sendGroupMsg(ctx, String(event.group_id!), "⚠️ 此命令仅限指定群使用");
    return;
  }

  ctx.logger.log(
    `[MC查询] 群 ${event.group_id} 用户 ${event.user_id} 触发查询`
  );

  try {
    const result = await queryMcServer();
    await sendGroupMsg(ctx, String(event.group_id!), result);
  } catch (e: any) {
    ctx.logger.log(`[MC查询] 查询失败: ${e.message}`);
    await sendGroupMsg(
      ctx,
      String(event.group_id!),
      `🔴 服务器查询失败\n${config.serverHost} 可能离线或无法连接\n错误: ${e.message}`
    );
  }
};

// ============ 生命周期：清理 ============
export const plugin_cleanup: PluginModule["plugin_cleanup"] = (ctx) => {
  ctx.logger.log("[MC查询] 插件已卸载");
  pluginCtx = null;
};

// ============ 配置面板 ============
export const plugin_config_ui = [
  {
    key: "serverHost",
    label: "MC 服务器地址",
    type: "string",
    default: "",
    description: "Minecraft 服务器域名或 IP",
  },
  {
    key: "serverPort",
    label: "MC 服务器端口",
    type: "number",
    default: 25565,
    description: "服务器端口号",
  },
  {
    key: "allowedGroupIds",
    label: "允许查询的群号",
    type: "string",
    default: "",
    description: "多个群号用逗号分隔，如: 123456,789012",
  },
  {
    key: "command",
    label: "触发命令",
    type: "string",
    default: "查询服务器",
    description: "发送此文本触发查询",
  },
  {
    key: "fallbackAddress",
    label: "备用服务器地址",
    type: "string",
    default: "",
    description: "主地址查询失败时使用的备用 host:port",
  },
  {
    key: "rconEnabled",
    label: "启用 RCON",
    type: "boolean",
    default: false,
    description: "启用后可查询 TPS 和地面掉落物数量（需服务器开启 enable-rcon=true）",
  },
  {
    key: "rconHost",
    label: "RCON 地址",
    type: "string",
    default: "",
    description: "RCON 服务器地址，留空则使用游戏服务器地址",
  },
  {
    key: "rconPort",
    label: "RCON 端口",
    type: "number",
    default: 25575,
    description: "RCON 端口号",
  },
  {
    key: "rconPassword",
    label: "RCON 密码",
    type: "string",
    default: "",
    description: "RCON 认证密码",
  },
  {
    key: "itemKillThreshold",
    label: "掉落物自动清理阈值",
    type: "number",
    default: 1000,
    description: "地面掉落物超过此数量时自动执行 kill 命令，设为 0 禁用",
  },
  {
    key: "adminUserId",
    label: "管理员 QQ 号",
    type: "string",
    default: "",
    description: "允许通过 '服务器 <命令>' 远程执行 MC 命令的管理员 QQ 号",
  },
];

export const plugin_get_config = () => config;

export const plugin_set_config = (_ctx: any, newConfig: any) => {
  config = { ...DEFAULT_CONFIG, ...newConfig };
};

export const plugin_on_config_change = (_ctx: any, _ui: any, key: string, value: any) => {
  if (key in config) {
    (config as any)[key] = value;
  }
};

// ============ 辅助函数 ============

async function sendGroupMsg(ctx: any, groupId: string, text: string) {
  const params: OB11PostSendMsg = {
    message: text,
    message_type: "group",
    group_id: groupId,
  };
  await ctx.actions.call(
    "send_msg",
    params,
    ctx.adapterName,
    ctx.pluginManager.config
  );
}

// ============ MC SLP (Server List Ping) 协议实现 ============

interface McSlpResult {
  online: boolean;
  latency: number;
  description?: any;
  players?: { max: number; online: number; sample?: Array<{ name: string; id: string }> };
  version?: { name: string; protocol: number };
  favicon?: string;
}

// VarInt 编码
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

// 构造 MC 协议数据包
function buildPacket(id: number, ...fields: Buffer[]): Buffer {
  const data = Buffer.concat([writeVarInt(id), ...fields]);
  return Buffer.concat([writeVarInt(data.length), data]);
}

// 从 Buffer 读取 VarInt，返回 [值, 消耗字节数]
function readVarInt(buf: Buffer, offset: number): [number, number] {
  let value = 0, shift = 0, pos = offset;
  let byte;
  do {
    if (pos >= buf.length) return [-1, -1];
    byte = buf[pos++];
    value |= (byte & 0x7f) << shift;
    shift += 7;
  } while ((byte & 0x80) !== 0);
  return [value, pos - offset];
}

// DNS SRV 解析
function resolveSrv(host: string): Promise<{ host: string; port: number } | null> {
  return new Promise((resolve) => {
    dns.resolveSrv(`_minecraft._tcp.${host}`, (err, records) => {
      if (err || !records || records.length === 0) {
        resolve(null);
        return;
      }
      resolve({ host: records[0].name, port: records[0].port });
    });
  });
}

// MC SLP 直接查询（TCP 连接 → 握手 → 状态请求 → Ping/Pong 测延迟）
function mcSlpQuery(host: string, port: number, timeout = 8000): Promise<McSlpResult> {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    let buffer = Buffer.alloc(0);
    let statusJson: any = null;
    let pingStart = 0;
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error("连接超时"));
    }, timeout);

    socket.connect(port, host, () => {
      // 1. Handshake 包: [协议版本, 服务器地址, 端口, 下一状态=Status]
      const hostBuf = Buffer.from(host, "utf8");
      const hostField = Buffer.concat([writeVarInt(hostBuf.length), hostBuf]);
      const portBuf = Buffer.alloc(2);
      portBuf.writeUInt16BE(port);
      const handshake = buildPacket(0x00, writeVarInt(-1), hostField, portBuf, writeVarInt(1));
      // 2. Status Request 包 (空)
      const statusReq = buildPacket(0x00);
      socket.write(Buffer.concat([handshake, statusReq]));
    });

    socket.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);

      if (!statusJson) {
        // 等待完整的 Status Response
        const parsed = tryParseStatusResponse(buffer);
        if (!parsed) return;
        statusJson = parsed.json;
        buffer = buffer.subarray(parsed.consumed);

        // 3. 发送 Ping 包测延迟
        pingStart = Date.now();
        const payload = Buffer.alloc(8);
        payload.writeBigInt64BE(BigInt(pingStart));
        socket.write(buildPacket(0x01, payload));
      } else {
        // 等待 Pong 回复
        const latency = Date.now() - pingStart;
        clearTimeout(timer);
        socket.destroy();
        resolve({
          online: true,
          latency,
          description: statusJson.description,
          players: statusJson.players,
          version: statusJson.version,
          favicon: statusJson.favicon,
        });
      }
    });

    socket.on("error", (err) => {
      clearTimeout(timer);
      socket.destroy();
      reject(err);
    });

    socket.on("close", () => {
      clearTimeout(timer);
      if (!statusJson) {
        reject(new Error("连接关闭"));
      }
    });
  });
}

// 尝试从 buffer 中解析 Status Response 包
function tryParseStatusResponse(buf: Buffer): { json: any; consumed: number } | null {
  let offset = 0;
  // 包长度
  const [pktLen, pktLenSize] = readVarInt(buf, offset);
  if (pktLen < 0 || pktLenSize < 0) return null;
  offset += pktLenSize;
  if (buf.length < offset + pktLen) return null; // 数据不足

  // 包 ID
  const [pktId, pktIdSize] = readVarInt(buf, offset);
  if (pktId !== 0x00) return null;
  offset += pktIdSize;

  // JSON 字符串长度
  const [strLen, strLenSize] = readVarInt(buf, offset);
  if (strLen < 0) return null;
  offset += strLenSize;

  if (buf.length < offset + strLen) return null; // 数据不足
  const jsonStr = buf.subarray(offset, offset + strLen).toString("utf8");
  offset += strLen;

  return { json: JSON.parse(jsonStr), consumed: offset };
}

// 从 MOTD 描述中提取纯文本
function extractMotdText(desc: any): string {
  if (typeof desc === "string") return desc;
  if (!desc) return "";
  let text = desc.text || "";
  if (Array.isArray(desc.extra)) {
    for (const part of desc.extra) {
      text += typeof part === "string" ? part : part.text || "";
    }
  }
  // 去掉 MC 颜色码 §x
  return text.replace(/§[0-9a-fk-or]/gi, "");
}

// ============ MC 服务器查询（带 SRV 解析和备用地址） ============

async function queryMcServer(): Promise<string> {
  // 尝试通过 SRV 记录解析真实地址
  let host = config.serverHost;
  let port = config.serverPort;

  const srv = await resolveSrv(config.serverHost);
  if (srv) {
    host = srv.host;
    port = srv.port;
  }

  // 尝试主地址
  try {
    const result = await mcSlpQuery(host, port);

    // RCON 查询 TPS、掉落物和完整玩家列表
    let rconData: RconData | null = null;
    if (config.rconEnabled && config.rconPassword) {
      try {
        const rconHost = config.rconHost || host;
        rconData = await queryRconInfo(rconHost, config.rconPort, config.rconPassword);
        pluginCtx?.logger?.log(`[MC查询] RCON: TPS=${rconData.tps ?? 'N/A'}, 掉落物=${rconData.itemCount ?? 'N/A'}, 玩家=${rconData.playerNames?.length ?? 'N/A'}`);
      } catch (e: any) {
        pluginCtx?.logger?.log(`[MC查询] RCON查询失败: ${e.message}`);
      }
    }

    return formatStatus(result, rconData);
  } catch (e: any) {
    // 主地址失败，尝试备用
    if (config.fallbackAddress) {
      const [fbHost, fbPortStr] = config.fallbackAddress.split(":");
      const fbPort = fbPortStr ? parseInt(fbPortStr) : 25565;
      try {
        const result = await mcSlpQuery(fbHost, fbPort);
        return formatStatus(result, null);
      } catch {
        throw new Error(`主地址和备用地址均无法连接 (${e.message})`);
      }
    }
    throw e;
  }
}

function formatStatus(data: McSlpResult, rconData: RconData | null): string {
  if (!data.online) {
    return `🔴 服务器离线\n${config.serverHost} 当前不可用`;
  }

  const online = data.players?.online ?? 0;
  const max = data.players?.max ?? 0;
  const version = data.version?.name ?? "未知";
  const motd = extractMotdText(data.description);
  const latency = data.latency;

  let msg =
    `🟢 MC 服务器状态\n` +
    `━━━━━━━━━━━━━━\n` +
    `📍 地址: ${config.serverHost}\n` +
    `📋 MOTD: ${motd}\n` +
    `🎮 版本: ${version}\n` +
    `👥 在线: ${online}/${max}\n` +
    `📡 延迟: ${latency}ms\n`;

  if (rconData?.tps) {
    msg += `📊 TPS: ${rconData.tps}\n`;
  }

  if (rconData?.itemCount != null) {
    msg += `📦 地面掉落物: ${rconData.itemCount}个`;
    if (rconData.itemsKilled) {
      msg += ` → 已自动清理✅`;
    }
    msg += `\n`;
  }

  if (online > 0) {
    // 优先使用 RCON list 的完整玩家列表
    if (rconData?.playerNames && rconData.playerNames.length > 0) {
      const names = rconData.playerNames.join("、");
      msg += `🎯 玩家: ${names}\n`;
    } else if (data.players?.sample && data.players.sample.length > 0) {
      const names = data.players.sample.map((p) => p.name).join("、");
      msg += `🎯 玩家: ${names}`;
      if (online > data.players.sample.length) {
        msg += ` 等${online}人`;
      }
      msg += `\n`;
    }
  }

  return msg.trim();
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

function rconExecute(host: string, port: number, password: string, commands: string[], timeout = 8000): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    const results: string[] = [];
    let cmdIndex = 0;
    let requestId = 0;
    let authenticated = false;
    let buffer = Buffer.alloc(0);

    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error("RCON超时"));
    }, timeout);

    const cleanup = () => {
      clearTimeout(timer);
      socket.destroy();
    };

    socket.connect(port, host, () => {
      requestId++;
      writeRconPacket(socket, requestId, 3, password);
    });

    socket.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);

      while (buffer.length >= 14) {
        if (buffer.length < 4) break;
        const length = buffer.readInt32LE(0);
        if (length < 10 || length > 8192) {
          cleanup();
          reject(new Error("RCON协议错误"));
          return;
        }
        if (buffer.length < 4 + length) break;

        const id = buffer.readInt32LE(4);
        const type = buffer.readInt32LE(8);
        const payload = buffer.subarray(12, 4 + length - 2).toString("utf8");
        buffer = buffer.subarray(4 + length);

        if (!authenticated) {
          // Auth phase: ignore type=0 pre-auth packet, check type=2 auth response
          if (type === 0) continue;
          if (id === -1) {
            cleanup();
            reject(new Error("RCON认证失败：密码错误"));
            return;
          }
          authenticated = true;
          if (commands.length > 0) {
            requestId++;
            writeRconPacket(socket, requestId, 2, commands[0]);
          } else {
            cleanup();
            resolve([]);
          }
        } else {
          results.push(payload);
          cmdIndex++;
          if (cmdIndex < commands.length) {
            requestId++;
            writeRconPacket(socket, requestId, 2, commands[cmdIndex]);
          } else {
            cleanup();
            resolve(results);
          }
        }
      }
    });

    socket.on("error", (err) => {
      cleanup();
      reject(err);
    });

    socket.on("close", () => {
      clearTimeout(timer);
      if (!authenticated && results.length === 0) {
        reject(new Error("RCON连接关闭"));
      }
    });
  });
}

// 去除 MC 颜色码
function stripColorCodes(text: string): string {
  return text.replace(/§[0-9a-fk-or]/gi, "");
}

// 从 Spark TPS 输出中提取关键信息
function parseTpsOutput(raw: string): string | null {
  const clean = stripColorCodes(raw).trim();
  if (!clean) return null;
  // Spark 格式: "TPS from last 5s, 10s, 1m, 5m, 15m:\n *20.0, *20.0, *20.0, *20.0, *20.0"
  // 提取数字部分
  const numbers = clean.match(/[*]?\d+\.?\d*/g);
  if (!numbers || numbers.length < 3) return clean; // 无法解析就返回原文
  const vals = numbers.map(n => n.replace("*", ""));
  // 取 5s, 1m, 5m 三个值
  if (vals.length >= 5) {
    return `${vals[0]}(5s) ${vals[2]}(1m) ${vals[3]}(5m)`;
  }
  return vals.join(", ");
}

// 从 neoforge entity list 输出中提取 minecraft:item 数量
function parseEntityList(raw: string): number | null {
  const clean = stripColorCodes(raw).trim();
  if (!clean) return null;
  // 格式: "Total: 230\n  44: productivebees:configurable_bee\n  40: minecraft:item\n ..."
  // 匹配 "数字: minecraft:item"
  const match = clean.match(/(\d+):\s*minecraft:item/);
  if (match) return parseInt(match[1], 10);
  // 如果没有 item 类型，说明地面没有掉落物
  if (clean.includes("Total:")) return 0;
  return null;
}

// 解析 list 命令的输出，提取在线玩家名
function parseListOutput(raw: string): string[] {
  const clean = stripColorCodes(raw).trim();
  // 格式: "There are X of a max of Y players online: Name1, Name2, ..."
  // 或: "There are 0 of a max of Y players online:"
  const match = clean.match(/players online:\s*(.*)$/i);
  if (!match || !match[1].trim()) return [];
  return match[1].split(',').map(s => s.trim()).filter(Boolean);
}

async function queryRconInfo(host: string, port: number, password: string): Promise<RconData> {
  const commands = [
    "spark tps",
    "neoforge entity list",
    "list",
  ];

  const results = await rconExecute(host, port, password, commands);

  const tps = parseTpsOutput(results[0] ?? "");
  const itemCount = parseEntityList(results[1] ?? "");
  const playerNames = parseListOutput(results[2] ?? "");

  // 如果掉落物超过阈值，自动清理
  let itemsKilled = false;
  if (itemCount != null && config.itemKillThreshold > 0 && itemCount >= config.itemKillThreshold) {
    try {
      const killResult = await rconExecute(host, port, password, ["kill @e[type=item]"]);
      pluginCtx?.logger?.log(`[MC查询] 自动清理掉落物(${itemCount}个): ${killResult[0]}`);
      itemsKilled = true;
    } catch (e: any) {
      pluginCtx?.logger?.log(`[MC查询] 自动清理失败: ${e.message}`);
    }
  }

  return { tps, itemCount, itemsKilled, playerNames };
}
