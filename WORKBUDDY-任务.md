# 给 workbuddy 的任务单：漫威肉鸽 · 长跑化 / 手机端 / 体验层

> 负责人已休息，本任务单按**无人值守**方式执行：自任务一开始依次向下执行，无需等待回复。另一智能体仅负责游戏战斗逻辑与缺陷修复，workbuddy 负责**部署、接入方式，以及不涉及战斗逻辑的体验层**。双方不得修改同一部分。

## 0. 无人值守规则（先读本段）

- **禁止弹窗、禁止发声、禁止提权**。夜间无人确认 UAC，凡需点击"是"的操作一律跳过，并在报告中注明"需负责人返回后手动批准"
- 每个任务完成后**立即**将结论追加至 `game\rogue\tools\WORKBUDDY-报告.md`（完成内容、修改文件、验证结果、是否跳过），不得留至最后统一记录
- 每个任务完成后均须自行验证（curl / node 探针 / `node --check`）；验证不通过则**回滚该项**并记录，不得在存在未修复改动的情况下继续后续任务
- 按顺序执行，前一项失败不影响后一项；不得修改"不要碰的"一节所列内容
- 存在多种方案且无法确定时，选择**改动最小、可回滚**的方案，并将理由写入报告
- 全部执行完毕后，在报告末尾设「需负责人决定」一节，列出未执行或无法执行的事项

## 1. 背景（现状，2026-11-16 14:00 实测）

- 项目：`D:\DeepSeek Harness\WORKPLACE\1\game\rogue`
  - 服务端 `server.mjs`，客户端 `public/`（`index.html` / `game.js` / `style.css` / `audio.js`）
  - 依赖仅 `ws`（`node_modules` 已安装），Node：`C:\Users\ysTsl\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe`
  - 端口 `8731`（可由环境变量 `PORT` 覆盖），20Hz 全量快照，客户端 60fps 渲染 + 插值
  - 最近改动 v0.5.4：结算防重复触发、每关固定出怪额度、最后一怪后 2 秒结算、左侧属性面板。**不得回退**
- 当前运行方式：`node server.mjs` 与 `cpolar` 均挂在 DSH 会话后台任务中，关闭 GUI 或关机即停止
- 隧道：cpolar 3.3.12，程序 `tools\cpolar\app\cpolar.exe`，authtoken 已配置于 `tools\cpolar\home\.cpolar\cpolar.yml`
  ```powershell
  $env:USERPROFILE='D:\DeepSeek Harness\WORKPLACE\1\game\rogue\tools\cpolar\home'
  & 'D:\DeepSeek Harness\WORKPLACE\1\game\rogue\tools\cpolar\app\cpolar.exe' http 8731 -log=stdout
  ```
  日志出现 `Tunnel established at https://xxxx.r6.cpolar.cn` 即表示成功；免费版域名为随机分配，重启后变更
- 已弃用：`tools\cloudflared.exe`、`tools\start-tunnel.cmd`（经洛杉矶节点，延迟 500ms 以上，不再使用）
- 本机须持续开机，方可保持可访问状态，该前提不变

## 2. 任务一：手动一键启停 + 会话内自愈（最高优先级）

> **硬性规则（2026-11-16 负责人明确）：不得开机自启，不得注册计划任务，不得安装服务，不得使服务脱离 DSH 会话。当前"在会话内手动启动"的方式即为预期方式，保持原样。** 以下内容仅在该约束内实施。

1. `tools\start-game.cmd`：以单条命令启动全套服务 —— 先启动 `node server.mjs`（工作目录 `game\rogue`），就绪后启动 `cpolar http 8731`，最后将公网地址写入 `tools\public-url.txt`（单行）
2. `tools\stop-game.cmd`：正常停止上述两个进程（按 PID 文件停止，不得使用 `taskkill /IM node.exe` 批量终止）
3. 会话内自愈：提供 `tools\watchdog.ps1`，仅在人工手动运行时监视上述两个进程；进程崩溃后重新拉起，日志写入 `tools\logs\server-YYYYMMDD.log` / `tunnel-YYYYMMDD.log`（保留 7 天）。**该脚本自身不注册任何自启项**
4. 200 字以内 `tools\README.md`：说明启动方式、停止方式、地址查看位置、故障时查看的日志

**验收**：连续执行两次 `start-game.cmd` 不会产生两份进程；执行 `stop-game.cmd` 后 8731 端口与 cpolar 进程均已终止；用 `taskkill` 终止 node 后，运行中的 watchdog 在 30 秒内将其恢复
**禁止**：`schtasks`、注册表 Run 项、`sc create`、`New-Service`、`start "..." /min cmd /c`（此前曾产生孤儿进程）
**注意**：由 workbuddy 自行启动的进程，可能在脚本返回后被沙箱回收 —— 因此本项交付物为**脚本与验证方法**，实际长时间运行仍由负责人在 DSH 会话中以后台任务方式执行，不由脚本承担长跑

## 3. 任务二：手机端可玩（触屏）

1. 触摸与窄屏检测，左下虚拟摇杆、右下暂停
2. 摇杆仅发送 `{t:'input',dx,dy}`，协议不变
3. `viewport-fit=cover`，横屏提示转屏，窄屏 HUD 缩小字号、属性面板改为单列
4. 不实现双指缩放手势

**验收**：手机浏览器打开公网地址可进入战场、摇杆可移动、可选择卡牌、可进入下一关；桌面端不出现摇杆

## 4. 任务三：断线重连

1. `ws.onclose` 指数退避重连（1/2/4/8s 封顶），重连后自动以原昵称 `join`
2. 断线时显示"重连中…"遮罩，避免误判为卡死

**验收**：游戏进行中断开 WiFi 10 秒后重新连接，可自动返回战场（等级清零可接受）

## 5. 任务四：延迟可见 + 轻量自适应

1. 客户端每秒发送 `{t:'ping',ts}`，服务端回复 `{t:'pong',ts}`（**服务端仅新增该分支**）
2. HUD 角落显示 `ping xx ms`
3. ping > 200ms 时插值延迟自适应：`clamp(ping/1000 + 0.06, 0.08, 0.35)`

**验收**：本机 <5ms、公网隧道 30~120ms，操作手感不劣化、本地不出现橡皮筋现象

## 6. 任务五：分享与地址便利

1. 页面右上角增加「复制地址」按钮（`navigator.clipboard`，失败时退化使用 `execCommand`）
2. 地址栏含 `?name=xxx` 时自动填入昵称
3. 暂停菜单显示当前公网地址，便于分享
4. 可选（可完成则实现，无法完成则跳过）：以纯前端 canvas 绘制二维码，**不引入第三方库、不请求外部 API**；实现复杂时仅保留复制按钮

**验收**：点击后可复制，粘贴内容为正确地址

## 7. 任务六：音效与音量

1. `audio.js` 增加静音开关（按钮 + `M` 键），状态存入 localStorage
2. 默认音量降至 0.5，避免进入游戏时音量过高
3. 夜间无人值守测试音效时**绕开系统音量路径**：仅验证按钮存在、状态可切换，不进行实际循环播放

**验收**：点击静音后无 BGM / SFX，刷新后状态保持

## 8. 任务七：性能与帧率

1. 右上角增加帧率显示（可开关，默认关闭，`F` 键切换）
2. 怪物 > 200 时，检查每帧是否新建数组 / 对象，可复用者予以复用（对象池），但**不改变渲染效果本身**
3. 不修改 20Hz 广播频率、不修改快照结构（可增加字段，不可删除字段）

**验收**：同屏 200 怪时帧率不低于 55，`node --check` 通过

## 9. 任务八：错误日志

1. 前端 `window.onerror` / `unhandledrejection` 上报至服务端新增路由 `POST /client-log`（`server.mjs` 允许新增该条 HTTP 路由，body 超过 4KB 截断，写入 `tools\logs\client-YYYYMMDD.log`）
2. 首次加载时携带 `?v=` 或版本号，便于日志对照

**验收**：手动 `throw` 一次，日志文件中可见记录

## 10. 任务九：多人可见性

1. HUD 显示当前房间人数与玩家名（服务端已有 players，可加入快照或单独 `{t:'room'}` 消息）
2. 复活 / 加入时在聊天区（若存在）提示"xx 加入了"；无聊天区则仅显示人数
3. 不修改复活规则、不修改平衡

**验收**：打开两个标签页，人数显示 2，关闭一个后变为 1

## 11. 不要碰的

- `server.mjs` 战斗数值、刷怪、Boss、升级卡池
- `public\game.js` 的描边 / 粒子 / 相机手感
- 与游戏无关的目录：`memory\`、`qq-exec\`、`lang\`、`reading\`、人格卡、`.workbuddy\` 以外的内容
- 不新增 npm 依赖，不提交远程仓库，不安装后台服务
- 每修改一个 JS 文件均执行 `node --check`；报告中注明修改行号及原因

## 12. 交付

1. 每完成一项，先向 `tools\WORKBUDDY-报告.md` 追加一行结论
2. 全部执行完毕后，在报告末尾设「改动文件清单」「启停方式」「回滚方式」「需负责人决定」
3. 单项受阻超过 25 分钟即跳过，记录原因，不得持续消耗
