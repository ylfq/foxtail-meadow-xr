import * as THREE from 'three'

const tau = Math.PI * 2
export const stemRings = 19
export const stemSides = 10

/** 网格装配时以数组记录顶点、线性 RGB 颜色和三角形索引，完成后一次上传到 GPU。 */
interface MeshData {
  positions: number[]
  colors: number[]
  triangles: number[]
}

function createMeshData(): MeshData {
  return { positions: [], colors: [], triangles: [] }
}

function addVertex(part: MeshData, x: number, y: number, z: number, color: THREE.Color) {
  const index = part.positions.length / 3
  part.positions.push(x, y, z)
  part.colors.push(color.r, color.g, color.b)
  return index
}

function toBufferGeometry(part: MeshData) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(part.positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(part.colors, 3))
  geometry.setIndex(part.triangles)
  geometry.computeVertexNormals()
  return geometry
}

/** 按相同绕序缝合相邻截面，最后一条边回接截面的首顶点。 */
function connectRings(part: MeshData, lower: number, upper: number, sides: number) {
  for (let side = 0; side < sides; side++) {
    const next = (side + 1) % sides
    part.triangles.push(lower + side, upper + side, lower + next, lower + next, upper + side, upper + next)
  }
}

/**
 * 构造穗芯和细芒两组静态网格。局部 y 沿穗轴从基部指向穗尖，
 * x、z 是以穗长为单位的横截面偏移。调用方拥有并负责释放两组几何体。
 */
export function createSpikeGeometry() {
  // 固定种子让每次创建的植株拥有相同的着生点，摇动与复位只需要更新姿态。
  let state = 0xc12f50a3
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }

  const kernel = createMeshData()
  const awns = createMeshData()
  const moss = new THREE.Color('#717f39')
  const lime = new THREE.Color('#bac86b')
  const glumeGold = new THREE.Color('#d2bf7b')
  const straw = new THREE.Color('#d7d59a')
  const silk = new THREE.Color('#fff0c1')
  const olive = new THREE.Color('#929c51')
  const tint = new THREE.Color()
  const furRoot = new THREE.Color()
  const furMid = new THREE.Color()
  const furEnd = new THREE.Color()
  // 纵向半径曲线控制穗基迅速展开、尖端渐细及中段的微小起伏。
  const radiusProfile = (t: number) =>
    Math.sqrt(Math.min(1, Math.max(0, t / .058))) *
    Math.pow(Math.min(1, Math.max(0, (.966 - t) / .19)), .67) *
    (1.03 - .13 * t + .033 * Math.sin(t * 38) + .019 * Math.sin(t * 92))

  // 先封住小穗之间的空隙，形成连续可见的穗轴表面。
  const coreSides = 12
  const stations = 53
  for (let station = 0; station <= stations; station++) {
    const t = station / stations * .965
    for (let side = 0; side < coreSides; side++) {
      const phi = side / coreSides * tau
      const rad = .026 * radiusProfile(t) + .0008
      tint.copy(moss).lerp(lime, .11 + .09 * Math.sin(phi * 4 + station * .11))
      addVertex(kernel, rad * Math.cos(phi), t, rad * Math.sin(phi), tint)
    }
    if (station) connectRings(kernel, (station - 1) * coreSides, station * coreSides, coreSides)
  }

  const center = new THREE.Vector3()
  const along = new THREE.Vector3()
  const sideAxis = new THREE.Vector3()
  const outAxis = new THREE.Vector3()
  const middle = new THREE.Vector3()
  const end = new THREE.Vector3()
  const p = new THREE.Vector3()
  const huskRadii = [.19, 1, .69, .06]
  const huskHeights = [0, .37, .71, 1]

  // 以黄金角沿轴排列小穗，为每个着生点增加微小扰动。四个五边形截面构成梭形颖壳。
  for (let cluster = 0; cluster < 1190; cluster++) {
    const t = .007 + (cluster + random() * 1.4) / 1190 * .946
    const phi = cluster * 2.39996323 + (random() - .5) * .38
    const cos = Math.cos(phi)
    const sin = Math.sin(phi)
    const shape = radiusProfile(t)
    const radius = (.023 + random() * .007) * shape
    center.set(cos * radius, t, sin * radius)
    const glumeScale = (.74 + .26 * shape) * (.79 + random() * .36)
    const glumeLength = (.019 + .012 * random()) * glumeScale
    along.set(cos * .47 + sin * .15, 1, sin * .47 - cos * .15).normalize()
    sideAxis.set(-sin, 0, cos)
    outAxis.crossVectors(along, sideAxis).normalize()
    sideAxis.crossVectors(outAxis, along).normalize()
    const baseColor = random()
    const first = kernel.positions.length / 3
    for (let ring = 0; ring < 4; ring++) {
      for (let side = 0; side < 5; side++) {
        const theta = tau * side / 5
        p.copy(center).addScaledVector(along, glumeLength * huskHeights[ring]!)
          .addScaledVector(outAxis, Math.cos(theta) * huskRadii[ring]! * .0051 * glumeScale)
          .addScaledVector(sideAxis, Math.sin(theta) * huskRadii[ring]! * .0062 * glumeScale)
        tint.copy(moss).lerp(lime, .12 + baseColor * .49 + ring * .088)
        if (side === 0) tint.lerp(glumeGold, .32)
        addVertex(kernel, p.x, p.y, p.z, tint)
      }
      if (ring) connectRings(kernel, first + (ring - 1) * 5, first + ring * 5, 5)
    }

    // 每个小穗长出 3～6 根细芒，长度、散开角和向侧面弯曲的程度分别采样。
    const count = 3 + Math.floor(random() * 4)
    const growth = .53 + .47 * shape
    for (let a = 0; a < count; a++) {
      const azimuth = phi + (random() - .5) * .78
      const ax = Math.cos(azimuth)
      const az = Math.sin(azimuth)
      const forward = (.035 + random() * .048 + random() ** 3 * .031) * growth
      const spread = (.018 + random() * .030 + random() ** 3 * .016) * shape
      const curl = (random() - .48) * .013
      const base = radius + .002 + random() * .004
      const startY = t + random() * .012
      center.set(cos * base, startY, sin * base)
      end.set(center.x + ax * spread, startY + forward, center.z + az * spread)
      middle.copy(center).lerp(end, .51)
      middle.x += ax * spread * .065 - az * curl
      middle.z += az * spread * .065 + ax * curl
      along.subVectors(end, center).normalize()
      sideAxis.set(-az, 0, ax)
      outAxis.crossVectors(along, sideAxis).normalize()
      sideAxis.crossVectors(outAxis, along).normalize()
      const width = (.00052 + random() * .00052) * (.7 + .3 * shape)
      const sun = random()
      furRoot.copy(olive).lerp(straw, .17 + .36 * sun)
      furMid.copy(straw).lerp(silk, .22 + .62 * sun)
      furEnd.copy(furMid).lerp(silk, .24)
      const start = awns.positions.length / 3
      // 用两个逐渐收细的三角截面连接芒尖，从端部观察时细芒仍有体积。
      for (let ring = 0; ring < 2; ring++) {
        for (let side = 0; side < 3; side++) {
          const theta = side * tau / 3
          const r = width * (ring ? .60 : 1)
          p.copy(ring ? middle : center)
            .addScaledVector(outAxis, Math.cos(theta) * r)
            .addScaledVector(sideAxis, Math.sin(theta) * r)
          addVertex(awns, p.x, p.y, p.z, ring ? furMid : furRoot)
        }
      }
      connectRings(awns, start, start + 3, 3)
      const apex = addVertex(awns, end.x, end.y, end.z, furEnd)
      for (let side = 0; side < 3; side++) {
        awns.triangles.push(start + 3 + side, apex, start + 3 + (side + 1) % 3)
      }
    }
  }
  return { spike: toBufferGeometry(kernel), silk: toBufferGeometry(awns) }
}

/**
 * 构造固定拓扑的草茎管。颜色和索引保持静态，位置与法线缓冲区供姿态更新复用。
 * 返回的几何体由模型实例释放。
 */
export function createStemGeometry() {
  const data = createMeshData()
  const tint = new THREE.Color()
  const green = new THREE.Color('#818e44')
  const yellow = new THREE.Color('#bec475')
  for (let ring = 0; ring < stemRings; ring++) {
    for (let side = 0; side < stemSides; side++) {
      tint.copy(green).lerp(yellow, .21 + .18 * Math.cos(side * tau / stemSides * 3))
      const angle = side / stemSides * tau
      addVertex(data, Math.cos(angle), ring / (stemRings - 1), Math.sin(angle), tint)
    }
    if (ring) connectRings(data, (ring - 1) * stemSides, ring * stemSides, stemSides)
  }
  const geometry = toBufferGeometry(data)
  for (const name of ['position', 'normal']) {
    const attribute = geometry.getAttribute(name)
    if (attribute instanceof THREE.BufferAttribute) attribute.setUsage(THREE.DynamicDrawUsage)
  }
  return geometry
}
