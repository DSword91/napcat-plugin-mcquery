import q from "net";
import Z from "dns";
import Q from "https";
import { existsSync as k, readFileSync as X, mkdirSync as z, writeFileSync as Y } from "fs";
import { resolve as x, join as ee, dirname as te } from "path";
const S = {
  servers: [
    { name: "主服", host: "mc.myluck.top", port: 25565 },
    { name: "副服", host: "mc2.myluck.top", port: 25565 }
  ],
  allowedGroupIds: "",
  command: "查询服务器",
  replyMode: "image"
};
let f = { ...S }, p = null;
function U() {
  if (process.platform === "linux" && k("/data"))
    return "/data/napcat-plugin-mcquery.json";
  const e = x(__dirname, "../data");
  if (!k(e))
    try {
      z(e, { recursive: !0 });
    } catch {
    }
  return ee(e, "napcat-plugin-mcquery.json");
}
function ne(e) {
  return Array.isArray(e) ? e.filter((t) => t && typeof t == "object").map((t) => ({
    name: String(t.name ?? "未命名服务器").trim() || "未命名服务器",
    host: String(t.host ?? "").trim(),
    ...t.port !== void 0 ? { port: Number(t.port) || 25565 } : {},
    ...t.rconEnabled !== void 0 ? { rconEnabled: !!t.rconEnabled } : {},
    ...t.rconHost !== void 0 ? { rconHost: String(t.rconHost ?? "").trim() } : {},
    ...t.rconPort !== void 0 ? { rconPort: Number(t.rconPort) || 25575 } : {},
    ...t.rconPassword !== void 0 ? { rconPassword: String(t.rconPassword ?? "") } : {},
    ...t.tpsCommand !== void 0 ? { tpsCommand: String(t.tpsCommand ?? "").trim() } : {}
  })).filter((t) => t.host) : [];
}
function W(e) {
  if (typeof e == "string")
    try {
      e = JSON.parse(e);
    } catch {
      return null;
    }
  return ne(e);
}
function V(e) {
  const t = W(e == null ? void 0 : e.servers);
  return {
    servers: t ? t.length ? t : [...S.servers] : [...f.servers],
    allowedGroupIds: String((e == null ? void 0 : e.allowedGroupIds) ?? S.allowedGroupIds),
    command: String((e == null ? void 0 : e.command) ?? S.command).trim() || S.command,
    replyMode: String((e == null ? void 0 : e.replyMode) ?? S.replyMode).trim() || "image"
  };
}
function E() {
  return {
    servers: JSON.stringify(f.servers, null, 2),
    allowedGroupIds: f.allowedGroupIds,
    command: f.command,
    replyMode: f.replyMode
  };
}
function R() {
  try {
    const e = U(), t = te(e);
    k(t) || z(t, { recursive: !0 }), Y(e, JSON.stringify(f, null, 2), "utf-8");
  } catch {
  }
}
const Me = async (e) => {
  p = e;
  const t = U();
  if (k(t))
    try {
      const n = JSON.parse(X(t, "utf-8"));
      f = V(n), e.logger.log(`[MC查询] 已恢复配置，共 ${f.servers.length} 台服务器，回复模式: ${f.replyMode}`);
    } catch (n) {
      e.logger.log(`[MC查询] 读取配置失败: ${n.message}，使用默认配置`);
    }
  e.logger.log("[MC查询] 插件已初始化");
}, Se = (e) => {
  e.logger.log("[MC查询] 插件已卸载"), p = null;
};
function re(e, t) {
  return !e || !e.trim() ? !0 : e.split(/[,，\s]+/).map((o) => o.trim()).filter(Boolean).includes(t);
}
function F(e) {
  return `📊 MC 服务器状态
${e.map(
    (n) => n.status === "online" ? `🟢 ${n.name} | ${n.online}/${n.max}人 | ${n.latency}ms${n.tps !== "N/A" ? ` | TPS: ${n.tps}` : ""}` : `🔴 ${n.name} | 离线 (${n.error})`
  ).join(`

`)}`;
}
function L(e) {
  const t = parseInt(e, 10);
  if (!isNaN(t) && t >= 1 && t <= f.servers.length)
    return { item: f.servers[t - 1], index: t - 1 };
  const n = f.servers.findIndex((o) => o.name.toLowerCase() === e.toLowerCase());
  return n !== -1 ? { item: f.servers[n], index: n } : null;
}
const Ne = async (e, t) => {
  if (t.post_type !== "message") return;
  const n = (t.raw_message ?? "").trim(), o = String(t.user_id), c = t.message_type;
  if (c === "group") {
    const r = String(t.group_id);
    if (n.startsWith("服务器 ") && o === "594850008") {
      const s = n.substring(4).trim();
      if (!s) return;
      const i = f.servers[0];
      if (!i || !i.rconEnabled || !i.rconPassword) {
        await O(e, r, "⚠️ 未启用 RCON 或未配置 RCON 密码，无法执行命令");
        return;
      }
      e.logger.log(`[MC查询] 管理员 ${o} 执行命令: ${s}`);
      try {
        const u = i.rconHost || i.host, m = i.rconPort ?? 25575, l = await j(u, m, i.rconPassword, [s]), d = B(l[0] ?? "").trim() || "(无返回)";
        await O(e, r, `📟 执行结果:
${d}`);
      } catch (u) {
        await O(e, r, `🔴 执行失败: ${u.message}`);
      }
      return;
    }
    if (n !== f.command) return;
    if (!re(f.allowedGroupIds, r)) {
      await O(e, r, "⚠️ 此命令仅限指定群使用");
      return;
    }
    e.logger.log(`[MC查询] 群 ${r} 用户 ${o} 查询服务器状态 (模式: ${f.replyMode})`);
    try {
      const s = await ue();
      if (f.replyMode === "text") {
        await O(e, r, F(s));
        return;
      }
      const u = await pe("http://127.0.0.1:8000/api/mc/render", { servers: s });
      u ? await ge(e, r, `base64://${u}`) : await O(e, r, F(s));
    } catch (s) {
      e.logger.log(`[MC查询] 查询失败: ${s.message}`), await O(e, r, `🔴 查询失败: ${s.message}`);
    }
    return;
  }
  if (c === "private" && o === "594850008") {
    if (n === "MC帮助" || n === "MC服务器 帮助") {
      await C(e, o, `🎮 MC 服务器私聊管理指南：
───────────────────
📋 列表与查看：
• MC列表 — 查看所有服务器列表
• MC服务器 详情 <序号/名称> — 查看服务器详细参数

➕ 添加与删除：
• MC服务器 添加 <名称> <Host> [Port]
  (例：MC服务器 添加 三服 mc3.example.com 25565)
• MC服务器 删除 <序号/名称>
  (例：MC服务器 删除 3)

✏️ 修改具体参数：
• MC服务器 修改 <序号/名称> <项> <值>
💡 常用修改示例：
• 修改名称: MC服务器 修改 1 名称 生存主服
• 修改地址: MC服务器 修改 1 地址 play.example.com
• 修改端口: MC服务器 修改 1 端口 25565
• 开关RCON: MC服务器 修改 1 RCON 开启 (或 关)
• RCON地址: MC服务器 修改 1 RCON地址 127.0.0.1
• RCON端口: MC服务器 修改 1 RCON端口 25575
• RCON密码: MC服务器 修改 1 RCON密码 123456
• TPS指令: MC服务器 修改 1 TPS指令 spark tps`);
      return;
    }
    if (n === "MC列表" || n === "MC服务器 列表") {
      if (f.servers.length === 0) {
        await C(e, o, "📋 当前未配置任何 MC 服务器，发送 [MC服务器 添加] 添加");
        return;
      }
      const r = f.servers.map((a, s) => {
        const i = a.rconEnabled ? "🟢 RCON已开启" : "⚪ RCON关闭";
        return `[${s + 1}] ${a.name}: ${a.host}:${a.port ?? 25565} (${i})`;
      });
      await C(e, o, `📋 MC 服务器配置列表 (${f.servers.length}台)：

${r.join(`
`)}`);
      return;
    }
    if (n.startsWith("MC服务器 详情")) {
      const r = n.replace(/^MC服务器\s+详情\s*/, "").trim();
      if (!r) {
        await C(e, o, "⚠️ 请指定服务器序号或名称，例：MC服务器 详情 1");
        return;
      }
      const a = L(r);
      if (!a) {
        await C(e, o, `⚠️ 未找到服务器 "${r}"`);
        return;
      }
      const { item: s, index: i } = a, u = s.rconPassword ? s.rconPassword : "未配置", m = `🔎 [${i + 1}] ${s.name} 详细参数：
───────────────────
• 服务器名称：${s.name}
• 连接地址：${s.host}
• 连接端口：${s.port ?? 25565}
• RCON 开关：${s.rconEnabled ? "已开启" : "已关闭"}
• RCON 地址：${s.rconHost || s.host}
• RCON 端口：${s.rconPort ?? 25575}
• RCON 密码：${u}
• TPS 命令：${s.tpsCommand || "neoforge tps"}`;
      await C(e, o, m);
      return;
    }
    if (n.startsWith("MC服务器 添加")) {
      const r = n.replace(/^MC服务器\s+添加\s*/, "").trim().split(/\s+/);
      if (r.length < 2) {
        await C(e, o, `⚠️ 用法格式错误！正确格式：
MC服务器 添加 <显示名称> <服务器Host> [Port]
例：MC服务器 添加 三服 mc3.example.com 25565`);
        return;
      }
      const a = r[0], s = r[1], i = r[2] && parseInt(r[2], 10) || 25565;
      if (f.servers.some((m) => m.name === a)) {
        await C(e, o, `⚠️ 已存在名为 "${a}" 的服务器！`);
        return;
      }
      const u = { name: a, host: s, port: i };
      f.servers.push(u), R(), await C(e, o, `✅ 已成功添加服务器 [${f.servers.length}] ${a} (${s}:${i})`);
      return;
    }
    if (n.startsWith("MC服务器 删除")) {
      const r = n.replace(/^MC服务器\s+删除\s*/, "").trim();
      if (!r) {
        await C(e, o, "⚠️ 请指定要删除的服务器序号或名称，例如：MC服务器 删除 2");
        return;
      }
      const a = L(r);
      if (!a) {
        await C(e, o, `⚠️ 未找到服务器 "${r}"`);
        return;
      }
      const s = f.servers.splice(a.index, 1)[0];
      R(), await C(e, o, `🗑️ 已成功删除服务器 [${a.index + 1}] ${s.name} (${s.host})`);
      return;
    }
    if (n.startsWith("MC服务器 修改")) {
      const r = n.replace(/^MC服务器\s+修改\s*/, "").trim(), a = r.indexOf(" ");
      if (a === -1) {
        await C(e, o, `⚠️ 用法格式错误！正确格式：
MC服务器 修改 <序号/名称> <参数项> <新值>
例：MC服务器 修改 1 端口 25566`);
        return;
      }
      const s = r.substring(0, a).trim(), i = r.substring(a + 1).trim(), u = i.indexOf(" ");
      if (u === -1) {
        await C(e, o, "⚠️ 请输入要修改的参数项与新值，例：MC服务器 修改 1 端口 25566");
        return;
      }
      const m = i.substring(0, u).trim().toLowerCase(), l = i.substring(u + 1).trim(), d = L(s);
      if (!d) {
        await C(e, o, `⚠️ 未找到服务器 "${s}"`);
        return;
      }
      const g = d.item;
      let h = "";
      switch (m) {
        case "名称":
        case "name":
          g.name = l, h = `名称 -> ${l}`;
          break;
        case "地址":
        case "host":
        case "ip":
          g.host = l, h = `地址 -> ${l}`;
          break;
        case "端口":
        case "port":
          g.port = parseInt(l, 10) || 25565, h = `端口 -> ${g.port}`;
          break;
        case "rcon":
        case "rcon开关":
          g.rconEnabled = ["开启", "开", "on", "true", "1"].includes(l.toLowerCase()), h = `RCON开关 -> ${g.rconEnabled ? "开启" : "关闭"}`;
          break;
        case "rcon地址":
        case "rconhost":
          g.rconHost = l, h = `RCON地址 -> ${l}`;
          break;
        case "rcon端口":
        case "rconport":
          g.rconPort = parseInt(l, 10) || 25575, h = `RCON端口 -> ${g.rconPort}`;
          break;
        case "rcon密码":
        case "rconpwd":
        case "rconpassword":
        case "rconpass":
          g.rconPassword = l, h = `RCON密码 -> ${l}`;
          break;
        case "tps指令":
        case "tpscmd":
        case "tps":
          g.tpsCommand = l, h = `TPS指令 -> ${l}`;
          break;
        default:
          await C(e, o, `⚠️ 未知的参数项 "${m}"！可修改项：名称, 地址, 端口, RCON, RCON地址, RCON端口, RCON密码, TPS指令`);
          return;
      }
      R(), await C(e, o, `✏️ 已成功修改服务器 [${d.index + 1}] ${g.name}: ${h}`);
      return;
    }
  }
}, oe = `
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
]`, Pe = [
  {
    key: "servers",
    label: "服务器列表配置（JSON 数组）",
    type: "string",
    default: JSON.stringify(S.servers, null, 2),
    description: oe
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
  }
], Oe = () => E(), ve = (e, t) => {
  f = V(t), R();
}, Re = (e, t, n, o) => {
  if (n === "servers") {
    const c = W(o);
    return c === null || (f.servers = c.length ? c : [...S.servers], R()), E();
  }
  return n in f && (f[n] = o, R()), E();
};
function se(e, t) {
  return new Promise((n, o) => {
    const c = "uapi-xky-qzi-4RR4iKGwZ5aHlZjohyGjBAUDtRng33c7", r = t && t !== 25565 ? `${e}:${t}` : e, a = `https://uapis.cn/api/v1/game/minecraft/serverstatus?server=${encodeURIComponent(r)}`, s = {};
    s.Authorization = `Bearer ${c}`;
    const i = Q.get(a, {
      headers: s,
      timeout: 6e3
    }, (u) => {
      let m = "";
      u.on("data", (l) => {
        m += l.toString();
      }), u.on("end", () => {
        if (u.statusCode !== 200) {
          o(new Error(`uapis 返回 ${u.statusCode}`));
          return;
        }
        try {
          const l = JSON.parse(m);
          if (!l.online) {
            o(new Error("服务器离线"));
            return;
          }
          n(l);
        } catch {
          o(new Error("uapis 返回格式错误"));
        }
      });
    });
    i.on("error", o), i.on("timeout", () => {
      i.destroy(), o(new Error("uapis 请求超时"));
    });
  });
}
function b(e) {
  const t = [];
  do {
    let n = e & 127;
    e >>>= 7, e !== 0 && (n |= 128), t.push(n);
  } while (e !== 0);
  return Buffer.from(t);
}
function G(e, ...t) {
  const n = Buffer.concat([b(e), ...t]);
  return Buffer.concat([b(n.length), n]);
}
function H(e, t) {
  let n = 0, o = 0, c = t, r;
  do {
    if (c >= e.length) return [-1, -1];
    r = e[c++], n |= (r & 127) << o, o += 7;
  } while ((r & 128) !== 0);
  return [n, c - t];
}
const J = /* @__PURE__ */ new Map(), ae = 3e5;
function ie(e) {
  const t = J.get(e);
  return t && Date.now() - t.ts < ae ? Promise.resolve({ host: t.host, port: t.port }) : new Promise((n) => {
    const o = setTimeout(() => n(null), 3e3);
    Z.resolveSrv(`_minecraft._tcp.${e}`, (c, r) => {
      if (clearTimeout(o), c || !(r != null && r.length)) {
        n(null);
        return;
      }
      const a = { host: r[0].name, port: r[0].port };
      J.set(e, { ...a, ts: Date.now() }), n(a);
    });
  });
}
function ce(e, t, n = 4e3) {
  return new Promise((o, c) => {
    const r = new q.Socket();
    let a = Buffer.alloc(0), s = null, i = 0;
    const u = setTimeout(() => {
      r.destroy(), c(new Error("连接超时"));
    }, n);
    r.connect(t, e, () => {
      const m = Buffer.from(e, "utf8"), l = Buffer.concat([b(m.length), m]), d = Buffer.alloc(2);
      d.writeUInt16BE(t);
      const g = G(0, b(-1), l, d, b(1));
      r.write(Buffer.concat([g, G(0)]));
    }), r.on("data", (m) => {
      if (a = Buffer.concat([a, m]), s)
        clearTimeout(u), r.destroy(), o({
          online: !0,
          latency: Date.now() - i,
          players: s.players,
          version: s.version,
          favicon: s.favicon
        });
      else {
        const l = le(a);
        if (!l) return;
        s = l.json, a = a.subarray(l.consumed), i = Date.now();
        const d = Buffer.alloc(8);
        d.writeBigInt64BE(BigInt(i)), r.write(G(1, d));
      }
    }), r.on("error", (m) => {
      clearTimeout(u), r.destroy(), c(m);
    }), r.on("close", () => {
      clearTimeout(u), s ? o({
        online: !0,
        latency: Date.now() - i,
        players: s.players,
        version: s.version,
        favicon: s.favicon
      }) : c(new Error("连接关闭"));
    });
  });
}
function le(e) {
  let t = 0;
  const [n, o] = H(e, t);
  if (n < 0 || o < 0 || (t += o, e.length < t + n)) return null;
  const [c, r] = H(e, t);
  if (c !== 0) return null;
  t += r;
  const [a, s] = H(e, t);
  return a < 0 || (t += s, e.length < t + a) ? null : { json: JSON.parse(e.subarray(t, t + a).toString("utf8")), consumed: t + a };
}
async function ue() {
  return (await Promise.allSettled(
    f.servers.map(async (t) => {
      var n, o, c, r, a, s, i, u, m, l, d, g, h, T;
      try {
        let $ = t.host, M = t.port ?? 25565;
        const N = await ie($);
        N && ($ = N.host, M = N.port), (n = p == null ? void 0 : p.logger) == null || n.log(`[MC查询] ${t.name} 开始查询: ${t.host}:${t.port ?? 25565}${N ? ` -> ${$}:${M}` : ""}`);
        const I = !!t.rconEnabled, v = t.rconPassword || "", P = t.rconPort ?? 25575, A = t.tpsCommand || "neoforge tps";
        let w = null;
        try {
          w = await ce($, M, 4e3);
        } catch (y) {
          (o = p == null ? void 0 : p.logger) == null || o.log(`[MC查询] ${t.name} SLP 失败: ${y.message}`);
        }
        if (w) {
          let y = null;
          if (I && v) {
            const _ = t.rconHost || $;
            try {
              y = await de(_, P, v, A), (r = p == null ? void 0 : p.logger) == null || r.log(`[MC查询] ${t.name} RCON: TPS=${y.tps ?? "N/A"}, 玩家=${((c = y.playerNames) == null ? void 0 : c.length) ?? "N/A"}`);
            } catch (K) {
              (a = p == null ? void 0 : p.logger) == null || a.log(`[MC查询] ${t.name} RCON 失败: ${K.message}`);
            }
          }
          return {
            name: t.name,
            host: t.host,
            status: "online",
            online: ((s = w.players) == null ? void 0 : s.online) ?? 0,
            max: ((i = w.players) == null ? void 0 : i.max) ?? 0,
            latency: w.latency,
            tps: (I ? y == null ? void 0 : y.tps : null) || "N/A",
            version: ((u = w.version) == null ? void 0 : u.name) || "未知",
            players: (I ? y == null ? void 0 : y.playerNames : null) || ((l = (m = w.players) == null ? void 0 : m.sample) == null ? void 0 : l.map((_) => _.name)) || [],
            favicon: w.favicon || null
          };
        }
        (d = p == null ? void 0 : p.logger) == null || d.log(`[MC查询] ${t.name} SLP 不可达，尝试 uapis API...`);
        try {
          const y = await se(t.host, t.port ?? 25565);
          if (y)
            return (g = p == null ? void 0 : p.logger) == null || g.log(`[MC查询] ${t.name} uapis 成功: ${y.players}/${y.max_players}`), {
              name: t.name,
              host: t.host,
              status: "online",
              online: y.players,
              max: y.max_players,
              latency: 0,
              tps: "N/A",
              version: y.version || "未知",
              players: ((h = y.online_players) == null ? void 0 : h.map((_) => _.name)) || [],
              favicon: null
            };
        } catch (y) {
          (T = p == null ? void 0 : p.logger) == null || T.log(`[MC查询] ${t.name} uapis 失败: ${y.message}`);
        }
        throw new Error("SLP 和 API 均无法连接");
      } catch ($) {
        return { name: t.name, host: t.host, status: "offline", error: $.message, favicon: null };
      }
    })
  )).map(
    (t) => t.status === "fulfilled" ? t.value : { status: "error", error: String(t.reason) }
  );
}
async function pe(e, t) {
  var n, o, c;
  try {
    (n = p == null ? void 0 : p.logger) == null || n.log(`[MC查询] 请求渲染: ${e}`);
    const r = await fetch(e, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(t)
    });
    if (!r.ok)
      return (o = p == null ? void 0 : p.logger) == null || o.log(`[MC查询] 渲染接口返回 ${r.status}`), null;
    const a = await r.json();
    return a.success && a.base64 ? a.base64 : null;
  } catch (r) {
    return (c = p == null ? void 0 : p.logger) == null || c.log(`[MC查询] 渲染请求失败: ${r.message}`), null;
  }
}
function D(e, t, n, o) {
  const c = Buffer.from(o, "utf8"), r = 8 + c.length + 1 + 1, a = Buffer.alloc(4 + r);
  a.writeInt32LE(r, 0), a.writeInt32LE(t, 4), a.writeInt32LE(n, 8), c.copy(a, 12), a[12 + c.length] = 0, a[12 + c.length + 1] = 0, e.write(a);
}
function j(e, t, n, o, c = 8e3) {
  return new Promise((r, a) => {
    const s = new q.Socket(), i = [];
    let u = 0, m = 0, l = !1, d = Buffer.alloc(0), g = "", h = null;
    const T = 100, $ = setTimeout(() => {
      s.destroy(), a(new Error("RCON 超时"));
    }, c), M = () => {
      clearTimeout($), h && clearTimeout(h), s.destroy();
    }, N = () => {
      u < o.length ? (m++, D(s, m, 2, o[u])) : (M(), r(i));
    }, I = () => {
      h = null, i.push(g), g = "", u++, N();
    };
    s.connect(t, e, () => {
      m++, D(s, m, 3, n);
    }), s.on("data", (v) => {
      for (d = Buffer.concat([d, v]); d.length >= 14 && !(d.length < 4); ) {
        const P = d.readInt32LE(0);
        if (P < 10 || P > 8192) {
          M(), a(new Error("RCON 协议错误"));
          return;
        }
        if (d.length < 4 + P) break;
        const A = d.readInt32LE(4), w = d.readInt32LE(8), y = d.subarray(12, 4 + P - 2).toString("utf8");
        if (d = d.subarray(4 + P), l)
          g = g ? `${g}
${y}` : y, h && clearTimeout(h), h = setTimeout(I, T);
        else {
          if (w === 0) continue;
          if (A === -1) {
            M(), a(new Error("RCON 认证失败：密码错误"));
            return;
          }
          l = !0, o.length > 0 ? N() : (M(), r([]));
        }
      }
    }), s.on("error", (v) => {
      M(), a(v);
    }), s.on("close", () => {
      clearTimeout($), h && clearTimeout(h), g && (i.push(g), u++), !l && i.length === 0 && a(new Error("RCON 连接关闭"));
    });
  });
}
function B(e) {
  return e.replace(/§[0-9a-fk-or]/gi, "");
}
function me(e) {
  const t = B(e).trim();
  if (!t) return null;
  const n = t.match(/Overall\s*:\s*Mean tick time:\s*([\d.]+)\s*ms\.\s*Mean TPS:\s*([\d.]+)/);
  if (n) return `${parseFloat(n[2])} TPS (${parseFloat(n[1])}ms)`;
  for (const o of t.split(`
`)) {
    const c = o.match(/^Overall:\s*([\d.]+)\s*TPS\s*\(([\d.]+)\s*ms\/tick\)/);
    if (c) return `${parseFloat(c[1])} TPS (${parseFloat(c[2])}ms)`;
  }
  return t.split(`
`)[0] || null;
}
function fe(e) {
  const n = B(e).trim().match(/players online:\s*(.*)$/i);
  return !n || !n[1].trim() ? [] : n[1].split(",").map((o) => o.trim()).filter(Boolean);
}
async function de(e, t, n, o) {
  const c = o, r = [];
  r.push(c), r.push("list");
  const a = await j(e, t, n, r);
  let s = null, i = 0;
  s = me(a[0] ?? ""), i = 1;
  const m = B(a[i] ?? "").trim().match(/there\s+are\s+(\d+)\s+of\s+a\s+max\s+of\s+(\d+)/i);
  return {
    tps: s,
    playerNames: fe(a[i] ?? ""),
    online: m ? parseInt(m[1]) : void 0,
    max: m ? parseInt(m[2]) : void 0
  };
}
async function O(e, t, n) {
  const o = { message: n, message_type: "group", group_id: t };
  await e.actions.call("send_msg", o, e.adapterName, e.pluginManager.config);
}
async function ge(e, t, n) {
  const o = {
    message: [{ type: "image", data: { file: n } }],
    message_type: "group",
    group_id: t
  };
  await e.actions.call("send_msg", o, e.adapterName, e.pluginManager.config);
}
async function C(e, t, n) {
  const o = { message: n, message_type: "private", user_id: t };
  await e.actions.call("send_msg", o, e.adapterName, e.pluginManager.config);
}
export {
  Se as plugin_cleanup,
  Pe as plugin_config_ui,
  Oe as plugin_get_config,
  Me as plugin_init,
  Re as plugin_on_config_change,
  Ne as plugin_onmessage,
  ve as plugin_set_config
};
