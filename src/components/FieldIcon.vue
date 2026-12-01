<script setup lang="ts">
// 图标只传达视觉提示，读屏名称由外层按钮或状态文字提供。
defineProps<{ name: 'grass' | 'expand' | 'shrink' | 'drag' | 'view' | 'orbit' | 'ar' | 'vr' | 'wind' | 'reset' }>()
</script>

<template>
  <svg v-if="name === 'grass'" viewBox="0 0 42 42" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <g stroke-width="1.3">
      <path d="M11 36C15.5 29.5 22 18.5 30.1 5.4M14.1 31.7C13.1 25.7 11.6 21.4 8.2 17.5M17.7 26.6C23.2 24.4 27.8 23.9 32 23.5"/>
      <path d="M22 18.7C20.5 14.7 22 10.4 22.8 8.6M23.3 16.6C22.5 12.8 24.2 8.4 25 6.6M24.9 14.1C24.5 10.8 26 6.9 27 5.2M26.7 11.3C26.9 8.8 28.7 5.1 30.6 3.6M21.4 20C25.3 19.5 29.1 16.6 30.4 14.6M23 17.5C27.2 16.5 30.4 13.8 32 11.2M24.7 14.7C28.3 14 31.5 10.3 32.8 8.3M26.8 11.2C30.1 9.7 32.2 6.9 33 4.7"/>
    </g>
  </svg>
  <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path v-if="name === 'expand'" d="M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5"/>
    <path v-else-if="name === 'shrink'" d="M9 4v5H4m11-5v5h5M4 15h5v5m11-5h-5v5"/>
    <g v-else-if="name === 'ar'"><path d="M7 3H3v4m14-4h4v4M3 17v4h4m14-4v4h-4"/><path d="m12 6 5.3 3v6L12 18l-5.3-3V9zm0 6 5.3-3M12 12 6.7 9m5.3 3v6"/></g>
    <g v-else-if="name === 'vr'"><path d="M5 7h14a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-3.5l-2.3-2.3a1.7 1.7 0 0 0-2.4 0L8.5 17H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><circle cx="7.5" cy="12" r="1.25"/><circle cx="16.5" cy="12" r="1.25"/></g>
    <g v-else-if="name === 'drag'"><path d="M5 4v6.7m0-6.7 3.5 3.3M5 4l-3 3.3M6.8 15.8c2.4 3.3 8.4 4 12.5.9m-4.3-.4 4.9-.2-.3 4.6"/><path d="m11.3 3.5 8.8 6.4-4.2.6-2.3 3.7z"/></g>
    <g v-else-if="name === 'view'"><path d="M3.5 8V5.5a1 1 0 0 1 1-1H8m8 0h3.5a1 1 0 0 1 1 1V8m0 8v2.5a1 1 0 0 1-1 1H16m-8 0H4.5a1 1 0 0 1-1-1V16"/><circle cx="12" cy="12" r="2.5"/></g>
    <g v-else-if="name === 'orbit'"><circle cx="12" cy="12" r="6.2"/><path d="M6.7 9.1c-3 1.8-4.9 4-4.1 5.5 1.1 2.1 6.2 1.7 11.4-.8s8.6-6.3 7.5-8.4c-.7-1.4-3.4-1.5-6.5-.7"/><circle cx="5.3" cy="15.7" r="1.35" fill="currentColor" stroke="none"/></g>
    <path v-else-if="name === 'wind'" d="M3 8.5h10a2.7 2.7 0 1 0-2.5-3.8M2 12.5h16.3a2.5 2.5 0 1 0-2.2-3.7M5 16.5h7.9a2.4 2.4 0 1 1-2.2 3.5"/>
    <path v-else-if="name === 'reset'" d="M4.5 10a7.8 7.8 0 1 1 .7 6.4M4 4.8v5.5h5.5"/>
  </svg>
</template>
