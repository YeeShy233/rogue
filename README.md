# rogue

一个用 Node.js + 原生 Canvas 做的多人生存肉鸽小游戏：服务器算一切，浏览器只负责画和按键。

- 几个人进同一个房间，房主选图和难度
- 18 把武器、18 个技能、31 张被动卡、12 条进化
- 三种模式：主线、狂潮（不封顶）、一命

## 需要什么

- Node.js 18 或以上
- 一个现代浏览器

## 跑起来

```bash
git clone <仓库地址> rogue
cd rogue
npm install
npm start
```

然后在浏览器打开 <http://localhost:8731>。

`npm start` 就是 `node server.mjs`，只装一个依赖 `ws`。

端口被占用就换一个：

```bash
# Windows PowerShell
$env:PORT=8740; npm start
# macOS / Linux
PORT=8740 npm start
```

账号数据默认放 `data\accounts.json`，目录不存在会自己建。想换位置用 `DATA_DIR`：

```bash
$env:DATA_DIR="D:\rogue-data"; npm start
```

## 联机

- **局域网**：服务端监听所有网卡，把 `http://<你的局域网IP>:8731` 发给别人就能进
- **外网**：用一条隧道（cpolar 之类）把 8731 暴露出去，或者自己做端口映射；地址每次重分配，别写死

## 目录

本体就这些：

| 路径 | 作用 |
| --- | --- |
| `server.mjs` | 服务器：房间、规则、怪物、弹道、选卡、快照 |
| `public/index.html` | 页面骨架 |
| `public/game.js` | 客户端：渲染、输入、面板 |
| `public/style.css` | 样式 |
| `package.json` | 依赖与启动脚本 |

外围（跑游戏不需要）：

- `tools/`：测试脚本（离线 vm 与 8799 真机）、备份、运维脚本
- `launcher/`：桌面启动快捷方式
- `HANDOFF.md`：交接说明与版本历史
- `WORKBUDDY-*.md`：任务单、提示词、复用地图

## 测试

离线单测直接用 Node 跑：

```bash
node tools/_t12_pool.mjs
node tools/_t13_hordemap.mjs
```

真机测试会自己起一份 8799 副本，跑完要记得关掉，别把测试账号写进线上 `data/`。

## 注意

- `data/` 里是真实账号，不要提交进仓库
- 没有 npm 之外的构建步骤，改完刷新就能看到
