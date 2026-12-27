# Release v2.1.0 - MCQuery 查询插件重构升级

## 🚀 升级亮点

- **⚡ 多服务器动态适应**：支持配置单台或多台 MC 服务器，状态卡片生成时根据服务器数量动态伸缩渲染。
- **🎛️ 回复模式可选 (image / text)**：支持自由切换发送高清卡片图（`image`）或极速纯文本（`text`）。
- **🛡️ 稳定双重查询**：SLP TCP 协议直连 + `uapis.cn` API 自动兜底降级保障。
- **🎨 极简 WebUI 界面**：大号 JSON 文本域支持标准缩进排版，彻底移除无用配置项，开放 `uapisApiKey` 面板自定义。
- **💬 纯净卡片展示**：彻底移除废弃在线排行和冗余 MOTD 提取，卡片排版紧凑美观。
- **🔑 灵活群号权限**：支持中英文逗号与空格分隔，留空默认允许全局查询。

## 📦 附件说明

直接下载 `napcat-plugin-mcquery.zip` 并解压放置于 NapCat 的 `plugins/` 目录即可。
解压目录结构：
```text
napcat/
└── plugins/
    └── napcat-plugin-mcquery/
        ├── index.mjs
        └── package.json
```
