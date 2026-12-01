<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { mountFoxtailScene, type SceneStatus } from '../foxtail/scene/runtime'
import type { ImmersiveMode } from '../foxtail/xr/session'

const props = withDefaults(defineProps<{ wind: number; orbit?: boolean; xrDebug?: boolean }>(), { orbit: false })
const emit = defineEmits<{
  holding: [held: boolean]
  motion: [strength: number]
  availability: [available: boolean]
  arChange: [presenting: boolean]
  /** 兼容使用旧版组件监听沉浸状态的宿主。 */
  vrChange: [presenting: boolean]
  xrChange: [presenting: boolean, mode: ImmersiveMode]
  xrDiagnostics: [report: string]
}>()
const surface = ref<HTMLCanvasElement>()
const status = ref<SceneStatus>('loading')
let runtime: ReturnType<typeof mountFoxtailScene> | undefined

// 组件将父级选项和事件接到三维场景，画布的输入监听随场景一并挂载和释放。
onMounted(() => {
  runtime = mountFoxtailScene(surface.value!, {
    wind: props.wind,
    orbit: props.orbit,
    onHolding: held => emit('holding', held),
    onMotion: strength => emit('motion', strength),
    onARChange(active) {
      emit('arChange', active)
      emit('vrChange', active)
    },
    onXRChange: (active, mode) => emit('xrChange', active, mode),
    onXRDiagnostics: props.xrDebug ? report => emit('xrDiagnostics', report) : undefined,
    onStatus(next) {
      status.value = next
      emit('availability', next === 'ready')
    },
  })
})
watch(() => props.wind, value => runtime?.setWind(value))
watch(() => props.orbit, active => runtime?.setOrbit(active))
onBeforeUnmount(() => runtime?.dispose())

// 进入操作须沿用按钮点击的用户激活状态，底层场景负责启动和结束会话。
const enterXR = (mode: ImmersiveMode) => runtime ? runtime.enterXR(mode) : Promise.reject(new Error('场景尚未就绪'))
const exitXR = () => runtime?.exitXR() ?? Promise.resolve()
const enterAR = () => enterXR('immersive-ar')

defineExpose({
  reset: () => runtime?.reset(),
  enterXR, exitXR, enterAR, exitAR: exitXR,
  // 旧宿主调用相同的透视体验入口。
  enterVR: enterAR,
  exitVR: exitXR,
})
</script>

<template>
  <canvas ref="surface" class="foxtail-surface" :tabindex="status === 'ready' ? 0 : -1" role="group"
    :aria-label="orbit ? '旋转观察。拖动或按方向键旋转。切回手持摇动可保留视角。' : '手持狗尾草。拖动或按方向键摇动，右键、双指或按住 Shift 拖动旋转视角。'"
  />
  <div v-if="status === 'restoring' || status === 'unavailable'" class="graphics-message" role="status">
    <span>{{ status === 'restoring' ? '三维画面正在恢复…' : '无法显示三维场景，请开启浏览器图形加速后重试。' }}</span>
    <button v-if="status === 'unavailable'" type="button" @click="runtime?.retry()">重试</button>
  </div>
</template>

<style scoped>
.foxtail-surface { position: absolute; inset: 0; display: block; width: 100%; height: 100%; touch-action: none; cursor: grab; -webkit-tap-highlight-color: transparent; user-select: none; }
.foxtail-surface:active { cursor: grabbing; }
.foxtail-surface:focus { outline: none; }
.foxtail-surface:focus-visible { outline: 2px solid rgba(224, 217, 147, 0.82); outline-offset: -4px; border-radius: inherit; }
.graphics-message { position: absolute; z-index: 1; left: 50%; top: 56%; transform: translate(-50%, -50%); display: flex; align-items: center; gap: 12px; width: max-content; max-width: 87%; padding: 12px 16px; border-radius: 8px; color: #f0f0dc; background: #1c221ae8; font-size: 14px; }
.graphics-message button { flex: none; border: 1px solid #879570; border-radius: 5px; padding: 4px 7px; background: #333e2f; }
</style>
