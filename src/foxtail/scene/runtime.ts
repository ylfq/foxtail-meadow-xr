import { bindSceneInput } from './input'
import { FoxtailMotion } from './motion'
import { createFoxtailRenderer } from './renderer'
import type { ImmersiveMode } from '../xr/session'

/** restoring 会自动等待 WebGL 恢复；unavailable 时宿主可提供手动重试。 */
export type SceneStatus = 'loading' | 'ready' | 'restoring' | 'unavailable'

/** 宿主提供初始风力（0～2）和视角模式，通过回调订阅各实例自己的状态。 */
export interface SceneOptions {
  /** 初始风力，0 为无风、1 为微风、2 为和风。 */
  wind: number
  /** true 为旋转观察，false 为第一人称手持。 */
  orbit: boolean
  onHolding(held: boolean): void
  /** 平滑后的摇动强度，范围为 0～1。 */
  onMotion?(strength: number): void
  onStatus(status: SceneStatus): void
  /** 现实透视成功启动或结束时通知宿主，设备的系统退出操作也会触发。 */
  onARChange?(presenting: boolean): void
  /** @deprecated 请改用 onARChange。只提供旧回调时，仍会收到透视会话的状态。 */
  onVRChange?(presenting: boolean): void
  onXRChange?(presenting: boolean, mode: ImmersiveMode): void
  onXRDiagnostics?(report: string): void
}

/**
 * 将输入、动力学与 WebGL 视图挂到一块画布。每个实例拥有独立的动画循环、
 * 尺寸观察器和事件监听；宿主移除画布前应调用 dispose。
 */
export function mountFoxtailScene(canvas: HTMLCanvasElement, options: SceneOptions) {
  const motion = new FoxtailMotion(options.orbit)
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const listeners = new AbortController()
  const eventOptions = { signal: listeners.signal }
  let view: ReturnType<typeof createFoxtailRenderer> | undefined
  let status: SceneStatus = 'loading'
  let wind = options.wind
  let visible = true
  let disposed = false
  let qualityScale = 1
  let qualityPrevious = 0
  let qualityFrames = 0
  let slowFrames = 0
  let frame = 0
  let previousFrame = 0
  let lastStrength = 0
  let lastEmission = 0

  const input = bindSceneInput(canvas, {
    enabled: () => status === 'ready' && !view?.xr?.ownsCanvas,
    beginDrag: temporaryOrbit => motion.beginDrag(temporaryOrbit),
    drag: (dx, dy) => motion.drag(dx, dy),
    endDrag: () => motion.endDrag(),
    holding: options.onHolding,
  })

  function setStatus(next: SceneStatus) {
    status = next
    options.onStatus(next)
  }

  function resize() {
    const { width, height } = canvas.getBoundingClientRect()
    if (!width || !height) return
    input.setSize(width, height)
    if (!view || status === 'restoring' || view.xr?.ownsCanvas) return
    view.resize(width, height, qualityScale)
    view.render(motion)
  }

  function animate(now: number) {
    frame = 0
    if (!view || status !== 'ready' || document.hidden || !visible || view.xr?.ownsCanvas) return
    const frameTime = previousFrame ? (now - previousFrame) / 1000 : 1 / 60
    previousFrame = now
    // RAF 时间戳单位为毫秒。单帧最多追算 60 ms，并拆短步以保持弹簧积分稳定。
    let remaining = Math.min(frameTime, 0.06)
    while (remaining > 0.000001) {
      const dt = Math.min(remaining, 1 / 120)
      motion.advance(dt, input.state, wind, reducedMotion.matches)
      remaining -= dt
    }
    view.render(motion)

    // 仅在强度有明显变化时通知宿主。
    if (options.onMotion && now - lastEmission > 70 && Math.abs(motion.strength - lastStrength) > 0.008) {
      lastStrength = motion.strength
      lastEmission = now
      options.onMotion(lastStrength)
    }

    // 在足够长的采样窗口内统计慢帧，偶发的单帧卡顿不降低画质。
    if (now - qualityPrevious > 1800 && qualityFrames > 28) {
      if (slowFrames / qualityFrames > 0.5 && qualityScale > 0.66) {
        qualityScale = Math.max(0.65, qualityScale * 0.84)
        const { width, height } = canvas.getBoundingClientRect()
        if (width && height) view.resize(width, height, qualityScale)
      }
      qualityFrames = slowFrames = 0
      qualityPrevious = now
    }
    qualityFrames++
    if (frameTime > 0.034) slowFrames++
    frame = requestAnimationFrame(animate)
  }

  function refreshLoop() {
    cancelAnimationFrame(frame)
    frame = previousFrame = qualityFrames = slowFrames = 0
    qualityPrevious = performance.now()
    if (!disposed && status === 'ready' && visible && !document.hidden && !view?.xr?.ownsCanvas) {
      frame = requestAnimationFrame(animate)
    } else {
      input.clear()
    }
  }

  function contextLost(event: Event) {
    // 阻止默认处理后，浏览器可以恢复同一个上下文，Three.js 会重建其 GPU 资源。
    event.preventDefault()
    setStatus('restoring')
    // makeXRCompatible 在切换显卡时也会短暂丢失上下文。仅终止已成功呈现的会话。
    if (view?.xr?.presenting) void view.xr.exit().catch(error => console.warn('结束沉浸会话失败', error))
    refreshLoop()
  }

  function contextRestored() {
    setStatus('ready')
    resize()
    refreshLoop()
  }

  function initialize() {
    if (disposed || view) return
    try {
      view = createFoxtailRenderer(canvas, {
        getWind: () => wind,
        pauseDesktop() {
          refreshLoop()
          lastStrength = lastEmission = 0
          options.onMotion?.(0)
        },
        resumeDesktop() {
          if (disposed) return
          resize()
          refreshLoop()
        },
        onPresenting(value, mode) {
          if (disposed) return
          if (mode === 'immersive-ar') (options.onARChange ?? options.onVRChange)?.(value)
          options.onXRChange?.(value, mode)
        },
        onHolding(value) { if (!disposed) options.onHolding(value) },
        onMotion: options.onMotion && (value => { if (!disposed) options.onMotion?.(value) }),
        onDiagnostics: options.onXRDiagnostics && (report => { if (!disposed) options.onXRDiagnostics?.(report) }),
      })
      resize()
      // 在 Three.js 的内部恢复监听之后注册；此处收到恢复通知时已可重新绘制。
      canvas.addEventListener('webglcontextlost', contextLost, eventOptions)
      canvas.addEventListener('webglcontextrestored', contextRestored, eventOptions)
      setStatus('ready')
      refreshLoop()
    } catch (cause) {
      console.error('无法创建三维狗尾草场景', cause)
      view?.dispose()
      view = undefined
      setStatus('unavailable')
    }
  }

  const resizeObserver = new ResizeObserver(resize)
  const visibilityObserver = new IntersectionObserver(([entry]) => {
    if (!entry || visible === entry.isIntersecting) return
    visible = entry.isIntersecting
    refreshLoop()
  })
  resizeObserver.observe(canvas)
  visibilityObserver.observe(canvas)
  document.addEventListener('visibilitychange', refreshLoop, eventOptions)
  initialize()

  /** 在按钮点击回调内直接调用，以便浏览器验证用户激活并请求沉浸权限。 */
  function enterXR(mode: ImmersiveMode) {
    if (!view?.xr || disposed || status !== 'ready') return Promise.reject(new Error('三维场景尚未就绪'))
    return view.xr.enter(mode)
  }
  /** 退出沉浸会话，恢复同一株狗尾草的桌面动画和拖动交互。 */
  function exitXR() { return view?.xr?.exit() ?? Promise.resolve() }
  const enterAR = () => enterXR('immersive-ar')

  return {
    retry: initialize,
    enterXR, exitXR, enterAR, exitAR: exitXR,
    /** @deprecated 请改用 enterAR。旧入口也会申请现实透视。 */
    enterVR: enterAR,
    /** @deprecated 请改用 exitAR。旧入口也会退出透视会话。 */
    exitVR: exitXR,
    setWind(value: number) { wind = value },
    setOrbit(active: boolean) {
      input.clear()
      motion.setOrbit(active)
    },
    reset() {
      input.clear()
      motion.reset()
      lastStrength = lastEmission = 0
      options.onMotion?.(0)
      if (view?.xr?.ownsCanvas) view.xr.resetTracking()
      else if (status === 'ready') view?.render(motion)
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(frame)
      visibilityObserver.disconnect()
      resizeObserver.disconnect()
      listeners.abort()
      input.dispose()
      // 先断开 DOM 回调，再释放上下文，防止主动释放被误判成设备故障。
      view?.dispose()
      view = undefined
    },
  }
}
