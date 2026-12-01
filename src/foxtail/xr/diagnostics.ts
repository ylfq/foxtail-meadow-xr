import type { ImmersiveMode } from './session'

type ControllerSide = 'left' | 'right'

interface ControllerReading {
  source?: XRInputSource
  firstPose?: XRRigidTransform
  framePose?: XRPose
  poseSpace?: 'grip' | 'aim'
  travel: number
  rotation: number
  buttonPeaks: number[]
  axisPeaks: number[]
}

function controllerReading(): ControllerReading {
  return { travel: 0, rotation: 0, buttonPeaks: [], axisPeaks: [] }
}

function findController(sources: XRInputSourceArray, side: ControllerSide) {
  for (const input of sources) {
    if (input.handedness === side && input.targetRayMode === 'tracked-pointer' && !input.hand) return input
  }
}

function sampleController(
  reading: ControllerReading,
  frame: XRFrame,
  reference: XRReferenceSpace,
  side: ControllerSide,
) {
  const source = findController(frame.session.inputSources, side)
  if (reading.source !== source) reading.firstPose = undefined
  reading.source = source
  reading.framePose = undefined
  if (!source) return

  const grip = source.gripSpace && frame.getPose(source.gripSpace, reference)
  const pose = grip ?? frame.getPose(source.targetRaySpace, reference)
  if (pose) {
    reading.framePose = pose
    const poseSpace = grip ? 'grip' : 'aim'
    if (reading.poseSpace !== poseSpace) reading.firstPose = undefined
    reading.poseSpace = poseSpace
    const first = reading.firstPose ??= pose.transform
    const { position, orientation } = pose.transform
    reading.travel = Math.max(reading.travel, Math.hypot(
      position.x - first.position.x,
      position.y - first.position.y,
      position.z - first.position.z,
    ))
    const rotationDot = orientation.x * first.orientation.x + orientation.y * first.orientation.y
      + orientation.z * first.orientation.z + orientation.w * first.orientation.w
    const degrees = 2 * Math.acos(Math.min(1, Math.abs(rotationDot))) * 180 / Math.PI
    reading.rotation = Math.max(reading.rotation, degrees)
  }
  source.gamepad?.buttons.forEach((button, index) => {
    reading.buttonPeaks[index] = Math.max(reading.buttonPeaks[index] ?? 0, button.value, Number(button.pressed))
  })
  source.gamepad?.axes.forEach((axis, index) => {
    reading.axisPeaks[index] = Math.max(reading.axisPeaks[index] ?? 0, Math.abs(axis))
  })
}

const format = (value: number) => value.toFixed(2)

function describeController(label: string, reading: ControllerReading) {
  const { source, framePose, poseSpace, travel, rotation, buttonPeaks, axisPeaks } = reading
  const gamepad = source?.gamepad
  const device = source?.profiles[0] ?? (source ? '已连接' : '当前未连接')
  let pose = '当前无位姿'
  if (framePose) {
    const { position, orientation } = framePose.transform
    const xyz = [position.x, position.y, position.z].map(format).join(', ')
    const quaternion = [orientation.x, orientation.y, orientation.z, orientation.w].map(format).join(', ')
    pose = `${poseSpace} · 位置 (${xyz}) 米 · 朝向 (${quaternion})`
  }
  const buttons = buttonPeaks.map((peak, index) => `B${index} ${format(gamepad?.buttons[index]?.value ?? 0)} / ${format(peak)}`)
  const axes = axisPeaks.map((peak, index) => `A${index} ${format(gamepad?.axes[index] ?? 0)} / ${format(peak)}`)
  return [
    `${label} · ${device}${gamepad?.mapping ? ` · ${gamepad.mapping}` : ''}`,
    `${pose} · 最大位移 ${format(travel)} 米 / 最大转角 ${rotation.toFixed(0)}°`,
    `按键（当前 / 峰值）${buttons.join(' · ') || '未读取'}`,
    `轴（当前 / 绝对峰值）${axes.join(' · ') || '未读取'}`,
  ].join('\n')
}

/** 仅诊断视图采样双手柄，保留本次会话中的最大值以便退出后验收。 */
export function createXRDiagnostics(mode: ImmersiveMode, blend: string, publish: (report: string) => void) {
  const left = controllerReading(), right = controllerReading()
  let frames = 0
  let lastReport = -Infinity

  function publishReport(ended: boolean) {
    publish([
      `${mode} · ${blend} · ${ended ? '已退出' : '会话中'} · 有效帧数 ${frames}`,
      describeController('左手柄', left),
      describeController('右手柄', right),
    ].join('\n\n'))
  }

  return {
    sample(frame: XRFrame, reference: XRReferenceSpace, time: number) {
      sampleController(left, frame, reference, 'left')
      sampleController(right, frame, reference, 'right')
      frames++
      if (time - lastReport >= 100) {
        lastReport = time
        publishReport(false)
      }
    },
    resetPoses() {
      left.firstPose = undefined
      right.firstPose = undefined
    },
    finish() { publishReport(true) },
  }
}
