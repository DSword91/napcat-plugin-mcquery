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
}

const DEFAULT_CONFIG: McQueryConfig = {
  serverHost: "mc.myluck.top",
  serverPort: 25565,
  allowedGroupIds: "664315356",
  command: "查询服务器",
  fallbackAddress: "k1.dimc.cloud:25001",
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
  if (event.raw_message !== config.command) return;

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
    default: "mc.myluck.top",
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
    default: "664315356",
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
    default: "k1.dimc.cloud:25001",
    description: "主地址查询失败时使用的备用 host:port",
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
    return formatStatus(result);
  } catch (e: any) {
    // 主地址失败，尝试备用
    if (config.fallbackAddress) {
      const [fbHost, fbPortStr] = config.fallbackAddress.split(":");
      const fbPort = fbPortStr ? parseInt(fbPortStr) : 25565;
      try {
        const result = await mcSlpQuery(fbHost, fbPort);
        return formatStatus(result);
      } catch {
        throw new Error(`主地址和备用地址均无法连接 (${e.message})`);
      }
    }
    throw e;
  }
}

function formatStatus(data: McSlpResult): string {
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

  if (online > 0 && data.players?.sample && data.players.sample.length > 0) {
    const names = data.players.sample
      .map((p) => p.name)
      .join("、");
    msg += `🎯 玩家: ${names}\n`;
  }

  return msg.trim();
}
