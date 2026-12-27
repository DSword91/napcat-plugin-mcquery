import z from "net";
import H from "dns";
import V from "https";
import { existsSync as R, readFileSync as X, mkdirSync as Y, writeFileSync as Z } from "fs";
import { resolve as L, dirname as x } from "path";
const M = {
  servers: [
    {
      name: "示例服",
      host: "mc.example.com",
      port: 25565,
      rconEnabled: !1,
      tpsCommand: "neoforge tps"
    }
  ],
  allowedGroupIds: "",
  ownerId: "",
  command: "查询服务器",
  replyMode: "image",
  uapisApiKey: ""
};
let l = { ...M }, p = null;
function U() {
  const e = [];
  return p != null && p.configPath && e.push(p.configPath), R("/mnt/workspace") && (e.push("/mnt/workspace/napcat-plugin-mcquery.json"), e.push("/mnt/workspace/napcat-config/napcat-plugin-mcquery.json")), R("/data") && e.push("/data/napcat-plugin-mcquery.json"), R("/app/napcat/config") && (e.push("/app/napcat/config/napcat-plugin-mcquery.json"), e.push("/app/napcat/config/plugins/napcat-plugin-mcquery/config.json")), e.push(L(process.cwd(), "napcat-plugin-mcquery.json")), e.push(L(process.cwd(), "data/napcat-plugin-mcquery.json")), e.push(L(process.cwd(), "config/napcat-plugin-mcquery.json")), [...new Set(e)];
}
function ee(e) {
  return Array.isArray(e) ? e.filter((n) => n && typeof n == "object").map((n) => ({
    name: String(n.name ?? "未命名服务器").trim() || "未命名服务器",
    host: String(n.host ?? "").trim(),
    ...n.port !== void 0 ? { port: Number(n.port) || 25565 } : {},
    ...n.rconEnabled !== void 0 ? { rconEnabled: !!n.rconEnabled } : {},
    ...n.rconPort !== void 0 ? { rconPort: Number(n.rconPort) || 25575 } : {},
    ...n.rconPassword !== void 0 ? { rconPassword: String(n.rconPassword ?? "") } : {},
    ...n.tpsCommand !== void 0 ? { tpsCommand: String(n.tpsCommand ?? "").trim() } : {}
  })).filter((n) => n.host) : [];
}
function W(e) {
  if (typeof e == "string")
    try {
      e = JSON.parse(e);
    } catch {
      return null;
    }
  return ee(e);
}
function j(e) {
  const n = W(e == null ? void 0 : e.servers);
  return {
    servers: n ? n.length ? n : [...M.servers] : [...l.servers],
    allowedGroupIds: String((e == null ? void 0 : e.allowedGroupIds) ?? M.allowedGroupIds),
    ownerId: String((e == null ? void 0 : e.ownerId) ?? M.ownerId).trim(),
    command: String((e == null ? void 0 : e.command) ?? M.command).trim() || M.command,
    replyMode: String((e == null ? void 0 : e.replyMode) ?? M.replyMode).trim() || "image",
    uapisApiKey: String((e == null ? void 0 : e.uapisApiKey) ?? M.uapisApiKey).trim()
  };
}
function k() {
  return {
    servers: JSON.stringify(l.servers, null, 2),
    allowedGroupIds: l.allowedGroupIds,
    ownerId: l.ownerId,
    command: l.command,
    replyMode: l.replyMode,
    uapisApiKey: l.uapisApiKey
  };
}
function O() {
  try {
    const e = U(), n = JSON.stringify(l, null, 2);
    for (const t of e)
      try {
        const r = x(t);
        R(r) || Y(r, { recursive: !0 }), Z(t, n, "utf-8");
      } catch {
      }
  } catch {
  }
}
const $e = async (e) => {
  p = e;
  const n = U();
  let t = !1;
  for (const r of n)
    if (R(r))
      try {
        const i = JSON.parse(X(r, "utf-8"));
        l = j(i), e.logger.log(`[MC查询] 已从 ${r} 恢复配置，共 ${l.servers.length} 台服务器，回复模式: ${l.replyMode}`), t = !0;
        break;
      } catch (i) {
        e.logger.log(`[MC查询] 读取配置 ${r} 失败: ${i.message}`);
      }
  t || (e.logger.log(`[MC查询] 未找到已有持久化配置，使用默认配置（共 ${l.servers.length} 台服务器）`), O()), e.logger.log("[MC查询] 插件已初始化");
}, Ce = (e) => {
  e.logger.log("[MC查询] 插件已卸载"), p = null;
};
function ne(e, n) {
  return !e || !e.trim() ? !0 : e.split(/[,，\s]+/).map((r) => r.trim()).filter(Boolean).includes(n);
}
function J(e) {
  return `📊 MC 服务器状态
${e.map(
    (t) => t.status === "online" ? `🟢 ${t.name} | ${t.online}/${t.max}人 | ${t.latency}ms${t.tps !== "N/A" ? ` | TPS: ${t.tps}` : ""}` : `🔴 ${t.name} | 离线 (${t.error})`
  ).join(`

`)}`;
}
function q(e) {
  const n = parseInt(e, 10);
  if (!isNaN(n) && n >= 1 && n <= l.servers.length)
    return { item: l.servers[n - 1], index: n - 1 };
  const t = l.servers.findIndex((r) => r.name.toLowerCase() === e.toLowerCase());
  return t !== -1 ? { item: l.servers[t], index: t } : null;
}
const Me = async (e, n) => {
  if (n.post_type !== "message") return;
  const t = (n.raw_message ?? "").trim(), r = String(n.user_id), i = n.message_type;
  if (i === "group") {
    const s = String(n.group_id), o = !!l.ownerId && r === l.ownerId;
    if (t.startsWith("服务器 ") && o) {
      const c = t.substring(4).trim();
      if (!c) return;
      const m = l.servers[0];
      if (!m || !m.rconEnabled || !m.rconPassword) {
        await N(e, s, "⚠️ 未启用 RCON 或未配置 RCON 密码，无法执行命令");
        return;
      }
      e.logger.log(`[MC查询] 管理员 ${r} 执行命令: ${c}`);
      try {
        const u = m.host, f = m.rconPort ?? 25575, d = await Q(u, f, m.rconPassword, [c]), g = A(d[0] ?? "").trim() || "(无返回)";
        await N(e, s, `📟 执行结果:
${g}`);
      } catch (u) {
        await N(e, s, `🔴 执行失败: ${u.message}`);
      }
      return;
    }
    if (t !== l.command) return;
    if (!ne(l.allowedGroupIds, s)) {
      await N(e, s, "⚠️ 此命令仅限指定群使用");
      return;
    }
    e.logger.log(`[MC查询] 群 ${s} 用户 ${r} 查询服务器状态 (模式: ${l.replyMode})`);
    try {
      const c = await ce();
      if (l.replyMode === "text") {
        await N(e, s, J(c));
        return;
      }
      const u = await le("http://127.0.0.1:8000/api/mc/render", { servers: c });
      u ? await fe(e, s, `base64://${u}`) : await N(e, s, J(c));
    } catch (c) {
      e.logger.log(`[MC查询] 查询失败: ${c.message}`), await N(e, s, `🔴 查询失败: ${c.message}`);
    }
    return;
  }
  if (i === "private" && l.ownerId && r === l.ownerId) {
    if (t === "MC帮助" || t === "MC服务器 帮助") {
      await w(e, r, `🎮 MC 服务器私聊管理指南：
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
• RCON端口: MC服务器 修改 1 RCON端口 25575
• RCON密码: MC服务器 修改 1 RCON密码 123456
• TPS指令: MC服务器 修改 1 TPS指令 spark tps`);
      return;
    }
    if (t === "MC列表" || t === "MC服务器 列表") {
      if (l.servers.length === 0) {
        await w(e, r, "📋 当前未配置任何 MC 服务器，发送 [MC服务器 添加] 添加");
        return;
      }
      const s = l.servers.map((o, a) => {
        const c = o.rconEnabled ? "🟢 RCON已开启" : "⚪ RCON关闭";
        return `[${a + 1}] ${o.name}: ${o.host}:${o.port ?? 25565} (${c})`;
      });
      await w(e, r, `📋 MC 服务器配置列表 (${l.servers.length}台)：

${s.join(`
`)}`);
      return;
    }
    if (t.startsWith("MC服务器 详情")) {
      const s = t.replace(/^MC服务器\s+详情\s*/, "").trim();
      if (!s) {
        await w(e, r, "⚠️ 请指定服务器序号或名称，例：MC服务器 详情 1");
        return;
      }
      const o = q(s);
      if (!o) {
        await w(e, r, `⚠️ 未找到服务器 "${s}"`);
        return;
      }
      const { item: a, index: c } = o, m = a.rconPassword ? a.rconPassword : "未配置", u = `🔎 [${c + 1}] ${a.name} 详细参数：
───────────────────
• 服务器名称：${a.name}
• 连接地址：${a.host}
• 连接端口：${a.port ?? 25565}
• RCON 开关：${a.rconEnabled ? "已开启" : "已关闭"}
• RCON 端口：${a.rconPort ?? 25575}
• RCON 密码：${m}
• TPS 命令：${a.tpsCommand || "neoforge tps"}`;
      await w(e, r, u);
      return;
    }
    if (t.startsWith("MC服务器 添加")) {
      const s = t.replace(/^MC服务器\s+添加\s*/, "").trim().split(/\s+/);
      if (s.length < 2) {
        await w(e, r, `⚠️ 用法格式错误！正确格式：
MC服务器 添加 <显示名称> <服务器Host> [Port]
例：MC服务器 添加 三服 mc3.example.com 25565`);
        return;
      }
      const o = s[0], a = s[1], c = s[2] && parseInt(s[2], 10) || 25565;
      if (l.servers.some((u) => u.name === o)) {
        await w(e, r, `⚠️ 已存在名为 "${o}" 的服务器！`);
        return;
      }
      const m = { name: o, host: a, port: c };
      l.servers.push(m), O(), await w(e, r, `✅ 已成功添加服务器 [${l.servers.length}] ${o} (${a}:${c})`);
      return;
    }
    if (t.startsWith("MC服务器 删除")) {
      const s = t.replace(/^MC服务器\s+删除\s*/, "").trim();
      if (!s) {
        await w(e, r, "⚠️ 请指定要删除的服务器序号或名称，例如：MC服务器 删除 2");
        return;
      }
      const o = q(s);
      if (!o) {
        await w(e, r, `⚠️ 未找到服务器 "${s}"`);
        return;
      }
      const a = l.servers.splice(o.index, 1)[0];
      O(), await w(e, r, `🗑️ 已成功删除服务器 [${o.index + 1}] ${a.name} (${a.host})`);
      return;
    }
    if (t.startsWith("MC服务器 修改")) {
      const s = t.replace(/^MC服务器\s+修改\s*/, "").trim(), o = s.indexOf(" ");
      if (o === -1) {
        await w(e, r, `⚠️ 用法格式错误！正确格式：
MC服务器 修改 <序号/名称> <参数项> <新值>
例：MC服务器 修改 1 端口 25566`);
        return;
      }
      const a = s.substring(0, o).trim(), c = s.substring(o + 1).trim(), m = c.indexOf(" ");
      if (m === -1) {
        await w(e, r, "⚠️ 请输入要修改的参数项与新值，例：MC服务器 修改 1 端口 25566");
        return;
      }
      const u = c.substring(0, m).trim().toLowerCase(), f = c.substring(m + 1).trim(), d = q(a);
      if (!d) {
        await w(e, r, `⚠️ 未找到服务器 "${a}"`);
        return;
      }
      const g = d.item;
      let h = "";
      switch (u) {
        case "名称":
        case "name":
          g.name = f, h = `名称 -> ${f}`;
          break;
        case "地址":
        case "host":
        case "ip":
          g.host = f, h = `地址 -> ${f}`;
          break;
        case "端口":
        case "port":
          g.port = parseInt(f, 10) || 25565, h = `端口 -> ${g.port}`;
          break;
        case "rcon":
        case "rcon开关":
          g.rconEnabled = ["开启", "开", "on", "true", "1"].includes(f.toLowerCase()), h = `RCON开关 -> ${g.rconEnabled ? "开启" : "关闭"}`;
          break;
        case "rcon端口":
        case "rconport":
          g.rconPort = parseInt(f, 10) || 25575, h = `RCON端口 -> ${g.rconPort}`;
          break;
        case "rcon密码":
        case "rconpwd":
        case "rconpassword":
        case "rconpass":
          g.rconPassword = f, h = `RCON密码 -> ${f}`;
          break;
        case "tps指令":
        case "tpscmd":
        case "tps":
          g.tpsCommand = f, h = `TPS指令 -> ${f}`;
          break;
        default:
          await w(e, r, `⚠️ 未知的参数项 "${u}"！可修改项：名称, 地址, 端口, RCON, RCON端口, RCON密码, TPS指令`);
          return;
      }
      O(), await w(e, r, `✏️ 已成功修改服务器 [${d.index + 1}] ${g.name}: ${h}`);
      return;
    }
  }
}, te = `
格式为 JSON 数组，支持配置 1 台或多台服务器。
字段说明：
  name         服务器显示名称（如：主服、生存服）
  host         服务器 IP 或域名（必填）
  port         服务器端口（默认 25565）
  rconEnabled  是否开启 RCON（true / false）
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
]`, Se = [
  {
    key: "servers",
    label: "服务器列表配置（JSON 数组）",
    type: "string",
    default: JSON.stringify(M.servers, null, 2),
    description: te
  },
  {
    key: "allowedGroupIds",
    label: "允许使用的群号",
    type: "string",
    default: "",
    description: "多个群号用逗号（中英文均可）或空格分隔。留空则默认允许所有群查询。"
  },
  {
    key: "ownerId",
    label: "超级管理员 QQ 号",
    type: "string",
    default: "",
    description: "填写后仅该 QQ 号可通过私聊管理服务器配置及在群内发送远程 RCON 命令；留空则禁用。"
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
    label: "uapis.cn API Key（可选）",
    type: "string",
    default: "",
    description: "当 SLP 直连失败时，使用此 Key 调用 uapis.cn 兜底查询。"
  }
], Pe = () => k(), Ie = (e, n) => {
  l = j(n), O();
}, Ne = (e, n, t, r) => {
  if (t === "servers") {
    const i = W(r);
    return i === null || (l.servers = i.length ? i : [...M.servers], O()), k();
  }
  return t in l && (l[t] = r, O()), k();
};
function re(e, n) {
  return new Promise((t, r) => {
    const i = l.uapisApiKey.trim(), s = n && n !== 25565 ? `${e}:${n}` : e, o = `https://uapis.cn/api/v1/game/minecraft/serverstatus?server=${encodeURIComponent(s)}`, a = {};
    i && (a.Authorization = `Bearer ${i}`);
    const c = V.get(o, {
      headers: a,
      timeout: 6e3
    }, (m) => {
      let u = "";
      m.on("data", (f) => {
        u += f.toString();
      }), m.on("end", () => {
        if (m.statusCode !== 200) {
          r(new Error(`uapis 返回 ${m.statusCode}`));
          return;
        }
        try {
          const f = JSON.parse(u);
          if (!f.online) {
            r(new Error("服务器离线"));
            return;
          }
          t(f);
        } catch {
          r(new Error("uapis 返回格式错误"));
        }
      });
    });
    c.on("error", r), c.on("timeout", () => {
      c.destroy(), r(new Error("uapis 请求超时"));
    });
  });
}
function E(e) {
  const n = [];
  do {
    let t = e & 127;
    e >>>= 7, e !== 0 && (t |= 128), n.push(t);
  } while (e !== 0);
  return Buffer.from(n);
}
function G(e, ...n) {
  const t = Buffer.concat([E(e), ...n]);
  return Buffer.concat([E(t.length), t]);
}
function F(e, n) {
  let t = 0, r = 0, i = n, s;
  do {
    if (i >= e.length) return [-1, -1];
    s = e[i++], t |= (s & 127) << r, r += 7;
  } while ((s & 128) !== 0);
  return [t, i - n];
}
const K = /* @__PURE__ */ new Map(), se = 3e5;
function oe(e) {
  const n = K.get(e);
  return n && Date.now() - n.ts < se ? Promise.resolve({ host: n.host, port: n.port }) : new Promise((t) => {
    const r = setTimeout(() => t(null), 3e3);
    H.resolveSrv(`_minecraft._tcp.${e}`, (i, s) => {
      if (clearTimeout(r), i || !(s != null && s.length)) {
        t(null);
        return;
      }
      const o = { host: s[0].name, port: s[0].port };
      K.set(e, { ...o, ts: Date.now() }), t(o);
    });
  });
}
function ae(e, n, t = 4e3) {
  return new Promise((r, i) => {
    const s = new z.Socket();
    let o = Buffer.alloc(0), a = null, c = 0;
    const m = setTimeout(() => {
      s.destroy(), i(new Error("连接超时"));
    }, t);
    s.connect(n, e, () => {
      const u = Buffer.from(e, "utf8"), f = Buffer.concat([E(u.length), u]), d = Buffer.alloc(2);
      d.writeUInt16BE(n);
      const g = G(0, E(-1), f, d, E(1));
      s.write(Buffer.concat([g, G(0)]));
    }), s.on("data", (u) => {
      if (o = Buffer.concat([o, u]), a)
        clearTimeout(m), s.destroy(), r({
          online: !0,
          latency: Date.now() - c,
          players: a.players,
          version: a.version,
          favicon: a.favicon
        });
      else {
        const f = ie(o);
        if (!f) return;
        a = f.json, o = o.subarray(f.consumed), c = Date.now();
        const d = Buffer.alloc(8);
        d.writeBigInt64BE(BigInt(c)), s.write(G(1, d));
      }
    }), s.on("error", (u) => {
      clearTimeout(m), s.destroy(), i(u);
    }), s.on("close", () => {
      clearTimeout(m), a ? r({
        online: !0,
        latency: Date.now() - c,
        players: a.players,
        version: a.version,
        favicon: a.favicon
      }) : i(new Error("连接关闭"));
    });
  });
}
function ie(e) {
  let n = 0;
  const [t, r] = F(e, n);
  if (t < 0 || r < 0 || (n += r, e.length < n + t)) return null;
  const [i, s] = F(e, n);
  if (i !== 0) return null;
  n += s;
  const [o, a] = F(e, n);
  return o < 0 || (n += a, e.length < n + o) ? null : { json: JSON.parse(e.subarray(n, n + o).toString("utf8")), consumed: n + o };
}
async function ce() {
  return (await Promise.allSettled(
    l.servers.map(async (n) => {
      var t, r, i, s, o, a, c, m, u, f, d, g, h, T;
      try {
        let $ = n.host, S = n.port ?? 25565;
        const P = await oe($);
        P && ($ = P.host, S = P.port), (t = p == null ? void 0 : p.logger) == null || t.log(`[MC查询] ${n.name} 开始查询: ${n.host}:${n.port ?? 25565}${P ? ` -> ${$}:${S}` : ""}`);
        const b = !!n.rconEnabled, v = n.rconPassword || "", I = n.rconPort ?? 25575, B = n.tpsCommand || "neoforge tps";
        let C = null;
        try {
          C = await ae($, S, 4e3);
        } catch (y) {
          (r = p == null ? void 0 : p.logger) == null || r.log(`[MC查询] ${n.name} SLP 失败: ${y.message}`);
        }
        if (C) {
          let y = null;
          if (b && v)
            try {
              y = await me($, I, v, B), (s = p == null ? void 0 : p.logger) == null || s.log(`[MC查询] ${n.name} RCON: TPS=${y.tps ?? "N/A"}, 玩家=${((i = y.playerNames) == null ? void 0 : i.length) ?? "N/A"}`);
            } catch (_) {
              (o = p == null ? void 0 : p.logger) == null || o.log(`[MC查询] ${n.name} RCON 失败: ${_.message}`);
            }
          return {
            name: n.name,
            host: n.host,
            status: "online",
            online: ((a = C.players) == null ? void 0 : a.online) ?? 0,
            max: ((c = C.players) == null ? void 0 : c.max) ?? 0,
            latency: C.latency,
            tps: (b ? y == null ? void 0 : y.tps : null) || "N/A",
            version: ((m = C.version) == null ? void 0 : m.name) || "未知",
            players: (b ? y == null ? void 0 : y.playerNames : null) || ((f = (u = C.players) == null ? void 0 : u.sample) == null ? void 0 : f.map((_) => _.name)) || [],
            favicon: C.favicon || null
          };
        }
        (d = p == null ? void 0 : p.logger) == null || d.log(`[MC查询] ${n.name} SLP 不可达，尝试 uapis API...`);
        try {
          const y = await re(n.host, n.port ?? 25565);
          if (y)
            return (g = p == null ? void 0 : p.logger) == null || g.log(`[MC查询] ${n.name} uapis 成功: ${y.players}/${y.max_players}`), {
              name: n.name,
              host: n.host,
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
          (T = p == null ? void 0 : p.logger) == null || T.log(`[MC查询] ${n.name} uapis 失败: ${y.message}`);
        }
        throw new Error("SLP 和 API 均无法连接");
      } catch ($) {
        return { name: n.name, host: n.host, status: "offline", error: $.message, favicon: null };
      }
    })
  )).map(
    (n) => n.status === "fulfilled" ? n.value : { status: "error", error: String(n.reason) }
  );
}
async function le(e, n) {
  var t, r, i;
  try {
    (t = p == null ? void 0 : p.logger) == null || t.log(`[MC查询] 请求渲染: ${e}`);
    const s = await fetch(e, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(n)
    });
    if (!s.ok)
      return (r = p == null ? void 0 : p.logger) == null || r.log(`[MC查询] 渲染接口返回 ${s.status}`), null;
    const o = await s.json();
    return o.success && o.base64 ? o.base64 : null;
  } catch (s) {
    return (i = p == null ? void 0 : p.logger) == null || i.log(`[MC查询] 渲染请求失败: ${s.message}`), null;
  }
}
function D(e, n, t, r) {
  const i = Buffer.from(r, "utf8"), s = 8 + i.length + 1 + 1, o = Buffer.alloc(4 + s);
  o.writeInt32LE(s, 0), o.writeInt32LE(n, 4), o.writeInt32LE(t, 8), i.copy(o, 12), o[12 + i.length] = 0, o[12 + i.length + 1] = 0, e.write(o);
}
function Q(e, n, t, r, i = 8e3) {
  return new Promise((s, o) => {
    const a = new z.Socket(), c = [];
    let m = 0, u = 0, f = !1, d = Buffer.alloc(0), g = "", h = null;
    const T = 100, $ = setTimeout(() => {
      a.destroy(), o(new Error("RCON 超时"));
    }, i), S = () => {
      clearTimeout($), h && clearTimeout(h), a.destroy();
    }, P = () => {
      m < r.length ? (u++, D(a, u, 2, r[m])) : (S(), s(c));
    }, b = () => {
      h = null, c.push(g), g = "", m++, P();
    };
    a.connect(n, e, () => {
      u++, D(a, u, 3, t);
    }), a.on("data", (v) => {
      for (d = Buffer.concat([d, v]); d.length >= 14 && !(d.length < 4); ) {
        const I = d.readInt32LE(0);
        if (I < 10 || I > 8192) {
          S(), o(new Error("RCON 协议错误"));
          return;
        }
        if (d.length < 4 + I) break;
        const B = d.readInt32LE(4), C = d.readInt32LE(8), y = d.subarray(12, 4 + I - 2).toString("utf8");
        if (d = d.subarray(4 + I), f)
          g = g ? `${g}
${y}` : y, h && clearTimeout(h), h = setTimeout(b, T);
        else {
          if (C === 0) continue;
          if (B === -1) {
            S(), o(new Error("RCON 认证失败：密码错误"));
            return;
          }
          f = !0, r.length > 0 ? P() : (S(), s([]));
        }
      }
    }), a.on("error", (v) => {
      S(), o(v);
    }), a.on("close", () => {
      clearTimeout($), h && clearTimeout(h), g && (c.push(g), m++), !f && c.length === 0 && o(new Error("RCON 连接关闭"));
    });
  });
}
function A(e) {
  return e.replace(/§[0-9a-fk-or]/gi, "");
}
function ue(e) {
  const n = A(e).trim();
  if (!n) return null;
  const t = n.match(/Overall\s*:\s*Mean tick time:\s*([\d.]+)\s*ms\.\s*Mean TPS:\s*([\d.]+)/);
  if (t) return `${parseFloat(t[2])} TPS (${parseFloat(t[1])}ms)`;
  for (const r of n.split(`
`)) {
    const i = r.match(/^Overall:\s*([\d.]+)\s*TPS\s*\(([\d.]+)\s*ms\/tick\)/);
    if (i) return `${parseFloat(i[1])} TPS (${parseFloat(i[2])}ms)`;
  }
  return n.split(`
`)[0] || null;
}
function pe(e) {
  const t = A(e).trim().match(/players online:\s*(.*)$/i);
  return !t || !t[1].trim() ? [] : t[1].split(",").map((r) => r.trim()).filter(Boolean);
}
async function me(e, n, t, r) {
  const i = r, s = [];
  s.push(i), s.push("list");
  const o = await Q(e, n, t, s);
  let a = null, c = 0;
  a = ue(o[0] ?? ""), c = 1;
  const u = A(o[c] ?? "").trim().match(/there\s+are\s+(\d+)\s+of\s+a\s+max\s+of\s+(\d+)/i);
  return {
    tps: a,
    playerNames: pe(o[c] ?? ""),
    online: u ? parseInt(u[1]) : void 0,
    max: u ? parseInt(u[2]) : void 0
  };
}
async function N(e, n, t) {
  const r = { message: t, message_type: "group", group_id: n };
  await e.actions.call("send_msg", r, e.adapterName, e.pluginManager.config);
}
async function fe(e, n, t) {
  const r = {
    message: [{ type: "image", data: { file: t } }],
    message_type: "group",
    group_id: n
  };
  await e.actions.call("send_msg", r, e.adapterName, e.pluginManager.config);
}
async function w(e, n, t) {
  const r = { message: t, message_type: "private", user_id: n };
  await e.actions.call("send_msg", r, e.adapterName, e.pluginManager.config);
}
export {
  Ce as plugin_cleanup,
  Se as plugin_config_ui,
  Pe as plugin_get_config,
  $e as plugin_init,
  Ne as plugin_on_config_change,
  Me as plugin_onmessage,
  Ie as plugin_set_config
};
