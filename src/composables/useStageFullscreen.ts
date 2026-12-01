import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'

/** 管理场景容器的全屏状态。组件卸载时移除对 document 的监听。 */
export function useStageFullscreen(stage: Ref<HTMLElement | undefined>) {
  const immersive = ref(false)

  function syncFullscreen() {
    // Esc 或浏览器自带控件也能退出原生全屏，显示状态以实际全屏元素为准。
    immersive.value = document.fullscreenElement === stage.value
  }

  function handleEscape(event: KeyboardEvent) {
    if (event.key === 'Escape' && !document.fullscreenElement) immersive.value = false
  }

  async function toggleFullscreen() {
    if (document.fullscreenElement) {
      await document.exitFullscreen()
    } else if (!immersive.value && stage.value?.requestFullscreen) {
      try {
        await stage.value.requestFullscreen()
      } catch {
        // 嵌入式浏览器可能拒绝全屏请求，此时让场景用 CSS 铺满当前视口。
        immersive.value = true
      }
    } else {
      immersive.value = !immersive.value
    }
  }

  onMounted(() => {
    document.addEventListener('fullscreenchange', syncFullscreen)
    document.addEventListener('keydown', handleEscape)
  })
  onBeforeUnmount(() => {
    document.removeEventListener('fullscreenchange', syncFullscreen)
    document.removeEventListener('keydown', handleEscape)
  })
  return { immersive, toggleFullscreen }
}
