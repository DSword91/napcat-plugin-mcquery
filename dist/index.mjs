import net from "net";
import dns from "dns";
import https from "https";
import { existsSync, readFileSync, mkdirSync, writeFileSync } from "fs";
import { resolve, join, dirname } from "path";
const DEFAULT_CONFIG = {
  servers: [
    { name: "主服", host: "mc.example.com", port: 25565 },
    { name: "副服", host: "mc2.example.com", port: 25565 }
  ],
  allowedGroupIds: "",
  command: "查询服务器",
  replyMode: "image",
  uapisApiKey: ""
};
let config = { ...DEFAULT_CONFIG };
let pluginCtx = null;
function getPluginConfigPath() {
  if (process.platform === "linux" && existsSync("/data")) {
    return "/data/napcat-plugin-mcquery.json";
  }
  const fallbackDir = resolve(__dirname, "../data");
  if (!existsSync(fallbackDir)) {
    try {
      mkdirSync(fallbackDir, { recursive: true });
    } catch {
    }
  }
  return join(fallbackDir, "napcat-plugin-mcquery.json");
}
function sanitizeServers(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => item && typeof item === "object").map((item) => ({
    name: String(item.name ?? "未命名服务器").trim() || "未命名服务器",
    host: String(item.host ?? "").trim(),
    ...item.port !== void 0 ? { port: Number(item.port) || 25565 } : {},
    ...item.rconEnabled !== void 0 ? { rconEnabled: Boolean(item.rconEnabled) } : {},
    ...item.rconHost !== void 0 ? { rconHost: String(item.rconHost ?? "").trim() } : {},
    ...item.rconPort !== void 0 ? { rconPort: Number(item.rconPort) || 25575 } : {},
    ...item.rconPassword !== void 0 ? { rconPassword: String(item.rconPassword ?? "") } : {},
    ...item.tpsCommand !== void 0 ? { tpsCommand: String(item.tpsCommand ?? "").trim() } : {}
  })).filter((item) => item.host);
}
function parseServersInput(value) {
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  return sanitizeServers(value);
}
function normalizeConfig(raw) {
  const servers = parseServersInput(raw == null ? void 0 : raw.servers);
  return {
    servers: servers ? servers.length ? servers : [...DEFAULT_CONFIG.servers] : [...config.servers],
    allowedGroupIds: String((raw == null ? void 0 : raw.allowedGroupIds) ?? DEFAULT_CONFIG.allowedGroupIds),
    command: String((raw == null ? void 0 : raw.command) ?? DEFAULT_CONFIG.command).trim() || DEFAULT_CONFIG.command,
    replyMode: String((raw == null ? void 0 : raw.replyMode) ?? DEFAULT_CONFIG.replyMode).trim() || "image",
    uapisApiKey: String((raw == null ? void 0 : raw.uapisApiKey) ?? DEFAULT_CONFIG.uapisApiKey).trim()
  };
}
function getUiConfig() {
  return {
    servers: JSON.stringify(config.servers, null, 2),
    allowedGroupIds: config.allowedGroupIds,
    command: config.command,
    replyMode: config.replyMode,
    uapisApiKey: config.uapisApiKey
  };
}
function saveConfig() {
  try {
    const configPath = getPluginConfigPath();
    const dir = dirname(configPath);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    writeFileSync(configPath, JSON.stringify(config, null, 2), "utf-8");
  } catch {
  }
}
const plugin_init = async (ctx) => {
  pluginCtx = ctx;
  const configPath = getPluginConfigPath();
  if (existsSync(configPath)) {
    try {
      const saved = JSON.parse(readFileSync(configPath, "utf-8"));
      config = normalizeConfig(saved);
      ctx.logger.log(`[MC查询] 已恢复配置，共 ${config.servers.length} 台服务器，回复模式: ${config.replyMode}`);
    } catch (e) {
      ctx.logger.log(`[MC查询] 读取配置失败: ${e.message}，使用默认配置`);
    }
  }
  ctx.logger.log("[MC查询] 插件已初始化");
};
const plugin_cleanup = (ctx) => {
  ctx.logger.log("[MC查询] 插件已卸载");
  pluginCtx = null;
};
function isGroupAllowed(allowedGroupIdsStr, targetGroupId) {
  if (!allowedGroupIdsStr || !allowedGroupIdsStr.trim()) {
    return true;
  }
  const allowedGroups = allowedGroupIdsStr.split(/[,，\s]+/).map((s) => s.trim()).filter(Boolean);
  return allowedGroups.includes(targetGroupId);
}
function formatServerText(serverData) {
  const text = serverData.map(
    (s) => s.status === "online" ? `🟢 ${s.name} | ${s.online}/${s.max}人 | ${s.latency}ms${s.tps !== "N/A" ? ` | TPS: ${s.tps}` : ""}` : `🔴 ${s.name} | 离线 (${s.error})`
  ).join("\n\n");
  return `📊 MC 服务器状态
${text}`;
}
const plugin_onmessage = async (ctx, event) => {
  if (event.post_type !== "message" || event.message_type !== "group") return;
  const rawMsg = (event.raw_message ?? "").trim();
  const groupId = String(event.group_id);
  const userId = String(event.user_id);
  const isAllowed = isGroupAllowed(config.allowedGroupIds, groupId);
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
      await sendGroupMsg(ctx, groupId, `📟 执行结果:
${output}`);
    } catch (e) {
      await sendGroupMsg(ctx, groupId, `🔴 执行失败: ${e.message}`);
    }
    return;
  }
  if (rawMsg !== config.command) return;
  if (!isAllowed) {
    await sendGroupMsg(ctx, groupId, "⚠️ 此命令仅限指定群使用");
    return;
  }
  ctx.logger.log(`[MC查询] 群 ${groupId} 用户 ${userId} 查询服务器状态 (模式: ${config.replyMode})`);
  try {
    const serverData = await queryAllServers();
    if (config.replyMode === "text") {
      await sendGroupMsg(ctx, groupId, formatServerText(serverData));
      return;
    }
    const renderApiUrl = "http://127.0.0.1:8000/api/mc/render";
    const imgBase64 = await renderImage(renderApiUrl, { servers: serverData });
    if (imgBase64) {
      await sendGroupImage(ctx, groupId, `base64://${imgBase64}`);
    } else {
      await sendGroupMsg(ctx, groupId, formatServerText(serverData));
    }
  } catch (e) {
    ctx.logger.log(`[MC查询] 查询失败: ${e.message}`);
    await sendGroupMsg(ctx, groupId, `🔴 查询失败: ${e.message}`);
  }
};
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
const plugin_config_ui = [
  {
    key: "servers",
    label: "服务器列表配置（JSON 数组）",
    type: "string",
    default: JSON.stringify(DEFAULT_CONFIG.servers, null, 2),
    description: SERVER_FIELD_DOCS
  },
  {
    key: "allowedGroupIds",
    label: "允许使用的群号",
    type: "string",
    default: "",
    description: "多个群号用逗号（中英文均可）或空格分隔。留空则默认允许所有群查询。"
  },
  {
    key: "command",
    label: "查询触发命令",
    type: "string",
    default: "查询服务器",
    description: "发送此文本触发服务器状态查询"
  },
  {
    key: "replyMode",
    label: "回复模式 (image / text)",
    type: "string",
    default: "image",
    description: "回复消息形态：image (发送高清图片卡片) 或 text (仅发送纯文本状态，响应更快且节省流量)"
  },
  {
    key: "uapisApiKey",
    label: "uapis.cn API Key",
    type: "string",
    default: "",
    description: "uapis.cn MC 状态查询 API 密钥（可选。当 SLP 直连超时时，使用此 Key 调用 API 兜底查询）"
  }
];
const plugin_get_config = () => getUiConfig();
const plugin_set_config = (_ctx, newConfig) => {
  config = normalizeConfig(newConfig);
  saveConfig();
};
const plugin_on_config_change = (_ctx, _ui, key, value) => {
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
    config[key] = value;
    saveConfig();
  }
  return getUiConfig();
};
function queryUapisApi(host, port) {
  return new Promise((resolve2, reject) => {
    const apiKey = config.uapisApiKey ? config.uapisApiKey.trim() : "";
    const server = port && port !== 25565 ? `${host}:${port}` : host;
    const url = `https://uapis.cn/api/v1/game/minecraft/serverstatus?server=${encodeURIComponent(server)}`;
    const headers = {};
    if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;
    const req = https.get(url, {
      headers,
      timeout: 6e3
    }, (res) => {
      let body = "";
      res.on("data", (chunk) => {
        body += chunk.toString();
      });
      res.on("end", () => {
        if (res.statusCode !== 200) {
          reject(new Error(`uapis 返回 ${res.statusCode}`));
          return;
        }
        try {
          const data = JSON.parse(body);
          if (!data.online) {
            reject(new Error("服务器离线"));
            return;
          }
          resolve2(data);
        } catch {
          reject(new Error("uapis 返回格式错误"));
        }
      });
    });
    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("uapis 请求超时"));
    });
  });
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
  return new Promise((resolve2) => {
    const timeout = setTimeout(() => resolve2(null), 3e3);
    dns.resolveSrv(`_minecraft._tcp.${host}`, (err, records) => {
      clearTimeout(timeout);
      if (err || !(records == null ? void 0 : records.length)) {
        resolve2(null);
        return;
      }
      resolve2({ host: records[0].name, port: records[0].port });
    });
  });
}
function mcSlpQuery(host, port, timeout = 4e3) {
  return new Promise((resolve2, reject) => {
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
      socket.write(Buffer.concat([handshake, buildPacket(0)]));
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
        clearTimeout(timer);
        socket.destroy();
        resolve2({
          online: true,
          latency: Date.now() - pingStart,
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
      } else {
        resolve2({
          online: true,
          latency: Date.now() - pingStart,
          players: statusJson.players,
          version: statusJson.version,
          favicon: statusJson.favicon
        });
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
  return { json: JSON.parse(buf.subarray(offset, offset + strLen).toString("utf8")), consumed: offset + strLen };
}
async function queryAllServers() {
  const results = await Promise.allSettled(
    config.servers.map(async (srv) => {
      var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l, _m, _n;
      try {
        let host = srv.host;
        let port = srv.port ?? 25565;
        const srvRecord = await resolveSrv(host);
        if (srvRecord) {
          host = srvRecord.host;
          port = srvRecord.port;
        }
        (_a = pluginCtx == null ? void 0 : pluginCtx.logger) == null ? void 0 : _a.log(`[MC查询] ${srv.name} 开始查询: ${srv.host}:${srv.port ?? 25565}${srvRecord ? ` -> ${host}:${port}` : ""}`);
        const rconEnabled = Boolean(srv.rconEnabled);
        const rconPassword = srv.rconPassword || "";
        const rconPort = srv.rconPort ?? 25575;
        const srvTpsCommand = srv.tpsCommand || "neoforge tps";
        let slp = null;
        try {
          slp = await mcSlpQuery(host, port, 4e3);
        } catch (e) {
          (_b = pluginCtx == null ? void 0 : pluginCtx.logger) == null ? void 0 : _b.log(`[MC查询] ${srv.name} SLP 失败: ${e.message}`);
        }
        if (slp) {
          let rconData = null;
          if (rconEnabled && rconPassword) {
            const effectiveRconHost = srv.rconHost || host;
            try {
              rconData = await queryRconInfo(effectiveRconHost, rconPort, rconPassword, srvTpsCommand);
              (_d = pluginCtx == null ? void 0 : pluginCtx.logger) == null ? void 0 : _d.log(`[MC查询] ${srv.name} RCON: TPS=${rconData.tps ?? "N/A"}, 玩家=${((_c = rconData.playerNames) == null ? void 0 : _c.length) ?? "N/A"}`);
            } catch (e) {
              (_e = pluginCtx == null ? void 0 : pluginCtx.logger) == null ? void 0 : _e.log(`[MC查询] ${srv.name} RCON 失败: ${e.message}`);
            }
          }
          return {
            name: srv.name,
            host: srv.host,
            status: "online",
            online: ((_f = slp.players) == null ? void 0 : _f.online) ?? 0,
            max: ((_g = slp.players) == null ? void 0 : _g.max) ?? 0,
            latency: slp.latency,
            tps: (rconEnabled ? rconData == null ? void 0 : rconData.tps : null) || "N/A",
            version: ((_h = slp.version) == null ? void 0 : _h.name) || "未知",
            players: (rconEnabled ? rconData == null ? void 0 : rconData.playerNames : null) || ((_j = (_i = slp.players) == null ? void 0 : _i.sample) == null ? void 0 : _j.map((p) => p.name)) || [],
            favicon: slp.favicon || null
          };
        }
        (_k = pluginCtx == null ? void 0 : pluginCtx.logger) == null ? void 0 : _k.log(`[MC查询] ${srv.name} SLP 不可达，尝试 uapis API...`);
        try {
          const uapis = await queryUapisApi(srv.host, srv.port ?? 25565);
          if (uapis) {
            (_l = pluginCtx == null ? void 0 : pluginCtx.logger) == null ? void 0 : _l.log(`[MC查询] ${srv.name} uapis 成功: ${uapis.players}/${uapis.max_players}`);
            return {
              name: srv.name,
              host: srv.host,
              status: "online",
              online: uapis.players,
              max: uapis.max_players,
              latency: 0,
              tps: "N/A",
              version: uapis.version || "未知",
              players: ((_m = uapis.online_players) == null ? void 0 : _m.map((p) => p.name)) || [],
              favicon: null
            };
          }
        } catch (e) {
          (_n = pluginCtx == null ? void 0 : pluginCtx.logger) == null ? void 0 : _n.log(`[MC查询] ${srv.name} uapis 失败: ${e.message}`);
        }
        throw new Error("SLP 和 API 均无法连接");
      } catch (e) {
        return { name: srv.name, host: srv.host, status: "offline", error: e.message, favicon: null };
      }
    })
  );
  return results.map(
    (r) => r.status === "fulfilled" ? r.value : { status: "error", error: String(r.reason) }
  );
}
async function renderImage(apiUrl, body) {
  var _a, _b, _c;
  try {
    (_a = pluginCtx == null ? void 0 : pluginCtx.logger) == null ? void 0 : _a.log(`[MC查询] 请求渲染: ${apiUrl}`);
    const resp = await fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!resp.ok) {
      (_b = pluginCtx == null ? void 0 : pluginCtx.logger) == null ? void 0 : _b.log(`[MC查询] 渲染接口返回 ${resp.status}`);
      return null;
    }
    const result = await resp.json();
    if (result.success && result.base64) return result.base64;
    return null;
  } catch (e) {
    (_c = pluginCtx == null ? void 0 : pluginCtx.logger) == null ? void 0 : _c.log(`[MC查询] 渲染请求失败: ${e.message}`);
    return null;
  }
}
function writeRconPacket(socket, requestId, type, payload) {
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
function rconExecute(host, port, password, commands, timeout = 8e3) {
  return new Promise((resolve2, reject) => {
    const socket = new net.Socket();
    const results = [];
    let cmdIndex = 0, requestId = 0, authenticated = false;
    let buffer = Buffer.alloc(0), currentResponse = "";
    let responseTimer = null;
    const RESPONSE_WAIT = 250;
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error("RCON 超时"));
    }, timeout);
    const cleanup = () => {
      clearTimeout(timer);
      if (responseTimer) clearTimeout(responseTimer);
      socket.destroy();
    };
    const sendNext = () => {
      if (cmdIndex < commands.length) {
        requestId++;
        writeRconPacket(socket, requestId, 2, commands[cmdIndex]);
      } else {
        cleanup();
        resolve2(results);
      }
    };
    const flush = () => {
      responseTimer = null;
      results.push(currentResponse);
      currentResponse = "";
      cmdIndex++;
      sendNext();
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
          reject(new Error("RCON 协议错误"));
          return;
        }
        if (buffer.length < 4 + length) break;
        const id = buffer.readInt32LE(4);
        const type = buffer.readInt32LE(8);
        const payload = buffer.subarray(12, 4 + length - 2).toString("utf8");
        buffer = buffer.subarray(4 + length);
        if (!authenticated) {
          if (type === 0) continue;
          if (id === -1) {
            cleanup();
            reject(new Error("RCON 认证失败：密码错误"));
            return;
          }
          authenticated = true;
          if (commands.length > 0) sendNext();
          else {
            cleanup();
            resolve2([]);
          }
        } else {
          currentResponse = currentResponse ? `${currentResponse}
${payload}` : payload;
          if (responseTimer) clearTimeout(responseTimer);
          responseTimer = setTimeout(flush, RESPONSE_WAIT);
        }
      }
    });
    socket.on("error", (err) => {
      cleanup();
      reject(err);
    });
    socket.on("close", () => {
      clearTimeout(timer);
      if (responseTimer) clearTimeout(responseTimer);
      if (currentResponse) {
        results.push(currentResponse);
        cmdIndex++;
      }
      if (!authenticated && results.length === 0) reject(new Error("RCON 连接关闭"));
    });
  });
}
function stripColorCodes(text) {
  return text.replace(/§[0-9a-fk-or]/gi, "");
}
function parseTpsOutput(raw) {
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
function parseListOutput(raw) {
  const clean = stripColorCodes(raw).trim();
  const match = clean.match(/players online:\s*(.*)$/i);
  if (!match || !match[1].trim()) return [];
  return match[1].split(",").map((s) => s.trim()).filter(Boolean);
}
async function queryRconInfo(host, port, password, tpsCmd) {
  const effectiveTpsCmd = tpsCmd;
  const commands = [];
  commands.push(effectiveTpsCmd);
  commands.push("list");
  const results = await rconExecute(host, port, password, commands);
  let tps = null, listIdx = 0;
  {
    tps = parseTpsOutput(results[0] ?? "");
    listIdx = 1;
  }
  const listRaw = stripColorCodes(results[listIdx] ?? "").trim();
  const numMatch = listRaw.match(/there\s+are\s+(\d+)\s+of\s+a\s+max\s+of\s+(\d+)/i);
  return {
    tps,
    playerNames: parseListOutput(results[listIdx] ?? ""),
    online: numMatch ? parseInt(numMatch[1]) : void 0,
    max: numMatch ? parseInt(numMatch[2]) : void 0
  };
}
async function sendGroupMsg(ctx, groupId, text) {
  const params = { message: text, message_type: "group", group_id: groupId };
  await ctx.actions.call("send_msg", params, ctx.adapterName, ctx.pluginManager.config);
}
async function sendGroupImage(ctx, groupId, fileValue) {
  const params = {
    message: [{ type: "image", data: { file: fileValue } }],
    message_type: "group",
    group_id: groupId
  };
  await ctx.actions.call("send_msg", params, ctx.adapterName, ctx.pluginManager.config);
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
