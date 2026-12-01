import { MathUtils, Quaternion, Vector3 } from 'three'
import type { Foxtail3DPose } from '../../foxtail3d'

// 从握点到穗尖约 36 厘米。flex 表示柔软程度，0 会完全随腕运动，1 保留全部惯性。
const stemLength = 0.205
const segments = [
  { length: 0.078, frequency: 18.5, flex: 0.70 },
  { length: 0.074, frequency: 13.5, flex: 1 },
] as const
const windAngles = [0, 0.018, 0.043]
const localForward = new Vector3(0, 0, -1)

/** 右手握持的六自由度采样。所有位置均在传入的 XR 参考空间中，以米为单位。 */
export function createXRHandMotion() {
  const gripRight = new Vector3()
  const pose: Foxtail3DPose = {
    grip: new Vector3(), neck: new Vector3(), belly: new Vector3(), tip: new Vector3(),
    time: 0, motion: 0, twist: 0, straightStem: true, gripRight,
  }
  const points = [pose.belly, pose.tip]
  const velocities = segments.map(() => new Vector3())
  const grip = new Vector3()
  const rotation = new Quaternion()
  const rayDirection = new Vector3()
  const rayInGrip = new Vector3()
  const aimCorrection = new Quaternion()
  const lastGrip = new Vector3()
  const lastRotation = new Quaternion()
  const lastTip = new Vector3()
  const wristTurn = new Quaternion()
  const carried = new Vector3()
  const indexTip = new Vector3(), thumbTip = new Vector3()
  const axis = new Vector3(), delta = new Vector3(), target = new Vector3()
  let lastSource: XRInputSource | undefined
  let lastReference: XRReferenceSpace | undefined
  let lastWasSkeleton = false
  let usingSkeleton = false
  let pressure = 0
  let desiredPressure = 0
  let eventSession: XRSession | undefined
  let squeezedSource: XRInputSource | undefined

  function squeezeStart(event: XRInputSourceEvent) {
    if (event.inputSource.handedness === 'right') squeezedSource = event.inputSource
  }
  function squeezeEnd(event: XRInputSourceEvent) {
    if (event.inputSource === squeezedSource) squeezedSource = undefined
  }
  function watchSqueeze(session?: XRSession) {
    if (session === eventSession) return
    eventSession?.removeEventListener('squeezestart', squeezeStart)
    eventSession?.removeEventListener('squeezeend', squeezeEnd)
    squeezedSource = undefined
    eventSession = session
    // 没有模拟握把值的控制器也可能提供 WebXR 的离散 squeeze 事件。
    session?.addEventListener('squeezestart', squeezeStart)
    session?.addEventListener('squeezeend', squeezeEnd)
  }

  function readJoint(frame: XRFrame, reference: XRReferenceSpace, hand: XRHand, joint: XRHandJoint, out: Vector3) {
    const space = hand.get(joint)
    const jointPose = space && frame.getJointPose?.(space, reference)
    if (jointPose) out.copy(jointPose.transform.position)
    return jointPose
  }

  function readSkeleton(frame: XRFrame, reference: XRReferenceSpace, hand: XRHand) {
    const index = readJoint(frame, reference, hand, 'index-finger-tip', indexTip)
    const thumb = readJoint(frame, reference, hand, 'thumb-tip', thumbTip)
    if (!index || !thumb) return false

    // 指尖中点在松握、捏紧间连续移动。用指腹表面间隙计算力度，避免指尖半径造成误差。
    grip.addVectors(indexTip, thumbTip).multiplyScalar(0.5)
    const gap = indexTip.distanceTo(thumbTip) - (index.radius ?? 0.008) - (thumb.radius ?? 0.008)
    desiredPressure = 1 - MathUtils.smoothstep(gap, 0.002, 0.039)

    return true
  }

  function readSource(frame: XRFrame, reference: XRReferenceSpace, source: XRInputSource) {
    const ray = frame.getPose(source.targetRaySpace, reference)
    if (!ray) return false
    rotation.copy(ray.transform.orientation)
    rayDirection.copy(localForward).applyQuaternion(rotation)
    const native = source.gripSpace && frame.getPose(source.gripSpace, reference)
    if (native) {
      // 在握柄局部空间将前向转到射线方向，同时保留手柄自身的滚转。
      aimCorrection.copy(native.transform.orientation).invert()
      rayInGrip.copy(rayDirection).applyQuaternion(aimCorrection)
      aimCorrection.setFromUnitVectors(localForward, rayInGrip)
      rotation.copy(native.transform.orientation).multiply(aimCorrection)
    }
    usingSkeleton = !!source.hand && readSkeleton(frame, reference, source.hand)
    if (usingSkeleton) return true
    if (!native) return false
    grip.copy(native.transform.position)
    const gamepad = source.gamepad
    const squeeze = gamepad?.mapping === 'xr-standard' ? gamepad.buttons[1] : undefined
    desiredPressure = squeeze?.value ?? Number(squeezedSource === source)
    return true
  }

  function rightSource(frame: XRFrame, reference: XRReferenceSpace) {
    // 多个设备共存时优先可追踪的右手关节；单左手或仅有注视射线时不显示植物。
    const sources = frame.session.inputSources
    for (const source of sources) {
      if (source.handedness === 'right' && source.hand && readSource(frame, reference, source)) return source
    }
    for (const source of sources) {
      if (source.handedness === 'right' && !source.hand && readSource(frame, reference, source)) return source
    }
  }

  // 穗头随握点平移和转动，越靠近穗尖继承得越少，让弹簧处理剩余的惯性偏移。
  function carryWithWrist() {
    wristTurn.copy(lastRotation).invert().premultiply(rotation)
    for (let i = 0; i < segments.length; i++) {
      const point = points[i]!
      carried.copy(point).sub(lastGrip).applyQuaternion(wristTurn).add(grip)
      point.lerp(carried, 1 - segments[i]!.flex)
    }
  }

  function advance(dt: number, wind: number, snap: boolean, stillness: number) {
    pressure = snap ? desiredPressure : MathUtils.lerp(pressure, desiredPressure, 1 - Math.exp(-dt * 19))
    const windAngle = windAngles[wind] ?? 0
    let parent = pose.neck
    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i]!
      const point = points[i]!
      const velocity = velocities[i]!
      axis.copy(rayDirection)
      // 松握时由重力压低穗身。捏紧后，穗头的自重仍使最柔软的末段稍稍下垂。
      const sag = (1 - pressure) * 0.30 + 0.025 * segment.flex
      axis.y -= sag * segment.flex
      axis.x += windAngle * 1.9 * segment.flex * Math.sin(pose.time * 1.8 - (i + 1) * 0.5)
      axis.normalize()
      target.copy(parent).addScaledVector(axis, segment.length)
      if (snap) {
        point.copy(target)
        velocity.set(0, 0, 0)
      } else {
        const speed = segment.frequency * (0.83 + 0.55 * pressure)
        // 急停后允许穗头越过静止位置再回摆，握紧时回摆收敛得更快。
        const headDamping = (0.035 - 0.15 * pose.motion + 0.065 * stillness) * segment.flex
        const damping = 2 * (0.49 + 0.15 * pressure + headDamping) * speed
        delta.subVectors(target, point).multiplyScalar(speed * speed).addScaledVector(velocity, -damping)
        velocity.addScaledVector(delta, dt)
        point.addScaledVector(velocity, dt)
        // 基部允许的挠度很小，穗尖可偏得更远。恢复段长后，快速甩腕也不会拉长草茎。
        const maxBend = segment.length * segment.flex * (0.80 - 0.14 * pressure)
        delta.subVectors(point, target).clampLength(0, maxBend)
        delta.addScaledVector(axis, segment.length).setLength(segment.length)
        point.copy(parent).add(delta)
      }
      parent = point
    }
  }

  return {
    /** dt 为相邻 XR 帧的实际秒数。缺少有效右手返回 null，调用方据此隐藏模型。 */
    sample(frame: XRFrame, reference: XRReferenceSpace, dt: number, wind: number): Foxtail3DPose | null {
      watchSqueeze(frame.session)
      const source = rightSource(frame, reference)
      if (!source) {
        lastSource = undefined
        return null
      }
      const distance = grip.distanceTo(lastGrip)
      const angle = rotation.angleTo(lastRotation)
      const snap = source !== lastSource || reference !== lastReference || usingSkeleton !== lastWasSkeleton
        || !(dt > 0 && dt <= 0.15) || distance > 0.22 || angle > Math.PI * 0.55
      lastSource = source
      lastReference = reference
      lastWasSkeleton = usingSkeleton
      lastTip.copy(pose.tip)
      if (!snap) carryWithWrist()
      lastGrip.copy(grip)
      lastRotation.copy(rotation)
      pose.grip.copy(grip)
      gripRight.set(1, 0, 0).applyQuaternion(rotation)
      pose.neck.copy(grip).addScaledVector(rayDirection, stemLength)
      if (snap) {
        pose.time = 0
        pose.motion = 0
        advance(0, wind, true, 1)
      } else {
        // 将手腕转速折算为茎顶的线速度（米/秒），原地转腕也能驱动穗头。
        const wristSpeed = (distance + angle * stemLength) / dt
        const stillness = 1 - MathUtils.smoothstep(wristSpeed, 0.015, 0.12)
        const steps = Math.ceil(dt * 120)
        const substep = dt / steps
        for (let step = 0; step < steps; step++) {
          pose.time += substep
          advance(substep, wind, false, stillness)
        }
        const energy = Math.min(1, (distance * 0.65 + angle * 0.07 + lastTip.distanceTo(pose.tip) * 0.20) / dt)
        pose.motion = MathUtils.lerp(pose.motion, energy, 1 - Math.exp(-dt * 12))
      }
      return pose
    },
    /** 进入、退出会话或重置参考空间时清空追踪历史，并释放会话监听。 */
    reset() {
      lastSource = undefined
      lastReference = undefined
      watchSqueeze()
    },
  }
}
