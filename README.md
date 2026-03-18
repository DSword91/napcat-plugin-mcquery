# napcat-plugin-mcquery

NapCat 原生插件，用来查询 Minecraft **Java 版**服务器状态。

发送指定文本（默认"查询服务器"）到群聊，机器人会返回服务器在线状态、版本、在线人数、玩家列表和延迟。

> 只支持 **Java 版** 服务器查询。基岩版不支持。

## 效果

```
🟢 MC 服务器状态
━━━━━━━━━━━━━━
📍 地址: mc.example.com
📋 MOTD: Welcome to the server!
🎮 版本: Paper 1.20.4
👥 在线: 3/20
📡 延迟: 42ms
🎯 玩家: Steve、Alex、Notch
```

## 工作原理

直接通过 TCP 实现 Minecraft Server List Ping（SLP）协议，连接目标服务器获取状态信息，同时测量真实网络往返延迟。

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

| 配置项 | 默认值 | 说明 |
|--------|--------|------|
| MC 服务器地址 | `mc.myluck.top` | Minecraft 服务器域名或 IP |
| MC 服务器端口 | `25565` | 服务器端口 |
| 允许查询的群号 | `664315356` | 多个群号用逗号分隔 |
| 触发命令 | `查询服务器` | 发送这段文字触发查询 |
| 备用服务器地址 | `k1.dimc.cloud:25001` | 主地址连不上时用这个 |

## 关于延迟

延迟数值是从运行 NapCat 的机器到 MC 服务器的真实 TCP 往返延迟。

如果 NapCat 部署在海外（比如 HuggingFace Space），查到的延迟就是从海外到 MC 服务器的延迟，不代表国内玩家的实际延迟。

## 兼容性

- NapCat ≥ 4.14.0
- 仅支持 Java 版 MC 服务器

## License

MIT
