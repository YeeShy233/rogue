# 给 workbuddy 的任务单：漫威肉鸽 · 长跑化 / 手机端 / 体验层

> 叶哥哥睡觉了，这份是**无人值守**的任务单，从任务一开始往下自己跑，不用等人回话。叶鲸鲸（另一个智能体）只管游戏战斗逻辑和 bug，workbuddy 管**部署、接入方式、以及不碰战斗逻辑的体验层**。两边别抢同一块。

## 0. 无人值守规矩（先读这段）

- **不许弹窗、不许发声、不许提权**。半夜没人点 UAC，凡是需要点"是"的操作，直接跳过，记到报告里写清"需要叶哥哥回来手动批准"
- 每个任务做完，**立刻**把结论 append 进 `game\rogue\tools\WORKBUDDY-报告.md`（做了什么、改了哪些文件、验证结果、有没有跳过），不要攒到最后
- 每个任务做完都自己验一遍（curl/node 探针/`node --check`），验不过就**回滚这一项**再记一笔，别带着坏改动继续往下做
- 顺序往下做，前一项失败不影响后一项；都不许动"不要碰的"那节列的东西
- 有多个做法拿不准时，选**改动最小、可回滚**的那个，理由写进报告
- 全部跑完后，报告末尾给一节「需要叶哥哥决定」，列出你没敢做/做不了的

## 1. 背景（现状，2026-11-16 14:00 实测）

- 项目：`D:\DeepSeek Harness\WORKPLACE\1\game\rogue`
  - 服务端 `server.mjs`，客户端 `public/`（`index.html` / `game.js` / `style.css` / `audio.js`）
  - 依赖只有 `ws`（`node_modules` 已装），Node：`C:\Users\ysTsl\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe`
  - 端口 `8731`（环境变量 `PORT` 可覆盖），20Hz 全量快照，客户端 60fps 渲染 + 插值
  - 最近改动 v0.5.4：结算防重复触发、每关固定出怪额度、最后一怪后 2 秒结算、左侧属性面板。**不要回退**
- 现在跑法：`node server.mjs` + `cpolar` 都挂在 DSH 会话后台任务里，关 GUI 或关电脑就停
- 隧道：cpolar 3.3.12，程序 `tools\cpolar\app\cpolar.exe`，authtoken 已配在 `tools\cpolar\home\.cpolar\cpolar.yml`
  ```powershell
  $env:USERPROFILE='D:\DeepSeek Harness\WORKPLACE\1\game\rogue\tools\cpolar\home'
  & 'D:\DeepSeek Harness\WORKPLACE\1\game\rogue\tools\cpolar\app\cpolar.exe' http 8731 -log=stdout
  ```
  日志出现 `Tunnel established at https://xxxx.r6.cpolar.cn` 即成功；免费版域名随机，重启就换
- 已弃用：`tools\cloudflared.exe`、`tools\start-tunnel.cmd`（走洛杉矶，500ms+，别再用）
- 本机机器要一直开着才有人能玩，这个前提不变

## 2. 任务一：手动一键启停 + 会话内自愈（最高优先级）

> **铁规矩（2026-11-16 叶哥哥明确）：不要开机自启，不要注册计划任务，不要装服务，不要让服务脱离 DSH 会话。现在这种"会话里手动起"的方式就是他想要的，保持原样。** 下面的东西只在这条框里做。

1. `tools\start-game.cmd`：手动一条命令起全套 —— 先起 `node server.mjs`（工作目录 `game\rogue`），就绪后再起 `cpolar http 8731`，最后把公网地址写 `tools\public-url.txt`（单行）
2. `tools\stop-game.cmd`：干净停掉这两个进程（按 PID 文件停，别 `taskkill /IM node.exe` 一把梭）
3. 会话内自愈：一个 `tools\watchdog.ps1`，只有人手动跑它时才守着这两个进程，崩了重拉、日志 `tools\logs\server-YYYYMMDD.log` / `tunnel-YYYYMMDD.log`（保留 7 天）。**它自己不注册任何自启**
4. 200 字内 `tools\README.md`：怎么起、怎么停、地址在哪看、坏了看哪个日志

**验收**：连着跑两次 `start-game.cmd` 不会起两份进程；`stop-game.cmd` 之后 8731 和 cpolar 都没了；`taskkill` 掉 node 后，跑着的 watchdog 30 秒内拉回来
**禁止**：`schtasks`、注册表 Run 项、`sc create`、`New-Service`、`start "..." /min cmd /c`（上次留孤儿进程）
**注意**：workbuddy 自己起的进程，脚本文本返回后可能被沙箱收走 —— 所以这里交付的是**脚本和验证方法**，实际长跑仍由叶哥哥在 DSH 会话里用后台任务跑，不用脚本自己去扛长跑

## 3. 任务二：手机能玩（触屏）

1. 触摸 + 窄屏检测，左下虚拟摇杆、右下暂停
2. 摇杆只发 `{t:'input',dx,dy}`，协议不动
3. `viewport-fit=cover`，横屏提示转屏，窄屏 HUD 缩字号、属性面板单列
4. 不要做双指缩放手势

**验收**：手机浏览器打开公网地址能进战场、摇杆能走、能选卡、能进下一关；桌面端不出现摇杆

## 4. 任务三：断线重连

1. `ws.onclose` 指数退避重连（1/2/4/8s 封顶），重连后自动用原昵称 `join`
2. 断线时显示"重连中…"遮罩，别让人以为卡死

**验收**：玩到一半断 WiFi 10 秒再连，自己回战场（等级清零可接受）

## 5. 任务四：延迟可见 + 轻量自适应

1. 客户端每秒 `{t:'ping',ts}`，服务端回 `{t:'pong',ts}`（**服务端只加这一个分支**）
2. HUD 角落显示 `ping xx ms`
3. ping > 200ms 时插值延迟自适应：`clamp(ping/1000 + 0.06, 0.08, 0.35)`

**验收**：本机 <5ms、公网隧道 30~120ms，手感不变差、本地不橡皮筋

## 6. 任务五：分享与地址便利

1. 页面右上角加「复制地址」按钮（`navigator.clipboard`，失败退化 `execCommand`）
2. 地址栏带 `?name=xxx` 时自动填昵称
3. 暂停菜单里显示当前公网地址，方便发给朋友
4. 可选（能做就做、做不了就跳过）：纯前端 canvas 画一个二维码，**不引第三方库、不请求外部 API**；太麻烦就只做复制按钮

**验收**：点一下能复制，粘贴出来是正确地址

## 7. 任务六：音效与音量

1. `audio.js` 加静音开关（按钮 + `M` 键），状态存 localStorage
2. 默认音量降到 0.5，别一进游戏炸耳
3. 夜间无人值守测音效时**把系统音量路径绕开**：只验证按钮存在、状态能切换，不要真的循环播放

**验收**：点击静音后无 BGM/SFX，刷新后保持

## 8. 任务七：性能与帧率

1. 右上角加帧率显示（可开关，默认关，`F` 键切换）
2. 怪物 > 200 时，检查每帧是否 new 数组/对象，能复用就复用（对象池），但**不动渲染效果本身**
3. 不改 20Hz 广播频率、不改快照结构（加字段可以，删字段不行）

**验收**：同屏 200 怪时帧率不低于 55，`node --check` 过

## 9. 任务八：错误日志

1. 前端 `window.onerror` / `unhandledrejection` 上报到服务端新增路由 `POST /client-log`（`server.mjs` 允许新增这一条 HTTP 路由，body 超过 4KB 截断，写 `tools\logs\client-YYYYMMDD.log`）
2. 首次加载时把 `?v=` 或版本号带上，方便对日志

**验收**：手动 `throw` 一次，日志文件里能看到记录

## 10. 任务九：多人可见性

1. HUD 显示当前房间人数和玩家名（服务端已有 players，加进快照或单独 `{t:'room'}` 消息）
2. 复活/加入时在聊天区（如果有）提示"xx 加入了"，没有聊天区就只显示人数
3. 不改复活规则、不改平衡

**验收**：开两个标签页，人数显示 2，关一个变 1

## 11. 不要碰的

- `server.mjs` 战斗数值、刷怪、Boss、升级卡池
- `public\game.js` 的描边/粒子/相机手感
- 与游戏无关的目录：`memory\`、`qq-exec\`、`lang\`、`reading\`、人格卡、`.workbuddy\` 以外的东西
- 不新增 npm 依赖，不提交远程仓库，不装后台服务
- 每改一个 JS 都 `node --check`；报告里写清改了哪几行、为什么

## 12. 交付

1. 每完成一项，先 append 一行结论进 `tools\WORKBUDDY-报告.md`
2. 全部跑完，报告末尾给「改动文件清单」「怎么启停」「怎么回滚」「需要叶哥哥决定」
3. 单项卡住超过 25 分钟就跳过，记原因，别硬耗
