import * as THREE from 'three'
import { createSpikeGeometry, createStemGeometry, stemRings, stemSides } from './foxtail/model/geometry'
import { createFoxtailMaterials } from './foxtail/model/materials'

/**
 * 单帧姿态，坐标均相对于植物模型组，y 轴向上。依次给出画外握点、
 * 茎穗交界、穗身中点和穗尖。update 只读取这些可复用的向量。
 */
export interface Foxtail3DPose {
  grip: THREE.Vector3
  neck: THREE.Vector3
  belly: THREE.Vector3
  tip: THREE.Vector3
  /** 手持射线限定裸茎方向时，穗头从这条直线平滑弯出。 */
  straightStem?: boolean
  /** 握点截面的单位横轴，与茎轴正交，使用与控制点相同的坐标系。 */
  gripRight?: THREE.Vector3
  /** 绕穗轴的扭转角，单位为弧度。 */
  twist: number
  /** 用于芒尖颤动的模拟时间，单位为秒。 */
  time: number
  /** 归一化运动强度，0 表示静止，1 表示最剧烈。 */
  motion: number
}

const frameCount = 13

// 弯曲沿整根裸茎连续分布。五次幂让握点附近只微弯，到茎中段已分担约一成的方向变化。
const bendPower = 5
const totalBendWeight = 2 / (bendPower + 2)
const stemSections = Array.from({ length: stemRings }, (_, ring) => {
  const t = ring / (stemRings - 1)
  const power = t ** bendPower
  // 切线权重从 0 平滑增至 1，两端斜率为零。其积分给出中心线的位置权重。
  const tangentWeight = power * (1 + bendPower * (1 - t))
  const positionWeight = t * power * (1 - t * bendPower / (bendPower + 2))
  return { t, tangentWeight, positionWeight }
})

/**
 * 创建一株独立的三维狗尾草。将 object 加入场景，每帧调用 update 传入姿态，
 * 离开场景时调用 dispose 释放该实例创建的几何体和材质。
 */
export function createFoxtail3D() {
  const object = new THREE.Group()
  object.name = 'Setaria viridis'
  const stations = Array.from({ length: frameCount }, () => new THREE.Matrix4())
  const { stemMaterial, seedMaterial, awnMaterial } = createFoxtailMaterials(stations)
  const { spike, silk } = createSpikeGeometry()
  const stem = createStemGeometry()
  const stalkMesh = new THREE.Mesh(stem, stemMaterial)
  const seedMesh = new THREE.Mesh(spike, seedMaterial)
  const silkMesh = new THREE.Mesh(silk, awnMaterial)
  stalkMesh.name = 'Grass culm'
  seedMesh.name = 'Rachis and spikelets'
  silkMesh.name = 'Radial awns'
  // 穗头在着色器中弯曲，静止网格的包围球无法覆盖所有姿态，交给视口直接裁剪。
  for (const mesh of [stalkMesh, seedMesh, silkMesh]) {
    mesh.frustumCulled = false
    object.add(mesh)
  }

  // 逐帧计算只改写现有向量、矩阵和缓冲区，避免拖动时频繁分配临时对象。
  const control = new THREE.Vector3()
  const tangent = new THREE.Vector3()
  const right = new THREE.Vector3()
  const forward = new THREE.Vector3()
  const axis = new THREE.Vector3()
  const stemDirection = new THREE.Vector3()
  const sectionBend = new THREE.Quaternion()
  const center = new THREE.Vector3()
  const p = new THREE.Vector3()
  const normal = new THREE.Vector3()
  const shaftAxis = new THREE.Vector3()
  const bendDelta = new THREE.Vector3()
  const jointSupport = new THREE.Vector3()
  const basis = new THREE.Matrix4()
  const stemPosition = stem.getAttribute('position')
  const stemNormal = stem.getAttribute('normal')
  const angles = Array.from({ length: stemSides }, (_, n) => ({
    cos: Math.cos(2 * Math.PI * n / stemSides), sin: Math.sin(2 * Math.PI * n / stemSides),
  }))

  function setSectionAxes(roll: number, gripRight?: THREE.Vector3) {
    if (gripRight) {
      // 把握柄横轴随茎轴弯到当前截面，穗尖偏转时也能继承完整的翻腕角度。
      sectionBend.setFromUnitVectors(stemDirection, tangent)
      right.copy(gripRight).applyQuaternion(sectionBend)
    } else {
      axis.set(0, 0, 1)
      if (Math.abs(tangent.z) > .985) axis.set(0, 1, 0)
      right.crossVectors(tangent, axis).normalize()
    }
    right.applyAxisAngle(tangent, roll)
    forward.crossVectors(right, tangent).normalize()
  }

  function update(pose: Foxtail3DPose, restSpikeLength?: number) {
    const { grip, neck, belly, tip, twist } = pose
    // 摇动会改变各控制点间的弦长。穗粒、细芒和茎粗使用静止尺度，避免随摆动忽粗忽细。
    const length = Math.max(.001, restSpikeLength ?? (neck.distanceTo(belly) + belly.distanceTo(tip)))
    // 二次贝塞尔曲线通过穗基、中点和穗尖。由 t=0.5 时的真实位置反求控制点。
    control.copy(belly).multiplyScalar(2).addScaledVector(neck, -.5).addScaledVector(tip, -.5)
    shaftAxis.subVectors(neck, grip)
    if (pose.gripRight) stemDirection.copy(shaftAxis).normalize()
    bendDelta.subVectors(control, neck)
    // 穗基的切线由裸茎和穗轴共同决定，使穗头的惯性只部分传回茎秆。
    jointSupport.copy(shaftAxis).setLength(bendDelta.length()).sub(bendDelta)
    if (!pose.straightStem) jointSupport.multiplyScalar(0.42)
    for (let i = 0; i < stations.length; i++) {
      const t = i / (frameCount - 1)
      const u = 1 - t
      center.copy(neck).multiplyScalar(u * u).addScaledVector(control, 2 * u * t).addScaledVector(tip, t * t)
      tangent.copy(neck).multiplyScalar(-u).addScaledVector(control, u - t).addScaledVector(tip, t)
      // 支撑从穗基平滑衰减到穗身中点。对上述位移求导得到切线，穗尖可独立回摆。
      const base = Math.max(0, 1 - 2 * t)
      center.addScaledVector(jointSupport, 2 * t * base ** 3)
      tangent.addScaledVector(jointSupport, base * base * (1 - 8 * t)).normalize()
      const flutter = .035 * pose.motion * Math.sin(pose.time * 11 - t * 4)
      setSectionAxes(twist * (.38 + .62 * t) + flutter * t, pose.gripRight)
      // 局部顶点以穗长为单位，将缩放、扭转后的截面基和中心位置一起传给 GPU。
      basis.makeBasis(right.multiplyScalar(length), tangent.multiplyScalar(length), forward.multiplyScalar(length))
      stations[i]!.copy(basis).setPosition(center)
    }

    // 由握点和穗基求出握点处的切线，确保中心线经过 neck，并沿穗轴方向接入穗头。
    bendDelta.add(jointSupport)
    if (bendDelta.lengthSq() > 0) {
      bendDelta.setLength(shaftAxis.length()).sub(shaftAxis).divideScalar(1 - totalBendWeight)
      shaftAxis.addScaledVector(bendDelta, -totalBendWeight)
    }
    for (let ring = 0; ring < stemSections.length; ring++) {
      const { t, tangentWeight, positionWeight } = stemSections[ring]!
      center.copy(grip).addScaledVector(shaftAxis, t).addScaledVector(bendDelta, positionWeight)
      tangent.copy(shaftAxis).addScaledVector(bendDelta, tangentWeight).normalize()
      setSectionAxes(twist * .28 * t, pose.gripRight)
      const radius = length * (.0039 - .0008 * t)
      for (let side = 0; side < stemSides; side++) {
        const { cos, sin } = angles[side]!
        normal.copy(right).multiplyScalar(cos).addScaledVector(forward, sin)
        p.copy(center).addScaledVector(normal, radius)
        const idx = ring * stemSides + side
        stemPosition.setXYZ(idx, p.x, p.y, p.z)
        stemNormal.setXYZ(idx, normal.x, normal.y, normal.z)
      }
    }
    stemPosition.needsUpdate = true
    stemNormal.needsUpdate = true
  }
  return {
    object, update,
    dispose() {
      stem.dispose()
      spike.dispose()
      silk.dispose()
      stemMaterial.dispose()
      seedMaterial.dispose()
      awnMaterial.dispose()
    },
  }
}
