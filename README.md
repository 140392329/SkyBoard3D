# SkyBoard 3D · 天空飞行棋

经典飞行棋的 3D 网页游戏。驾驶四架螺旋桨飞机穿越浮空机场，在 52 格环路和本色终点航道上与 AI 或机友对局。

在线入口：[天空飞行棋](https://skyboard3d.deepseek5f.xyz)。手机和电脑可使用相同房间码联机。服务器运行和更新说明见 [部署说明](deploy/README.md)。

## Windows 启动

在项目根目录打开 PowerShell。需要 Node.js 20.19 或更新版本。

~~~powershell
npm.cmd ci
npm.cmd run dev
~~~

浏览器打开 [本地开发版](http://127.0.0.1:5173/)。Vite 在端口 5173 提供界面，将房间请求转发给端口 3001 的服务。只玩单机时可用以下命令启动界面。

~~~powershell
npm.cmd run dev:offline
~~~

本地运行构建版时，先退出占用端口 3001 的开发服务。

~~~powershell
npm.cmd run build
npm.cmd start
~~~

打开 [本地构建版](http://127.0.0.1:3001/)。所需的图片和 GLB 已随源码交付。

## 开局

- 单机支持 2–4 支机队，选择颜色后与 AI 对局。桌面拖动棋盘旋转、滚轮缩放。手机单指旋转、双指缩放。掷骰后可点选高亮的飞机，或使用下方的编号按钮。
- 联机时创建房间并分享六位房间码。成员加入并准备后，由房主开始对局。所有机友需要访问同一个可达的服务地址。房间包含聊天、快捷表情和重赛。
- 同一标签页刷新会尝试用保存的凭证恢复席位。对局内断线席位保留 120 秒，到期由 AI 代飞，原玩家持凭证重连后恢复操作。主动离场时立即交给 AI。房间内还有机友时，离线房主到期后移交房主权限。
- 大厅内断线席位保留 120 秒，到期释放。房间保存在服务进程内存里，重启会清空房间。无连接的房间保留至多 15 分钟，空机库会提前关闭。

## 局域网与异地

可在自有电脑上启动构建版供局域网机友访问。按需放行本机防火墙的对应端口。

~~~powershell
$env:SKYBOARD_HOST = "0.0.0.0"
$env:PORT = "3001"
npm.cmd start
~~~

机友在浏览器使用主机的局域网 IP 和端口 3001。异地联机要求服务端可达，正式对外提供服务应配置同源 HTTPS/WSS，反向代理保留 Host 并转发 WebSocket。本次联机验收使用同机的两个独立浏览器会话。

## 测试

~~~powershell
npm.cmd test
npm.cmd run build
npm.cmd run test:browser
~~~

浏览器测试默认访问端口 5173。也可设置 SKYBOARD_URL 指向运行中的构建版。执行 npm.cmd run test:browser -- --offline 可只运行离线冒烟测试。脚本使用 Playwright Chromium，缺少其浏览器时会尝试系统 Chrome。也可执行 npx.cmd playwright install chromium 安装。

## 源码和美术

- [经典规则](packages/rules/src/index.ts) 与 [协议校验](packages/protocol/src/index.ts) 由离线及联机入口共用。联机服务端使用 Node.js 随机数并判定回合、合法走法、胜负。动画以权威骰点和走棋事件为输入。
- [网页源码](apps/web/src) 使用 React 和 Three.js，棋盘的环路与终点格实例化渲染。服务使用 [Socket.IO](apps/server/src)。运行时复用 GLB 材质和机体网格。
- [原始概念图](assets/reference/skyboard-concept.png)、[资产清单](assets/manifest.json) 和 [GPT Image 提示词](assets/generation-prompts.json) 随源码保存。用 Blender 4.5 执行以下命令可重新导出模型。用 Python 和 Pillow 可重新处理归档的透明 PNG 与 WebP。

~~~powershell
blender --background --factory-startup --threads 2 --python-exit-code 1 --python tools/blender/build_models.py
python tools/art/prepare_images.py
~~~

[开发进度](PROGRESS.md) 与 [测试报告](docs/TEST_REPORT.md) 记录验证范围、截图和已知限制。天气玩法、语音和驾驶舱等扩展内容仍保留在原始规格中。
