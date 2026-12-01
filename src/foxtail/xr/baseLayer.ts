import { PerspectiveCamera, SRGBColorSpace, WebGLRenderTarget, type WebGLRenderer } from 'three'

// Three.js 的 WebXRManager 也用这个方法将浏览器所有的帧缓冲接入渲染器。
type ExternalFramebufferRenderer = WebGLRenderer & {
  setRenderTargetFramebuffer(target: WebGLRenderTarget, framebuffer: WebGLFramebuffer): void
}

/** 让 PC 串流运行时通过 WebXR 基础层接收 Three.js 的左右眼画面。 */
export async function createVRBaseLayer(renderer: WebGLRenderer, session: XRSession) {
  const gl = renderer.getContext()
  await gl.makeXRCompatible()
  const layer = new XRWebGLLayer(session, gl, { alpha: false })
  session.updateRenderState({ baseLayer: layer, depthNear: 0.015, depthFar: 100 })
  const referenceSpace = await session.requestReferenceSpace('local')

  const framebufferRenderer = renderer as ExternalFramebufferRenderer
  const target = Object.assign(new WebGLRenderTarget(layer.framebufferWidth, layer.framebufferHeight, {
    colorSpace: SRGBColorSpace,
  }), { isXRRenderTarget: true })
  target.scissorTest = true
  const camera = new PerspectiveCamera(50, 1, 0.015, 100)

  function draw(views: readonly XRView[], renderEye: (camera: PerspectiveCamera) => void) {
    if (!layer.framebuffer) return
    const previous = renderer.getRenderTarget()
    framebufferRenderer.setRenderTargetFramebuffer(target, layer.framebuffer)
    try {
      for (const view of views) {
        const viewport = layer.getViewport(view)
        if (!viewport) continue
        camera.matrix.fromArray(view.transform.matrix)
        camera.matrix.decompose(camera.position, camera.quaternion, camera.scale)
        camera.updateMatrixWorld(true)
        camera.projectionMatrix.fromArray(view.projectionMatrix)
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
        target.viewport.set(viewport.x, viewport.y, viewport.width, viewport.height)
        target.scissor.copy(target.viewport)
        renderer.setRenderTarget(target)
        renderEye(camera)
      }
    } finally {
      renderer.setRenderTarget(previous)
    }
  }

  return {
    referenceSpace,
    draw,
    dispose() {
      renderer.properties.remove(target)
      target.dispose()
    },
  }
}

export type VRBaseLayer = Awaited<ReturnType<typeof createVRBaseLayer>>
