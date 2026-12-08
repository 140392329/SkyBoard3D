# 技术架构
推荐 TypeScript monorepo（npm workspaces），apps/web（Vite React R3F Drei Zustand）、apps/server（Node.js Socket.IO）、packages/rules（纯 TS）、packages/protocol（共享类型与 schema）、tools/blender（可选脚本）、tests、public/assets。Rapier 用于本地骰子视觉，服务端安全随机数决定点数，客户端动画收敛到服务器给出的朝上面；无物理引擎也可先完成视觉动画。依赖选择稳定兼容版本并锁定 lockfile。

## 状态
GameState: roomId, revision, phase(lobby/await_roll/await_move/finished), activePlayerId, players, pieces, dice, legalMoves, winnerId, rulesetVersion。Piece: id, color, relativeIndex, finished。规则引擎纯函数接受显式骰子结果；随机性放在服务器/单机适配层。棋盘拓扑固定逻辑数据，世界坐标由渲染器映射。相同落点的叠放使用视觉偏移，不影响逻辑。

## 协议
客户端→服务端：room:create/join/resume, player:ready, game:start/roll/move, chat:send。每个游戏命令携带 commandId 和 expectedRevision；服务端校验成员、回合、阶段、revision、合法飞机及输入长度。重复命令幂等；拒绝时回传错误与最新快照。服务端→客户端：room:snapshot, game:snapshot, game:event, command:ack/error, chat:message。事件含移动路径、捕获、骰子、revision；渲染状态与权威快照分离，重连直接重建。房间码避免冲突，恢复凭证随机生成、绑定玩家、不得写入公共快照。服务器内存房间 MVP，明确重启丢失；断线保留席位，建议 120 秒重连窗口，超时 AI 接管或房主结束，规则文档化。限流、转义聊天、不泄露凭证。生产部署使用 HTTPS/WSS，同源反向代理；本地开发 Vite proxy。

## 运行与测试
建议 npm install、npm run dev、npm run test、npm run build；Codex 必须根据实际代码提供正确命令。单机复用规则，不启动服务器也可玩。联网模式要求服务端可达；局域网测试不等于公网异地验证，公网部署需用户授权。浏览器自动化至少双独立 context 测试、手机 viewport 截图；可用 Playwright。保留断线、重复命令、非法移动、错误回合测试。
