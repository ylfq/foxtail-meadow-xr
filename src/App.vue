<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, ref } from 'vue'
import FieldIcon from './components/FieldIcon.vue'
import InteractionControls from './components/InteractionControls.vue'
import { useStageFullscreen } from './composables/useStageFullscreen'
import { immersiveLabels, immersiveModes, useXRSessionButtons } from './composables/useXRSessionButtons'

// 将 Three.js 和模型放入异步场景，加载期间仍可展示操作界面。
const FoxtailScene = defineAsyncComponent(() => import('./components/FoxtailScene.vue'))
const scene = ref<InstanceType<typeof FoxtailScene>>()
const stage = ref<HTMLElement>()
const wind = ref(1)
const held = ref(false)
const orbit = ref(false)
const { supported: xrSupported, presenting: xrMode, pending: xrPending, supportMessage, toggleXR, setPresenting } =
  useXRSessionButtons(scene, message => announce(message, 4500))
const xrDebug = new URLSearchParams(window.location.search).get('xr-debug') === '1'
const xrReport = ref('进入沉浸会话后显示左右手柄输入。')
// null 表示场景尚未完成初始化；false 表示当前 WebGL 上下文不可用。
const available = ref<boolean | null>(null)
const activity = computed(() => {
  if (available.value === null) return '模型加载中'
  if (!available.value) return '3D 暂不可用'
  if (xrMode.value) return `${immersiveLabels[xrMode.value]} 体验中`
  if (held.value) return orbit.value ? '旋转中' : '手持中'
  return '实时交互'
})
const notice = ref('')
let noticeTimer: ReturnType<typeof setTimeout> | undefined

const { immersive, toggleFullscreen } = useStageFullscreen(stage)

/** 复位和沉浸会话共用提示区域，连续提示以最后一次的展示时长为准。 */
function announce(message: string, duration = 1300) {
  clearTimeout(noticeTimer)
  notice.value = message
  noticeTimer = setTimeout(() => { notice.value = '' }, duration)
}

function resetPose() {
  scene.value?.reset()
  announce('已恢复初始视角和姿态')
}

onBeforeUnmount(() => clearTimeout(noticeTimer))
</script>

<template>
  <div class="observatory">
    <header class="masthead">
      <div class="identity" aria-label="野境，Field Studio">
        <span class="brand-mark"><FieldIcon name="grass" /></span>
        <div class="wordmark"><strong>野境</strong><span>FIELD STUDIO</span></div>
      </div>
    </header>

    <main>
      <section ref="stage" class="stage" :class="{ immersive, held }" aria-labelledby="specimen-name">
        <FoxtailScene ref="scene" :wind="wind" :orbit="orbit" :xr-debug="xrDebug"
          @availability="available = $event" @holding="held = $event" @xr-change="setPresenting"
          @xr-diagnostics="xrReport = $event" />

        <div class="specimen">
          <div class="taxonomy"><i></i>禾本科<span> / </span>狗尾草属</div>
          <h1 id="specimen-name">狗尾草</h1>
          <p lang="la">Setaria viridis</p>
        </div>
        <div class="live" :class="{ active: held }"><i></i>{{ activity }}</div>
        <div class="view-modes" role="group" aria-label="三维交互方式">
          <button type="button" :aria-pressed="!orbit" :disabled="!available" @click="orbit = false"><FieldIcon name="view" />手持摇动</button>
          <button type="button" :aria-pressed="orbit" :disabled="!available" @click="orbit = true"><FieldIcon name="orbit" />旋转观察</button>
        </div>
        <div v-if="xrMode || xrSupported['immersive-ar'] || xrSupported['immersive-vr']" class="xr-buttons">
          <template v-for="mode in immersiveModes" :key="mode">
            <button v-if="xrMode === mode || (!xrMode && xrSupported[mode])" class="xr-button" type="button"
              :disabled="!!xrPending || (!xrMode && !available)" :aria-busy="xrPending === mode" @click="toggleXR(mode)">
              <FieldIcon :name="mode === 'immersive-ar' ? 'ar' : 'vr'" />
              {{ xrPending === mode ? '切换中…' : `${xrMode === mode ? '退出' : '进入'} ${immersiveLabels[mode]}` }}
            </button>
          </template>
        </div>
        <button class="expand" type="button" :aria-label="immersive ? '退出全屏' : '全屏体验'" :title="immersive ? '退出全屏' : '全屏体验'" @click="toggleFullscreen">
          <FieldIcon :name="immersive ? 'shrink' : 'expand'" />
        </button>
        <div class="toast" role="status" :class="{ shown: notice }">{{ notice }}</div>
      </section>

      <InteractionControls v-model:wind="wind" :orbit="orbit" @reset="resetPose" />
      <section v-if="xrDebug" class="xr-diagnostics" aria-labelledby="xr-diagnostics-title">
        <h2 id="xr-diagnostics-title">WebXR 手柄诊断</h2>
        <p>{{ supportMessage }}</p>
        <pre>{{ xrReport }}</pre>
      </section>
    </main>
  </div>
</template>
