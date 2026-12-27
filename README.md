# napcat-plugin-mcquery

NapCat 原生插件，用来查询 Minecraft **Java 版**服务器状态。

发送指定文本（默认 "查询服务器"）到群聊，机器人会返回服务器在线状态、版本、在线人数、延迟、TPS 以及在线玩家列表（支持动态多服务器汇总展示）。

> 仅支持 **Java 版** 服务器查询，不支持基岩版 (Bedrock)。

---

## 📌 核心特性

- **多服务器支持**：支持配置单台或多台服务器，查询时会自动汇总并根据服务器数量动态生成自适应排版的高清状态卡片。
- **双重查询保障**：
  - **SLP (Server List Ping)**：优先通过 TCP 实现 Minecraft 协议握手，测量真实的 TCP 往返延迟，并支持 DNS SRV 记录解析（`_minecraft._tcp.xxx`）。
  - **uapis.cn API 兜底**：若宿主网络由于防火墙或穿透限制无法直连 SLP，自动降级使用 `uapis.cn` API 兜底查询。
- **RCON 扩展**：支持为服务器单独开启 RCON，查询精确实时 TPS（如 `neoforge tps` / `spark tps`）及完整的在线玩家列表。
- **极简 WebUI 配置**：格式化 JSON 数组配置框，大文本域排版，易于查看和编辑。
- **管理员远程命令**：支持管理员通过群消息远程向 MC 服务器发送 RCON 命令。

---

## 📸 状态展示

### 状态回复效果（卡片/文本双模）：

```text
🟢 MC 服务器状态
━━━━━━━━━━━━━━
📍 主服 (Survival) | 👥 12/50人 | 📡 42ms | 📊 TPS: 20.0
📍 副服 (Creative) | 👥 3/20人 | 📡 15ms
```

---

## 🚀 安装

### 方法一：下载发行包（推荐）

1. 去 [Releases](https://github.com/DSword91/napcat-plugin-mcquery/releases) 页面下载最新的 `napcat-plugin-mcquery.zip`。
2. 解压到 NapCat 的 `plugins` 目录下（保持文件夹名为 `napcat-plugin-mcquery`）。
3. 在 NapCat WebUI 的插件管理页面启用该插件。

目录结构：
```text
napcat/
└── plugins/
    └── napcat-plugin-mcquery/
        ├── index.mjs
        └── package.json
```

### 方法二：从源码构建

```bash
git clone https://github.com/DSword91/napcat-plugin-mcquery.git
cd napcat-plugin-mcquery
npm install
npm run build
```

构建完成后，将生成的 `dist/` 目录内容（`index.mjs` 与 `package.json`）复制到 NapCat 插件目录 `plugins/napcat-plugin-mcquery/` 下即可。

---

## ⚙️ 配置说明

在 NapCat WebUI 的插件配置页面中进行设置：

| 配置项 | 默认值 | 说明 |
| :--- | :--- | :--- |
| **服务器列表配置** | （示例 JSON） | 配置要查询的服务器列表，支持 JSON 数组格式（支持 1 台或多台） |
| **允许使用的群号** | （空） | 多个群号用逗号（中英文均可）或空格分隔。**留空则允许所有群查询** |
| **超级管理员 QQ 号** | （空） | 填写后仅该 QQ 号可通过私聊管理配置及在群内执行远程 RCON 命令；留空则禁用 |
| **查询触发命令** | `查询服务器` | 发送这段文字触发服务器状态查询 |
| **回复模式** | `image` | `image` 发送渲染图片卡片；`text` 仅发送纯文本状态 |
| **uapis.cn API Key** | （空） | 可选。当 SLP 直连失败时用于调用 `uapis.cn` API 兜底查询 |

### 📄 服务器 JSON 配置说明

在 `servers` 属性中填入 JSON 数组：

```json
[
  {
    "name": "主服",
    "host": "mc.example.com",
    "port": 25565,
    "rconEnabled": true,
    "rconPort": 25575,
    "rconPassword": "your_rcon_password",
    "tpsCommand": "neoforge tps"
  },
  {
    "name": "副服",
    "host": "mc2.example.com",
    "port": 25565
  }
]
```

#### JSON 字段说明：
- `name` *(string, 必填)*: 服务器显示名称。
- `host` *(string, 必填)*: 服务器 IP 或域名（RCON 直接复用此地址并支持 DNS SRV 动态解析，已移除 `rconHost`）。
- `port` *(number, 可选)*: 服务器端口，默认 `25565`。
- `rconEnabled` *(boolean, 可选)*: 是否开启该服务器的 RCON 查询，默认 `false`。
- `rconPort` *(number, 可选)*: RCON 端口号，默认 `25575`。
- `rconPassword` *(string, 可选)*: RCON 密码。
- `tpsCommand` *(string, 可选)*: 用于查询 TPS 的 RCON 命令（常见：`neoforge tps` / `spark tps` / `forge tps`）。

---

## 💬 私聊服务器管理指令（仅超级管理员）

在配置面板填写 `ownerId`（超级管理员 QQ 号）后，仅该 QQ 号可通过**私聊**管理服务器配置（群聊内禁止修改配置）：

- `MC帮助` / `MC服务器 帮助`：查看完整帮助与示例
- `MC列表` / `MC服务器 列表`：查看所有已配置服务器
- `MC服务器 详情 <序号/名称>`：查看某台服务器详细参数
- `MC服务器 添加 <名称> <Host> [Port]`：添加服务器
- `MC服务器 删除 <序号/名称>`：删除服务器
- `MC服务器 修改 <序号/名称> <项> <值>`：动态修改参数，支持以下别名：
  - `名称` / `name`
  - `地址` / `host` / `ip`
  - `端口` / `port`
  - `rcon` / `rcon开关`（`开启`/`开`/`on`/`true`/`1`）
  - `rcon端口` / `rconport`
  - `rcon密码` / `rconpwd` / `rconpassword` / `rconpass`
  - `tps指令` / `tpscmd` / `tps`

---

## 📟 超级管理员群聊远程 RCON 命令

仅配置项 `ownerId` 对应的超级管理员可在群内发送 `服务器 <MC命令>`，当前固定向 `servers[0]`（第一台服务器）发送 RCON 命令。

* **使用前提**：第一台服务器已开启 RCON 且配置了正确的 `rconPassword`。
* **使用示例**：
  * `服务器 list`
  * `服务器 spark tps`
  * `服务器 kill @e[type=item]`

---

## 📄 License

[MIT](LICENSE)
