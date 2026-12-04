import * as THREE from 'three';
import type { IndianSignKind } from '@/src/world/worldData';

function createSeededRandom(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function buildNormalFromHeight(
  heightData: Float32Array,
  size: number,
  strength: number,
  wrapX = true,
): THREE.DataTexture {
  const rgba = new Uint8Array(size * size * 4);
  const sample = (x: number, y: number) => {
    const sx = wrapX ? ((x % size) + size) % size : Math.max(0, Math.min(size - 1, x));
    const sy = ((y % size) + size) % size;
    return heightData[sy * size + sx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hL = sample(x - 1, y);
      const hR = sample(x + 1, y);
      const hD = sample(x, y - 1);
      const hU = sample(x, y + 1);
      let nx = (hL - hR) * strength;
      let ny = (hD - hU) * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      rgba[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      rgba[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      rgba[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
  tex.wrapS = wrapX ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

export interface RoadTextureSet {
  asphalt2LaneMap: THREE.CanvasTexture;
  asphalt4LaneMap: THREE.CanvasTexture;
  asphaltTownMap: THREE.CanvasTexture;
  asphaltRuralMap: THREE.CanvasTexture;
  asphaltPlainMap: THREE.CanvasTexture;
  asphaltNormal: THREE.DataTexture;
  asphaltRoughness: THREE.CanvasTexture;
}

function paintAsphaltBase(
  ctx: CanvasRenderingContext2D,
  size: number,
  rand: () => number,
  edgeDustStrength = 0.68,
  baseHex = '#2a2d32',
) {
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle broad longitudinal weathered bitumen mottling (seamless vertically)
  for (let p = 0; p < 22; p++) {
    const px = size * (0.06 + rand() * 0.88);
    const py = rand() * size;
    const rx = 18 + rand() * 44;
    const ry = 36 + rand() * 96;
    const tone = rand() > 0.5 ? 24 : 52;
    for (const wy of [-size, 0, size]) {
      const grad = ctx.createRadialGradient(px, py + wy, rx * 0.15, px, py + wy, Math.max(rx, ry));
      grad.addColorStop(0, `rgba(${tone},${tone + 2},${tone + 5},${0.14 + rand() * 0.14})`);
      grad.addColorStop(1, `rgba(${tone},${tone + 2},${tone + 5},0)`);
      ctx.save();
      ctx.translate(px, py + wy);
      ctx.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(rx, ry), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Multi-scale mineral aggregate (basalt grit, quartz flecks, aged binder)
  const fineCount = Math.floor((size / 1024) * (size / 1024) * 76000);
  for (let i = 0; i < fineCount; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const isLight = rand() > 0.62;
    const v = isLight ? Math.floor(58 + rand() * 48) : Math.floor(24 + rand() * 28);
    const alpha = isLight ? 0.14 + rand() * 0.24 : 0.22 + rand() * 0.32;
    const chip = rand() > 0.82 ? 2.4 : 1.5;
    ctx.fillStyle = `rgba(${v},${v + 1},${v + 3},${alpha})`;
    ctx.fillRect(x, y, chip, chip);
  }

  // Subtle meandering tar-sealed hairline cracks
  if (edgeDustStrength > 0) {
    ctx.lineWidth = 1.4;
    for (let c = 0; c < 10; c++) {
      let cx = size * (0.1 + rand() * 0.8);
      let cy = rand() * size;
      ctx.strokeStyle = 'rgba(13,14,17,0.52)';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let s = 0; s < 13; s++) {
        cx += (rand() - 0.5) * 16;
        cy += 14 + rand() * 18;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }

    // Dusty Indian laterite-gravel edge taper
    const edgeGrad = ctx.createLinearGradient(0, 0, size, 0);
    edgeGrad.addColorStop(0.0, `rgba(98,71,48,${edgeDustStrength})`);
    edgeGrad.addColorStop(0.032, `rgba(68,54,42,${edgeDustStrength * 0.52})`);
    edgeGrad.addColorStop(0.068, 'rgba(26,27,30,0.0)');
    edgeGrad.addColorStop(0.932, 'rgba(26,27,30,0.0)');
    edgeGrad.addColorStop(0.968, `rgba(68,54,42,${edgeDustStrength * 0.52})`);
    edgeGrad.addColorStop(1.0, `rgba(98,71,48,${edgeDustStrength})`);
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(0, 0, size, size);
  }
}

function paintSlightlyWornStripe(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  rand: () => number,
  wearDensity = 0.08,
) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
  // Subtle micro-aggregate peeking through weathered thermoplastic paint
  ctx.fillStyle = 'rgba(34,36,41,0.24)';
  const chips = Math.floor(h * wearDensity);
  for (let i = 0; i < chips; i++) {
    ctx.fillRect(x + rand() * w, y + rand() * h, 1.5 + rand() * 2.5, 1.5 + rand() * 3.0);
  }
}

function paintCatsEyeStud(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  glowColor: string,
) {
  ctx.fillStyle = 'rgba(15,17,22,0.85)';
  ctx.fillRect(cx - 5, cy - 4, 10, 8);
  ctx.fillStyle = glowColor;
  ctx.fillRect(cx - 3.5, cy - 2.2, 7, 4.4);
}

export function createRoadTextures(maxAnisotropy = 8): RoadTextureSet {
  const size = 1024;
  const rand = createSeededRandom(4207);

  // 1. 2-Lane Indian State & Mountain Highway
  const c2 = document.createElement('canvas');
  c2.width = size;
  c2.height = size;
  const ctx2 = c2.getContext('2d')!;
  paintAsphaltBase(ctx2, size, rand, 0.70, '#2a2d32');

  // Natural tire wear darkening in both lane wheel paths
  const wear2 = ctx2.createLinearGradient(0, 0, size, 0);
  wear2.addColorStop(0.0, 'rgba(15,17,21,0)');
  wear2.addColorStop(0.20, 'rgba(15,17,21,0.34)');
  wear2.addColorStop(0.35, 'rgba(15,17,21,0.26)');
  wear2.addColorStop(0.46, 'rgba(15,17,21,0)');
  wear2.addColorStop(0.54, 'rgba(15,17,21,0)');
  wear2.addColorStop(0.65, 'rgba(15,17,21,0.26)');
  wear2.addColorStop(0.80, 'rgba(15,17,21,0.34)');
  wear2.addColorStop(1.0, 'rgba(15,17,21,0)');
  ctx2.fillStyle = wear2;
  ctx2.fillRect(0, 0, size, size);

  paintSlightlyWornStripe(ctx2, Math.floor(size * 0.052), 0, 14, size, '#eef2f6', rand);
  paintSlightlyWornStripe(
    ctx2,
    Math.floor(size * 0.948) - 14,
    0,
    14,
    size,
    '#eef2f6',
    rand,
  );

  const dashCount = 4;
  const step = size / dashCount;
  for (let d = 0; d < dashCount; d++) {
    const dy = d * step + 28;
    paintSlightlyWornStripe(
      ctx2,
      size * 0.5 - 7,
      dy,
      14,
      step * 0.46,
      '#eab308',
      rand,
    );
    if (d % 2 === 0) {
      paintCatsEyeStud(ctx2, size * 0.5, dy + step * 0.68, '#fde047');
    }
  }

  const asphalt2LaneMap = new THREE.CanvasTexture(c2);
  asphalt2LaneMap.colorSpace = THREE.SRGBColorSpace;
  asphalt2LaneMap.wrapS = THREE.ClampToEdgeWrapping;
  asphalt2LaneMap.wrapT = THREE.RepeatWrapping;
  asphalt2LaneMap.anisotropy = maxAnisotropy;

  // 2. 4-Lane Divided Indian National Highway (NH-37)
  const c4 = document.createElement('canvas');
  c4.width = size;
  c4.height = size;
  const ctx4 = c4.getContext('2d')!;
  const rand4 = createSeededRandom(7331);
  paintAsphaltBase(ctx4, size, rand4, 0.50, '#272a2f');

  const wear4 = ctx4.createLinearGradient(0, 0, size, 0);
  wear4.addColorStop(0.0, 'rgba(14,16,20,0)');
  wear4.addColorStop(0.16, 'rgba(14,16,20,0.34)');
  wear4.addColorStop(0.35, 'rgba(14,16,20,0.30)');
  wear4.addColorStop(0.46, 'rgba(14,16,20,0)');
  wear4.addColorStop(0.54, 'rgba(14,16,20,0)');
  wear4.addColorStop(0.65, 'rgba(14,16,20,0.30)');
  wear4.addColorStop(0.84, 'rgba(14,16,20,0.34)');
  wear4.addColorStop(1.0, 'rgba(14,16,20,0)');
  ctx4.fillStyle = wear4;
  ctx4.fillRect(0, 0, size, size);

  paintSlightlyWornStripe(ctx4, Math.floor(size * 0.044), 0, 12, size, '#f1f5f9', rand4);
  paintSlightlyWornStripe(
    ctx4,
    Math.floor(size * 0.956) - 12,
    0,
    12,
    size,
    '#f1f5f9',
    rand4,
  );
  paintSlightlyWornStripe(ctx4, Math.floor(size * 0.464), 0, 11, size, '#facc15', rand4);
  paintSlightlyWornStripe(
    ctx4,
    Math.floor(size * 0.536) - 11,
    0,
    11,
    size,
    '#facc15',
    rand4,
  );

  for (let d = 0; d < 4; d++) {
    const dy = d * step + 32;
    paintSlightlyWornStripe(
      ctx4,
      Math.floor(size * 0.255) - 5,
      dy,
      10,
      step * 0.42,
      '#f8fafc',
      rand4,
    );
    paintSlightlyWornStripe(
      ctx4,
      Math.floor(size * 0.745) - 5,
      dy,
      10,
      step * 0.42,
      '#f8fafc',
      rand4,
    );
    if (d % 2 === 0) {
      paintCatsEyeStud(ctx4, Math.floor(size * 0.255), dy + step * 0.66, '#f8fafc');
      paintCatsEyeStud(ctx4, Math.floor(size * 0.745), dy + step * 0.66, '#f8fafc');
    }
  }

  const asphalt4LaneMap = new THREE.CanvasTexture(c4);
  asphalt4LaneMap.colorSpace = THREE.SRGBColorSpace;
  asphalt4LaneMap.wrapS = THREE.ClampToEdgeWrapping;
  asphalt4LaneMap.wrapT = THREE.RepeatWrapping;
  asphalt4LaneMap.anisotropy = maxAnisotropy;

  // 2b. Jorhat Town Main Street (Urban swept shoulders + crisp white lane dashes)
  const ct = document.createElement('canvas');
  ct.width = size;
  ct.height = size;
  const ctxt = ct.getContext('2d')!;
  const randT = createSeededRandom(6143);
  paintAsphaltBase(ctxt, size, randT, 0.26, '#2d3035');

  const wearT = ctxt.createLinearGradient(0, 0, size, 0);
  wearT.addColorStop(0.0, 'rgba(66,62,56,0.34)');
  wearT.addColorStop(0.055, 'rgba(20,22,25,0)');
  wearT.addColorStop(0.24, 'rgba(15,17,21,0.32)');
  wearT.addColorStop(0.5, 'rgba(15,17,21,0)');
  wearT.addColorStop(0.76, 'rgba(15,17,21,0.32)');
  wearT.addColorStop(0.945, 'rgba(20,22,25,0)');
  wearT.addColorStop(1.0, 'rgba(66,62,56,0.34)');
  ctxt.fillStyle = wearT;
  ctxt.fillRect(0, 0, size, size);

  paintSlightlyWornStripe(ctxt, Math.floor(size * 0.048), 0, 14, size, '#e2e8f0', randT);
  paintSlightlyWornStripe(
    ctxt,
    Math.floor(size * 0.952) - 14,
    0,
    14,
    size,
    '#e2e8f0',
    randT,
  );
  for (let d = 0; d < 4; d++) {
    paintSlightlyWornStripe(
      ctxt,
      size * 0.5 - 6,
      d * step + 28,
      12,
      step * 0.48,
      '#f1f5f9',
      randT,
    );
  }

  const asphaltTownMap = new THREE.CanvasTexture(ct);
  asphaltTownMap.colorSpace = THREE.SRGBColorSpace;
  asphaltTownMap.wrapS = THREE.ClampToEdgeWrapping;
  asphaltTownMap.wrapT = THREE.RepeatWrapping;
  asphaltTownMap.anisotropy = maxAnisotropy;

  // 2c. Narrow Assam Rural Village & Tea Estate Road (weathered tarmac, Assam laterite edges, worn center dashes)
  const cr = document.createElement('canvas');
  cr.width = size;
  cr.height = size;
  const ctxr = cr.getContext('2d')!;
  const randR = createSeededRandom(2917);
  paintAsphaltBase(ctxr, size, randR, 0.88, '#303236');

  const ruralEdge = ctxr.createLinearGradient(0, 0, size, 0);
  ruralEdge.addColorStop(0.0, 'rgba(116,78,50,0.56)');
  ruralEdge.addColorStop(0.085, 'rgba(84,62,44,0.22)');
  ruralEdge.addColorStop(0.15, 'rgba(28,30,34,0)');
  ruralEdge.addColorStop(0.85, 'rgba(28,30,34,0)');
  ruralEdge.addColorStop(0.915, 'rgba(84,62,44,0.22)');
  ruralEdge.addColorStop(1.0, 'rgba(116,78,50,0.56)');
  ctxr.fillStyle = ruralEdge;
  ctxr.fillRect(0, 0, size, size);

  for (let d = 0; d < 4; d++) {
    paintSlightlyWornStripe(
      ctxr,
      size * 0.5 - 4,
      d * step + 48,
      8,
      step * 0.34,
      'rgba(226,232,240,0.72)',
      randR,
      0.14,
    );
  }

  const asphaltRuralMap = new THREE.CanvasTexture(cr);
  asphaltRuralMap.colorSpace = THREE.SRGBColorSpace;
  asphaltRuralMap.wrapS = THREE.ClampToEdgeWrapping;
  asphaltRuralMap.wrapT = THREE.RepeatWrapping;
  asphaltRuralMap.anisotropy = maxAnisotropy;

  // 2d. Seamless Unlined Asphalt for Junction Aprons & Forecourt Pads (tone-matched to roads)
  const cp = document.createElement('canvas');
  cp.width = 512;
  cp.height = 512;
  const ctxp = cp.getContext('2d')!;
  const randP = createSeededRandom(5503);
  paintAsphaltBase(ctxp, 512, randP, 0, '#2a2d32');

  const asphaltPlainMap = new THREE.CanvasTexture(cp);
  asphaltPlainMap.colorSpace = THREE.SRGBColorSpace;
  asphaltPlainMap.wrapS = THREE.RepeatWrapping;
  asphaltPlainMap.wrapT = THREE.RepeatWrapping;
  asphaltPlainMap.anisotropy = maxAnisotropy;

  // 3. Multi-Scale Tangent-Space Asphalt Normal Map (512x512 fine + coarse stone relief)
  const nSize = 512;
  const heightField = new Float32Array(nSize * nSize);
  const randN = createSeededRandom(8191);
  for (let y = 0; y < nSize; y++) {
    for (let x = 0; x < nSize; x++) {
      const coarse =
        Math.sin((x / nSize) * Math.PI * 12) * Math.cos((y / nSize) * Math.PI * 10) * 0.22;
      const grit = (randN() - 0.5) * 0.55;
      heightField[y * nSize + x] = coarse + grit;
    }
  }
  for (let c = 0; c < 10; c++) {
    let cx = Math.floor(nSize * (0.1 + randN() * 0.8));
    let cy = Math.floor(randN() * nSize);
    for (let s = 0; s < 32; s++) {
      const idx = (((cy % nSize) + nSize) % nSize) * nSize + (((cx % nSize) + nSize) % nSize);
      heightField[idx] -= 1.05;
      cx += Math.round((randN() - 0.5) * 2);
      cy += 4;
    }
  }
  const asphaltNormal = buildNormalFromHeight(heightField, nSize, 1.25, true);
  asphaltNormal.anisotropy = maxAnisotropy;

  // 4. Matte Mineral Asphalt Roughness Map (0.86..0.95 -> zero plastic glare)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 512;
  roughCanvas.height = 512;
  const rCtx = roughCanvas.getContext('2d')!;
  rCtx.fillStyle = '#efefef';
  rCtx.fillRect(0, 0, 512, 512);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(512 * 0.16, 0, 512 * 0.2, 512);
  rCtx.fillRect(512 * 0.64, 0, 512 * 0.2, 512);
  for (let i = 0; i < 18000; i++) {
    const g = Math.floor(204 + randN() * 44);
    rCtx.fillStyle = `rgba(${g},${g},${g},0.35)`;
    rCtx.fillRect(randN() * 512, randN() * 512, 2, 2);
  }

  const asphaltRoughness = new THREE.CanvasTexture(roughCanvas);
  asphaltRoughness.wrapS = THREE.ClampToEdgeWrapping;
  asphaltRoughness.wrapT = THREE.RepeatWrapping;
  asphaltRoughness.anisotropy = maxAnisotropy;

  return {
    asphalt2LaneMap,
    asphalt4LaneMap,
    asphaltTownMap,
    asphaltRuralMap,
    asphaltPlainMap,
    asphaltNormal,
    asphaltRoughness,
  };
}

export function createCrosswalkTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  const rand = createSeededRandom(7731);
  // Crisp white pedestrian zebra bars + stop bar
  const barCount = 7;
  const slot = w / barCount;
  for (let i = 0; i < barCount; i++) {
    paintSlightlyWornStripe(ctx, i * slot + 12, 34, slot - 24, 150, 'rgba(241,245,249,0.90)', rand, 0.05);
  }
  paintSlightlyWornStripe(ctx, 10, 214, w - 20, 22, 'rgba(241,245,249,0.88)', rand, 0.05);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export interface TerrainTextureSet {
  grassDetailMap: THREE.CanvasTexture;
  terrainNormalMap: THREE.DataTexture;
  waterNormalMap: THREE.DataTexture;
}

export function createTerrainTextureSet(maxAnisotropy = 4): TerrainTextureSet {
  const size = 512;
  const rand = createSeededRandom(9912);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#d4d9cc';
  ctx.fillRect(0, 0, size, size);

  // Subtle organic earth/clover blotches
  for (let i = 0; i < 180; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 10 + rand() * 28;
    const shade = Math.floor(175 + rand() * 55);
    ctx.fillStyle = `rgba(${shade - 6},${shade + 4},${shade - 14},0.16)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine directional turf fibers
  for (let i = 0; i < 18000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const shade = Math.floor(155 + rand() * 88);
    ctx.fillStyle = `rgba(${shade},${shade + 8},${shade - 10},0.38)`;
    ctx.fillRect(x, y, 1.5, 4.0);
  }

  const grassDetailMap = new THREE.CanvasTexture(canvas);
  grassDetailMap.colorSpace = THREE.SRGBColorSpace;
  grassDetailMap.wrapS = THREE.RepeatWrapping;
  grassDetailMap.wrapT = THREE.RepeatWrapping;
  grassDetailMap.repeat.set(96, 96);
  grassDetailMap.anisotropy = maxAnisotropy;

  // Terrain micro-relief normal map
  const nSize = 256;
  const hData = new Float32Array(nSize * nSize);
  for (let y = 0; y < nSize; y++) {
    for (let x = 0; x < nSize; x++) {
      const s =
        Math.sin((x / nSize) * Math.PI * 8) * Math.cos((y / nSize) * Math.PI * 8) * 0.25 +
        (rand() - 0.5) * 0.5;
      hData[y * nSize + x] = s;
    }
  }
  const terrainNormalMap = buildNormalFromHeight(hData, nSize, 1.15, true);
  terrainNormalMap.repeat.set(84, 84);
  terrainNormalMap.anisotropy = maxAnisotropy;

  // Rippling Assam village pond normal map
  const wSize = 256;
  const wData = new Float32Array(wSize * wSize);
  for (let y = 0; y < wSize; y++) {
    for (let x = 0; x < wSize; x++) {
      const u = (x / wSize) * Math.PI * 2;
      const v = (y / wSize) * Math.PI * 2;
      wData[y * wSize + x] =
        Math.sin(u * 4 + Math.cos(v * 3)) * 0.35 +
        Math.cos(v * 6 - Math.sin(u * 5)) * 0.25 +
        Math.sin((u + v) * 9) * 0.15;
    }
  }
  const waterNormalMap = buildNormalFromHeight(wData, wSize, 1.6, true);
  waterNormalMap.repeat.set(4, 4);

  return { grassDetailMap, terrainNormalMap, waterNormalMap };
}

export interface FoliageTextureSet {
  barkMap: THREE.CanvasTexture;
  barkNormal: THREE.DataTexture;
  broadleafCardMap: THREE.CanvasTexture;
  palmFrondMap: THREE.CanvasTexture;
  bambooLeafMap: THREE.CanvasTexture;
  grassTuftMap: THREE.CanvasTexture;
}

export function createFoliageTextureSet(maxAnisotropy = 4): FoliageTextureSet {
  const rand = createSeededRandom(5107);

  // 1. Tropical Bark Texture + Normal (fissured bark + subtle green moss flecks)
  const bSize = 256;
  const bCanvas = document.createElement('canvas');
  bCanvas.width = bSize;
  bCanvas.height = bSize;
  const bCtx = bCanvas.getContext('2d')!;
  bCtx.fillStyle = '#5c4636';
  bCtx.fillRect(0, 0, bSize, bSize);
  const bHeight = new Float32Array(bSize * bSize);
  for (let x = 0; x < bSize; x++) {
    const furrow =
      Math.sin((x / bSize) * Math.PI * 18) * 0.36 +
      Math.sin((x / bSize) * Math.PI * 7 + 1.2) * 0.18;
    for (let y = 0; y < bSize; y++) {
      const n = (rand() - 0.5) * 0.28;
      const h =
        furrow +
        Math.sin((y / bSize) * Math.PI * 6 + x * 0.16) * 0.22 +
        n;
      bHeight[y * bSize + x] = h;
      const v = Math.max(24, Math.min(220, Math.floor(82 + h * 38)));
      const moss = h < -0.24 && rand() > 0.72 ? 1 : 0;
      bCtx.fillStyle = moss
        ? `rgb(${Math.max(0, v - 14)},${Math.min(255, v + 22)},${Math.max(0, v - 26)})`
        : `rgb(${v + 16},${v + 2},${v - 14})`;
      bCtx.fillRect(x, y, 1, 1);
    }
  }
  const barkMap = new THREE.CanvasTexture(bCanvas);
  barkMap.colorSpace = THREE.SRGBColorSpace;
  barkMap.wrapS = THREE.RepeatWrapping;
  barkMap.wrapT = THREE.RepeatWrapping;
  barkMap.anisotropy = maxAnisotropy;
  const barkNormal = buildNormalFromHeight(bHeight, bSize, 1.85, true);

  // 2. Broadleaf Tropical Leaf Cluster Card (512x512 depth-shaded RGBA cutout)
  const lSize = 512;
  const lCanvas = document.createElement('canvas');
  lCanvas.width = lSize;
  lCanvas.height = lSize;
  const lCtx = lCanvas.getContext('2d')!;
  lCtx.clearRect(0, 0, lSize, lSize);

  // Paint deep interior shadow twigs + inner leaves first, then brighter sunlit outer leaves
  for (let pass = 0; pass < 2; pass++) {
    const count = pass === 0 ? 95 : 105;
    for (let i = 0; i < count; i++) {
      const angle = rand() * Math.PI * 2;
      const dist =
        pass === 0
          ? Math.sqrt(rand()) * 145
          : 36 + Math.sqrt(rand()) * 168;
      const cx = lSize * 0.5 + Math.cos(angle) * dist;
      const cy = lSize * 0.5 + Math.sin(angle) * dist;
      const rot = angle + (rand() - 0.5) * 1.45;
      const lw = 18 + rand() * 20;
      const ll = 36 + rand() * 34;
      const shade = rand();

      lCtx.save();
      lCtx.translate(cx, cy);
      lCtx.rotate(rot);
      if (pass === 0) {
        lCtx.fillStyle = shade < 0.5 ? '#355c24' : '#446e2b';
      } else {
        lCtx.fillStyle =
          shade < 0.34
            ? '#64923a'
            : shade < 0.72
              ? '#7fad47'
              : '#a2c95b';
      }
      lCtx.beginPath();
      lCtx.moveTo(0, -ll * 0.52);
      lCtx.quadraticCurveTo(lw * 0.78, -ll * 0.05, 0, ll * 0.52);
      lCtx.quadraticCurveTo(-lw * 0.78, -ll * 0.05, 0, -ll * 0.52);
      lCtx.fill();

      // Central midrib & subtle lateral veins
      lCtx.strokeStyle = pass === 0 ? 'rgba(40,70,25,0.45)' : 'rgba(205,232,140,0.42)';
      lCtx.lineWidth = 1.4;
      lCtx.beginPath();
      lCtx.moveTo(0, -ll * 0.44);
      lCtx.lineTo(0, ll * 0.44);
      lCtx.stroke();
      lCtx.restore();
    }
  }
  const broadleafCardMap = new THREE.CanvasTexture(lCanvas);
  broadleafCardMap.colorSpace = THREE.SRGBColorSpace;
  broadleafCardMap.anisotropy = maxAnisotropy;

  // 3. Pinnate Palm Frond (512x512 Areca & Coconut Palm Leaflets)
  const pSize = 512;
  const pCanvas = document.createElement('canvas');
  pCanvas.width = pSize;
  pCanvas.height = pSize;
  const pCtx = pCanvas.getContext('2d')!;
  pCtx.clearRect(0, 0, pSize, pSize);

  const rachisGrad = pCtx.createLinearGradient(256, 504, 256, 20);
  rachisGrad.addColorStop(0, '#6a7f34');
  rachisGrad.addColorStop(1, '#a3c75c');
  pCtx.strokeStyle = rachisGrad;
  pCtx.lineWidth = 8;
  pCtx.beginPath();
  pCtx.moveTo(256, 506);
  pCtx.lineTo(256, 24);
  pCtx.stroke();

  for (let row = 0; row < 38; row++) {
    const t = row / 37;
    const y = 486 - t * 448;
    const span = Math.sin(Math.pow(t, 0.72) * Math.PI * 0.94) * 226 + 24;
    for (const side of [-1, 1]) {
      const tipDrop = 14 + t * 18;
      pCtx.fillStyle = row % 3 === 0 ? '#6e9c38' : row % 3 === 1 ? '#87b848' : '#a1cc58';
      pCtx.beginPath();
      pCtx.moveTo(256, y);
      pCtx.quadraticCurveTo(256 + side * span * 0.56, y - 28, 256 + side * span, y + tipDrop);
      pCtx.quadraticCurveTo(256 + side * span * 0.52, y - 6, 256, y + 10);
      pCtx.closePath();
      pCtx.fill();
    }
  }
  const palmFrondMap = new THREE.CanvasTexture(pCanvas);
  palmFrondMap.colorSpace = THREE.SRGBColorSpace;
  palmFrondMap.anisotropy = maxAnisotropy;

  // 4. Bamboo Lanceolate Leaf Spray (512x512)
  const bmSize = 512;
  const bmCanvas = document.createElement('canvas');
  bmCanvas.width = bmSize;
  bmCanvas.height = bmSize;
  const bmCtx = bmCanvas.getContext('2d')!;
  bmCtx.clearRect(0, 0, bmSize, bmSize);
  for (let i = 0; i < 110; i++) {
    const cx = 76 + rand() * 360;
    const cy = 76 + rand() * 360;
    const ang = -0.95 + rand() * 1.9;
    const len = 58 + rand() * 64;
    bmCtx.save();
    bmCtx.translate(cx, cy);
    bmCtx.rotate(ang);
    const tone = rand();
    bmCtx.fillStyle = tone < 0.35 ? '#5b8a34' : tone < 0.7 ? '#7cb048' : '#9dcc5d';
    bmCtx.beginPath();
    bmCtx.moveTo(0, -len * 0.5);
    bmCtx.quadraticCurveTo(10, 0, 0, len * 0.5);
    bmCtx.quadraticCurveTo(-10, 0, 0, -len * 0.5);
    bmCtx.fill();
    bmCtx.restore();
  }
  const bambooLeafMap = new THREE.CanvasTexture(bmCanvas);
  bambooLeafMap.colorSpace = THREE.SRGBColorSpace;
  bambooLeafMap.anisotropy = maxAnisotropy;

  // 5. Wild Grass & Paddy Blade Tuft (512x512)
  const gSize = 512;
  const gCanvas = document.createElement('canvas');
  gCanvas.width = gSize;
  gCanvas.height = gSize;
  const gCtx = gCanvas.getContext('2d')!;
  gCtx.clearRect(0, 0, gSize, gSize);
  for (let b = 0; b < 48; b++) {
    const bx = 64 + rand() * 384;
    const tipX = bx + (rand() - 0.5) * 145;
    const tipY = 36 + rand() * 220;
    const midX = (bx + tipX) * 0.5 + (rand() - 0.5) * 32;
    const midY = (gSize + tipY) * 0.5;
    const w = 6 + rand() * 8;

    const grad = gCtx.createLinearGradient(bx, gSize, tipX, tipY);
    grad.addColorStop(0, '#446324');
    grad.addColorStop(0.58, '#87b344');
    grad.addColorStop(1, '#bfd870');
    gCtx.fillStyle = grad;

    gCtx.beginPath();
    gCtx.moveTo(bx - w, gSize);
    gCtx.quadraticCurveTo(midX - w * 0.4, midY, tipX, tipY);
    gCtx.quadraticCurveTo(midX + w * 0.4, midY, bx + w, gSize);
    gCtx.closePath();
    gCtx.fill();
  }
  const grassTuftMap = new THREE.CanvasTexture(gCanvas);
  grassTuftMap.colorSpace = THREE.SRGBColorSpace;
  grassTuftMap.anisotropy = maxAnisotropy;

  return {
    barkMap,
    barkNormal,
    broadleafCardMap,
    palmFrondMap,
    bambooLeafMap,
    grassTuftMap,
  };
}

export function createCloudTexture(): THREE.CanvasTexture {
  const size = 256;
  const rand = createSeededRandom(3031);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const puffs = [
    { x: 128, y: 128, r: 74, a: 0.45 },
    { x: 86, y: 142, r: 58, a: 0.42 },
    { x: 172, y: 144, r: 56, a: 0.42 },
    { x: 112, y: 102, r: 54, a: 0.48 },
    { x: 150, y: 108, r: 48, a: 0.45 },
  ];
  for (let i = 0; i < 6; i++) {
    puffs.push({
      x: 72 + rand() * 112,
      y: 96 + rand() * 64,
      r: 30 + rand() * 28,
      a: 0.3,
    });
  }

  for (const p of puffs) {
    const grad = ctx.createRadialGradient(p.x, p.y - p.r * 0.12, p.r * 0.1, p.x, p.y, p.r);
    grad.addColorStop(0, `rgba(255, 252, 244, ${p.a})`);
    grad.addColorStop(0.55, `rgba(244, 247, 252, ${p.a * 0.65})`);
    grad.addColorStop(1, 'rgba(235, 240, 248, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTireTexture(): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const w = 256;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#181a1f';
  ctx.fillRect(0, 0, w, h);

  const b = document.createElement('canvas');
  b.width = w;
  b.height = h;
  const bCtx = b.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  // Diagonal V-groove tread channels
  bCtx.strokeStyle = '#1a1a1a';
  bCtx.lineWidth = 6;
  for (let y = -32; y < h + 32; y += 22) {
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(w * 0.5, y + 16);
    bCtx.lineTo(w, y);
    bCtx.stroke();

    ctx.strokeStyle = '#101215';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w * 0.5, y + 16);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Longitudinal rainwater grooves
  bCtx.fillStyle = '#202020';
  bCtx.fillRect(w * 0.3, 0, 8, h);
  bCtx.fillRect(w * 0.7 - 8, 0, 8, h);

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1, 5);

  const bump = new THREE.CanvasTexture(b);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(1, 5);

  return { map, bump };
}

export function createCorrugatedRoofTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  for (let x = 0; x < size; x++) {
    const wave = Math.sin((x / size) * Math.PI * 48) * 0.5 + 0.5;
    const g = Math.floor(148 + wave * 82);
    ctx.fillStyle = `rgb(${g},${g},${g})`;
    ctx.fillRect(x, 0, 1, size);
  }
  const rand = createSeededRandom(5512);
  for (let i = 0; i < 800; i++) {
    ctx.fillStyle = `rgba(128,74,45,${0.08 + rand() * 0.16})`;
    ctx.fillRect(rand() * size, rand() * size, 4 + rand() * 14, 3 + rand() * 9);
  }
  // Horizontal sheet overlap seams
  ctx.fillStyle = 'rgba(20,20,20,0.22)';
  ctx.fillRect(0, 170, size, 4);
  ctx.fillRect(0, 340, size, 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createBuildingFacadeTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 512;
  const rand = createSeededRandom(3108);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#e5e1d8';
  ctx.fillRect(0, 0, size, size);

  // Weathered plaster & subtle monsoon water streaks
  for (let i = 0; i < 6500; i++) {
    const shade = Math.floor(185 + rand() * 58);
    ctx.fillStyle = `rgba(${shade},${shade - 3},${shade - 8},0.26)`;
    ctx.fillRect(rand() * size, rand() * size, 2.5, 2.5);
  }
  for (let s = 0; s < 35; s++) {
    const sx = rand() * size;
    const sy = rand() * size;
    ctx.fillStyle = 'rgba(92,86,74,0.12)';
    ctx.fillRect(sx, sy, 4 + rand() * 10, 24 + rand() * 68);
  }

  // Ground-floor corrugated steel shop shutters
  for (const sx of [44, 286]) {
    ctx.fillStyle = '#334155';
    ctx.fillRect(sx, 304, 180, 188);
    ctx.fillStyle = '#64748b';
    for (let y = 314; y < 488; y += 12) {
      ctx.fillRect(sx + 4, y, 172, 5);
    }
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(sx - 6, 294, 192, 12);
  }

  // Upper residential windows with wooden frames & metal grilles
  for (const wx of [62, 212, 362]) {
    ctx.fillStyle = '#78350f';
    ctx.fillRect(wx - 6, 66, 98, 120);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(wx, 72, 86, 108);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(wx + 41, 72, 4, 108);
    ctx.fillRect(wx, 124, 86, 4);
    // Concrete window lintel
    ctx.fillStyle = '#d6d3cd';
    ctx.fillRect(wx - 12, 52, 110, 14);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createConcreteTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 256;
  const rand = createSeededRandom(6721);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#aeb3ba';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 6200; i++) {
    const shade = Math.floor(136 + rand() * 68);
    ctx.fillStyle = `rgba(${shade},${shade - 2},${shade - 5},0.32)`;
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }
  // Subtle formwork seam lines & monsoon weathering streaks
  ctx.fillStyle = 'rgba(70,74,80,0.22)';
  ctx.fillRect(0, 126, size, 2);
  ctx.fillRect(126, 0, 2, size);
  for (let s = 0; s < 16; s++) {
    ctx.fillStyle = 'rgba(65,70,72,0.14)';
    ctx.fillRect(rand() * size, rand() * size, 3 + rand() * 8, 18 + rand() * 44);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createIkraWallTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 256;
  const rand = createSeededRandom(8842);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Whitewashed lime plaster panels framed by dark Assamese timber posts
  ctx.fillStyle = '#e7e1d4';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 4200; i++) {
    const v = Math.floor(198 + rand() * 42);
    ctx.fillStyle = `rgba(${v},${v - 5},${v - 14},0.28)`;
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }
  // Subtle bamboo-lath weave imprint beneath plaster
  ctx.strokeStyle = 'rgba(130,118,98,0.14)';
  ctx.lineWidth = 1.5;
  for (let y = 8; y < size; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }
  // Traditional Assam timber framing battens
  ctx.fillStyle = '#4b311e';
  ctx.fillRect(0, 0, size, 12);
  ctx.fillRect(0, size - 14, size, 14);
  ctx.fillRect(0, 122, size, 10);
  ctx.fillRect(0, 0, 10, size);
  ctx.fillRect(123, 0, 10, size);
  ctx.fillRect(size - 10, 0, 10, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createCarbonTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#15171c';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#232730';
  for (let y = 0; y < size; y += 8) {
    for (let x = 0; x < size; x += 8) {
      ctx.fillRect(x, y, 4, 4);
      ctx.fillRect(x + 4, y + 4, 4, 4);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.14,
    size / 2,
    size / 2,
    size * 0.5,
  );
  grad.addColorStop(0, 'rgba(5, 8, 12, 0.90)');
  grad.addColorStop(0.55, 'rgba(5, 8, 12, 0.54)');
  grad.addColorStop(1, 'rgba(5, 8, 12, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSignTexture(kind: IndianSignKind): THREE.CanvasTexture {
  if (kind === 'gantry-nh' || kind === 'gantry-town') {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 192;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = kind === 'gantry-nh' ? '#065f46' : '#1e40af';
    ctx.fillRect(0, 0, 512, 192);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 492, 172);

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 30px sans-serif';
    ctx.textAlign = 'left';
    if (kind === 'gantry-nh') {
      ctx.fillText('NH-37   GUWAHATI   42 KM', 34, 68);
      ctx.fillText('↑  KAZIRANGA   18 KM', 34, 114);
      ctx.fillStyle = '#facc15';
      ctx.font = '700 22px sans-serif';
      ctx.fillText('FASTag TOLL PLAZA AHEAD  ·  DRIVE LEFT', 34, 156);
    } else {
      ctx.fillText('SH-21   JORHAT TOWN   2 KM', 34, 68);
      ctx.fillText('←  MARKET   |   ASSAM PLAINS  ↑', 34, 114);
      ctx.fillStyle = '#fde047';
      ctx.font = '700 22px sans-serif';
      ctx.fillText('SPEED LIMIT 30 KM/H  ·  SPEED BREAKERS', 34, 156);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  if (kind.startsWith('speed-')) {
    const limit = kind.replace('speed-', '');
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 24;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.42, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = limit.length >= 3 ? '700 78px sans-serif' : '700 94px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(limit, size / 2, size / 2 - 4);
    ctx.font = '700 22px sans-serif';
    ctx.fillText('KM/H', size / 2, size * 0.77);
  } else if (kind === 'breaker-warn') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(size / 2, 26);
    ctx.lineTo(size - 24, size - 28);
    ctx.lineTo(24, size - 28);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(size / 2, size - 62, 46, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(62, size - 64, 132, 10);
  } else {
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, size - 16, size - 16);

    ctx.fillStyle = '#111827';
    ctx.beginPath();
    if (kind === 'chevron-right') {
      ctx.moveTo(76, 48);
      ctx.lineTo(136, 48);
      ctx.lineTo(192, 128);
      ctx.lineTo(136, 208);
      ctx.lineTo(76, 208);
      ctx.lineTo(132, 128);
    } else {
      ctx.moveTo(180, 48);
      ctx.lineTo(120, 48);
      ctx.lineTo(64, 128);
      ctx.lineTo(120, 208);
      ctx.lineTo(180, 208);
      ctx.lineTo(124, 128);
    }
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBannerTexture(
  title: string,
  subtitle: string,
  bgColor: string,
  textColor: string,
  accentColor: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 512, 160);
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, 512, 16);
  ctx.fillRect(0, 144, 512, 16);

  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.font = '800 42px sans-serif';
  ctx.fillText(title, 256, 78);
  ctx.font = '600 22px sans-serif';
  ctx.fillText(subtitle, 256, 120);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
