# Foxtail Meadow XR

用 Vue、TypeScript 和 Three.js 实现的第一人称狗尾草体验。草茎、穗芯和细芒都是三维网格。

## 运行

安装依赖后执行 `pnpm dev` 启动开发服务。`pnpm build` 执行 TypeScript 检查并生成生产文件，`pnpm preview` 可预览构建结果。

## 网页中的摇动和观察

- 在「手持摇动」下，用左键或单指拖动摇草。右键拖动、按住 Shift 拖动或双指拖动可以转动视角，松手后即可从新角度继续摇动。
- 选择「旋转观察」，左右拖动环绕草穗，上下拖动调整俯仰。松手或切回「手持摇动」都会保留当前视角。
- 用 Tab 选中画布后，方向键按当前模式摇动或旋转。选择「复位」恢复草茎姿态和初始视角。

## PICO 4 有线 PCVR 串流

Windows 上的 Edge 运行网页并用电脑 GPU 渲染双眼画面。SteamVR 提供 OpenXR 运行时，PICO 互联通过 USB 将画面送到头显，并把头部和手柄输入回传给电脑。此流程使用页面的「进入 VR」和不透明 VR 场景。ADB 端口转发可用于头显浏览器调试，此时网页在头显上渲染。 [PICO 互联](https://www.picoxr.com/cn/software/pico-link) · [Chromium OpenXR 支持](https://chromium.googlesource.com/chromium/src/+/HEAD/device/vr/README.md)

### 连接设备并打开项目

1. 在 Windows 打开 PICO 互联，把头显用支持数据传输的 USB 线接到电脑，优先使用直连的 USB 3.x 端口。戴上头显并唤醒双手柄，在头显的 PICO 互联中选择这台电脑的 USB 连接。电脑端应显示「USB 连接成功」。如果头显打开了电脑桌面，在桌面画面上方的悬浮工具栏选择「启动 SteamVR」或「返回 SteamVR」。 [PICO 的 USB 接口说明](https://developer.picoxr.com/zh/document/unity/pdc-troubleshooting/) · [头显端操作示例](https://docs.greenvalleyintl.com/docs/software/lisplat-sdk/v1.0.0/zh/tutorials/pico4-ultra-pc-streaming.html)
2. 打开 SteamVR 状态窗口，检查头显和两只手柄是否在线。在 SteamVR 菜单中打开「设置 → OpenXR」，点击「将 SteamVR 设置为 OpenXR 运行时」。如果左侧没有 OpenXR，先将「高级设置」切到「显示」。切换后关闭并重新打开 Edge，或在 Edge 地址栏打开 `edge://restart` 重启。
3. 在项目目录运行以下命令。如项目已经启动，沿用终端显示的端口。本机测试使用 5185。

   ```powershell
   pnpm dev --host 127.0.0.1 --port 5185 --strictPort
   ```

4. 在 Windows 端 Edge 打开本机测试页，等待模型加载。页面下方的「WebXR 手柄诊断」应显示 `immersive-vr 可用`。在 Windows 网页点击「进入 VR」。Edge 如询问是否允许此地址使用虚拟现实设备和数据，选择「本次允许」。保持头显佩戴并关闭 SteamVR 主面板。日常使用可以直接打开项目页。部署到其他域名时，使用受浏览器信任的 HTTPS。 [本机测试页](http://localhost:5185/?xr-debug=1) · [本机项目页](http://localhost:5185/) · [WebXR 设备规范](https://www.w3.org/TR/webxr/) · [安全上下文规范](https://www.w3.org/TR/secure-contexts/#is-origin-trustworthy)

### 测试画面与手柄

1. 戴着头显向下看，确认左右眼均能看到暗绿色场景和地面网格。左右转头并稍微移动头部，确认视角随之更新。
2. 将右手柄抬到视野内。移动手柄、转手腕并快速停下，观察狗尾草跟随握点，以及穗头滞后和回弹。按右手握柄键，观察握持变化。左手柄用于输入诊断，右手控制狗尾草。
3. 分别移动和旋转左右手柄，各按一次扳机和握柄键，并将摇杆拨向两个轴向。通过网页「退出 VR」或头显系统界面结束会话。网页应恢复桌面预览。诊断区会保留本次会话的手柄记录，刷新页面后清空。
4. 检查诊断区显示 `immersive-vr`、`opaque` 和大于零的有效帧数。左右手柄应分别显示设备配置、位姿、最大位移或最大转角，以及按键和轴的峰值。`xr-standard` 映射中的 `B0` 是扳机，`B1` 是握柄键，`A2`、`A3` 是主摇杆两轴。其他映射以逐个操作时变化的编号为准，系统保留键由头显或浏览器处理。 [WebXR 手柄映射](https://www.w3.org/TR/webxr-gamepads-module-1/#xr-standard-gamepad-mapping)

### 排查和性能调节

- **PICO 互联等待设备**。戴上头显解除休眠，在头显的 PICO 互联中发起 USB 连接。若仍找不到电脑，换一根支持数据传输的线，或改插电脑直连端口。设备管理器中出现 `PICO Composite Streaming Interface` 表示 Windows 识别了串流接口，连接进度以 PICO 互联状态为准。 [PICO 的 USB 接口说明](https://developer.picoxr.com/zh/document/unity/pdc-troubleshooting/)
- **网页没有「进入 VR」**。先检查 SteamVR 能否识别头显，再确认当前 OpenXR 运行时显示 SteamVR 并重启 Edge。用官方沉浸式样例交叉检查。样例也显示 `VR NOT FOUND` 时，先处理设备或运行时。样例有入口而项目没有时，查看项目诊断区中的 WebXR 支持提示。 [WebXR 沉浸式 VR 样例](https://immersive-web.github.io/webxr-samples/immersive-vr-session.html)
- **网页已经显示「退出 VR」，头显仍只看到 Windows 桌面或 SteamVR 菜单**。在头显的 PICO 互联中切换到 SteamVR／PCVR，并关闭 SteamVR 主面板，把焦点交给场景。戴好头显后检查有效帧数。若仍无帧，先退出网页的 VR 会话，重新连接 PCVR，再进入网页的 VR。
- **SteamVR 提示网页无响应**。本项目在 Windows Edge 中改用 `XRWebGLLayer` 提交左右眼画面，实测恢复渲染。遇到旧版页面时先刷新，再在 Windows 网页重新点击「进入 VR」。头显待机或系统面板占用焦点时，WebXR 可以暂停帧回调和输入。 [WebXR 会话可见性](https://www.w3.org/TR/webxr/#xrsession-interface)
- **能进 VR，但某只手柄没有输入**。唤醒手柄，检查对应的 SteamVR 设备图标，关闭头显系统面板以恢复会话焦点，再用官方手柄样例核对。移动型输入用位姿样例，扳机和摇杆用按键样例。 [手柄位姿样例](https://immersive-web.github.io/webxr-samples/input-tracking.html) · [手柄按键与摇杆样例](https://immersive-web.github.io/webxr-samples/controller-state.html)
- **画面卡顿或模糊**。本机 PICO 互联的起点是标清、60 Mbps、HEVC（H.265）、插帧关闭，SteamVR 显示 90 Hz 和单眼 1920 × 1920。用 SteamVR 的「显示性能图表」观察帧时间，在 PICO 互联的「设备」页打开「性能面板」查看串流表现。若渲染帧时间持续超出刷新周期，先降低 SteamVR 渲染分辨率，再测同一段交互。若渲染稳定但画面仍卡顿，先检查 USB 端口和数据线，再试着降低 PICO 互联码率。每次只改一个设置，记录画质和跟手性的变化。 [SteamVR 帧时间](https://developer.valvesoftware.com/wiki/SteamVR/Frame_Timing)

### 本机测试环境

本机使用 PICO 4（PICO OS 5.13.7）、PICO 互联 10.6.6、SteamVR 2.18.4、Windows Edge 158 和 RTX 4060。PICO 互联显示 USB 连接成功，SteamVR 日志及 Windows 注册表均确认启用了 `steamxr_win64.json`。在同源的最小 WebXR 测试中，头显显示了经 USB 串流的蓝色画面，Edge 记录了 1,366 次带有效头部位姿的双眼帧回调，并将左右 PICO 手柄识别为 `oculus-touch` 配置。

狗尾草项目改用 WebXR 基础图层后，头显实机确认看到了狗尾草。项目记录了 2,796 个有效 VR 帧和左右手柄位姿，右手柄最大位移 0.77 米、最大转角 133°。退出后恢复了桌面预览。这次诊断中的按钮和摇杆峰值仍为零，扳机、握柄键和摇杆的逐项回传需要继续验证。

## 在现实环境中手持狗尾草

1. 使用支持 WebXR 沉浸式 AR 和右手追踪或控制器的透视头显。在头显浏览器里打开站点的 HTTPS 地址，证书须受设备信任。通过电脑连接的头显也可以访问电脑的本机开发地址。
2. 选择「进入 AR」并按设备提示授权。现实环境由头显显示，网页在透明图层上只绘制狗尾草。把右手或右控制器移到视野内，草茎会跟随握点移动。转动手腕或突然停下，可以看到穗头滞后和回弹。
3. 捏合拇指和食指，或按下控制器的握柄键，可以改变握持力度。右手丢失追踪时草会隐藏，恢复追踪后会重新出现。结束 AR 会话即可返回普通三维预览。

使用 Quest 通过 USB 调试时，先开启开发者模式并授权已安装 Android Platform Tools 的电脑。运行 `pnpm dev` 后，在电脑执行 `adb reverse tcp:5173 tcp:5173`，再在头显浏览器打开 `http://localhost:5173`。如果 Vite 使用了其他端口，请同步修改转发命令和网址。详见 [Meta 的头显浏览器调试说明](https://developers.meta.com/vr/documentation/web/browser-remote-debugging/)。

## 场景模块

- [输入](src/foxtail/scene/input.ts) 将鼠标、触摸和方向键转换为统一的拖动与按键状态。
- [动力学](src/foxtail/scene/motion.ts) 根据输入和风力计算握点位移、茎秆倾斜和穗轴的目标弯曲。[桌面穗头惯性](src/foxtail/scene/headInertia.ts) 用两个质量点追随穗身和穗尖的目标位置，质量和阻尼共同决定换向时的滞后和停手后的回摆。
- [渲染器](src/foxtail/scene/renderer.ts) 将运动状态转换为三维控制点，负责相机、光照和画面构图。
- [植物模型](src/foxtail3d.ts) 根据控制点更新草茎和穗轴。[几何生成](src/foxtail/model/geometry.ts) 决定穗芯和细芒的形状，[材质](src/foxtail/model/materials.ts) 负责 GPU 变形与透光效果。
- [场景生命周期](src/foxtail/scene/runtime.ts) 串联上述模块，管理逐帧更新、画布大小变化、后台暂停和 WebGL 上下文恢复。
- [右手姿态与惯性](src/foxtail/xr/handMotion.ts) 在 XR 参考空间内采样右手关节或控制器握持姿态，按米制尺度生成植物控制点。
- [XR 入口](src/composables/useXRSessionButtons.ts) 分别探测 AR 与 VR 并处理用户授权。[沉浸会话](src/foxtail/xr/session.ts) 管理两种会话、检查 AR 透视条件，并在退出时恢复桌面渲染。[VR 基础图层](src/foxtail/xr/baseLayer.ts) 将 Three.js 的左右眼画面送入 WebXR 帧缓冲。[手柄诊断](src/foxtail/xr/diagnostics.ts) 在调试模式下读取双手柄的位姿和输入。 [WebXR 增强现实规范](https://www.w3.org/TR/webxr-ar-module-1/)

## 接入界面

[FoxtailScene.vue](src/components/FoxtailScene.vue) 接收 `wind` 和 `orbit`，向父组件发送握持状态、运动强度、场景可用状态及沉浸会话变化。公开方法包括 `reset()`、`enterXR(mode)`、`exitXR()`、`enterAR()` 和 `exitAR()`。需要脱离 Vue 使用时，可以直接调用 `mountFoxtailScene(canvas, options)`。给画布设置尺寸和 `tabindex="0"` 以启用键盘操作，在宿主卸载时调用返回实例的 `dispose()`。从用户点击的处理函数中直接调用 `enterXR('immersive-vr')` 或 `enterAR()` 以保留浏览器的用户激活状态。

[App.vue](src/App.vue) 组合三维场景和[控制面板](src/components/InteractionControls.vue)。控制面板提供风力切换和姿态复位，[全屏切换](src/composables/useStageFullscreen.ts)管理场景容器的全屏状态。
