export type HardwareTier = 'low' | 'mid' | 'high';

export interface RenderProfile {
  isSoftwareGl: boolean;
  isCompactMobile: boolean;
  hardwareTier: HardwareTier;
  deviceMemoryGb: number | null;
  cpuCores: number;
  maxTextureSize: number;
  gpuRenderer: string;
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
      isCompactMobile: false,
      hardwareTier: 'high',
      deviceMemoryGb: null,
      cpuCores: 8,
      maxTextureSize: 8192,
      gpuRenderer: '',
      dpr: [1, 1.5],
      antialias: true,
      shadowsEnabled: true,
      shadowMapSize: 2048,
    };
  }

  let gpuRenderer = '';
  let maxTextureSize = 4096;
  let hasContext = false;

  try {
    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = 1;
    probeCanvas.height = 1;
    const probeOpts: WebGLContextAttributes = {
      antialias: false,
      depth: false,
      stencil: false,
      alpha: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    };
    const gl =
      probeCanvas.getContext('webgl2', probeOpts) ||
      probeCanvas.getContext('webgl', probeOpts);
    if (gl) {
      hasContext = true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      gpuRenderer = String(gl.getParameter(param) || '');
      const texLimit = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE));
      if (Number.isFinite(texLimit) && texLimit > 0) {
        maxTextureSize = texLimit;
      }
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    hasContext = false;
  }

  const isSoftwareGl =
    !hasContext ||
    /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpuRenderer);

  const isCompactMobile =
    (window.matchMedia('(pointer: coarse)').matches ||
      (navigator.maxTouchPoints > 0 &&
        !window.matchMedia('(hover: hover) and (pointer: fine)').matches)) &&
    Math.max(window.innerWidth, window.innerHeight) <= 1366;

  const navExt = navigator as Navigator & { deviceMemory?: number };
  const deviceMemoryGb =
    typeof navExt.deviceMemory === 'number' && Number.isFinite(navExt.deviceMemory)
      ? navExt.deviceMemory
      : null;
  const cpuCores =
    typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency > 0
      ? navigator.hardwareConcurrency
      : isCompactMobile
        ? 4
        : 8;

  const isLowEndMobileGpu =
    /Mali-4|Mali-T|Mali-G3|Mali-G5[0-2]|Adreno \(TM\) [345]|Adreno \(TM\) 61[0-9]|PowerVR|Vivante|VideoCore/i.test(
      gpuRenderer,
    );

  const hardwareTier: HardwareTier = isSoftwareGl
    ? 'low'
    : (deviceMemoryGb !== null && deviceMemoryGb <= 3) ||
        (isCompactMobile && cpuCores <= 4) ||
        isLowEndMobileGpu ||
        maxTextureSize < 4096
      ? 'low'
      : isCompactMobile ||
          (deviceMemoryGb !== null && deviceMemoryGb <= 4) ||
          cpuCores <= 6
        ? 'mid'
        : 'high';

  const nativeDpr = window.devicePixelRatio || 1;
  const maxDpr = isSoftwareGl
    ? 1
    : isCompactMobile
      ? hardwareTier === 'low'
        ? Math.min(nativeDpr, 1.05)
        : Math.min(nativeDpr, 1.35)
      : hardwareTier === 'low'
        ? Math.min(nativeDpr, 1.25)
        : hardwareTier === 'mid'
          ? Math.min(nativeDpr, 1.5)
          : Math.min(nativeDpr, 2);

  const minDpr = hardwareTier === 'low' && isCompactMobile ? 0.8 : 1;

  cachedProfile = {
    isSoftwareGl,
    isCompactMobile,
    hardwareTier,
    deviceMemoryGb,
    cpuCores,
    maxTextureSize,
    gpuRenderer,
    dpr: [minDpr, maxDpr],
    antialias: !isSoftwareGl && !isCompactMobile && hardwareTier === 'high',
    shadowsEnabled: !isSoftwareGl,
    shadowMapSize: isSoftwareGl
      ? 512
      : isCompactMobile
        ? hardwareTier === 'low'
          ? 512
          : 1024
        : hardwareTier === 'mid'
          ? 1024
          : 2048,
  };

  return cachedProfile;
}
