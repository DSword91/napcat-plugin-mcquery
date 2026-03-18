import net from "net";
import dns from "dns";
const DEFAULT_CONFIG = {
  serverHost: "mc.myluck.top",
  serverPort: 25565,
  allowedGroupIds: "664315356",
  command: "查询服务器",
  fallbackAddress: "k1.dimc.cloud:25001"
};
let config = { ...DEFAULT_CONFIG };
const plugin_init = async (ctx) => {
  ctx.logger.log("[MC查询] 插件已初始化");
};
const plugin_onmessage = async (ctx, event) => {
  if (event.post_type !== "message") return;
  if (event.message_type !== "group") return;
  if (event.raw_message !== config.command) return;
  const allowedGroups = config.allowedGroupIds.split(",").map((s) => s.trim());
  if (!allowedGroups.includes(String(event.group_id))) {
    await sendGroupMsg(ctx, String(event.group_id), "⚠️ 此命令仅限指定群使用");
    return;
  }
  ctx.logger.log(
    `[MC查询] 群 ${event.group_id} 用户 ${event.user_id} 触发查询`
  );
  try {
    const result = await queryMcServer();
    await sendGroupMsg(ctx, String(event.group_id), result);
  } catch (e) {
    ctx.logger.log(`[MC查询] 查询失败: ${e.message}`);
    await sendGroupMsg(
      ctx,
      String(event.group_id),
      `🔴 服务器查询失败
${config.serverHost} 可能离线或无法连接
错误: ${e.message}`
    );
  }
};
const plugin_cleanup = (ctx) => {
  ctx.logger.log("[MC查询] 插件已卸载");
};
const plugin_config_ui = [
  {
    key: "serverHost",
    label: "MC 服务器地址",
    type: "string",
    default: "mc.myluck.top",
    description: "Minecraft 服务器域名或 IP"
  },
  {
    key: "serverPort",
    label: "MC 服务器端口",
    type: "number",
    default: 25565,
    description: "服务器端口号"
  },
  {
    key: "allowedGroupIds",
    label: "允许查询的群号",
    type: "string",
    default: "664315356",
    description: "多个群号用逗号分隔，如: 123456,789012"
  },
  {
    key: "command",
    label: "触发命令",
    type: "string",
    default: "查询服务器",
    description: "发送此文本触发查询"
  },
  {
    key: "fallbackAddress",
    label: "备用服务器地址",
    type: "string",
    default: "k1.dimc.cloud:25001",
    description: "主地址查询失败时使用的备用 host:port"
  }
];
const plugin_get_config = () => config;
const plugin_set_config = (_ctx, newConfig) => {
  config = { ...DEFAULT_CONFIG, ...newConfig };
};
const plugin_on_config_change = (_ctx, _ui, key, value) => {
  if (key in config) {
    config[key] = value;
  }
};
async function sendGroupMsg(ctx, groupId, text) {
  const params = {
    message: text,
    message_type: "group",
    group_id: groupId
  };
  await ctx.actions.call(
    "send_msg",
    params,
    ctx.adapterName,
    ctx.pluginManager.config
  );
}
function writeVarInt(value) {
  const bytes = [];
  do {
    let temp = value & 127;
    value >>>= 7;
    if (value !== 0) temp |= 128;
    bytes.push(temp);
  } while (value !== 0);
  return Buffer.from(bytes);
}
function buildPacket(id, ...fields) {
  const data = Buffer.concat([writeVarInt(id), ...fields]);
  return Buffer.concat([writeVarInt(data.length), data]);
}
function readVarInt(buf, offset) {
  let value = 0, shift = 0, pos = offset;
  let byte;
  do {
    if (pos >= buf.length) return [-1, -1];
    byte = buf[pos++];
    value |= (byte & 127) << shift;
    shift += 7;
  } while ((byte & 128) !== 0);
  return [value, pos - offset];
}
function resolveSrv(host) {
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
function mcSlpQuery(host, port, timeout = 8e3) {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    let buffer = Buffer.alloc(0);
    let statusJson = null;
    let pingStart = 0;
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error("连接超时"));
    }, timeout);
    socket.connect(port, host, () => {
      const hostBuf = Buffer.from(host, "utf8");
      const hostField = Buffer.concat([writeVarInt(hostBuf.length), hostBuf]);
      const portBuf = Buffer.alloc(2);
      portBuf.writeUInt16BE(port);
      const handshake = buildPacket(0, writeVarInt(-1), hostField, portBuf, writeVarInt(1));
      const statusReq = buildPacket(0);
      socket.write(Buffer.concat([handshake, statusReq]));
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
        socket.write(buildPacket(1, payload));
      } else {
        const latency = Date.now() - pingStart;
        clearTimeout(timer);
        socket.destroy();
        resolve({
          online: true,
          latency,
          description: statusJson.description,
          players: statusJson.players,
          version: statusJson.version,
          favicon: statusJson.favicon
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
function tryParseStatusResponse(buf) {
  let offset = 0;
  const [pktLen, pktLenSize] = readVarInt(buf, offset);
  if (pktLen < 0 || pktLenSize < 0) return null;
  offset += pktLenSize;
  if (buf.length < offset + pktLen) return null;
  const [pktId, pktIdSize] = readVarInt(buf, offset);
  if (pktId !== 0) return null;
  offset += pktIdSize;
  const [strLen, strLenSize] = readVarInt(buf, offset);
  if (strLen < 0) return null;
  offset += strLenSize;
  if (buf.length < offset + strLen) return null;
  const jsonStr = buf.subarray(offset, offset + strLen).toString("utf8");
  offset += strLen;
  return { json: JSON.parse(jsonStr), consumed: offset };
}
function extractMotdText(desc) {
  if (typeof desc === "string") return desc;
  if (!desc) return "";
  let text = desc.text || "";
  if (Array.isArray(desc.extra)) {
    for (const part of desc.extra) {
      text += typeof part === "string" ? part : part.text || "";
    }
  }
  return text.replace(/§[0-9a-fk-or]/gi, "");
}
async function queryMcServer() {
  let host = config.serverHost;
  let port = config.serverPort;
  const srv = await resolveSrv(config.serverHost);
  if (srv) {
    host = srv.host;
    port = srv.port;
  }
  try {
    const result = await mcSlpQuery(host, port);
    return formatStatus(result);
  } catch (e) {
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
function formatStatus(data) {
  var _a, _b, _c, _d;
  if (!data.online) {
    return `🔴 服务器离线
${config.serverHost} 当前不可用`;
  }
  const online = ((_a = data.players) == null ? void 0 : _a.online) ?? 0;
  const max = ((_b = data.players) == null ? void 0 : _b.max) ?? 0;
  const version = ((_c = data.version) == null ? void 0 : _c.name) ?? "未知";
  const motd = extractMotdText(data.description);
  const latency = data.latency;
  let msg = `🟢 MC 服务器状态
━━━━━━━━━━━━━━
📍 地址: ${config.serverHost}
📋 MOTD: ${motd}
🎮 版本: ${version}
👥 在线: ${online}/${max}
📡 延迟: ${latency}ms
`;
  if (online > 0 && ((_d = data.players) == null ? void 0 : _d.sample) && data.players.sample.length > 0) {
    const names = data.players.sample.map((p) => p.name).join("、");
    msg += `🎯 玩家: ${names}
`;
  }
  return msg.trim();
}
export {
  plugin_cleanup,
  plugin_config_ui,
  plugin_get_config,
  plugin_init,
  plugin_on_config_change,
  plugin_onmessage,
  plugin_set_config
};
