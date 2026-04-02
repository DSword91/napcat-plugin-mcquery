# napcat-plugin-mcquery

NapCat 原生插件，用来查询 Minecraft **Java 版**服务器状态。

发送指定文本（默认"查询服务器"）到群聊，机器人会返回服务器在线状态、版本、在线人数、玩家列表和延迟。

可选开启 RCON 支持，获取 TPS、地面掉落物数量，超过阈值自动清理，以及管理员远程执行 MC 命令。

> 只支持 **Java 版** 服务器查询。基岩版不支持。

## 效果

```
🟢 MC 服务器状态
━━━━━━━━━━━━━━
📍 地址: mc.example.com
📋 MOTD: Welcome to the server!
🎮 版本: NeoForge 1.21.1
👥 在线: 3/20
📡 延迟: 42ms
📊 TPS: 20.0(5s) 20.0(1m) 19.8(5m)
📦 地面掉落物: 156个
🎯 玩家: Steve、Alex、Notch
```

## 工作原理

- **SLP（Server List Ping）**：通过 TCP 实现 Minecraft SLP 协议，连接目标服务器获取状态信息，同时测量真实网络往返延迟
- **RCON（可选）**：通过 RCON 协议执行服务器命令，获取 TPS（需 [Spark](https://spark.lucko.me/) mod）、实体统计（需 NeoForge）、玩家列表等

支持 DNS SRV 记录解析（`_minecraft._tcp.xxx`），域名会自动解析到实际地址。

## 安装

### 方法一：下载发行包（推荐）

1. 去 [Releases](https://github.com/DSword91/napcat-plugin-mcquery/releases) 页面下载最新的 `napcat-plugin-mcquery.zip`
2. 解压到 NapCat 的 `plugins` 目录下（保持文件夹名为 `napcat-plugin-mcquery`）
3. 在 NapCat WebUI 的插件管理页面启用该插件

目录结构应该长这样：

```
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

构建后 `dist/` 目录下生成 `index.mjs` 和 `package.json`，把整个 `dist/` 目录的内容复制到 NapCat 的 `plugins/napcat-plugin-mcquery/` 下即可。

## 配置

在 NapCat WebUI 的插件配置面板可以修改这些选项：

### 基础配置

| 配置项 | 默认值 | 说明 |
|--------|--------|------|
| MC 服务器地址 | （空） | Minecraft 服务器域名或 IP |
| MC 服务器端口 | `25565` | 服务器端口 |
| 允许查询的群号 | （空） | 多个群号用逗号分隔 |
| 触发命令 | `查询服务器` | 发送这段文字触发查询 |
| 备用服务器地址 | （空） | 主地址连不上时用这个（格式 `host:port`） |

### RCON 配置（可选）

| 配置项 | 默认值 | 说明 |
|--------|--------|------|
| 启用 RCON | `false` | 需服务器 `server.properties` 中设置 `enable-rcon=true` |
| RCON 地址 | （空） | 留空则使用游戏服务器地址 |
| RCON 端口 | `25575` | RCON 端口号 |
| RCON 密码 | （空） | RCON 认证密码 |
| 掉落物自动清理阈值 | `1000` | 地面掉落物超过此数量自动执行 `kill @e[type=item]`，设为 0 禁用 |
| 管理员 QQ 号 | （空） | 允许通过"服务器 \<命令\>"远程执行 MC 命令的管理员 QQ 号 |

### 管理员远程命令

配置了管理员 QQ 号后，该用户可在群内发送 `服务器 <MC命令>` 来远程执行服务器命令（需启用 RCON）。

例如：`服务器 list`、`服务器 kill @e[type=item]`、`服务器 spark tps`

## 关于延迟

延迟数值是从运行 NapCat 的机器到 MC 服务器的真实 TCP 往返延迟。

如果 NapCat 部署在海外（比如 HuggingFace Space），查到的延迟就是从海外到 MC 服务器的延迟，不代表国内玩家的实际延迟。

## 兼容性

- NapCat ≥ 4.14.0
- 仅支持 Java 版 MC 服务器

## License

MIT
