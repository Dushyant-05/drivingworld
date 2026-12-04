export interface RenderProfile {
  isSoftwareGl: boolean;
  dpr: [number, number];
  antialias: boolean;
  shadowsEnabled: boolean;
  shadowMapSize: number;
}

let cachedProfile: RenderProfile | null = null;

export function getRenderProfile(): RenderProfile {
  if (cachedProfile) return cachedProfile;
  if (typeof window === 'undefined') {
    return {
      isSoftwareGl: false,
      dpr: [1, 1.5],
      antialias: true,
      shadowsEnabled: true,
      shadowMapSize: 2048,
    };
  }

  const isSoftwareGl = (() => {
    try {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return false;
    }
  })();

  const isCompactMobile =
    typeof window !== 'undefined' &&
    (window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0) &&
    Math.max(window.innerWidth, window.innerHeight) <= 1366;

  const maxDpr = isSoftwareGl
    ? 1
    : isCompactMobile
      ? Math.min(window.devicePixelRatio || 1, 1.5)
      : Math.min(window.devicePixelRatio || 1, 2);

  cachedProfile = {
    isSoftwareGl,
    dpr: [1, maxDpr],
    antialias: !isSoftwareGl,
    shadowsEnabled: !isSoftwareGl,
    shadowMapSize: isSoftwareGl ? 512 : isCompactMobile ? 1024 : 2048,
  };

  return cachedProfile;
}
