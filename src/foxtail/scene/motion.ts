/** 每个时间步的输入。两轴方向值为 -1、0 或 1，held 决定握持或松手时的阻尼。 */
export interface DirectionalInput {
  held: boolean
  keyX: number
  keyY: number
}

interface Spring { value: number; velocity: number }
const spring = (): Spring => ({ value: 0, velocity: 0 })
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high))

/** 半隐式欧拉积分。dt 以秒计，speed 是角频率，damping 是阻尼比。 */
function step(s: Spring, target: number, speed: number, damping: number, dt: number) {
  s.velocity += ((target - s.value) * speed * speed - 2 * damping * speed * s.velocity) * dt
  s.value += s.velocity * dt
}

/** 平滑限幅，连续拖动至画面边缘时仍能得到连续的响应。 */
function limit(value: number, bound: number) {
  return Math.tanh(value / bound) * bound
}

/**
 * 单株狗尾草的运动状态。握点位移按视口宽高归一化，弯曲、扭转及相机角度以弧度计。
 * 运行时调用 advance 推进时间，渲染器读取结果；这里无需画布或 WebGL。
 */
export class FoxtailMotion {
  readonly palmX = spring()
  readonly palmY = spring()
  readonly stemBend = spring()
  readonly midBend = spring()
  readonly tipBend = spring()
  readonly stemPitch = spring()
  readonly midPitch = spring()
  readonly tipPitch = spring()
  readonly wristTwist = spring()
  elapsed = 0
  strength = 0
  yaw = 0
  elevation = 0

  private orbit: boolean
  private orbitGesture = false
  private previousDragX = 0
  private previousDragY = 0
  private dragX = 0
  private dragY = 0

  constructor(orbit: boolean) { this.orbit = orbit }

  /** 拖动从当前握点或观察角开始，避免重新抓取时跳回初始姿态。 */
  beginDrag(temporaryOrbit: boolean) {
    this.orbitGesture = this.orbit || temporaryOrbit
    this.previousDragX = this.previousDragY = 0
    this.dragX = this.orbitGesture ? 0 : this.palmX.value
    this.dragY = this.orbitGesture ? 0 : this.palmY.value
  }

  drag(dx: number, dy: number) {
    // 输入是相对本次起点的总位移。只应用新增的部分，触及俯仰上限后反向即可转回。
    const deltaX = dx - this.previousDragX
    const deltaY = dy - this.previousDragY
    this.previousDragX = dx
    this.previousDragY = dy
    if (this.orbitGesture) {
      this.rotateView(-deltaX * Math.PI * 2, deltaY * Math.PI * 1.2)
    } else {
      this.dragX += deltaX * 0.94
      this.dragY += deltaY * 0.77
    }
  }

  endDrag() {
    this.orbitGesture = false
    this.dragX = this.dragY = 0
  }

  private rotateView(yawDelta: number, elevationDelta: number) {
    this.yaw += yawDelta
    this.elevation = clamp(this.elevation + elevationDelta, -Math.PI / 2, Math.PI / 2)
  }

  /** 切换模式只改变输入用途。观察角由旋转手势和方向键更新，只有显式复位才归零。 */
  setOrbit(active: boolean) {
    this.orbit = active
  }

  reset() {
    for (const s of [this.palmX, this.palmY, this.stemBend, this.midBend, this.tipBend,
      this.stemPitch, this.midPitch, this.tipPitch, this.wristTwist]) {
      s.value = s.velocity = 0
    }
    this.yaw = this.elevation = 0
    this.dragX = this.dragY = this.elapsed = this.strength = 0
    this.orbitGesture = false
  }

  /** 推进一步短时间步；运行时会将每帧拆成最长 1/120 秒的子步。 */
  advance(dt: number, inputState: DirectionalInput, wind: number, reducedMotion: boolean) {
    this.elapsed += dt
    const { keyX, keyY, held } = inputState
    const rotating = this.orbit || this.orbitGesture
    if (rotating) this.rotateView(-keyX * dt * 1.8, keyY * dt * 1.4)
    const x = rotating ? 0 : this.dragX + keyX * 0.17
    const y = rotating ? 0 : this.dragY + keyY * 0.14
    step(this.palmX, limit(x, x > 0 ? 0.077 : 0.165), held ? 32 : 13, held ? 0.94 : 0.76, dt)
    step(this.palmY, limit(y, y > 0 ? 0.058 : 0.12), held ? 32 : 13, 0.86, dt)

    // 三个不同频率的低幅振荡叠加成阵风；减少动态效果的偏好仅衰减环境风。
    const air = (wind === 2 ? 0.07 : wind === 1 ? 0.032 : 0) * (reducedMotion ? 0.2 : 1)
    const breeze = air * (Math.sin(this.elapsed * 1.28) * 0.65 + Math.sin(this.elapsed * 2.24) * 0.31 + Math.sin(this.elapsed * 0.65) * 0.24)

    // 下段跟随手腕倾斜，转向时允许少量滞后，接着由中段和穗尖逐步吸收余摆。
    const gripRoll = -limit(x, 0.23) * 2.05 - limit(y, 0.16) * 0.35
    const gripPitch = -limit(y, 0.2) * 3.1 + limit(x, 0.22) * 1.1
    const lateralLag = limit(this.palmX.velocity * 0.48 - this.palmY.velocity * 0.14, 0.48)
    const depthLag = limit(-this.palmY.velocity * 0.64 - this.palmX.velocity * 0.13, 0.49)
    step(this.stemBend, gripRoll + lateralLag * 0.08 + breeze * 0.05, 37, 0.91, dt)
    step(this.stemPitch, gripPitch + depthLag * 0.08 + breeze * 0.05, 37, 0.91, dt)

    // 手移动得越快，穗身和穗尖的目标弯曲越明显。停手后的余摆由穗头质点延续。
    step(this.midBend, this.stemBend.value + lateralLag * 0.44 + breeze * 0.63, 21, 0.80, dt)
    step(this.midPitch, this.stemPitch.value + depthLag * 0.44 + breeze * 0.49, 21, 0.80, dt)
    step(this.tipBend, this.midBend.value + lateralLag * 0.40 + breeze * 0.88, 17, 0.77, dt)
    step(this.tipPitch, this.midPitch.value + depthLag * 0.40 + breeze * 0.76, 17, 0.77, dt)
    step(this.wristTwist, limit(x - y * 0.65, 0.28) * 2.4 + depthLag + breeze, 12, 0.7, dt)

    // 平滑握点速度与穗身角速度，供模型计算摇动时的形变。
    const energy = Math.min(1, Math.abs(this.palmX.velocity) * 1.5 + Math.abs(this.palmY.velocity)
      + Math.abs(this.midBend.velocity) * 0.17 + Math.abs(this.midPitch.velocity) * 0.13)
    this.strength += (energy - this.strength) * (1 - Math.exp(-dt * 13))
  }
}
