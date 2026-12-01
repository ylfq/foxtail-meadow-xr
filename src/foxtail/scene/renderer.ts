import {
  ACESFilmicToneMapping, Color, DirectionalLight, GridHelper, HemisphereLight, MathUtils,
  PerspectiveCamera, Quaternion, Scene, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three'
import { createFoxtail3D, type Foxtail3DPose } from '../../foxtail3d'
import { createHeadInertia } from './headInertia'
import type { FoxtailMotion } from './motion'
import { createXRSession, type XRHooks } from '../xr/session'

/**
 * 创建一株植物的 WebGL 视图，拥有相机、灯光、模型和 GPU 资源。
 * resize 接收 CSS 像素尺寸；render 把运动状态转换为世界坐标中的四个控制点。
 */
export function createFoxtailRenderer(canvas: HTMLCanvasElement, xrHooks?: XRHooks) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' })
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.02
  // 透明黑供桌面和视频透视合成；光学透视将黑色作为零光输出。
  renderer.setClearColor(0, 0)

  let plant: ReturnType<typeof createFoxtail3D>
  try {
    plant = createFoxtail3D()
  } catch (error) {
    renderer.dispose()
    throw error
  }
  const scene = new Scene()
  const headInertia = createHeadInertia()
  const camera = new PerspectiveCamera(40, 1, 0.08, 80)
  // 暖色逆光照亮细芒边缘；半球光保留穗芯阴影中的细节。
  const sky = new HemisphereLight(0xfff7df, 0x66553c, 1.28)
  const rim = new DirectionalLight(0xffdf98, 2.5)
  rim.position.set(3.5, 5.5, -3.5)
  const key = new DirectionalLight(0xffead0, 1.3)
  key.position.set(-3.5, 4.6, 5.2)
  scene.add(sky, rim, key, plant.object)

  // 模型使用米制坐标。Three.js 按设备本帧的单眼或双眼视图分别应用投影与视口。
  const xrCamera = new PerspectiveCamera(50, 1, 0.015, 100)
  const renderEye = (camera: PerspectiveCamera) => renderer.render(scene, camera)
  const vrBackground = new Color(0x1a241d)
  const vrFloor = new GridHelper(12, 24, 0x56634b, 0x354033)
  vrFloor.visible = false
  scene.add(vrFloor)
  const xr = xrHooks && createXRSession(renderer, xrHooks, {
    prepare(mode, floorSpace) {
      plant.object.visible = false
      if (mode === 'immersive-vr') {
        scene.background = vrBackground
        vrFloor.position.y = floorSpace ? 0 : -1.6
        vrFloor.visible = true
      }
    },
    draw(trackedPose, baseLayer, views) {
      // 失去右手追踪时仍提交新帧，只隐藏植物。
      plant.object.visible = trackedPose !== null
      if (trackedPose) plant.update(trackedPose)
      if (baseLayer) baseLayer.draw(views, renderEye)
      else renderEye(xrCamera)
    },
    restore() {
      scene.background = null
      vrFloor.visible = false
      plant.object.visible = true
      headInertia.reset()
    },
  })

  // 逐帧复用控制点和临时向量，避免拖动时反复分配内存。
  const cameraDistance = 9
  const pose: Foxtail3DPose = {
    grip: new Vector3(), neck: new Vector3(), belly: new Vector3(), tip: new Vector3(),
    time: 0, motion: 0, twist: 0,
  }
  const restGrip = new Vector3()
  const restSegment = new Vector3()
  const pitchedSegment = new Vector3()
  const segmentVector = new Vector3()
  const orbitTarget = new Vector3()
  const cameraOffset = new Vector3()
  const inverseFront = new Quaternion()
  const viewRotation = new Quaternion()
  const projectedGrip = new Vector3()
  const projectedNeck = new Vector3()
  const projectedBelly = new Vector3()
  const frameShift = new Vector3()
  const axisY = new Vector3(0, 1, 0)
  const axisZ = new Vector3(0, 0, 1)
  const pitchAxis = new Vector3()
  let fieldWidth = 10
  let fieldHeight = 5
  let narrow = 0
  let orbitRadius = 0
  let frontYaw = 0
  let frontPolar = 0

  // 静止植株固定在世界里。纵深弯曲绕当前视角的上轴旋转，横摆的位移由
  // 正面视角换算到当前视角。保持每段原长，让侧视或俯视时仍有纵深惯性。
  function placeSegment(out: Vector3, from: Vector3, dx: number, dy: number, dz: number, roll: number, pitch: number, sag = 0) {
    restSegment.set(dx, dy, dz)
    const length = restSegment.length()
    pitchedSegment.copy(restSegment).applyAxisAngle(axisY, pitch)
    segmentVector.copy(pitchedSegment).applyAxisAngle(axisZ, roll).sub(pitchedSegment).applyQuaternion(viewRotation)
    pitchedSegment.copy(restSegment).applyAxisAngle(pitchAxis, pitch)
    segmentVector.add(pitchedSegment)
    // 穗粒自重沿世界竖直方向产生轻微下垂，转动相机时仍朝向地面。
    segmentVector.y -= sag * length
    segmentVector.setLength(length)
    out.copy(from).add(segmentVector)
  }

  // 视口尺寸决定正面构图与观察中心。保存正面相机的逆旋转，作为屏幕手势的基准。
  function measureFrontView() {
    orbitTarget.set(fieldWidth * 0.016, -fieldHeight * 0.026, 0.25)
    camera.position.set(0, 0, cameraDistance)
    camera.lookAt(orbitTarget)
    inverseFront.copy(camera.quaternion).invert()
    cameraOffset.copy(camera.position).sub(orbitTarget)
    orbitRadius = cameraOffset.length()
    frontYaw = Math.atan2(cameraOffset.x, cameraOffset.z)
    frontPolar = Math.acos(cameraOffset.y / orbitRadius)
    const restProjection = 1 - 0.52 / cameraDistance
    restGrip.set((0.422 - narrow * 0.027) * fieldWidth * restProjection, -0.634 * fieldHeight * restProjection, 0.52)
  }
  measureFrontView()

  // 在屏幕边缘平滑减小投影位移，给穗身保留少量可见空间。
  function softenAtEdge(value: number) {
    const inner = MathUtils.clamp(value, -0.86, 0.86)
    return inner + 0.12 * Math.tanh((value - inner) / 0.12)
  }

  function keepSpikeInFrame() {
    projectedBelly.copy(pose.belly).project(camera)
    const x = softenAtEdge(projectedBelly.x)
    const y = softenAtEdge(projectedBelly.y)
    if (x === projectedBelly.x && y === projectedBelly.y) return
    // 在穗中点的原深度反投影，四个控制点平移同一距离，保留草茎的弯曲与长度。
    frameShift.set(x, y, projectedBelly.z).unproject(camera).sub(pose.belly)
    pose.grip.add(frameShift)
    pose.neck.add(frameShift)
    pose.belly.add(frameShift)
    pose.tip.add(frameShift)
  }

  // 投影后的归一化设备坐标以 ±1 表示画面边界。侧转时若握点入画，
  // 沿茎的投影方向延长到边界外，再反投影回世界坐标，保持手持构图。
  function extendStalkToFrame() {
    const border = 1.07
    projectedGrip.copy(pose.grip).project(camera)
    if (Math.abs(projectedGrip.x) >= border || Math.abs(projectedGrip.y) >= border) return
    projectedNeck.copy(pose.neck).project(camera)
    const dx = projectedGrip.x - projectedNeck.x
    let dy = projectedGrip.y - projectedNeck.y
    if (Math.hypot(dx, dy) < 0.03) dy = -0.03
    const toX = Math.abs(dx) > 1e-6 ? (Math.sign(dx) * border - projectedGrip.x) / dx : Infinity
    const toY = Math.abs(dy) > 1e-6 ? (Math.sign(dy) * border - projectedGrip.y) / dy : Infinity
    const advance = Math.min(toX, toY)
    projectedGrip.x += dx * advance
    projectedGrip.y += dy * advance
    pose.grip.copy(projectedGrip.unproject(camera))
  }

  function render(motion: FoxtailMotion) {
    // 保留近乎正上方和正下方的观察范围，避免跨过相机极点时屏幕上下翻转。
    const polar = MathUtils.clamp(frontPolar - motion.elevation, 0.01, Math.PI - 0.01)
    cameraOffset.setFromSphericalCoords(orbitRadius, polar, frontYaw + motion.yaw)
    camera.position.copy(orbitTarget).add(cameraOffset)
    camera.lookAt(orbitTarget)
    camera.updateMatrixWorld()
    viewRotation.multiplyQuaternions(camera.quaternion, inverseFront)
    pitchAxis.copy(axisY).applyQuaternion(viewRotation)

    const gripZ = 0.52 - motion.palmY.value * 2.6 + motion.palmX.value * 0.8
    const gripProjection = 1 - gripZ / cameraDistance
    // 横向很宽的视口中草茎仍有完整长度，给竖直拖动保留足够行程来带动穗身。
    const verticalTravel = Math.max(fieldHeight, fieldWidth / 1.75)
    pose.grip.set(
      (0.422 - narrow * 0.027 + motion.palmX.value) * fieldWidth * gripProjection,
      (-0.634 * fieldHeight - motion.palmY.value * verticalTravel) * gripProjection, gripZ,
    ).sub(restGrip).applyQuaternion(viewRotation).add(restGrip)
    placeSegment(pose.neck, pose.grip,
      (-0.234 + narrow * 0.022) * fieldWidth, (0.449 + narrow * 0.061) * fieldHeight, -0.23,
      motion.stemBend.value, motion.stemPitch.value)
    placeSegment(pose.belly, pose.neck,
      (-0.193 - narrow * 0.055) * fieldWidth, (0.151 - narrow * 0.025) * fieldHeight, 0.21,
      motion.midBend.value, motion.midPitch.value, 0.035)
    placeSegment(pose.tip, pose.belly,
      (-0.207 - narrow * 0.044) * fieldWidth, (0.049 - narrow * 0.022) * fieldHeight, 0.28,
      motion.tipBend.value, motion.tipPitch.value, 0.075)
    pose.time = motion.elapsed
    pose.motion = motion.strength
    pose.twist = motion.wristTwist.value

    const restSpikeLength = pose.neck.distanceTo(pose.belly) + pose.belly.distanceTo(pose.tip)
    headInertia.apply(pose)
    keepSpikeInFrame()
    extendStalkToFrame()
    plant.update(pose, restSpikeLength)
    renderer.render(scene, camera)
  }

  function resize(width: number, height: number, qualityScale: number) {
    if (camera.aspect !== width / height) headInertia.reset()
    // 由视口宽高比连续调整取景范围，横竖屏切换时维持穗头与画面的比例。
    narrow = MathUtils.clamp((1.4 - width / height) / 0.82, 0, 1)
    fieldWidth = 10 - 3 * narrow
    fieldHeight = fieldWidth * height / width
    measureFrontView()
    camera.aspect = width / height
    camera.fov = MathUtils.radToDeg(2 * Math.atan(fieldHeight / (2 * cameraDistance)))
    camera.updateProjectionMatrix()

    // 普通屏幕稍微超采样可减少细芒闪烁；限制像素总量以控制高分辨率设备的负载。
    const targetRatio = Math.max(1.25, window.devicePixelRatio || 1)
    const ratio = Math.min(targetRatio, 1.7, Math.sqrt(1550000 / (width * height))) * qualityScale
    renderer.setPixelRatio(ratio)
    renderer.setSize(width, height, false)
  }

  let disposed = false
  function dispose() {
    if (disposed) return
    disposed = true
    function release() {
      vrFloor.dispose()
      plant.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      scene.clear()
    }
    // 先让设备释放自己的帧缓冲。仅等待授权（尚未接管画布）时可立即销毁渲染器。
    if (xr?.ownsCanvas) {
      void xr.dispose().catch(error => console.warn('结束沉浸会话失败', error)).finally(release)
    } else {
      void xr?.dispose()
      release()
    }
  }
  return { resize, render, xr, dispose }
}
