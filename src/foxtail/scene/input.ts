import type { DirectionalInput } from './motion'

interface InputHandlers {
  enabled(): boolean
  beginDrag(temporaryOrbit: boolean): void
  drag(dx: number, dy: number): void
  endDrag(): void
  holding(active: boolean): void
}

interface Point { x: number; y: number }
interface Contact extends Point { secondaryButton: boolean }

const arrowKeys = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])

/**
 * 将画布的鼠标、触摸与键盘事件转换为手势。每次拖动上报相对于起点的位移，
 * 添加或释放触点时重新确定起点，使双指接管单指时视角能连续变化。
 */
export function bindSceneInput(canvas: HTMLCanvasElement, handlers: InputHandlers) {
  const state: DirectionalInput = { held: false, keyX: 0, keyY: 0 }
  const keys = new Set<string>()
  const contacts = new Map<number, Contact>()
  const origin = { x: 0, y: 0 }
  const centre = { x: 0, y: 0 }
  let { width, height } = canvas.getBoundingClientRect()
  let shiftHeld = false

  function updateState() {
    state.keyX = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'))
    state.keyY = Number(keys.has('ArrowDown')) - Number(keys.has('ArrowUp'))
    const held = contacts.size > 0 || keys.size > 0
    if (held !== state.held) {
      state.held = held
      handlers.holding(held)
    }
  }

  function contactCentre(out: Point) {
    out.x = 0
    out.y = 0
    for (const point of contacts.values()) {
      out.x += point.x
      out.y += point.y
    }
    out.x /= contacts.size
    out.y /= contacts.size
  }

  function usesTemporaryOrbit() {
    return shiftHeld || contacts.size > 1 || contacts.values().next().value?.secondaryButton === true
  }

  function anchor() {
    contactCentre(origin)
    handlers.beginDrag(usesTemporaryOrbit())
  }

  function updateShift(pressed: boolean) {
    if (pressed === shiftHeld) return
    const wasRotating = usesTemporaryOrbit()
    shiftHeld = pressed
    // 按住鼠标时也可切换 Shift。以当前指针位置接续新手势，避免视角或握点跳动。
    if (contacts.size && wasRotating !== usesTemporaryOrbit()) anchor()
  }

  function pointerDown(event: PointerEvent) {
    if (!handlers.enabled() || contacts.size >= 2 || (event.button !== 0 && event.button !== 2)) return
    event.preventDefault()
    canvas.focus({ preventScroll: true })
    shiftHeld = event.shiftKey
    contacts.set(event.pointerId, { x: event.clientX, y: event.clientY, secondaryButton: event.button === 2 })
    canvas.setPointerCapture(event.pointerId)
    // 手持模式下，双指、右键或 Shift 均可临时转动相机。
    anchor()
    updateState()
  }

  function pointerMove(event: PointerEvent) {
    const point = contacts.get(event.pointerId)
    if (!point) return
    updateShift(event.shiftKey)
    point.x = event.clientX
    point.y = event.clientY
    contactCentre(centre)
    if (width && height) handlers.drag((centre.x - origin.x) / width, (centre.y - origin.y) / height)
  }

  function release(id: number) {
    if (!contacts.delete(id)) return
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
    if (contacts.size) {
      // 双指转动后抬起一指，余下的单指可以从此处直接开始摇动。
      anchor()
    } else {
      handlers.endDrag()
    }
    updateState()
  }

  function pointerUp(event: PointerEvent) { release(event.pointerId) }

  function keyDown(event: KeyboardEvent) {
    if (!handlers.enabled()) return
    if (event.key === 'Shift') updateShift(true)
    if (!arrowKeys.has(event.key) || event.ctrlKey || event.altKey || event.metaKey) return
    event.preventDefault()
    keys.add(event.key)
    updateState()
  }

  function keyUp(event: KeyboardEvent) {
    if (event.key === 'Shift') updateShift(event.shiftKey)
    if (!keys.delete(event.key)) return
    event.preventDefault()
    updateState()
  }

  // 失焦、隐藏、切换模式或卸载时，成对释放指针捕获与键盘状态。
  function clear() {
    keys.clear()
    shiftHeld = false
    for (const id of Array.from(contacts.keys())) release(id)
    updateState()
  }

  function contextMenu(event: MouseEvent) { event.preventDefault() }

  // 同一绑定持有全部输入监听。中止信号让独立挂载的场景只清理自己的处理函数。
  const bindings = new AbortController()
  const options = { signal: bindings.signal }
  canvas.addEventListener('pointerdown', pointerDown, options)
  canvas.addEventListener('pointermove', pointerMove, options)
  canvas.addEventListener('pointerup', pointerUp, options)
  canvas.addEventListener('pointercancel', pointerUp, options)
  canvas.addEventListener('lostpointercapture', pointerUp, options)
  canvas.addEventListener('keydown', keyDown, options)
  canvas.addEventListener('keyup', keyUp, options)
  canvas.addEventListener('contextmenu', contextMenu, options)
  canvas.addEventListener('blur', clear, options)
  window.addEventListener('blur', clear, options)
  return {
    state, clear,
    // 与渲染视口同步 CSS 像素尺寸，指针移动的高频路径直接使用缓存。
    setSize(viewWidth: number, viewHeight: number) {
      width = viewWidth
      height = viewHeight
    },
    dispose() {
      bindings.abort()
      clear()
    },
  }
}
