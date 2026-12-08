# SkyBoard 3D 开发进度

## 2026-12-08 · 公网部署完成

- 入口 `https://skyboard3d.deepseek5f.xyz`，服务器 `/opt/skyboard3d`，容器 `skyboard3d`，镜像 `skyboard3d:20261208`。主机仅监听 127.0.0.1:7895，经 Cloudflare Tunnel 提供 HTTPS/WSS；配置及更新步骤见 deploy/README.md。
- 实际执行 npm.cmd test：11 项通过；npm.cmd run build：类型检查与构建通过。Docker Hub 直连超时，改用镜像源拉取 Node 22 Alpine 后构建成功。
- 首轮公网 404，确认隧道云端配置覆盖本地 ingress。备份原配置、保留全部路由并添加游戏入口后，公网 /health 返回 ok。
- SKYBOARD_URL 指向正式公网地址执行 npm.cmd run test:browser：桌面单机、390×844 手机触控、双独立客户端建房加入、准备开局、骰点同步、聊天及刷新恢复均通过。另以仅 websocket 传输建立 WSS 连接成功；截图保存于 output/playwright。
- 容器设置非 root、自动重启、256MB 内存和 0.5 核 CPU 上限。既有服务保持运行。未做异地真人双设备和长期并发测试；房间仍为内存存储，重启会清空对局。现有美术与玩法保持不变。

当前基线已完成。经典单机、房间联机、AI 美术和 Blender 模型均已接入，Windows 构建版通过基础浏览器验收。恢复工作时从 README.md 和 docs/TEST_REPORT.md 开始。后续任务可按需要验证实际手机和外网环境，再扩展娱乐模式。

## 2026-12-08 · 阶段 A

- 已读启动指令、四份开发文档、原始概念图和资产清单。
- 已建立 npm 工作区和锁文件。经典规则为纯 TypeScript，骰点由运行环境传入。
- 原生 GPT Image 已提交五项 P0 生图。机场和图标已返回，正在检查和归档。
- npm 工作区安装命令为 npm install --no-audit --no-fund。npm run test:rules 实际通过 8 项测试，包含 2、3、4 人固定种子的完整 AI 对局。
- 本阶段为无界面规则计算。浏览器截图随阶段 B 保存。
- 正在进行阶段 B 的 Blender 模型、Three.js 场景和离线对局。用户将浏览器验收范围定为基础功能。

## 2026-12-08 · 阶段 B 完成

- 原生 GPT Image 成功生成五项 P0 资产，参考原图保留。七张独立图标为 192×192 RGBA，alpha 实测范围 0–255。
- Blender 首次导出因默认着色器名称匹配失败退出。改为按节点类型定位后，执行 blender --background --factory-startup --threads 2 --python-exit-code 1 --python tools/blender/build_models.py 成功导出飞机、机库与塔台、棋格与中央终点。
- npm run typecheck 通过。npm run dev:offline 已实际启动。第一轮 npm run test:browser 的测试数据选中了 AI 首位，拾取断言超时。修正测试数据后，Chrome 实际通过桌面骰点、跳过动画、3D 拾取，以及手机触控掷骰和起飞验证。
- 桌面 1440×900 的大厅、等距和俯视，以及手机 390×844 的大厅和棋盘截图位于 output/playwright。
- 接下来完成阶段 C 的房间、服务端回合、重连和聊天。

## 2026-12-08 · 阶段 C 完成

- npm run dev:server 启动 Socket.IO 服务。2–4 人可建房、加入、选择颜色、准备、开局和聊天，服务器维护回合及合法走法。
- npm test 实测通过 11 项。房间用例验证成员、回合、非法走棋、过时指令、重复请求、消息限流、房间隔离及重连快照。
- npm run test:browser 实测通过。两个独立浏览器上下文完成建房、加入、准备、共享骰点、聊天、刷新恢复。截图保存到 output/playwright。
- 进入阶段 D。正在制作补充云层、草地和飞行特效，随后完成构建和交付记录。连接仅在本机验证。

## 2026-12-08 · 阶段 D 与本地验收完成

- 原生 GPT Image 云图、草地和特效原图已归档。执行 python tools/art/prepare_images.py，导出带 alpha 的云图、飞行轨迹、闪光、烟雾和无缝草地 WebP。清单记录 16 项素材和资产源路径。
- 已把生成的草地贴到岛屿顶面，云图放在棋盘周围的世界坐标中，并将飞行特效接到规则事件。装饰纹理异步加载，离线棋盘与走棋可以先使用基础表现。
- npm run build 通过，构建目录约 3.70 MB。Windows 实际以 PORT=4173 运行 npm start，首页返回 200。
- 用 SKYBOARD_URL 指向 4173 执行 npm run test:browser，桌面、390×844 手机触控视口和同机双客户端全部通过。最终截图保存在 output/playwright，基础验证详情见 docs/TEST_REPORT.md。
- 使用 React 管理界面和本地会话，直接使用 Three.js 管理模型、拾取与相机。骰子使用六面动画，规则层接收明确骰点，联机由服务端抽取并判定。
- 发布资产的来源、尺寸、透明通道及建模脚本已在 assets/manifest.json 标记。assets/generation-prompts.json 保留原生生图提示词，assets/generated/source 保留后处理前的原图。
- 当前验证范围为本机与模拟手机视口。公网接入、真机性能、120 秒托管的完整等待和娱乐模式仍有后续空间。
