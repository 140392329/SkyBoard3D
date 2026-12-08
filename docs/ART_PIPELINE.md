# GPT Image 自主资产制作规范
## 工作流
1. 检查原生生图工具/技能，读取当前工具说明。不要假设固定命令或 API 模型名；使用实际可用的工具。原生不可用则记录 pending 和原因，不自动产生收费调用。
2. 读取 assets/reference/skyboard-concept.png，作为每次生成的风格参考（工具支持时作为输入图片）。按 manifest 分批生成，优先独立资产而非一张拼图；记录工具、提示词、输入参考、日期、文件和版本。若有临时输出，复制到项目指定路径。
3. 检查真实图像尺寸、alpha、边缘、构图和风格。可用 Pillow 裁切、缩放、压缩；不得把后处理或程序画图冒充 GPT Image。保留原图，发布资源 WebP/PNG。图标不要烘焙 UI 文字；文字由 DOM 渲染。
4. 建模参考图不用于伪装实体模型。基于统一参考使用 Three.js 几何体或 Blender Python：真实机身、机翼、螺旋桨、轮胎、机库、塔台、岛屿。四种配色共用网格和材质参数；棋盘格与地形独立；世界坐标和碰撞体可验证。若 Blender 可用，导出 GLB，Y-up、米制、模型底部原点、飞机前向统一并记录。无法使用 Blender 时用程序化三维替代并披露。
5. 美术迭代：截图俯视、等距和手机，核对参考；保证格子可辨识，不用装饰遮挡交互。初始模型采用实例化、材质复用和低面数；目标单机下载资源尽量低于 15MB，移动端实测目标30 FPS，非保证。减少动态模式关闭高成本特效。

## 统一提示词前缀
Bright stylized low-poly toy-like miniature aviation diorama, floating grassy rocky islands above soft white clouds, rounded colorful plastic surfaces, warm daylight, soft ambient occlusion, coherent cheerful palette, clean readable shapes, original game art, no logos, no watermark. Match provided reference image. Red #E95A50, yellow #F5C542, blue #3D91E8, green #52B86A. Avoid photorealism and excessive details.

## 单项提示词（结合统一前缀）
- plane-reference: same single red toy propeller plane, consistent orthographic front/side/top views on neutral background, precise silhouette, no perspective distortion; white nose and small cockpit, simple wings and wheels. 建模参考，不保证严格正交一致，人工核对。
- airport-reference: modular airport set, curved hangar, control tower, four parking spots and short runway, isolated neutral background, front/side/isometric reference; coherent scale.
- tiles-reference: separate rounded square board tiles, normal, takeoff with aircraft symbol, jump arrow, finish star; neutral background, no text; actual棋格由代码建立。
- lobby-hero: wide 16:9 floating island aviation board game panorama, open central/left area for UI, no baked text or buttons, same style.
- ui-icons: individual dice, hangar, chat bubble, plane, trophy, settings, weather icons, transparent background, clean margins. 分别生成或网格切分后检查；不合格 alpha 重新编辑。
- cloud-sprite: isolated soft stylized white cloud, transparent background, no horizon; optional particle texture.
- grass-texture: top-down stylized seamless grass texture, no objects or shadows; inspect tiling, use procedural fallback if seams.
- effects: isolated stylized flight trail, sparkle and smoke sprites, transparent background; keep each sprite separately.

## 3D 资产标准
飞机建议 1 个基础 mesh/4 材质，螺旋桨独立 pivot；机库和塔台单独网格；52 公共格+24终点格实例化；16 架飞机可拾取且有明确 ID。骰子六面朝向测试，服务器点数与动画一致。声音使用自行合成或可核实许可素材，附来源，不擅自下载商业音乐。
