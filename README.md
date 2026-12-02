# rogue

基于 Node.js 与原生 Canvas 实现的多人生存肉鸽游戏。服务端承担全部游戏逻辑，浏览器端仅负责渲染与输入。

## 特性

- 多人大厅：房主选择地图与难度，其余玩家加入同一房间
- 内容规模：18 把武器、18 个技能、31 张被动卡、12 条进化路线
- 三种模式：主线、狂潮（无上限）、一命

## 环境要求

- Node.js 18 及以上
- 支持现代浏览器的设备

## 运行

```bash
git clone <repository-url> rogue
cd rogue
npm install
npm start
```

启动后访问 <http://localhost:8731>。

`npm start` 等价于 `node server.mjs`，唯一运行时依赖为 `ws`。

### 配置项

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `8731` | HTTP 与 WebSocket 监听端口 |
| `DATA_DIR` | `./data` | 账号数据目录，不存在时自动创建 |

示例（PowerShell）：

```powershell
$env:PORT=8740; npm start
$env:DATA_DIR="D:\rogue-data"; npm start
```

## 联机

- 局域网：服务端监听全部网卡，其他设备访问 `http://<主机局域网地址>:8731`
- 公网：通过隧道（如 cpolar）或端口转发暴露 8731；隧道地址每次启动可能变化，不应硬编码

## 目录结构

| 路径 | 说明 |
| --- | --- |
| `server.mjs` | 服务端：房间、规则、怪物、弹道、选卡、快照 |
| `public/index.html` | 页面结构 |
| `public/game.js` | 客户端：渲染、输入、面板 |
| `public/style.css` | 样式 |
| `package.json` | 依赖与启动脚本 |
| `tools/` | 测试脚本、备份与运维工具（运行游戏非必需） |
| `launcher/` | 桌面启动器 |
| `HANDOFF.md` | 交接文档与版本记录 |
| `WORKBUDDY-*.md` | 任务单、提示词与开发说明 |

## 测试

离线单测直接以 Node 运行：

```bash
node tools/_t12_pool.mjs
node tools/_t13_hordemap.mjs
```

真机测试会自动启动 8799 端口副本，测试结束后须手动关闭，避免测试数据写入生产 `data/` 目录。

## 说明

- `data/` 存放账号数据，不应纳入版本控制
- 无构建步骤，修改后刷新页面即可生效
