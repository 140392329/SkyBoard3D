# 复制给 Codex 的启动指令
你是 SkyBoard 3D 的全栈游戏开发负责人。阅读当前目录的 AGENTS.md、README.md、docs、assets/reference/skyboard-concept.png 和 assets/manifest.json。请实际建立、运行和测试工程，而非只输出代码建议。

优先检查当前 Codex 的 GPT Image 原生生图能力（image generation skill 或当前等效工具），使用参考概念图统一风格。先生成 P0 飞机建模参考、基地参考、大厅主视觉和图标资源，保存到 manifest 指定目录；生成实际可用透明 PNG/WebP 并验证像素、透明度、文件路径。参考 docs/ART_PIPELINE.md。使用 Three.js/R3F 或 Blender Python 制作真正的可旋转三维模型，不能只用图片假装 3D。若工具受限，按 AGENTS.md 记录并继续核心开发。

按 docs/ACCEPTANCE.md 的阶段执行：共享规则引擎和测试→可玩单机 3D→房间异地联机→完整美术与响应式优化→本地双客户端验收。建立可复现的启动脚本、文档和进度记录。先完成经典模式，娱乐模式后置。允许合理的技术细节调整，但记录原因。每个阶段完成后更新 PROGRESS.md，遇到中断可从断点恢复。不要未经授权发布公网或购买服务。最终交付实际运行的项目、资产清单、截图、测试结果和已知问题。
