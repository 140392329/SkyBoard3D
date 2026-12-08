# SkyBoard 3D 基础验收记录

2026-12-08 · Windows 11（构建 26100）· Node.js 20.20.2 · Chrome 158.0.8127.90 · Blender 4.5.17 LTS

## 实际运行

| 命令 | 结果 |
| --- | --- |
| npm.cmd install --no-audit --no-fund | 安装依赖并生成工作区锁文件 |
| npm.cmd run test:rules | 8 项规则测试通过，包含 2–4 人固定种子 AI 整局 |
| blender --background --factory-startup --threads 2 --python-exit-code 1 --python tools/blender/build_models.py | 3 个 GLB 导出成功，带命名节点及独立螺旋桨 |
| python tools/art/prepare_images.py | 原图完成 WebP 转码与 PNG 切分，验证 alpha 和草地对边像素 |
| npm.cmd run dev:offline | Vite 在 127.0.0.1:5173 启动 |
| npm.cmd run dev:server | Socket.IO 在 127.0.0.1:3001 启动 |
| npm.cmd test | 11 项通过，覆盖规则、六面骰点朝向、GLB 节点和房间协议 |
| npm.cmd run build | TypeScript 检查及 Vite 打包通过，构建目录 3,700,719 字节（约 3.70 MB） |
| 在 PowerShell 设置 PORT=4173 后执行 npm.cmd start | 构建版在 127.0.0.1:4173 启动，首页 HTTP 200，健康请求返回 ok |
| 在 PowerShell 设置 SKYBOARD_URL=http://127.0.0.1:4173 后执行 npm.cmd run test:browser | 构建版三个基础浏览器流程通过 |

## 浏览器验收

| 流程 | 实际验证 | 截图 |
| --- | --- | --- |
| 1440×900 桌面单机 | 加载大厅 WebP 与可交互 WebGL 棋盘，切换俯视并重置，掷到 6 后跳过动画，点击场景中的 1 号飞机并确认起飞 | [大厅](../output/playwright/lobby-desktop.png) · [棋盘](../output/playwright/game-desktop.png) · [俯视](../output/playwright/game-top.png) |
| 390×844 手机触控视口 | 单指拖动与双指缩放改变棋盘，触摸掷骰和机号按钮可起飞，页面无水平溢出 | [大厅](../output/playwright/lobby-mobile.png) · [棋盘](../output/playwright/game-mobile.png) |
| 双客户端联机 | 独立浏览器上下文建房、加房、准备及开局，两端骰点和对局版本一致，一端输入带尖括号的聊天文本后另一端收到原文，刷新恢复席位与棋局 | [机库](../output/playwright/room-desktop.png) · [对局](../output/playwright/game-online.png) |

桌面和手机单机测试固定了首位与第一掷骰点，使起飞和拾取可复现。联机浏览器流程使用服务端真实随机骰点。浏览器基础流程没有 JavaScript 页面错误或游戏图片、GLB HTTP 加载错误。

房间协议测试另检查了非法飞机、错误回合、过时版本、重复指令幂等、房间隔离、聊天限流以及重连后的权威状态。P0 UI 图标为 192×192 的 RGBA 文件，透明度范围均为 0–255。云图及三张特效纹理也具备实际 alpha。原始概念图 SHA-256 为 88ef13f5c4a4deb44f6ba4d2a8b752c4b9c445f1f7be320fb80d12fec14eb2de。

## 已修复的执行失败

- Blender 首次导出找不到按名称查找的默认着色器。改为按节点类型定位，复跑成功。
- 第一轮浏览器脚本误将 AI 设置为固定首位，导致起飞后的版本断言超时。改用玩家颜色对应的座位索引，复跑通过。

## 验收范围

- 联机验证范围为同机双客户端。公网或局域网其他设备连接、实际手机帧率和长时间房间负载留待相应环境验证。
- 断线后的短时间重连已实际执行。120 秒到期自动托管属于已实现的服务端策略，基础浏览器流程未等待完整窗口。
- 房间为内存存储。重启会清空对局。天气玩法、特殊飞行规则、驾驶舱和语音为后续扩展。
