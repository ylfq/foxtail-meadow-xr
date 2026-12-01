<script setup lang="ts">
import FieldIcon from './FieldIcon.vue'

defineProps<{
  orbit: boolean
  wind: number
}>()

// 风力的数组索引即场景使用的档位值。
const windNames = ['无风', '微风', '和风']
const emit = defineEmits<{
  'update:wind': [level: number]
  reset: []
}>()
</script>

<template>
  <section class="instrument-panel" aria-label="交互控制">
    <div class="gesture-hint">
      <div class="gesture-icon"><FieldIcon :name="orbit ? 'orbit' : 'drag'" /></div>
      <div>
        <h2>{{ orbit ? '观察草穗' : '摇动草茎' }}</h2>
        <p>{{ orbit ? '拖动旋转，松手保留视角' : '拖动摇草，右键或双指拖动转动视角' }}</p>
      </div>
    </div>
    <div class="environment">
      <div class="wind-control">
        <span class="control-label"><FieldIcon name="wind" />风力</span>
        <div class="wind-options" role="group" aria-label="环境风力">
          <button
            v-for="(label, index) in windNames" :key="label" type="button"
            :aria-pressed="wind === index" @click="emit('update:wind', index)"
          >{{ label }}</button>
        </div>
      </div>
      <span class="separator" aria-hidden="true"></span>
      <button class="reset" type="button" title="恢复草茎姿态和初始视角" @click="emit('reset')">
        <FieldIcon name="reset" /><span>复位</span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.wind-control, .reset, .gesture-hint, .control-label, .environment { display: flex; align-items: center; }
.instrument-panel { display: flex; align-items: center; justify-content: space-between; gap: 18px; min-height: 88px; margin-top: 16px; padding: 17px clamp(16px, 2vw, 36px); border: 1px solid var(--edge); background: #1a2019; border-radius: 14px; }
.gesture-hint { gap: 14px; }
.gesture-icon { display: grid; place-items: center; width: 45px; height: 45px; border: 1px solid #424b36; background: #272f22; color: var(--lime); border-radius: 12px; }
.gesture-icon svg { width: 24px; height: 24px; }
.gesture-hint h2 { font-size: 15px; font-weight: 550; line-height: 1.4; letter-spacing: .06em; }
.gesture-hint p { margin-top: 4px; color: var(--muted); font-size: 12px; letter-spacing: .04em; }
.environment { gap: clamp(12px, 1.8vw, 30px); }
.wind-control { gap: 13px; }
.control-label, .reset { gap: 8px; color: #d2d7ca; font-size: 14px; white-space: nowrap; }
.control-label svg, .reset svg { width: 18px; height: 18px; color: #b4bdab; }
.wind-options { display: flex; gap: 2px; padding: 3px; background: #11170f; border: 1px solid #333b2c; border-radius: 8px; }
.wind-options button { border: none; border-radius: 5px; padding: 6px 13px; background: transparent; font-size: 13px; color: #a6af9e; transition: background .15s, color .15s; }
.wind-options button:hover { background: #2c3527; color: #e9eddc; }
.wind-options button[aria-pressed="true"] { background: var(--lime); color: #35422b; font-weight: 600; }
.reset { border: none; padding: 8px 0; background: transparent; }
.reset:hover { color: #eef5d8; }
.separator { height: 21px; width: 1px; background: var(--edge); }
@media (max-width: 850px) {
  .environment { gap: 13px; }
  .wind-control { gap: 7px; }
  .wind-options button { padding-inline: 9px; }
  .gesture-hint { gap: 9px; }
}
/* 窄屏时把手势提示与环境控制分为两行，保留与桌面一致的操作顺序。 */
@media (max-width: 670px) {
  .instrument-panel { flex-direction: column; align-items: stretch; gap: 0; margin-top: 12px; padding: 0 14px; border-radius: 12px; }
  .gesture-hint { padding: 10px 0; gap: 10px; }
  .gesture-icon { width: 34px; height: 34px; border-radius: 8px; }
  .gesture-icon svg { width: 20px; height: 20px; }
  .gesture-hint h2 { font-size: 13px; }
  .gesture-hint p { font-size: 11px; margin-top: 2px; }
  .environment { justify-content: space-between; gap: 6px; min-height: 53px; border-top: 1px solid var(--edge); }
  .wind-options button { padding: 5px 8px; font-size: 12px; }
  .control-label, .reset { font-size: 12px; gap: 5px; }
  .control-label svg, .reset svg { width: 15px; height: 15px; }
  .separator { height: 15px; }
}
@media (max-width: 380px) {
  .control-label svg { display: none; }
  .wind-options button { padding-inline: 6px; }
}
</style>
