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
  for (let p = 0; p < 26; p++) {
    const px = size * (0.06 + rand() * 0.88);
    const py = rand() * size;
    const rx = 18 + rand() * 48;
    const ry = 42 + rand() * 112;
    const tone = rand() > 0.48 ? 22 : 54;
    for (const wy of [-size, 0, size]) {
      const grad = ctx.createRadialGradient(px, py + wy, rx * 0.14, px, py + wy, Math.max(rx, ry));
      grad.addColorStop(0, `rgba(${tone},${tone + 2},${tone + 5},${0.15 + rand() * 0.14})`);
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

  // Subtle repaired asphalt patches with feathered bitumen edges (seamless vertically)
  for (let pt = 0; pt < 5; pt++) {
    const x = size * (0.12 + rand() * 0.62);
    const y = rand() * size;
    const w = 36 + rand() * 78;
    const h = 54 + rand() * 116;
    const dark = rand() > 0.35 ? 25 : 36;
    for (const wy of [-size, 0, size]) {
      ctx.fillStyle = `rgba(${dark},${dark + 1},${dark + 4},0.22)`;
      ctx.fillRect(x, y + wy, w, h);
      ctx.strokeStyle = 'rgba(12,13,16,0.34)';
      ctx.lineWidth = 2.0;
      ctx.strokeRect(x, y + wy, w, h);
    }
  }

  // Multi-scale mineral aggregate (basalt grit, quartz flecks, aged binder)
  const fineCount = Math.floor((size / 1024) * (size / 1024) * 92000);
  for (let i = 0; i < fineCount; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const roll = rand();
    const isWarmQuartz = roll > 0.90;
    const isLight = roll > 0.60;
    const v = isWarmQuartz
      ? Math.floor(82 + rand() * 38)
      : isLight
        ? Math.floor(58 + rand() * 48)
        : Math.floor(20 + rand() * 28);
    const alpha = isLight ? 0.15 + rand() * 0.24 : 0.24 + rand() * 0.32;
    const chip = roll > 0.84 ? 2.5 : 1.45;
    ctx.fillStyle = isWarmQuartz
      ? `rgba(${v + 8},${v + 2},${v - 8},${alpha})`
      : `rgba(${v},${v + 1},${v + 3},${alpha})`;
    ctx.fillRect(x, y, chip, chip);
  }

  // Subtle meandering tar-sealed hairline cracks
  if (edgeDustStrength > 0) {
    ctx.lineWidth = 1.6;
    for (let c = 0; c < 12; c++) {
      let cx = size * (0.09 + rand() * 0.82);
      let cy = rand() * size;
      ctx.strokeStyle = 'rgba(11,12,15,0.56)';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let s = 0; s < 14; s++) {
        cx += (rand() - 0.5) * 16;
        cy += 14 + rand() * 18;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }

    // Dusty Indian laterite-gravel edge taper
    const edgeGrad = ctx.createLinearGradient(0, 0, size, 0);
    edgeGrad.addColorStop(0.0, `rgba(104,75,50,${edgeDustStrength})`);
    edgeGrad.addColorStop(0.032, `rgba(72,56,43,${edgeDustStrength * 0.54})`);
    edgeGrad.addColorStop(0.072, 'rgba(26,27,30,0.0)');
    edgeGrad.addColorStop(0.928, 'rgba(26,27,30,0.0)');
    edgeGrad.addColorStop(0.968, `rgba(72,56,43,${edgeDustStrength * 0.54})`);
    edgeGrad.addColorStop(1.0, `rgba(104,75,50,${edgeDustStrength})`);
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
  ctx.fillStyle = 'rgba(34,36,41,0.26)';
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
  ctx.fillStyle = 'rgba(12,14,18,0.88)';
  ctx.fillRect(cx - 5.5, cy - 4.5, 11, 9);
  ctx.fillStyle = glowColor;
  ctx.fillRect(cx - 3.5, cy - 2.2, 7, 4.4);
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fillRect(cx - 2.0, cy - 1.2, 4, 1.8);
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

  // 3. Multi-Scale Tangent-Space Asphalt Normal Map (512x512 fine + coarse stone relief + tar cracks)
  const nSize = 512;
  const heightField = new Float32Array(nSize * nSize);
  const randN = createSeededRandom(8191);
  for (let y = 0; y < nSize; y++) {
    for (let x = 0; x < nSize; x++) {
      const coarse =
        Math.sin((x / nSize) * Math.PI * 12) * Math.cos((y / nSize) * Math.PI * 10) * 0.24;
      const mid =
        Math.sin((x / nSize) * Math.PI * 26 + (y / nSize) * Math.PI * 18) * 0.14;
      const grit = (randN() - 0.5) * 0.68;
      heightField[y * nSize + x] = coarse + mid + grit;
    }
  }
  for (let c = 0; c < 12; c++) {
    let cx = Math.floor(nSize * (0.09 + randN() * 0.82));
    let cy = Math.floor(randN() * nSize);
    for (let s = 0; s < 36; s++) {
      const idx = (((cy % nSize) + nSize) % nSize) * nSize + (((cx % nSize) + nSize) % nSize);
      heightField[idx] -= 1.25;
      cx += Math.round((randN() - 0.5) * 2);
      cy += 4;
    }
  }
  const asphaltNormal = buildNormalFromHeight(heightField, nSize, 1.48, true);
  asphaltNormal.anisotropy = maxAnisotropy;

  // 4. Mineral Asphalt Roughness Map (slightly smoother polished wheel paths ~0.76 vs rough aggregate ~0.95)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 512;
  roughCanvas.height = 512;
  const rCtx = roughCanvas.getContext('2d')!;
  const rBase = rCtx.createLinearGradient(0, 0, 512, 0);
  rBase.addColorStop(0.0, '#f2f2f2');
  rBase.addColorStop(0.14, '#e6e6e6');
  rBase.addColorStop(0.24, '#c4c4c4');
  rBase.addColorStop(0.36, '#cccccc');
  rBase.addColorStop(0.48, '#eaeaea');
  rBase.addColorStop(0.52, '#eaeaea');
  rBase.addColorStop(0.64, '#cccccc');
  rBase.addColorStop(0.76, '#c4c4c4');
  rBase.addColorStop(0.86, '#e6e6e6');
  rBase.addColorStop(1.0, '#f2f2f2');
  rCtx.fillStyle = rBase;
  rCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 24000; i++) {
    const g = Math.floor(194 + randN() * 54);
    rCtx.fillStyle = `rgba(${g},${g},${g},0.38)`;
    rCtx.fillRect(randN() * 512, randN() * 512, 2, 2);
  }

  const asphaltRoughness = new THREE.CanvasTexture(roughCanvas);
  asphaltRoughness.wrapS = THREE.ClampToEdgeWrapping;
  asphaltRoughness.wrapT = THREE.RepeatWrapping;
  asphaltRoughness.anisotropy = maxAnisotropy;

  const configureTex = (tex: THREE.Texture) => {
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
  };
  configureTex(asphalt2LaneMap);
  configureTex(asphalt4LaneMap);
  configureTex(asphaltTownMap);
  configureTex(asphaltRuralMap);
  configureTex(asphaltPlainMap);
  configureTex(asphaltNormal);
  configureTex(asphaltRoughness);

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
  const size = 1024;
  const rand = createSeededRandom(9912);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#cad2c0';
  ctx.fillRect(0, 0, size, size);

  // Seamless organic moss, loam, and clover blotches (wrapped across borders)
  for (let i = 0; i < 520; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 12 + rand() * 44;
    const roll = rand();
    const isWarmSoil = roll > 0.72;
    const isDryStraw = roll > 0.54 && roll <= 0.72;
    const shade = Math.floor(154 + rand() * 72);
    const col = isWarmSoil
      ? `rgba(${shade + 12},${shade - 6},${shade - 24},0.17)`
      : isDryStraw
        ? `rgba(${shade + 6},${shade + 4},${shade - 22},0.15)`
        : `rgba(${shade - 14},${shade + 10},${shade - 18},0.18)`;
    ctx.fillStyle = col;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + r < 0 || x + ox - r > size || y + oy + r < 0 || y + oy - r > size) continue;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Rich multi-tone grass blades, clover specks & wild ground cover fibers (varied orientations)
  for (let i = 0; i < 52000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const shade = Math.floor(138 + rand() * 102);
    const len = 2.6 + rand() * 5.4;
    const dx = (rand() - 0.5) * 2.2;
    ctx.strokeStyle = `rgba(${shade - 4},${shade + 10},${shade - 16},0.42)`;
    ctx.lineWidth = 1.45;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx, y + len);
    ctx.stroke();
  }

  const grassDetailMap = new THREE.CanvasTexture(canvas);
  grassDetailMap.colorSpace = THREE.SRGBColorSpace;
  grassDetailMap.wrapS = THREE.RepeatWrapping;
  grassDetailMap.wrapT = THREE.RepeatWrapping;
  grassDetailMap.repeat.set(96, 96);
  grassDetailMap.anisotropy = maxAnisotropy;

  // Dual-frequency terrain micro-relief normal map
  const nSize = 512;
  const hData = new Float32Array(nSize * nSize);
  for (let y = 0; y < nSize; y++) {
    for (let x = 0; x < nSize; x++) {
      const u = (x / nSize) * Math.PI * 2;
      const v = (y / nSize) * Math.PI * 2;
      const macro = Math.sin(u * 4 + Math.cos(v * 3)) * Math.cos(v * 4 - Math.sin(u * 5)) * 0.38;
      const mid = Math.sin(u * 13 - v * 11) * 0.16;
      const fine = (rand() - 0.5) * 0.52;
      hData[y * nSize + x] = macro + mid + fine;
    }
  }
  const terrainNormalMap = buildNormalFromHeight(hData, nSize, 1.55, true);
  terrainNormalMap.repeat.set(84, 84);
  terrainNormalMap.anisotropy = maxAnisotropy;

  // Multi-octave organic flowing river & pond surface ripple normal map
  const wSize = 512;
  const wData = new Float32Array(wSize * wSize);
  for (let y = 0; y < wSize; y++) {
    for (let x = 0; x < wSize; x++) {
      const u = (x / wSize) * Math.PI * 2;
      const v = (y / wSize) * Math.PI * 2;
      wData[y * wSize + x] =
        Math.sin(u * 4 + Math.cos(v * 3) * 0.8) * 0.34 +
        Math.cos(v * 6 - Math.sin(u * 5) * 0.7) * 0.24 +
        Math.sin((u * 2.0 + v) * 5.0) * 0.16 +
        Math.cos((u - v * 2.0) * 8.0) * 0.11 +
        Math.sin(u * 15.0 + v * 11.0) * 0.06;
    }
  }
  const waterNormalMap = buildNormalFromHeight(wData, wSize, 1.85, true);
  waterNormalMap.repeat.set(4, 4);
  waterNormalMap.anisotropy = maxAnisotropy;

  const configureTex = (tex: THREE.Texture) => {
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
  };
  configureTex(grassDetailMap);
  configureTex(terrainNormalMap);
  configureTex(waterNormalMap);

  return { grassDetailMap, terrainNormalMap, waterNormalMap };
}

export interface FoliageTextureSet {
  barkMap: THREE.CanvasTexture;
  barkNormal: THREE.DataTexture;
  broadleafCardMap: THREE.CanvasTexture;
  teaLeafCardMap: THREE.CanvasTexture;
  pineNeedleCardMap: THREE.CanvasTexture;
  mountainFirCardMap: THREE.CanvasTexture;
  rhododendronCardMap: THREE.CanvasTexture;
  fernFrondMap: THREE.CanvasTexture;
  palmFrondMap: THREE.CanvasTexture;
  bambooLeafMap: THREE.CanvasTexture;
  grassTuftMap: THREE.CanvasTexture;
  reedTuftMap: THREE.CanvasTexture;
}

export function createFoliageTextureSet(maxAnisotropy = 4): FoliageTextureSet {
  const rand = createSeededRandom(5107);

  // 1. Tropical Bark Texture + Normal (fissured bark + rich moss patches)
  const bSize = 256;
  const bCanvas = document.createElement('canvas');
  bCanvas.width = bSize;
  bCanvas.height = bSize;
  const bCtx = bCanvas.getContext('2d')!;
  bCtx.fillStyle = '#584233';
  bCtx.fillRect(0, 0, bSize, bSize);
  const bHeight = new Float32Array(bSize * bSize);
  for (let x = 0; x < bSize; x++) {
    const furrow =
      Math.sin((x / bSize) * Math.PI * 18) * 0.38 +
      Math.sin((x / bSize) * Math.PI * 7 + 1.2) * 0.20;
    for (let y = 0; y < bSize; y++) {
      const n = (rand() - 0.5) * 0.3;
      const h =
        furrow +
        Math.sin((y / bSize) * Math.PI * 6 + x * 0.16) * 0.24 +
        n;
      bHeight[y * bSize + x] = h;
      const v = Math.max(24, Math.min(220, Math.floor(80 + h * 40)));
      const moss = h < -0.20 && rand() > 0.65 ? 1 : 0;
      bCtx.fillStyle = moss
        ? `rgb(${Math.max(0, v - 16)},${Math.min(255, v + 26)},${Math.max(0, v - 28)})`
        : `rgb(${v + 16},${v + 2},${v - 14})`;
      bCtx.fillRect(x, y, 1, 1);
    }
  }
  const barkMap = new THREE.CanvasTexture(bCanvas);
  barkMap.colorSpace = THREE.SRGBColorSpace;
  barkMap.wrapS = THREE.RepeatWrapping;
  barkMap.wrapT = THREE.RepeatWrapping;
  barkMap.anisotropy = maxAnisotropy;
  const barkNormal = buildNormalFromHeight(bHeight, bSize, 2.0, true);

  // 2. Broadleaf Tropical Leaf Cluster Card (512x512 dense multi-pass volumetric cutout)
  const lSize = 512;
  const lCanvas = document.createElement('canvas');
  lCanvas.width = lSize;
  lCanvas.height = lSize;
  const lCtx = lCanvas.getContext('2d')!;
  lCtx.clearRect(0, 0, lSize, lSize);

  // Subtle dark interior twig & dense leaf core so distant mipmaps keep lush volume
  for (let b = 0; b < 14; b++) {
    const a = rand() * Math.PI * 2;
    lCtx.strokeStyle = 'rgba(54, 42, 26, 0.72)';
    lCtx.lineWidth = 4 + rand() * 4;
    lCtx.beginPath();
    lCtx.moveTo(lSize * 0.5, lSize * 0.5);
    lCtx.lineTo(lSize * 0.5 + Math.cos(a) * 145, lSize * 0.5 + Math.sin(a) * 145);
    lCtx.stroke();
  }

  for (let pass = 0; pass < 3; pass++) {
    const count = pass === 0 ? 135 : pass === 1 ? 130 : 95;
    for (let i = 0; i < count; i++) {
      const angle = rand() * Math.PI * 2;
      const dist =
        pass === 0
          ? Math.sqrt(rand()) * 148
          : pass === 1
            ? 24 + Math.sqrt(rand()) * 172
            : 48 + Math.sqrt(rand()) * 175;
      const cx = lSize * 0.5 + Math.cos(angle) * dist;
      const cy = lSize * 0.5 + Math.sin(angle) * dist;
      const rot = angle + (rand() - 0.5) * 1.5;
      const lw = (pass === 2 ? 15 : 19) + rand() * 20;
      const ll = (pass === 2 ? 32 : 38) + rand() * 34;
      const shade = rand();

      lCtx.save();
      lCtx.translate(cx, cy);
      lCtx.rotate(rot);
      if (pass === 0) {
        lCtx.fillStyle = shade < 0.5 ? '#2b501d' : '#3a6426';
      } else if (pass === 1) {
        lCtx.fillStyle = shade < 0.45 ? '#548431' : '#6c9d3f';
      } else {
        lCtx.fillStyle = shade < 0.5 ? '#88b84c' : '#a9d163';
      }
      lCtx.beginPath();
      lCtx.moveTo(0, -ll * 0.52);
      lCtx.quadraticCurveTo(lw * 0.82, -ll * 0.05, 0, ll * 0.52);
      lCtx.quadraticCurveTo(-lw * 0.82, -ll * 0.05, 0, -ll * 0.52);
      lCtx.fill();

      lCtx.strokeStyle = pass === 0 ? 'rgba(32,58,20,0.45)' : 'rgba(210,238,145,0.45)';
      lCtx.lineWidth = 1.4;
      lCtx.beginPath();
      lCtx.moveTo(0, -ll * 0.42);
      lCtx.lineTo(0, ll * 0.42);
      lCtx.stroke();
      lCtx.restore();
    }
  }
  const broadleafCardMap = new THREE.CanvasTexture(lCanvas);
  broadleafCardMap.colorSpace = THREE.SRGBColorSpace;
  broadleafCardMap.anisotropy = maxAnisotropy;

  // 2b. Assam Tea Flush Leaf Card (compact glossy dark emerald leaves + bright young shoots)
  const tCanvas = document.createElement('canvas');
  tCanvas.width = lSize;
  tCanvas.height = lSize;
  const tCtx = tCanvas.getContext('2d')!;
  tCtx.clearRect(0, 0, lSize, lSize);
  for (let pass = 0; pass < 3; pass++) {
    const count = pass === 0 ? 150 : pass === 1 ? 150 : 110;
    for (let i = 0; i < count; i++) {
      const angle = rand() * Math.PI * 2;
      const dist =
        pass === 0
          ? Math.sqrt(rand()) * 145
          : 20 + Math.sqrt(rand()) * 176;
      const cx = lSize * 0.5 + Math.cos(angle) * dist;
      const cy = lSize * 0.5 + Math.sin(angle) * dist;
      const rot = angle + (rand() - 0.5) * 1.2;
      const lw = 11 + rand() * 11;
      const ll = 26 + rand() * 20;
      const shade = rand();
      tCtx.save();
      tCtx.translate(cx, cy);
      tCtx.rotate(rot);
      if (pass === 0) {
        tCtx.fillStyle = shade < 0.5 ? '#1a471f' : '#245829';
      } else if (pass === 1) {
        tCtx.fillStyle = shade < 0.5 ? '#2f7331' : '#3e8c37';
      } else {
        // Fresh Assam tea flush tips
        tCtx.fillStyle = shade < 0.55 ? '#66b543' : '#96d453';
      }
      tCtx.beginPath();
      tCtx.moveTo(0, -ll * 0.5);
      tCtx.quadraticCurveTo(lw * 0.75, 0, 0, ll * 0.5);
      tCtx.quadraticCurveTo(-lw * 0.75, 0, 0, -ll * 0.5);
      tCtx.fill();
      tCtx.restore();
    }
  }
  const teaLeafCardMap = new THREE.CanvasTexture(tCanvas);
  teaLeafCardMap.colorSpace = THREE.SRGBColorSpace;
  teaLeafCardMap.anisotropy = maxAnisotropy;

  // 2c. Khasi Hill Pine Needle Spray Card (512x512 radiating pine fascicles)
  const pnCanvas = document.createElement('canvas');
  pnCanvas.width = lSize;
  pnCanvas.height = lSize;
  const pnCtx = pnCanvas.getContext('2d')!;
  pnCtx.clearRect(0, 0, lSize, lSize);
  for (let b = 0; b < 55; b++) {
    const cx = 86 + rand() * 340;
    const cy = 86 + rand() * 340;
    const baseAng = rand() * Math.PI * 2;
    const isDark = b < 22;
    for (let n = 0; n < 16; n++) {
      const ang = baseAng + (n - 7.5) * 0.17 + (rand() - 0.5) * 0.08;
      const len = 38 + rand() * 44;
      pnCtx.strokeStyle = isDark
        ? rand() > 0.5
          ? '#1e3f23'
          : '#29502c'
        : rand() > 0.45
          ? '#3b6a35'
          : '#588a43';
      pnCtx.lineWidth = 2.6 + rand() * 1.4;
      pnCtx.beginPath();
      pnCtx.moveTo(cx, cy);
      pnCtx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
      pnCtx.stroke();
    }
  }
  const pineNeedleCardMap = new THREE.CanvasTexture(pnCanvas);
  pineNeedleCardMap.colorSpace = THREE.SRGBColorSpace;
  pineNeedleCardMap.anisotropy = maxAnisotropy;

  // 2d. Eastern Himalayan Silver Fir / Deodar Cedar Layered Blue-Green Needle Bough Card
  const firCanvas = document.createElement('canvas');
  firCanvas.width = lSize;
  firCanvas.height = lSize;
  const firCtx = firCanvas.getContext('2d')!;
  firCtx.clearRect(0, 0, lSize, lSize);
  for (let b = 0; b < 68; b++) {
    const cx = 74 + rand() * 364;
    const cy = 74 + rand() * 364;
    const baseAng = rand() * Math.PI * 2;
    const isShadow = b < 28;
    for (let n = 0; n < 18; n++) {
      const ang = baseAng + (n - 8.5) * 0.14 + (rand() - 0.5) * 0.06;
      const len = 30 + rand() * 38;
      firCtx.strokeStyle = isShadow
        ? rand() > 0.5
          ? '#16342a'
          : '#1e4235'
        : rand() > 0.42
          ? '#2c5e4b'
          : '#437d63';
      firCtx.lineWidth = 2.4 + rand() * 1.2;
      firCtx.beginPath();
      firCtx.moveTo(cx, cy);
      firCtx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
      firCtx.stroke();
    }
  }
  const mountainFirCardMap = new THREE.CanvasTexture(firCanvas);
  mountainFirCardMap.colorSpace = THREE.SRGBColorSpace;
  mountainFirCardMap.anisotropy = maxAnisotropy;

  // 2e. Sikkim / Arunachal Flowering Rhododendron Leaf & Crimson Blossom Cluster Card
  const rhCanvas = document.createElement('canvas');
  rhCanvas.width = lSize;
  rhCanvas.height = lSize;
  const rhCtx = rhCanvas.getContext('2d')!;
  rhCtx.clearRect(0, 0, lSize, lSize);
  // Dark evergreen rhododendron rosettes
  for (let pass = 0; pass < 2; pass++) {
    const count = pass === 0 ? 155 : 135;
    for (let i = 0; i < count; i++) {
      const angle = rand() * Math.PI * 2;
      const dist = pass === 0 ? Math.sqrt(rand()) * 155 : 28 + Math.sqrt(rand()) * 172;
      const cx = lSize * 0.5 + Math.cos(angle) * dist;
      const cy = lSize * 0.5 + Math.sin(angle) * dist;
      const rot = angle + (rand() - 0.5) * 1.1;
      const lw = 14 + rand() * 12;
      const ll = 34 + rand() * 24;
      rhCtx.save();
      rhCtx.translate(cx, cy);
      rhCtx.rotate(rot);
      rhCtx.fillStyle =
        pass === 0
          ? rand() > 0.5
            ? '#1f4421'
            : '#295529'
          : rand() > 0.5
            ? '#386e31'
            : '#4a853c';
      rhCtx.beginPath();
      rhCtx.moveTo(0, -ll * 0.5);
      rhCtx.quadraticCurveTo(lw * 0.78, 0, 0, ll * 0.5);
      rhCtx.quadraticCurveTo(-lw * 0.78, 0, 0, -ll * 0.5);
      rhCtx.fill();
      rhCtx.restore();
    }
  }
  // Crimson, rose & ruby Himalayan rhododendron bell-blossom trusses
  for (let tr = 0; tr < 18; tr++) {
    const tAng = rand() * Math.PI * 2;
    const tDist = 26 + Math.sqrt(rand()) * 158;
    const tx = lSize * 0.5 + Math.cos(tAng) * tDist;
    const ty = lSize * 0.5 + Math.sin(tAng) * tDist;
    for (let p = 0; p < 7; p++) {
      const pa = (p / 7) * Math.PI * 2 + rand() * 0.4;
      const pr = 6 + rand() * 12;
      const fx = tx + Math.cos(pa) * pr;
      const fy = ty + Math.sin(pa) * pr;
      const tone = rand();
      rhCtx.fillStyle =
        tone < 0.38 ? '#be123c' : tone < 0.74 ? '#e11d48' : '#fb7185';
      rhCtx.beginPath();
      rhCtx.arc(fx, fy, 7.5 + rand() * 4.5, 0, Math.PI * 2);
      rhCtx.fill();
    }
    rhCtx.fillStyle = '#fef3c7';
    rhCtx.beginPath();
    rhCtx.arc(tx, ty, 3.2, 0, Math.PI * 2);
    rhCtx.fill();
  }
  const rhododendronCardMap = new THREE.CanvasTexture(rhCanvas);
  rhododendronCardMap.colorSpace = THREE.SRGBColorSpace;
  rhododendronCardMap.anisotropy = maxAnisotropy;

  // 2f. Himalayan Gully Fern Fronds (feathery arched divided fronds)
  const fnCanvas = document.createElement('canvas');
  fnCanvas.width = lSize;
  fnCanvas.height = lSize;
  const fnCtx = fnCanvas.getContext('2d')!;
  fnCtx.clearRect(0, 0, lSize, lSize);
  for (let f = 0; f < 11; f++) {
    const baseX = 256 + (rand() - 0.5) * 44;
    const tipAngle = -Math.PI * 0.5 + (f - 5) * 0.24 + (rand() - 0.5) * 0.08;
    const length = 260 + rand() * 165;
    const isDark = f < 4;
    const stemSteps = 22;
    for (let s = 2; s <= stemSteps; s++) {
      const st = s / stemSteps;
      const cx = baseX + Math.cos(tipAngle) * length * st;
      const cy = lSize - 10 + Math.sin(tipAngle) * length * st + st * st * 36;
      const pinnaLen = Math.sin(st * Math.PI * 0.92) * (36 - st * 14) + 6;
      for (const side of [-1, 1]) {
        const pAng = tipAngle + side * (Math.PI * 0.42);
        fnCtx.fillStyle = isDark
          ? rand() > 0.5
            ? '#2b5922'
            : '#376c2a'
          : rand() > 0.45
            ? '#4f8c33'
            : '#74af46';
        fnCtx.beginPath();
        fnCtx.ellipse(
          cx + Math.cos(pAng) * pinnaLen * 0.5,
          cy + Math.sin(pAng) * pinnaLen * 0.5,
          pinnaLen * 0.56,
          4.8,
          pAng,
          0,
          Math.PI * 2,
        );
        fnCtx.fill();
      }
    }
  }
  const fernFrondMap = new THREE.CanvasTexture(fnCanvas);
  fernFrondMap.colorSpace = THREE.SRGBColorSpace;
  fernFrondMap.anisotropy = maxAnisotropy;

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

  for (let row = 0; row < 40; row++) {
    const t = row / 39;
    const y = 486 - t * 448;
    const span = Math.sin(Math.pow(t, 0.72) * Math.PI * 0.94) * 226 + 24;
    for (const side of [-1, 1]) {
      const tipDrop = 14 + t * 18;
      pCtx.fillStyle = row % 3 === 0 ? '#689635' : row % 3 === 1 ? '#83b444' : '#9ec956';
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
  for (let i = 0; i < 140; i++) {
    const cx = 68 + rand() * 376;
    const cy = 68 + rand() * 376;
    const ang = -1.05 + rand() * 2.1;
    const len = 56 + rand() * 68;
    bmCtx.save();
    bmCtx.translate(cx, cy);
    bmCtx.rotate(ang);
    const tone = rand();
    bmCtx.fillStyle = tone < 0.32 ? '#4d7c2c' : tone < 0.68 ? '#72a840' : '#9acc5a';
    bmCtx.beginPath();
    bmCtx.moveTo(0, -len * 0.5);
    bmCtx.quadraticCurveTo(10.5, 0, 0, len * 0.5);
    bmCtx.quadraticCurveTo(-10.5, 0, 0, -len * 0.5);
    bmCtx.fill();
    bmCtx.restore();
  }
  const bambooLeafMap = new THREE.CanvasTexture(bmCanvas);
  bambooLeafMap.colorSpace = THREE.SRGBColorSpace;
  bambooLeafMap.anisotropy = maxAnisotropy;

  // 5. Wild Grass & Paddy Blade Tuft (512x512 dense arching blades)
  const gSize = 512;
  const gCanvas = document.createElement('canvas');
  gCanvas.width = gSize;
  gCanvas.height = gSize;
  const gCtx = gCanvas.getContext('2d')!;
  gCtx.clearRect(0, 0, gSize, gSize);
  for (let b = 0; b < 68; b++) {
    const bx = 48 + rand() * 416;
    const tipX = bx + (rand() - 0.5) * 165;
    const tipY = 24 + rand() * 220;
    const midX = (bx + tipX) * 0.5 + (rand() - 0.5) * 38;
    const midY = (gSize + tipY) * 0.5;
    const w = 6 + rand() * 9;

    const grad = gCtx.createLinearGradient(bx, gSize, tipX, tipY);
    grad.addColorStop(0, '#3a591e');
    grad.addColorStop(0.55, '#7aa83b');
    grad.addColorStop(1, '#bad46a');
    gCtx.fillStyle = grad;

    gCtx.beginPath();
    gCtx.moveTo(bx - w, gSize);
    gCtx.quadraticCurveTo(midX - w * 0.42, midY, tipX, tipY);
    gCtx.quadraticCurveTo(midX + w * 0.42, midY, bx + w, gSize);
    gCtx.closePath();
    gCtx.fill();
  }
  const grassTuftMap = new THREE.CanvasTexture(gCanvas);
  grassTuftMap.colorSpace = THREE.SRGBColorSpace;
  grassTuftMap.anisotropy = maxAnisotropy;

  // 6. Riverbank Kashful / Elephant Grass Reeds (512x512 tall blades + feathery sunlit plumes)
  const rCanvas = document.createElement('canvas');
  rCanvas.width = gSize;
  rCanvas.height = gSize;
  const rCtx = rCanvas.getContext('2d')!;
  rCtx.clearRect(0, 0, gSize, gSize);
  for (let b = 0; b < 36; b++) {
    const bx = 70 + rand() * 372;
    const tipX = bx + (rand() - 0.5) * 130;
    const tipY = 64 + rand() * 210;
    const midX = (bx + tipX) * 0.5 + (rand() - 0.5) * 24;
    const midY = (gSize + tipY) * 0.52;
    const w = 5 + rand() * 7;
    const grad = rCtx.createLinearGradient(bx, gSize, tipX, tipY);
    grad.addColorStop(0, '#355422');
    grad.addColorStop(0.6, '#658f38');
    grad.addColorStop(1, '#a9be68');
    rCtx.fillStyle = grad;
    rCtx.beginPath();
    rCtx.moveTo(bx - w, gSize);
    rCtx.quadraticCurveTo(midX - w * 0.35, midY, tipX, tipY);
    rCtx.quadraticCurveTo(midX + w * 0.35, midY, bx + w, gSize);
    rCtx.closePath();
    rCtx.fill();
  }
  // Feathery silver-cream kashful reed plumes
  for (let p = 0; p < 10; p++) {
    const bx = 110 + rand() * 292;
    const tipX = bx + (rand() - 0.5) * 90;
    const tipY = 26 + rand() * 90;
    rCtx.strokeStyle = '#5f7e34';
    rCtx.lineWidth = 3.2;
    rCtx.beginPath();
    rCtx.moveTo(bx, gSize);
    rCtx.quadraticCurveTo((bx + tipX) * 0.5, gSize * 0.55, tipX, tipY + 45);
    rCtx.stroke();

    for (let f = 0; f < 18; f++) {
      const ft = f / 17;
      const px = tipX + (rand() - 0.5) * 14;
      const py = tipY + ft * 64;
      rCtx.strokeStyle = rand() > 0.4 ? 'rgba(244, 240, 224, 0.86)' : 'rgba(218, 210, 186, 0.78)';
      rCtx.lineWidth = 2.2;
      rCtx.beginPath();
      rCtx.moveTo(px, py + 12);
      rCtx.lineTo(px + (rand() - 0.5) * 28, py - 10 - rand() * 14);
      rCtx.stroke();
    }
  }
  const reedTuftMap = new THREE.CanvasTexture(rCanvas);
  reedTuftMap.colorSpace = THREE.SRGBColorSpace;
  reedTuftMap.anisotropy = maxAnisotropy;

  return {
    barkMap,
    barkNormal,
    broadleafCardMap,
    teaLeafCardMap,
    pineNeedleCardMap,
    mountainFirCardMap,
    rhododendronCardMap,
    fernFrondMap,
    palmFrondMap,
    bambooLeafMap,
    grassTuftMap,
    reedTuftMap,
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
  const size = 512;
  const rand = createSeededRandom(6721);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#aeb3ba';
  ctx.fillRect(0, 0, size, size);

  // Broad mineral tone mottling
  for (let p = 0; p < 80; p++) {
    const px = rand() * size;
    const py = rand() * size;
    const pr = 18 + rand() * 44;
    const v = Math.floor(148 + rand() * 44);
    ctx.fillStyle = `rgba(${v},${v - 2},${v - 5},0.12)`;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 22000; i++) {
    const shade = Math.floor(132 + rand() * 74);
    ctx.fillStyle = `rgba(${shade},${shade - 2},${shade - 5},0.34)`;
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }
  // Subtle formwork panel seams & monsoon weathering streaks
  ctx.fillStyle = 'rgba(68,72,78,0.28)';
  ctx.fillRect(0, 254, size, 3);
  ctx.fillRect(254, 0, 3, size);
  ctx.fillStyle = 'rgba(210,214,220,0.16)';
  ctx.fillRect(0, 257, size, 2);
  for (let s = 0; s < 32; s++) {
    ctx.fillStyle = 'rgba(58,64,66,0.15)';
    ctx.fillRect(rand() * size, rand() * size, 4 + rand() * 12, 28 + rand() * 78);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createConcreteNormalTexture(maxAnisotropy = 4): THREE.DataTexture {
  const size = 256;
  const rand = createSeededRandom(6793);
  const hData = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const seam = y === 127 || x === 127 ? -0.42 : 0.0;
      const pores = (rand() - 0.5) * 0.36;
      const cast = Math.sin((x / size) * Math.PI * 6) * Math.cos((y / size) * Math.PI * 6) * 0.14;
      hData[y * size + x] = seam + pores + cast;
    }
  }
  const tex = buildNormalFromHeight(hData, size, 1.3, true);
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
  } else if (kind === 'narrow-bridge') {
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

    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(96, size - 54);
    ctx.lineTo(96, size - 96);
    ctx.lineTo(110, size - 118);
    ctx.lineTo(110, size - 150);
    ctx.moveTo(160, size - 54);
    ctx.lineTo(160, size - 96);
    ctx.lineTo(146, size - 118);
    ctx.lineTo(146, size - 150);
    ctx.stroke();
  } else if (kind === 'tea-estate-sign') {
    ctx.fillStyle = '#14532d';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, size - 20, size - 20);
    ctx.fillStyle = '#fef9c3';
    ctx.textAlign = 'center';
    ctx.font = '800 32px sans-serif';
    ctx.fillText('UPPER ASSAM', size / 2, 74);
    ctx.fillStyle = '#facc15';
    ctx.font = '800 36px sans-serif';
    ctx.fillText('TEA ESTATE', size / 2, 122);
    ctx.fillStyle = '#dcfce7';
    ctx.font = '700 22px sans-serif';
    ctx.fillText('ESTD. 1954', size / 2, 174);
    ctx.fillText('SLOW · 40 KM/H', size / 2, 210);
  } else if (kind === 'junction-jorhat' || kind === 'junction-tea') {
    ctx.fillStyle = '#065f46';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, size - 20, size - 20);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '800 32px sans-serif';
    if (kind === 'junction-jorhat') {
      ctx.fillText('JORHAT TOWN', size / 2, 76);
      ctx.fillStyle = '#fde047';
      ctx.font = '800 40px sans-serif';
      ctx.fillText('↑  2 KM', size / 2, 134);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 22px sans-serif';
      ctx.fillText('BAZAAR · HOSPITAL', size / 2, 196);
    } else {
      ctx.fillText('TEA GARDEN', size / 2, 76);
      ctx.fillStyle = '#fde047';
      ctx.font = '800 40px sans-serif';
      ctx.fillText('←  ESTATE', size / 2, 134);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 22px sans-serif';
      ctx.fillText('NH-37 LINK  ↑', size / 2, 196);
    }
  } else if (kind === 'pass-sikkim') {
    ctx.fillStyle = '#065f46';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, size - 20, size - 20);
    ctx.fillStyle = '#fde047';
    ctx.textAlign = 'center';
    ctx.font = '800 30px sans-serif';
    ctx.fillText('SELA RIDGE PASS', size / 2, 70);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 36px sans-serif';
    ctx.fillText('3,850 M', size / 2, 122);
    ctx.fillStyle = '#dcfce7';
    ctx.font = '700 21px sans-serif';
    ctx.fillText('BRO · EASTERN HILLS', size / 2, 172);
    ctx.fillText('USE LOW GEAR', size / 2, 208);
  } else if (kind === 'monastery-sign') {
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, size - 20, size - 20);
    ctx.fillStyle = '#fef3c7';
    ctx.textAlign = 'center';
    ctx.font = '800 32px sans-serif';
    ctx.fillText('GOMPA', size / 2, 76);
    ctx.fillStyle = '#facc15';
    ctx.font = '800 30px sans-serif';
    ctx.fillText('MONASTERY', size / 2, 124);
    ctx.fillStyle = '#fde68a';
    ctx.font = '700 22px sans-serif';
    ctx.fillText('500 M AHEAD', size / 2, 174);
    ctx.fillText('SILENCE ZONE', size / 2, 210);
  } else if (kind === 'waterfall-warn') {
    ctx.fillStyle = '#0f4c81';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, size - 20, size - 20);
    ctx.fillStyle = '#e0f2fe';
    ctx.textAlign = 'center';
    ctx.font = '800 30px sans-serif';
    ctx.fillText('SCENIC', size / 2, 74);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 32px sans-serif';
    ctx.fillText('WATERFALL', size / 2, 122);
    ctx.fillStyle = '#fde047';
    ctx.font = '700 21px sans-serif';
    ctx.fillText('WET ROAD AHEAD', size / 2, 174);
    ctx.fillText('DRIVE SLOW', size / 2, 210);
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
