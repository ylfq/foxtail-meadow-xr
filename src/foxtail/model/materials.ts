import * as THREE from 'three'

/**
 * 创建草茎、颖壳和细芒的独立材质。穗头顶点使用归一化穗长坐标。
 * 两种穗头材质引用同一组截面矩阵，由模型每帧原地更新，材质由模型统一释放。
 */
export function createFoxtailMaterials(stations: THREE.Matrix4[]) {
  const frameCount = stations.length
  if (frameCount < 2) throw new RangeError('穗轴变形至少需要两个截面')
  const stemMaterial = new THREE.MeshLambertMaterial({ vertexColors: true })
  const seedMaterial = new THREE.MeshLambertMaterial({ vertexColors: true })
  const awnMaterial = new THREE.MeshLambertMaterial({
    vertexColors: true, transparent: true, opacity: .79, depthWrite: false,
  })

  // 两种穗头材质共用截面矩阵。在顶点所属的相邻截面之间插值，位置和法线一同弯曲。
  for (const material of [seedMaterial, awnMaterial]) {
    // 截面数量也是着色器源码的一部分，细分不同的模型不能复用同一编译结果。
    const kind = material === awnMaterial ? 'foxtail-silk' : 'foxtail-glumes'
    material.customProgramCacheKey = () => kind + '-' + frameCount
    material.onBeforeCompile = shader => {
      shader.uniforms.foxtailFrames = { value: stations }
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 foxtailFrames[' + frameCount + '];')
        .replace('void main() {', `void main() {
          float alongSpike = clamp(position.y, 0.0, 1.0);
          float station = alongSpike * ${frameCount - 1}.0;
          int low = min(int(floor(station)), ${frameCount - 2});
          float fraction = station - float(low);
          mat4 spine = (1.0 - fraction) * foxtailFrames[low] + fraction * foxtailFrames[low + 1];`)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = mat3(spine) * objectNormal;')
        .replace('#include <begin_vertex>', 'vec3 transformed = (spine * vec4(position.x, position.y - alongSpike, position.z, 1.0)).xyz;')
      if (material === awnMaterial) {
        // 增加少许本色光模拟逆光透射，使背光面的细芒也有层次。
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
          'outgoingLight = outgoingLight * 0.83 + diffuseColor.rgb * 0.30;\n#include <opaque_fragment>')
      }
    }
  }
  return { stemMaterial, seedMaterial, awnMaterial }
}
