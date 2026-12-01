import { MathUtils, Vector3 } from 'three'
import type { Foxtail3DPose } from '../../foxtail3d'

/** 每个质点用世界坐标追随目标，茎秆平移或转向时，穗尖能保留原来的动量。 */
function massPoint(stiffness: number, mass: number, dampingRatio: number) {
  const frequency = Math.sqrt(stiffness / mass)
  return {
    position: new Vector3(), velocity: new Vector3(), previousTarget: new Vector3(),
    springRate: stiffness / mass, damping: 2 * frequency * dampingRatio,
  }
}

/** 只作用于桌面穗头。XR 使用米制的手部追踪求解器。 */
export function createHeadInertia() {
  // 穗尖比穗中更重，阻尼也更低，手停下时能继续摆过平衡点。
  const middle = massPoint(480, 1.6, 0.63)
  const end = massPoint(320, 2.15, 0.52)
  const previousNeck = new Vector3()
  const neck = new Vector3(), middleTarget = new Vector3(), endTarget = new Vector3()
  const offset = new Vector3()
  let previousTime: number | undefined

  function advance(point: typeof middle, target: Vector3, parent: Vector3, restLength: number, dt: number) {
    offset.subVectors(target, point.position)
    point.velocity.addScaledVector(offset, point.springRate * dt)
      .multiplyScalar(1 / (1 + point.damping * dt))
    point.position.addScaledVector(point.velocity, dt)
    // 采样点之间是弯曲穗轴的一段弦。容许弯曲缩短弦长，同时限制快速换向时的拉伸。
    offset.subVectors(point.position, parent)
    const length = offset.length()
    const bounded = MathUtils.clamp(length, restLength * 0.90, restLength * 1.025)
    if (length > 0 && bounded !== length) point.position.copy(parent).addScaledVector(offset, bounded / length)
  }

  return {
    reset() { previousTime = undefined },
    apply(pose: Foxtail3DPose) {
      const dt = previousTime === undefined ? 0 : pose.time - previousTime
      if (previousTime === undefined || dt < 0 || dt > 0.15) {
        middle.position.copy(pose.belly)
        end.position.copy(pose.tip)
        middle.velocity.set(0, 0, 0)
        end.velocity.set(0, 0, 0)
      } else if (dt > 0) {
        // 按模拟时间插值挂点和目标。重复绘制同一时刻不会推进弹簧。
        const steps = Math.ceil(dt * 120)
        for (let i = 1; i <= steps; i++) {
          const fraction = i / steps
          neck.lerpVectors(previousNeck, pose.neck, fraction)
          middleTarget.lerpVectors(middle.previousTarget, pose.belly, fraction)
          endTarget.lerpVectors(end.previousTarget, pose.tip, fraction)
          advance(middle, middleTarget, neck, neck.distanceTo(middleTarget), dt / steps)
          advance(end, endTarget, middle.position, middleTarget.distanceTo(endTarget), dt / steps)
        }
      }
      previousTime = pose.time
      previousNeck.copy(pose.neck)
      middle.previousTarget.copy(pose.belly)
      end.previousTarget.copy(pose.tip)
      pose.belly.copy(middle.position)
      pose.tip.copy(end.position)
    },
  }
}
