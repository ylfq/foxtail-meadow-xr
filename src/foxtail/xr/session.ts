import type { WebGLRenderer } from 'three'
import type { Foxtail3DPose } from '../../foxtail3d'
import { createXRHandMotion } from './handMotion'
import { createXRDiagnostics } from './diagnostics'
import { createVRBaseLayer, type VRBaseLayer } from './baseLayer'

export type ImmersiveMode = 'immersive-ar' | 'immersive-vr'

/** 沉浸会话与桌面共用画布。设备接管时暂停桌面动画，退出时恢复原取景。 */
export interface XRHooks {
  getWind(): number
  pauseDesktop(): void
  resumeDesktop(): void
  onPresenting(value: boolean, mode: ImmersiveMode): void
  onHolding(value: boolean): void
  onMotion?(strength: number): void
  onDiagnostics?(report: string): void
}

interface XRDisplay {
  prepare(mode: ImmersiveMode, floorSpace: boolean): void
  draw(pose: Foxtail3DPose | null, baseLayer: VRBaseLayer | undefined, views: readonly XRView[]): void
  restore(): void
}

/** 管理沉浸会话的显示、右手追踪与退出。每一帧只采样一次，共给各视图使用。 */
export function createXRSession(renderer: WebGLRenderer, hooks: XRHooks, display: XRDisplay) {
  const hand = createXRHandMotion()
  let session: XRSession | null = null
  let mode: ImmersiveMode | undefined
  let baseLayer: VRBaseLayer | undefined
  let vrFrameId: number | undefined
  let diagnostics: ReturnType<typeof createXRDiagnostics> | undefined
  let listeners: AbortController | undefined
  let opening: Promise<void> | undefined
  let closing: Promise<void> | undefined
  let cancelled = false
  let disposed = false
  let presenting = false
  let tracked = false
  let previousTime: number | undefined
  let lastEmission = 0
  let lastStrength = 0

  function clearTrackedState() {
    previousTime = undefined
    if (tracked) hooks.onHolding(false)
    if (lastStrength) hooks.onMotion?.(0)
    tracked = false
    lastStrength = lastEmission = 0
  }

  function resetTracking() {
    hand.reset()
    diagnostics?.resetPoses()
    clearTrackedState()
  }

  function frameLoop(time: number, frame: XRFrame) {
    // Three.js 在切换动画时钟的间隙可能发出普通窗口帧，只有 XRFrame 能读取手势。
    if (!frame || !presenting || disposed || frame.session !== session) return
    const space = baseLayer?.referenceSpace ?? renderer.xr.getReferenceSpace()
    const viewer = space && frame.getViewerPose(space)
    if (!space || !viewer) {
      resetTracking()
      return
    }
    if (frame.session.visibilityState !== 'visible') {
      resetTracking()
      if (frame.session.visibilityState === 'visible-blurred') display.draw(null, baseLayer, viewer.views)
      return
    }
    diagnostics?.sample(frame, space, time)
    const dt = previousTime === undefined ? 0 : (time - previousTime) / 1000
    previousTime = time
    const pose = hand.sample(frame, space, dt, hooks.getWind())
    display.draw(pose, baseLayer, viewer.views)
    if (!pose) {
      // 姿态采样器会标记跟踪中断，保留会话级握把监听，避免寻找右手时逐帧重新绑定。
      clearTrackedState()
      return
    }
    if (!tracked) hooks.onHolding(true)
    tracked = true
    if (hooks.onMotion && time - lastEmission > 70 && Math.abs(pose.motion - lastStrength) > 0.008) {
      lastEmission = time
      lastStrength = pose.motion
      hooks.onMotion(lastStrength)
    }
  }

  function restoreDesktop() {
    listeners?.abort()
    listeners = undefined
    renderer.setAnimationLoop(null)
    renderer.xr.enabled = false
    if (vrFrameId !== undefined) session?.cancelAnimationFrame(vrFrameId)
    vrFrameId = undefined
    baseLayer?.dispose()
    baseLayer = undefined
    session = null
    resetTracking()
    display.restore()
    diagnostics?.finish()
    diagnostics = undefined
    if (presenting && mode) hooks.onPresenting(false, mode)
    mode = undefined
    presenting = false
    if (!disposed) hooks.resumeDesktop()
  }

  function endSession(active: XRSession) {
    closing ??= active.end().finally(() => { closing = undefined })
    return closing
  }

  async function start(system: XRSystem, requestedMode: ImmersiveMode) {
    // 此调用必须直接承接按钮点击。先等待设备检测会丢失浏览器要求的用户激活。
    const active = await (requestedMode === 'immersive-ar'
      ? system.requestSession(requestedMode, { optionalFeatures: ['local-floor', 'hand-tracking'] })
      : system.requestSession(requestedMode))
    if (cancelled || disposed) {
      await active.end()
      return
    }
    // 摄像头透视用透明度合成，光学透视用加色合成。先确认能看见现实，再交出画布。
    if (requestedMode === 'immersive-ar' && active.environmentBlendMode !== 'alpha-blend' && active.environmentBlendMode !== 'additive') {
      await active.end().catch(error => console.warn('关闭不支持透视的会话失败', error))
      throw new DOMException('AR_OPAQUE', 'PassthroughUnavailableError')
    }
    session = active
    listeners = new AbortController()
    const events = { signal: listeners.signal }
    try {
      hooks.pauseDesktop()
      const floorSpace = requestedMode === 'immersive-ar' && (active.enabledFeatures?.includes('local-floor') ?? false)
      display.prepare(requestedMode, floorSpace)
      if (requestedMode === 'immersive-vr') {
        active.addEventListener('end', restoreDesktop, events)
        const layer = await createVRBaseLayer(renderer, active)
        if (session !== active) {
          layer.dispose()
          return
        }
        baseLayer = layer
      } else {
        renderer.xr.enabled = true
        renderer.xr.setReferenceSpaceType(floorSpace ? 'local-floor' : 'local')
        renderer.setAnimationLoop(frameLoop)
        const connected = renderer.xr.setSession(active)
        // Three.js 必须先恢复帧缓冲与像素比，我们才能按当前桌面尺寸重新绘制。
        active.addEventListener('end', restoreDesktop, events)
        await connected
      }
      if (session !== active) return
      if (disposed || cancelled) {
        await endSession(active)
        return
      }
      const space = baseLayer?.referenceSpace ?? renderer.xr.getReferenceSpace()
      space?.addEventListener('reset', resetTracking, events)
      active.addEventListener('visibilitychange', resetTracking, events)
      presenting = true
      if (hooks.onDiagnostics) diagnostics = createXRDiagnostics(requestedMode, active.environmentBlendMode, hooks.onDiagnostics)
      if (requestedMode === 'immersive-vr') {
        const vrFrame: XRFrameRequestCallback = (time, frame) => {
          if (session !== active || disposed) return
          vrFrameId = active.requestAnimationFrame(vrFrame)
          frameLoop(time, frame)
        }
        vrFrameId = active.requestAnimationFrame(vrFrame)
      }
      hooks.onPresenting(true, requestedMode)
    } catch (error) {
      if (session === active) {
        try { await endSession(active) } finally {
          if (session === active) restoreDesktop()
        }
      }
      throw error
    }
  }

  function enter(requestedMode: ImmersiveMode) {
    if (disposed) return Promise.reject(new Error('三维场景已关闭'))
    if (closing) return Promise.reject(new Error('正在退出沉浸会话，请稍后重试'))
    if (opening || session) {
      if (mode !== requestedMode) return Promise.reject(new DOMException('已有另一种沉浸会话', 'InvalidStateError'))
      return opening ?? Promise.resolve()
    }
    if (!window.isSecureContext) return Promise.reject(new DOMException('沉浸会话需要 HTTPS 或 localhost', 'SecurityError'))
    if (!navigator.xr) return Promise.reject(new DOMException('当前浏览器无法使用 WebXR', 'NotSupportedError'))
    cancelled = false
    mode = requestedMode
    opening = start(navigator.xr, requestedMode).finally(() => {
      opening = undefined
      if (!session) mode = undefined
    })
    return opening
  }

  async function exit() {
    cancelled = true
    // 授权弹窗尚未返回时，start 会在授权完成后直接结束新会话。
    if (!session) return
    // 连接中不能销毁 Three.js 正在使用的图层；start 会在初始化完成后处理取消。
    if (opening) await opening.catch(() => {})
    if (session) await endSession(session)
  }

  return {
    enter, exit, resetTracking,
    get ownsCanvas() { return session !== null },
    get presenting() { return presenting },
    dispose() {
      disposed = true
      return exit().finally(() => { if (session) restoreDesktop() })
    },
  }
}
