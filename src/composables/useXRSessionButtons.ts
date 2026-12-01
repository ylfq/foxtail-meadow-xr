import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'
import type { ImmersiveMode } from '../foxtail/xr/session'

interface XRScene {
  enterXR(mode: ImmersiveMode): Promise<void>
  exitXR(): Promise<void>
}

export const immersiveLabels = { 'immersive-ar': 'AR', 'immersive-vr': 'VR' } as const
export const immersiveModes = ['immersive-ar', 'immersive-vr'] as const

/** 分别探测 AR 和 VR。两种入口共享切换状态，避免同时请求沉浸会话。 */
export function useXRSessionButtons(scene: Ref<XRScene | undefined>, notify: (message: string) => void) {
  const supported = ref<Record<ImmersiveMode, boolean>>({ 'immersive-ar': false, 'immersive-vr': false })
  const presenting = ref<ImmersiveMode | null>(null)
  const pending = ref<ImmersiveMode | null>(null)
  const supportMessage = ref('正在检查 WebXR…')
  let xr: XRSystem | undefined
  let probe = 0
  let disposed = false

  async function checkSupport() {
    const system = xr
    if (!system || disposed) return
    const current = ++probe
    const statuses = await Promise.allSettled(immersiveModes.map(async mode => system.isSessionSupported(mode)))
    if (disposed || current !== probe) return
    supportMessage.value = immersiveModes.map((mode, index) => {
      const status = statuses[index]!
      const available = status.status === 'fulfilled' && status.value
      supported.value[mode] = available
      return status.status === 'fulfilled'
        ? `${mode} ${available ? '可用' : '不可用'}`
        : `${mode} 检测失败（${status.reason instanceof Error ? status.reason.name : '未知错误'}）`
    }).join(' · ')
  }

  function setPresenting(active: boolean, mode: ImmersiveMode) {
    if (disposed) return
    presenting.value = active ? mode : null
    if (!active) void checkSupport()
  }

  async function toggleXR(mode: ImmersiveMode) {
    const target = scene.value
    if (!target || pending.value || (presenting.value && presenting.value !== mode)) return
    const exiting = presenting.value === mode
    if (!exiting && !supported.value[mode]) return
    const label = immersiveLabels[mode]
    pending.value = mode
    try {
      // 请求必须在点击的同步调用链内发起，以保留 WebXR 所需的用户激活状态。
      if (exiting) await target.exitXR()
      else await target.enterXR(mode)
      // 以会话事件为准，设备系统菜单也可以结束体验。
    } catch (error) {
      if (disposed) return
      const name = error instanceof Error ? error.name : ''
      if (exiting) notify(`请使用设备的系统菜单退出 ${label}。`)
      else if (name === 'PassthroughUnavailableError') notify('设备未提供现实视野，请开启透视或换用支持 AR 的设备。')
      else if (name === 'NotAllowedError' || name === 'SecurityError') notify(`请允许此页面使用 ${label}，然后重试。`)
      else if (name === 'InvalidStateError') notify(`请先结束正在运行的沉浸体验，再进入 ${label}。`)
      else if (name === 'NotSupportedError') notify(`当前设备或浏览器无法开启沉浸式 ${label}。`)
      else notify(`未能进入 ${label}，请确认设备已就绪后重试。`)
      void checkSupport()
    } finally {
      if (!disposed) pending.value = null
    }
  }

  onMounted(() => {
    if (!window.isSecureContext) {
      supportMessage.value = 'WebXR 需要 HTTPS 或 localhost'
      return
    }
    if (!navigator.xr) {
      supportMessage.value = '浏览器未提供 WebXR 接口'
      return
    }
    xr = navigator.xr
    xr.addEventListener('devicechange', checkSupport)
    window.addEventListener('focus', checkSupport)
    void checkSupport()
  })
  onBeforeUnmount(() => {
    disposed = true
    xr?.removeEventListener('devicechange', checkSupport)
    window.removeEventListener('focus', checkSupport)
  })
  return { supported, presenting, pending, supportMessage, toggleXR, setPresenting }
}
