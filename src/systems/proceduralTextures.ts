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

function stampSpeck(
  data: Uint8ClampedArray,
  texSize: number,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  g: number,
  b: number,
  alpha: number,
) {
  const x0 = x < 0 ? 0 : x | 0;
  const y0 = y < 0 ? 0 : y | 0;
  const wPx = w <= 1.4 ? 1 : (w + 0.5) | 0;
  const hPx = h <= 1.4 ? 1 : (h + 0.5) | 0;
  const xEnd = Math.min(texSize, x0 + wPx);
  const yEnd = Math.min(texSize, y0 + hPx);
  const invA = 1 - alpha;
  const rA = r * alpha;
  const gA = g * alpha;
  const bA = b * alpha;

  for (let py = y0; py < yEnd; py++) {
    let idx = (py * texSize + x0) * 4;
    for (let px = x0; px < xEnd; px++) {
      data[idx] = (rA + data[idx] * invA + 0.5) | 0;
      data[idx + 1] = (gA + data[idx + 1] * invA + 0.5) | 0;
      data[idx + 2] = (bA + data[idx + 2] * invA + 0.5) | 0;
      data[idx + 3] = 255;
      idx += 4;
    }
  }
}

function buildNormalFromHeight(
  heightData: Float32Array,
  size: number,
  strength: number,
  wrapX = true,
): THREE.DataTexture {
  const rgba = new Uint8Array(size * size * 4);
  const last = size - 1;
  const isPow2 = (size & last) === 0;
  const mask = last;

  for (let y = 0; y < size; y++) {
    const yD = isPow2 ? (y - 1) & mask : (y - 1 + size) % size;
    const yU = isPow2 ? (y + 1) & mask : (y + 1) % size;
    const row = y * size;
    const rowD = yD * size;
    const rowU = yU * size;

    for (let x = 0; x < size; x++) {
      const xL = wrapX
        ? isPow2
          ? (x - 1) & mask
          : (x - 1 + size) % size
        : x > 0
          ? x - 1
          : 0;
      const xR = wrapX
        ? isPow2
          ? (x + 1) & mask
          : (x + 1) % size
        : x < last
          ? x + 1
          : last;

      const hL = heightData[row + xL];
      const hR = heightData[row + xR];
      const hD = heightData[rowD + x];
      const hU = heightData[rowU + x];
      let nx = (hL - hR) * strength;
      let ny = (hD - hU) * strength;
      let nz = 1.0;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + 1.0);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (row + x) * 4;
      rgba[idx] = ((nx * 0.5 + 0.5) * 255 + 0.5) | 0;
      rgba[idx + 1] = ((ny * 0.5 + 0.5) * 255 + 0.5) | 0;
      rgba[idx + 2] = ((nz * 0.5 + 0.5) * 255 + 0.5) | 0;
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
  for (let p = 0; p < 32; p++) {
    const px = size * (0.06 + rand() * 0.88);
    const py = rand() * size;
    const rx = 18 + rand() * 52;
    const ry = 44 + rand() * 124;
    const tone = rand() > 0.46 ? 20 : 56;
    const warmBias = rand() > 0.55 ? 3 : 0;
    for (const wy of [-size, 0, size]) {
      const grad = ctx.createRadialGradient(px, py + wy, rx * 0.14, px, py + wy, Math.max(rx, ry));
      grad.addColorStop(
        0,
        `rgba(${tone + warmBias},${tone + 2},${tone + 4},${0.13 + rand() * 0.13})`,
      );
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

  // Subtle organic repaired asphalt patches with feathered bitumen tar seams (zero boxy rectangles)
  for (let pt = 0; pt < 5; pt++) {
    const cx = size * (0.14 + rand() * 0.72);
    const cy = rand() * size;
    const rx = 24 + rand() * 44;
    const ry = 36 + rand() * 68;
    const dark = rand() > 0.4 ? 24 : 38;
    const ptsCount = 12;
    const offsets: { x: number; y: number }[] = [];
    for (let k = 0; k < ptsCount; k++) {
      const ang = (k / ptsCount) * Math.PI * 2;
      const radMod = 0.76 + rand() * 0.44;
      offsets.push({
        x: Math.cos(ang) * rx * radMod,
        y: Math.sin(ang) * ry * radMod,
      });
    }

    for (const wy of [-size, 0, size]) {
      ctx.save();
      ctx.beginPath();
      for (let k = 0; k < ptsCount; k++) {
        const p0 = offsets[k];
        const p1 = offsets[(k + 1) % ptsCount];
        const mx = cx + (p0.x + p1.x) * 0.5;
        const my = cy + wy + (p0.y + p1.y) * 0.5;
        if (k === 0) {
          const pLast = offsets[ptsCount - 1];
          ctx.moveTo(cx + (pLast.x + p0.x) * 0.5, cy + wy + (pLast.y + p0.y) * 0.5);
        }
        ctx.quadraticCurveTo(cx + p0.x, cy + wy + p0.y, mx, my);
      }
      ctx.closePath();
      ctx.fillStyle = `rgba(${dark},${dark + 1},${dark + 4},0.26)`;
      ctx.fill();
      ctx.strokeStyle = 'rgba(10,11,14,0.34)';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
    }
  }

  // Subtle longitudinal center construction cold-joint seam (authentic multi-pass asphalt laying)
  if (edgeDustStrength > 0) {
    ctx.strokeStyle = 'rgba(13,15,19,0.28)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, 0);
    for (let y = 32; y <= size; y += 32) {
      ctx.lineTo(size * 0.5 + (rand() - 0.5) * 2.2, y);
    }
    ctx.stroke();
  }

  // Subtle longitudinal asphalt paver-pass variation
  if (edgeDustStrength > 0) {
    ctx.fillStyle = 'rgba(18,20,24,0.08)';
    ctx.fillRect(size * 0.23, 0, size * 0.24, size);
    ctx.fillStyle = 'rgba(46,49,56,0.06)';
    ctx.fillRect(size * 0.53, 0, size * 0.24, size);
  }

  // Multi-scale mineral aggregate (basalt grit, crushed granite, quartz flecks, aged binder)
  const fineCount = Math.floor((size / 1024) * (size / 1024) * 116000);
  const imgData = ctx.getImageData(0, 0, size, size);
  const data = imgData.data;
  for (let i = 0; i < fineCount; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const roll = rand();
    const isWarmQuartz = roll > 0.90;
    const isLight = roll > 0.58;
    const v = isWarmQuartz
      ? (82 + rand() * 38) | 0
      : isLight
        ? (54 + rand() * 44) | 0
        : (19 + rand() * 25) | 0;
    const alpha = isLight ? 0.13 + rand() * 0.22 : 0.22 + rand() * 0.28;
    const chip = roll > 0.87 ? 2.5 : roll > 0.65 ? 1.6 : 1.15;
    if (isWarmQuartz) {
      stampSpeck(data, size, x, y, chip, chip, v + 8, v + 2, v - 8, alpha);
    } else {
      stampSpeck(data, size, x, y, chip, chip, v, v + 1, v + 3, alpha);
    }
  }
  ctx.putImageData(imgData, 0, 0);

  // Subtle meandering tar-sealed hairline veins (restrained, wrapped vertically)
  if (edgeDustStrength > 0) {
    ctx.lineWidth = 1.1;
    for (let c = 0; c < 8; c++) {
      let cx = size * (0.10 + rand() * 0.80);
      let cy = rand() * size;
      const segs: [number, number][] = [[cx, cy]];
      const steps = 9 + Math.floor(rand() * 7);
      for (let s = 0; s < steps; s++) {
        cx += (rand() - 0.5) * 12;
        cy += 11 + rand() * 15;
        segs.push([cx, cy]);
      }
      ctx.strokeStyle = 'rgba(11,12,15,0.30)';
      for (const wy of [-size, 0, size]) {
        ctx.beginPath();
        ctx.moveTo(segs[0][0], segs[0][1] + wy);
        for (let s = 1; s < segs.length; s++) {
          ctx.lineTo(segs[s][0], segs[s][1] + wy);
        }
        ctx.stroke();
      }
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
  const ctx2 = c2.getContext('2d', { willReadFrequently: true })!;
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
  const ctx4 = c4.getContext('2d', { willReadFrequently: true })!;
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
  const ctxt = ct.getContext('2d', { willReadFrequently: true })!;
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
  const ctxr = cr.getContext('2d', { willReadFrequently: true })!;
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
  const ctxp = cp.getContext('2d', { willReadFrequently: true })!;
  const randP = createSeededRandom(5503);
  paintAsphaltBase(ctxp, 512, randP, 0, '#2a2d32');

  const asphaltPlainMap = new THREE.CanvasTexture(cp);
  asphaltPlainMap.colorSpace = THREE.SRGBColorSpace;
  asphaltPlainMap.wrapS = THREE.RepeatWrapping;
  asphaltPlainMap.wrapT = THREE.RepeatWrapping;
  asphaltPlainMap.anisotropy = maxAnisotropy;

  // 3. Multi-Scale Tangent-Space Asphalt Normal Map (512x512 fine + coarse stone relief + seams & cracks)
  const nSize = 512;
  const heightField = new Float32Array(nSize * nSize);
  const randN = createSeededRandom(8191);
  for (let y = 0; y < nSize; y++) {
    for (let x = 0; x < nSize; x++) {
      const coarse =
        Math.sin((x / nSize) * Math.PI * 12) * Math.cos((y / nSize) * Math.PI * 10) * 0.24;
      const mid =
        Math.sin((x / nSize) * Math.PI * 26 + (y / nSize) * Math.PI * 18) * 0.14;
      const grit = (randN() - 0.5) * 0.72;
      const centerSeam = Math.abs(x - nSize * 0.5) <= 1 ? -0.34 : 0.0;
      heightField[y * nSize + x] = coarse + mid + grit + centerSeam;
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
  const asphaltNormal = buildNormalFromHeight(heightField, nSize, 1.52, true);
  asphaltNormal.anisotropy = maxAnisotropy;

  // 4. Mineral Asphalt Roughness Map (polished dual wheel paths + organic longitudinal wear variation)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 512;
  roughCanvas.height = 512;
  const rCtx = roughCanvas.getContext('2d', { willReadFrequently: true })!;
  const rBase = rCtx.createLinearGradient(0, 0, 512, 0);
  rBase.addColorStop(0.0, '#f3f3f3');
  rBase.addColorStop(0.14, '#e5e5e5');
  rBase.addColorStop(0.24, '#c2c2c2');
  rBase.addColorStop(0.36, '#cbcbcb');
  rBase.addColorStop(0.48, '#eaeaea');
  rBase.addColorStop(0.52, '#eaeaea');
  rBase.addColorStop(0.64, '#cbcbcb');
  rBase.addColorStop(0.76, '#c2c2c2');
  rBase.addColorStop(0.86, '#e5e5e5');
  rBase.addColorStop(1.0, '#f3f3f3');
  rCtx.fillStyle = rBase;
  rCtx.fillRect(0, 0, 512, 512);
  // Subtle longitudinal sheen/patch variation so wheel paths never look uniform
  for (let p = 0; p < 22; p++) {
    const px = 44 + randN() * 424;
    const py = randN() * 512;
    const rad = 18 + randN() * 38;
    const shade = randN() > 0.5 ? 236 : 186;
    for (const wy of [-512, 0, 512]) {
      const rg = rCtx.createRadialGradient(px, py + wy, rad * 0.15, px, py + wy, rad);
      rg.addColorStop(0, `rgba(${shade},${shade},${shade},0.28)`);
      rg.addColorStop(1, `rgba(${shade},${shade},${shade},0.0)`);
      rCtx.fillStyle = rg;
      rCtx.beginPath();
      rCtx.arc(px, py + wy, rad, 0, Math.PI * 2);
      rCtx.fill();
    }
  }
  const rImgData = rCtx.getImageData(0, 0, 512, 512);
  const rPixels = rImgData.data;
  for (let i = 0; i < 28000; i++) {
    const g = (190 + randN() * 58) | 0;
    stampSpeck(rPixels, 512, randN() * 512, randN() * 512, 2, 2, g, g, g, 0.40);
  }
  rCtx.putImageData(rImgData, 0, 0);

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
  // Crisp white pedestrian zebra bars + stop bar with subtle wheel-track scuffing
  const barCount = 7;
  const slot = w / barCount;
  for (let i = 0; i < barCount; i++) {
    paintSlightlyWornStripe(ctx, i * slot + 12, 34, slot - 24, 150, 'rgba(241,245,249,0.92)', rand, 0.06);
  }
  paintSlightlyWornStripe(ctx, 10, 214, w - 20, 22, 'rgba(241,245,249,0.90)', rand, 0.06);

  // Faint tire scuff bands across the wheel lanes
  ctx.fillStyle = 'rgba(24,26,31,0.16)';
  ctx.fillRect(w * 0.22, 24, w * 0.14, 216);
  ctx.fillRect(w * 0.64, 24, w * 0.14, 216);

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
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

  ctx.fillStyle = '#c4c7ba';
  ctx.fillRect(0, 0, size, size);

  // Seamless organic moss, loam, pine-duff, and dry-earth blotches (wrapped across borders)
  for (let i = 0; i < 680; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 10 + rand() * 42;
    const roll = rand();
    const isWarmSoil = roll > 0.70;
    const isDryStraw = roll > 0.50 && roll <= 0.70;
    const isDarkHumus = roll > 0.36 && roll <= 0.50;
    const shade = Math.floor(136 + rand() * 68);
    const col = isWarmSoil
      ? `rgba(${shade + 16},${shade - 6},${shade - 26},0.19)`
      : isDryStraw
        ? `rgba(${shade + 8},${shade + 2},${shade - 20},0.16)`
        : isDarkHumus
          ? `rgba(${shade - 26},${shade - 22},${shade - 28},0.18)`
          : `rgba(${shade - 16},${shade + 4},${shade - 18},0.17)`;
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

  // Fine mineral gravel & grit specks for natural soil/scree close-ups
  const tImgData = ctx.getImageData(0, 0, size, size);
  const tPixels = tImgData.data;
  for (let i = 0; i < 16000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const g = (110 + rand() * 105) | 0;
    const sz = 1.2 + rand() * 2.0;
    stampSpeck(tPixels, size, x, y, sz, sz, g + 4, g, g - 6, 0.22);
  }
  ctx.putImageData(tImgData, 0, 0);

  // Multi-tone natural grass blades, dry thatch fibers & clover specks (batched into tone paths)
  const GREEN_BUCKETS = 10;
  const DRY_BUCKETS = 6;
  const greenPaths: number[][] = Array.from({ length: GREEN_BUCKETS }, () => []);
  const dryPaths: number[][] = Array.from({ length: DRY_BUCKETS }, () => []);
  for (let i = 0; i < 54000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const shade = (124 + rand() * 98) | 0;
    const len = 2.4 + rand() * 5.2;
    const dx = (rand() - 0.5) * 3.0;
    const isDry = rand() > 0.78;
    const norm = Math.max(0, Math.min(0.9999, (shade - 124) / 98));
    if (isDry) {
      dryPaths[(norm * DRY_BUCKETS) | 0].push(x, y, x + dx, y + len);
    } else {
      greenPaths[(norm * GREEN_BUCKETS) | 0].push(x, y, x + dx, y + len);
    }
  }
  ctx.lineWidth = 1.35;
  for (let b = 0; b < GREEN_BUCKETS; b++) {
    const segs = greenPaths[b];
    if (segs.length === 0) continue;
    const shade = Math.round(124 + ((b + 0.5) / GREEN_BUCKETS) * 98);
    ctx.strokeStyle = `rgba(${shade - 8},${shade + 4},${shade - 16},0.40)`;
    ctx.beginPath();
    for (let j = 0; j < segs.length; j += 4) {
      ctx.moveTo(segs[j], segs[j + 1]);
      ctx.lineTo(segs[j + 2], segs[j + 3]);
    }
    ctx.stroke();
  }
  for (let b = 0; b < DRY_BUCKETS; b++) {
    const segs = dryPaths[b];
    if (segs.length === 0) continue;
    const shade = Math.round(124 + ((b + 0.5) / DRY_BUCKETS) * 98);
    ctx.strokeStyle = `rgba(${shade + 12},${shade + 2},${shade - 18},0.34)`;
    ctx.beginPath();
    for (let j = 0; j < segs.length; j += 4) {
      ctx.moveTo(segs[j], segs[j + 1]);
      ctx.lineTo(segs[j + 2], segs[j + 3]);
    }
    ctx.stroke();
  }

  const grassDetailMap = new THREE.CanvasTexture(canvas);
  grassDetailMap.colorSpace = THREE.SRGBColorSpace;
  grassDetailMap.wrapS = THREE.RepeatWrapping;
  grassDetailMap.wrapT = THREE.RepeatWrapping;
  grassDetailMap.repeat.set(96, 96);
  grassDetailMap.anisotropy = maxAnisotropy;

  // Multi-frequency terrain micro-relief normal map
  const nSize = 512;
  const hData = new Float32Array(nSize * nSize);
  for (let y = 0; y < nSize; y++) {
    for (let x = 0; x < nSize; x++) {
      const u = (x / nSize) * Math.PI * 2;
      const v = (y / nSize) * Math.PI * 2;
      const macro = Math.sin(u * 4 + Math.cos(v * 3)) * Math.cos(v * 4 - Math.sin(u * 5)) * 0.42;
      const mid = Math.sin(u * 13 - v * 11) * 0.18 + Math.cos(u * 7 + v * 9) * 0.12;
      const fine = (rand() - 0.5) * 0.56;
      hData[y * nSize + x] = macro + mid + fine;
    }
  }
  const terrainNormalMap = buildNormalFromHeight(hData, nSize, 1.7, true);
  terrainNormalMap.repeat.set(84, 84);
  terrainNormalMap.anisotropy = maxAnisotropy;

  // Multi-scale organic flowing river & pond surface ripple normal map (periodic multi-octave)
  const wSize = 512;
  const wData = new Float32Array(wSize * wSize);
  const pHash = (ix: number, iy: number, period: number) => {
    const wx = ((ix % period) + period) % period;
    const wy = ((iy % period) + period) % period;
    const n = Math.sin(wx * 127.1 + wy * 311.7 + period * 19.19) * 43758.5453123;
    return n - Math.floor(n);
  };
  const pNoise = (uNorm: number, vNorm: number, period: number) => {
    const fx = uNorm * period;
    const fy = vNorm * period;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = fx - ix;
    const ty = fy - iy;
    const ux = tx * tx * (3 - 2 * tx);
    const uy = ty * ty * (3 - 2 * ty);
    const a = pHash(ix, iy, period);
    const b = pHash(ix + 1, iy, period);
    const c = pHash(ix, iy + 1, period);
    const d = pHash(ix + 1, iy + 1, period);
    return (a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy) * 2 - 1;
  };
  for (let y = 0; y < wSize; y++) {
    const vNorm = y / wSize;
    const v = vNorm * Math.PI * 2;
    for (let x = 0; x < wSize; x++) {
      const uNorm = x / wSize;
      const u = uNorm * Math.PI * 2;
      const swirl =
        pNoise(uNorm, vNorm, 4) * 0.36 +
        pNoise(uNorm + 0.17, vNorm - 0.23, 8) * 0.28 +
        pNoise(uNorm - 0.31, vNorm + 0.11, 16) * 0.17 +
        pNoise(uNorm + 0.07, vNorm + 0.41, 32) * 0.09;
      const wavelet =
        Math.sin(u * 3 + Math.cos(v * 2) * 0.7) * 0.14 +
        Math.cos(v * 5 - Math.sin(u * 4) * 0.6) * 0.12 +
        Math.sin((u * 2 + v * 3) * 3) * 0.07;
      wData[y * wSize + x] = swirl * 0.88 + wavelet;
    }
  }
  const waterNormalMap = buildNormalFromHeight(wData, wSize, 2.05, true);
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
  coniferBarkMap: THREE.CanvasTexture;
  barkNormal: THREE.DataTexture;
  broadleafCardMap: THREE.CanvasTexture;
  teaLeafCardMap: THREE.CanvasTexture;
  pineNeedleCardMap: THREE.CanvasTexture;
  mountainFirCardMap: THREE.CanvasTexture;
  spruceNeedleCardMap: THREE.CanvasTexture;
  rhododendronCardMap: THREE.CanvasTexture;
  understoryLeafCardMap: THREE.CanvasTexture;
  fernFrondMap: THREE.CanvasTexture;
  palmFrondMap: THREE.CanvasTexture;
  bambooLeafMap: THREE.CanvasTexture;
  grassTuftMap: THREE.CanvasTexture;
  reedTuftMap: THREE.CanvasTexture;
  rockDetailMap: THREE.CanvasTexture;
}

export function createFoliageTextureSet(maxAnisotropy = 4): FoliageTextureSet {
  const rand = createSeededRandom(5107);

  // 1. Multi-Scale Organic Broadleaf Bark Texture + Normal (512x512 deep fissures, knots, moss & lichen)
  const bSize = 512;
  const bCanvas = document.createElement('canvas');
  bCanvas.width = bSize;
  bCanvas.height = bSize;
  const bCtx = bCanvas.getContext('2d', { willReadFrequently: true })!;
  const bHeight = new Float32Array(bSize * bSize);
  const bImg = bCtx.createImageData(bSize, bSize);
  const bData = bImg.data;
  for (let y = 0; y < bSize; y++) {
    const vy = (y / bSize) * Math.PI * 2;
    for (let x = 0; x < bSize; x++) {
      const vx = (x / bSize) * Math.PI * 2;
      const plate =
        Math.sin(vx * 8 + Math.sin(vy * 3) * 1.1) * 0.44 +
        Math.sin(vx * 19 - Math.cos(vy * 6) * 0.85) * 0.28 +
        Math.sin(vy * 6 + Math.sin(vx * 7) * 0.9) * 0.22;
      const fineRidge = Math.sin(vx * 37 + Math.sin(vy * 11) * 0.5) * 0.11;
      const lenticel = Math.sin(vy * 24 + vx * 3) * 0.09;
      const grain = (rand() - 0.5) * 0.30;
      const h = plate + fineRidge + lenticel + grain;
      bHeight[y * bSize + x] = h;

      const idx = (y * bSize + x) * 4;
      const base = Math.max(22, Math.min(208, 86 + h * 40));
      const isDeepCrevice = h < -0.42;
      const isMossyCrevice = h < -0.22 && Math.sin(vx * 3 + vy * 2 + 0.8) > 0.18;
      const isPaleLichen = h > 0.32 && Math.cos(vx * 4 - vy * 3) > 0.52 && rand() > 0.42;
      if (isDeepCrevice) {
        bData[idx] = Math.max(12, Math.floor(base - 20));
        bData[idx + 1] = Math.max(14, Math.floor(base - 18));
        bData[idx + 2] = Math.max(10, Math.floor(base - 24));
      } else if (isMossyCrevice) {
        bData[idx] = Math.max(0, Math.floor(base - 16));
        bData[idx + 1] = Math.min(255, Math.floor(base + 18));
        bData[idx + 2] = Math.max(0, Math.floor(base - 26));
      } else if (isPaleLichen) {
        bData[idx] = Math.min(255, Math.floor(base + 22));
        bData[idx + 1] = Math.min(255, Math.floor(base + 25));
        bData[idx + 2] = Math.min(255, Math.floor(base + 14));
      } else {
        bData[idx] = Math.min(255, Math.floor(base + 12));
        bData[idx + 1] = Math.min(255, Math.floor(base + 2));
        bData[idx + 2] = Math.max(0, Math.floor(base - 12));
      }
      bData[idx + 3] = 255;
    }
  }
  bCtx.putImageData(bImg, 0, 0);
  // Paint subtle organic bark branch-scar knots
  for (let k = 0; k < 10; k++) {
    const kx = 48 + rand() * (bSize - 96);
    const ky = 48 + rand() * (bSize - 96);
    const krx = 10 + rand() * 14;
    const kry = 18 + rand() * 26;
    const grad = bCtx.createRadialGradient(kx, ky, 2, kx, ky, kry);
    grad.addColorStop(0, 'rgba(26, 20, 15, 0.72)');
    grad.addColorStop(0.55, 'rgba(54, 42, 32, 0.42)');
    grad.addColorStop(1, 'rgba(54, 42, 32, 0)');
    bCtx.save();
    bCtx.translate(kx, ky);
    bCtx.scale(krx / kry, 1);
    bCtx.fillStyle = grad;
    bCtx.beginPath();
    bCtx.arc(0, 0, kry, 0, Math.PI * 2);
    bCtx.fill();
    bCtx.restore();
  }
  const barkMap = new THREE.CanvasTexture(bCanvas);
  barkMap.colorSpace = THREE.SRGBColorSpace;
  barkMap.wrapS = THREE.RepeatWrapping;
  barkMap.wrapT = THREE.RepeatWrapping;
  barkMap.anisotropy = maxAnisotropy;
  const barkNormal = buildNormalFromHeight(bHeight, bSize, 2.65, true);

  // 1a. Warm Reddish-Brown Scaly Conifer Bark (Pine / Himalayan Spruce / Silver Fir)
  const cbCanvas = document.createElement('canvas');
  cbCanvas.width = bSize;
  cbCanvas.height = bSize;
  const cbCtx = cbCanvas.getContext('2d')!;
  cbCtx.fillStyle = '#4f3527';
  cbCtx.fillRect(0, 0, bSize, bSize);
  for (let p = 0; p < 240; p++) {
    const px = rand() * bSize;
    const py = rand() * bSize;
    const pw = 10 + rand() * 20;
    const ph = 32 + rand() * 68;
    const warm = rand();
    const tone =
      warm < 0.35
        ? `rgba(62, 41, 30, ${0.45 + rand() * 0.35})`
        : warm < 0.75
          ? `rgba(98, 63, 44, ${0.38 + rand() * 0.32})`
          : `rgba(122, 81, 56, ${0.28 + rand() * 0.28})`;
    for (const wy of [-bSize, 0, bSize]) {
      for (const wx of [-bSize, 0, bSize]) {
        cbCtx.fillStyle = tone;
        cbCtx.fillRect(px + wx, py + wy, pw, ph);
        cbCtx.fillStyle = 'rgba(26, 17, 12, 0.42)';
        cbCtx.fillRect(px + wx, py + wy, 2, ph);
      }
    }
  }
  for (let f = 0; f < 46; f++) {
    const fx = rand() * bSize;
    cbCtx.strokeStyle = 'rgba(22, 15, 11, 0.56)';
    cbCtx.lineWidth = 1.6 + rand() * 2.4;
    cbCtx.beginPath();
    cbCtx.moveTo(fx, 0);
    for (let y = 32; y <= bSize; y += 32) {
      cbCtx.lineTo(fx + Math.sin(y * 0.04 + f) * 7, y);
    }
    cbCtx.stroke();
  }
  const coniferBarkMap = new THREE.CanvasTexture(cbCanvas);
  coniferBarkMap.colorSpace = THREE.SRGBColorSpace;
  coniferBarkMap.wrapS = THREE.RepeatWrapping;
  coniferBarkMap.wrapT = THREE.RepeatWrapping;
  coniferBarkMap.anisotropy = maxAnisotropy;

  // 1b. Weathered Mountain Rock & Boulder Detail Texture (512x512 granite/slate/ochre + moss)
  const rkSize = 512;
  const rkCanvas = document.createElement('canvas');
  rkCanvas.width = rkSize;
  rkCanvas.height = rkSize;
  const rkCtx = rkCanvas.getContext('2d', { willReadFrequently: true })!;
  rkCtx.fillStyle = '#7e7d78';
  rkCtx.fillRect(0, 0, rkSize, rkSize);
  for (let p = 0; p < 220; p++) {
    const px = rand() * rkSize;
    const py = rand() * rkSize;
    const rx = 14 + rand() * 52;
    const ry = 8 + rand() * 28;
    const roll = rand();
    const shade = Math.floor(90 + rand() * 68);
    const col =
      roll > 0.82
        ? `rgba(${shade - 18},${shade + 6},${shade - 22},0.22)` // subtle lichen/moss
        : roll > 0.60
          ? `rgba(${shade + 20},${shade + 6},${shade - 12},0.20)` // warm iron/laterite stain
          : `rgba(${shade},${shade - 1},${shade - 3},0.24)`;
    rkCtx.save();
    rkCtx.translate(px, py);
    rkCtx.rotate((rand() - 0.5) * 0.9);
    rkCtx.fillStyle = col;
    rkCtx.beginPath();
    rkCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    rkCtx.fill();
    rkCtx.restore();
  }
  // Fine fracture lines & quartz/mica mineral grain
  for (let f = 0; f < 34; f++) {
    let fx = rand() * rkSize;
    let fy = rand() * rkSize;
    rkCtx.strokeStyle = 'rgba(32, 32, 30, 0.42)';
    rkCtx.lineWidth = 1.2 + rand() * 1.8;
    rkCtx.beginPath();
    rkCtx.moveTo(fx, fy);
    for (let s = 0; s < 7; s++) {
      fx += 14 + rand() * 26;
      fy += (rand() - 0.5) * 20;
      rkCtx.lineTo(fx, fy);
    }
    rkCtx.stroke();
  }
  const rkImgData = rkCtx.getImageData(0, 0, rkSize, rkSize);
  const rkPixels = rkImgData.data;
  for (let i = 0; i < 24000; i++) {
    const g = (72 + rand() * 124) | 0;
    stampSpeck(rkPixels, rkSize, rand() * rkSize, rand() * rkSize, 1.5, 1.5, g + 3, g, g - 4, 0.26);
  }
  rkCtx.putImageData(rkImgData, 0, 0);
  const rockDetailMap = new THREE.CanvasTexture(rkCanvas);
  rockDetailMap.colorSpace = THREE.SRGBColorSpace;
  rockDetailMap.wrapS = THREE.RepeatWrapping;
  rockDetailMap.wrapT = THREE.RepeatWrapping;
  rockDetailMap.anisotropy = maxAnisotropy;

  // 2. Natural Broadleaf Leaf Cluster Card (512x512 — layered woody branchlets, organic lobed leaves, deep forest/olive/amber-tip tones)
  const lSize = 512;
  const lCanvas = document.createElement('canvas');
  lCanvas.width = lSize;
  lCanvas.height = lSize;
  const lCtx = lCanvas.getContext('2d')!;
  lCtx.clearRect(0, 0, lSize, lSize);

  // Woody forked interior twig framework
  for (let b = 0; b < 22; b++) {
    const a = rand() * Math.PI * 2;
    const len = 105 + rand() * 82;
    const mx = lSize * 0.5 + Math.cos(a + 0.18) * len * 0.52;
    const my = lSize * 0.5 + Math.sin(a + 0.18) * len * 0.52;
    const ex = lSize * 0.5 + Math.cos(a) * len;
    const ey = lSize * 0.5 + Math.sin(a) * len;
    lCtx.strokeStyle = 'rgba(48, 36, 24, 0.88)';
    lCtx.lineWidth = 3.2 + rand() * 3.8;
    lCtx.beginPath();
    lCtx.moveTo(lSize * 0.5, lSize * 0.5);
    lCtx.quadraticCurveTo(mx, my, ex, ey);
    lCtx.stroke();
    // Forked secondary twiglet
    const subA = a + (rand() > 0.5 ? 0.52 : -0.52);
    lCtx.lineWidth = 2.0;
    lCtx.beginPath();
    lCtx.moveTo(mx, my);
    lCtx.lineTo(mx + Math.cos(subA) * 58, my + Math.sin(subA) * 58);
    lCtx.stroke();
  }

  for (let pass = 0; pass < 3; pass++) {
    const count = pass === 0 ? 185 : pass === 1 ? 175 : 135;
    for (let i = 0; i < count; i++) {
      const angle = rand() * Math.PI * 2;
      // Organic clumping distortion so silhouette is ragged & leafy rather than circular
      const clumpNoise = 0.78 + 0.24 * Math.sin(angle * 5 + 0.7) + 0.14 * Math.cos(angle * 3 - 1.1);
      const dist =
        pass === 0
          ? Math.sqrt(rand()) * 144 * clumpNoise
          : pass === 1
            ? (18 + Math.sqrt(rand()) * 168) * clumpNoise
            : (40 + Math.sqrt(rand()) * 176) * clumpNoise;
      const cx = lSize * 0.5 + Math.cos(angle) * dist;
      const cy = lSize * 0.5 + Math.sin(angle) * dist;
      const rot = angle + (rand() - 0.5) * 1.75;
      const lw = (pass === 2 ? 12 : 16) + rand() * 17;
      const ll = (pass === 2 ? 26 : 33) + rand() * 29;
      const shade = rand();

      lCtx.save();
      lCtx.translate(cx, cy);
      lCtx.rotate(rot);
      if (pass === 0) {
        lCtx.fillStyle = shade < 0.45 ? '#182e14' : shade < 0.8 ? '#223b1b' : '#2a4520';
      } else if (pass === 1) {
        lCtx.fillStyle = shade < 0.4 ? '#314f22' : shade < 0.8 ? '#405e29' : '#4a682e';
      } else {
        lCtx.fillStyle = shade < 0.38 ? '#527031' : shade < 0.76 ? '#617c3a' : '#738240';
      }
      lCtx.beginPath();
      lCtx.moveTo(0, -ll * 0.52);
      lCtx.quadraticCurveTo(lw * 0.85, -ll * 0.08, lw * 0.45, ll * 0.26);
      lCtx.quadraticCurveTo(lw * 0.16, ll * 0.48, 0, ll * 0.52);
      lCtx.quadraticCurveTo(-lw * 0.16, ll * 0.48, -lw * 0.45, ll * 0.26);
      lCtx.quadraticCurveTo(-lw * 0.85, -ll * 0.08, 0, -ll * 0.52);
      lCtx.fill();

      lCtx.strokeStyle = pass === 0 ? 'rgba(18,34,14,0.55)' : 'rgba(138,158,96,0.36)';
      lCtx.lineWidth = 1.25;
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

  // 2b. Assam Tea Flush Leaf Card (deep glossy forest tea emerald + natural olive shoots)
  const tCanvas = document.createElement('canvas');
  tCanvas.width = lSize;
  tCanvas.height = lSize;
  const tCtx = tCanvas.getContext('2d')!;
  tCtx.clearRect(0, 0, lSize, lSize);
  for (let pass = 0; pass < 3; pass++) {
    const count = pass === 0 ? 155 : pass === 1 ? 155 : 105;
    for (let i = 0; i < count; i++) {
      const angle = rand() * Math.PI * 2;
      const dist = pass === 0 ? Math.sqrt(rand()) * 145 : 18 + Math.sqrt(rand()) * 176;
      const cx = lSize * 0.5 + Math.cos(angle) * dist;
      const cy = lSize * 0.5 + Math.sin(angle) * dist;
      const rot = angle + (rand() - 0.5) * 1.25;
      const lw = 11 + rand() * 11;
      const ll = 26 + rand() * 20;
      const shade = rand();
      tCtx.save();
      tCtx.translate(cx, cy);
      tCtx.rotate(rot);
      if (pass === 0) {
        tCtx.fillStyle = shade < 0.5 ? '#143318' : '#1b4220';
      } else if (pass === 1) {
        tCtx.fillStyle = shade < 0.5 ? '#265326' : '#32672c';
      } else {
        tCtx.fillStyle = shade < 0.55 ? '#487d33' : '#618f3d';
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

  // 2c. Khasi Hill Pine Needle Fascicle Spray Card (512x512 woody twigs + radiating long pine needle bundles)
  const pnCanvas = document.createElement('canvas');
  pnCanvas.width = lSize;
  pnCanvas.height = lSize;
  const pnCtx = pnCanvas.getContext('2d')!;
  pnCtx.clearRect(0, 0, lSize, lSize);
  for (let b = 0; b < 16; b++) {
    const a = rand() * Math.PI * 2;
    const len = 135 + rand() * 52;
    pnCtx.strokeStyle = 'rgba(66, 46, 30, 0.9)';
    pnCtx.lineWidth = 3.6;
    pnCtx.beginPath();
    pnCtx.moveTo(256, 256);
    pnCtx.lineTo(256 + Math.cos(a) * len, 256 + Math.sin(a) * len);
    pnCtx.stroke();
  }
  for (let b = 0; b < 86; b++) {
    const theta = rand() * Math.PI * 2;
    const clump = 0.8 + 0.22 * Math.sin(theta * 4 + 0.4);
    const rad = Math.sqrt(rand()) * 168 * clump;
    const cx = 256 + Math.cos(theta) * rad;
    const cy = 256 + Math.sin(theta) * rad;
    const baseAng = theta + (rand() - 0.5) * 0.92;
    const isDark = b < 36;
    for (let n = 0; n < 24; n++) {
      const ang = baseAng + (n - 11.5) * 0.125 + (rand() - 0.5) * 0.06;
      const len = 34 + rand() * 44;
      pnCtx.strokeStyle = isDark
        ? rand() > 0.5
          ? '#142916'
          : '#1c371d'
        : rand() > 0.42
          ? '#2a4c25'
          : '#3c602f';
      pnCtx.lineWidth = 1.95 + rand() * 1.1;
      pnCtx.beginPath();
      pnCtx.moveTo(cx, cy);
      pnCtx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
      pnCtx.stroke();
    }
  }
  const pineNeedleCardMap = new THREE.CanvasTexture(pnCanvas);
  pineNeedleCardMap.colorSpace = THREE.SRGBColorSpace;
  pineNeedleCardMap.anisotropy = maxAnisotropy;

  // 2d. Eastern Himalayan Silver Fir / Deodar Cedar Layered Bough Card
  const firCanvas = document.createElement('canvas');
  firCanvas.width = lSize;
  firCanvas.height = lSize;
  const firCtx = firCanvas.getContext('2d')!;
  firCtx.clearRect(0, 0, lSize, lSize);
  for (let b = 0; b < 12; b++) {
    const a = rand() * Math.PI * 2;
    firCtx.strokeStyle = 'rgba(56, 42, 32, 0.85)';
    firCtx.lineWidth = 3.2;
    firCtx.beginPath();
    firCtx.moveTo(256, 256);
    firCtx.lineTo(256 + Math.cos(a) * 165, 256 + Math.sin(a) * 165);
    firCtx.stroke();
  }
  for (let b = 0; b < 84; b++) {
    const rad = Math.sqrt(rand()) * 174;
    const theta = rand() * Math.PI * 2;
    const cx = 256 + Math.cos(theta) * rad;
    const cy = 256 + Math.sin(theta) * rad;
    const baseAng = theta + (rand() - 0.5) * 0.8;
    const isShadow = b < 38;
    for (let n = 0; n < 20; n++) {
      const ang = baseAng + (n - 9.5) * 0.12 + (rand() - 0.5) * 0.05;
      const len = 26 + rand() * 34;
      firCtx.strokeStyle = isShadow
        ? rand() > 0.5
          ? '#12261e'
          : '#183328'
        : rand() > 0.42
          ? '#224536'
          : '#315946';
      firCtx.lineWidth = 1.9 + rand() * 1.0;
      firCtx.beginPath();
      firCtx.moveTo(cx, cy);
      firCtx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
      firCtx.stroke();
    }
  }
  const mountainFirCardMap = new THREE.CanvasTexture(firCanvas);
  mountainFirCardMap.colorSpace = THREE.SRGBColorSpace;
  mountainFirCardMap.anisotropy = maxAnisotropy;

  // 2d-2. Himalayan Spruce Feathery Drooping Needle Bough Card (512x512 asymmetric fanned branchlets)
  const spCanvas = document.createElement('canvas');
  spCanvas.width = lSize;
  spCanvas.height = lSize;
  const spCtx = spCanvas.getContext('2d')!;
  spCtx.clearRect(0, 0, lSize, lSize);
  for (let arm = 0; arm < 9; arm++) {
    const baseA = (arm / 9) * Math.PI * 2 + (rand() - 0.5) * 0.3;
    const armLen = 155 + rand() * 55;
    spCtx.strokeStyle = 'rgba(54, 40, 28, 0.9)';
    spCtx.lineWidth = 4.0;
    spCtx.beginPath();
    spCtx.moveTo(256, 256);
    spCtx.lineTo(256 + Math.cos(baseA) * armLen, 256 + Math.sin(baseA) * armLen);
    spCtx.stroke();

    const twigSteps = 14;
    for (let s = 2; s <= twigSteps; s++) {
      const t = s / twigSteps;
      const tx = 256 + Math.cos(baseA) * armLen * t;
      const ty = 256 + Math.sin(baseA) * armLen * t;
      const isInner = t < 0.55;
      for (const side of [-1, 1]) {
        const subA = baseA + side * (0.48 + rand() * 0.28);
        const subLen = (1 - t * 0.45) * (24 + rand() * 20);
        for (let n = 0; n < 7; n++) {
          const nt = n / 6;
          const nx = tx + Math.cos(subA) * subLen * nt;
          const ny = ty + Math.sin(subA) * subLen * nt;
          const nAng = subA + side * 0.35 + (rand() - 0.5) * 0.25;
          const nLen = 13 + rand() * 14;
          spCtx.strokeStyle = isInner
            ? rand() > 0.5
              ? '#102218'
              : '#162f20'
            : rand() > 0.45
              ? '#1e402c'
              : '#2b5339';
          spCtx.lineWidth = 1.8;
          spCtx.beginPath();
          spCtx.moveTo(nx, ny);
          spCtx.lineTo(nx + Math.cos(nAng) * nLen, ny + Math.sin(nAng) * nLen);
          spCtx.stroke();
        }
      }
    }
  }
  const spruceNeedleCardMap = new THREE.CanvasTexture(spCanvas);
  spruceNeedleCardMap.colorSpace = THREE.SRGBColorSpace;
  spruceNeedleCardMap.anisotropy = maxAnisotropy;

  // 2e. Sikkim / Arunachal Flowering Rhododendron Leaf & Crimson Blossom Cluster Card
  const rhCanvas = document.createElement('canvas');
  rhCanvas.width = lSize;
  rhCanvas.height = lSize;
  const rhCtx = rhCanvas.getContext('2d')!;
  rhCtx.clearRect(0, 0, lSize, lSize);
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
            ? '#19351a'
            : '#214222'
          : rand() > 0.5
            ? '#2d5529'
            : '#3b6632';
      rhCtx.beginPath();
      rhCtx.moveTo(0, -ll * 0.5);
      rhCtx.quadraticCurveTo(lw * 0.78, 0, 0, ll * 0.5);
      rhCtx.quadraticCurveTo(-lw * 0.78, 0, 0, -ll * 0.5);
      rhCtx.fill();
      rhCtx.restore();
    }
  }
  for (let tr = 0; tr < 16; tr++) {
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
        tone < 0.42 ? '#9f1239' : tone < 0.78 ? '#be123c' : '#e11d48';
      rhCtx.beginPath();
      rhCtx.arc(fx, fy, 7.0 + rand() * 4.2, 0, Math.PI * 2);
      rhCtx.fill();
    }
    rhCtx.fillStyle = '#fde68a';
    rhCtx.beginPath();
    rhCtx.arc(tx, ty, 3.0, 0, Math.PI * 2);
    rhCtx.fill();
  }
  const rhododendronCardMap = new THREE.CanvasTexture(rhCanvas);
  rhododendronCardMap.colorSpace = THREE.SRGBColorSpace;
  rhododendronCardMap.anisotropy = maxAnisotropy;

  // 2e-2. Woodland Understory Leaf, Wildflower & Herb Cluster Card (muted olive, bronze-green, wild blossoms)
  const usCanvas = document.createElement('canvas');
  usCanvas.width = lSize;
  usCanvas.height = lSize;
  const usCtx = usCanvas.getContext('2d')!;
  usCtx.clearRect(0, 0, lSize, lSize);
  for (let st = 0; st < 20; st++) {
    const bx = 256 + (rand() - 0.5) * 116;
    const tipX = 96 + rand() * 320;
    const tipY = 46 + rand() * 240;
    const stemGrad = usCtx.createLinearGradient(bx, lSize - 6, tipX, tipY);
    stemGrad.addColorStop(0, 'rgba(38, 34, 20, 0.92)');
    stemGrad.addColorStop(1, 'rgba(68, 78, 38, 0.78)');
    usCtx.strokeStyle = stemGrad;
    usCtx.lineWidth = 2.8 + rand() * 1.4;
    usCtx.beginPath();
    usCtx.moveTo(bx, lSize - 6);
    usCtx.quadraticCurveTo((bx + tipX) * 0.5, lSize * 0.60, tipX, tipY);
    usCtx.stroke();
  }
  for (let i = 0; i < 190; i++) {
    const cx = 66 + rand() * 380;
    const cy = 62 + rand() * 392;
    const rot = (rand() - 0.5) * Math.PI * 1.45;
    const lw = 10 + rand() * 14;
    const ll = 20 + rand() * 28;
    const roll = rand();
    const bottomShade = cy > 360 ? 0.78 : 1.0;
    usCtx.save();
    usCtx.translate(cx, cy);
    usCtx.rotate(rot);
    if (bottomShade < 1.0) {
      usCtx.fillStyle = roll < 0.5 ? '#203118' : '#2e401d';
    } else {
      usCtx.fillStyle =
        roll < 0.30
          ? '#26401e'
          : roll < 0.62
            ? '#3c5726'
            : roll < 0.86
              ? '#50672e'
              : '#6b6a35';
    }
    usCtx.beginPath();
    usCtx.moveTo(0, -ll * 0.5);
    usCtx.quadraticCurveTo(lw * 0.9, -ll * 0.05, lw * 0.25, ll * 0.48);
    usCtx.lineTo(0, ll * 0.54);
    usCtx.lineTo(-lw * 0.25, ll * 0.48);
    usCtx.quadraticCurveTo(-lw * 0.9, -ll * 0.05, 0, -ll * 0.5);
    usCtx.fill();
    usCtx.restore();
  }
  // Natural small wild herb blossom clusters (white mountain daisy, pale yellow, muted Assam mauve-pink)
  for (let f = 0; f < 18; f++) {
    const fx = 98 + rand() * 316;
    const fy = 72 + rand() * 230;
    const fType = rand();
    const petalColor =
      fType < 0.48
        ? 'rgba(232, 226, 204, 0.86)'
        : fType < 0.80
          ? 'rgba(218, 194, 118, 0.84)'
          : 'rgba(196, 152, 162, 0.80)';
    const petals = 4 + Math.floor(rand() * 2);
    const pr = 3.2 + rand() * 2.2;
    usCtx.fillStyle = petalColor;
    for (let p = 0; p < petals; p++) {
      const ang = (p / petals) * Math.PI * 2 + rand() * 0.4;
      usCtx.beginPath();
      usCtx.arc(fx + Math.cos(ang) * pr * 0.72, fy + Math.sin(ang) * pr * 0.72, pr * 0.68, 0, Math.PI * 2);
      usCtx.fill();
    }
    usCtx.fillStyle = 'rgba(182, 146, 56, 0.92)';
    usCtx.beginPath();
    usCtx.arc(fx, fy, pr * 0.42, 0, Math.PI * 2);
    usCtx.fill();
  }
  const understoryLeafCardMap = new THREE.CanvasTexture(usCanvas);
  understoryLeafCardMap.colorSpace = THREE.SRGBColorSpace;
  understoryLeafCardMap.anisotropy = maxAnisotropy;

  // 2f. Himalayan Gully Fern Fronds (feathery arched divided fronds with natural forest greens)
  const fnCanvas = document.createElement('canvas');
  fnCanvas.width = lSize;
  fnCanvas.height = lSize;
  const fnCtx = fnCanvas.getContext('2d')!;
  fnCtx.clearRect(0, 0, lSize, lSize);
  for (let f = 0; f < 13; f++) {
    const baseX = 256 + (rand() - 0.5) * 48;
    const tipAngle = -Math.PI * 0.5 + (f - 6) * 0.21 + (rand() - 0.5) * 0.08;
    const length = 245 + rand() * 180;
    const isDark = f < 5;
    const isYoung = f >= 10;
    // Central rachis stem
    fnCtx.strokeStyle = isDark ? '#223517' : isYoung ? '#4b6b2c' : '#385122';
    fnCtx.lineWidth = isYoung ? 2.6 : 3.2;
    fnCtx.beginPath();
    fnCtx.moveTo(baseX, lSize - 6);
    fnCtx.lineTo(
      baseX + Math.cos(tipAngle) * length,
      lSize - 8 + Math.sin(tipAngle) * length + 36,
    );
    fnCtx.stroke();

    const stemSteps = 26;
    for (let s = 2; s <= stemSteps; s++) {
      const st = s / stemSteps;
      const cx = baseX + Math.cos(tipAngle) * length * st;
      const cy = lSize - 8 + Math.sin(tipAngle) * length * st + st * st * 38;
      const pinnaLen = Math.sin(st * Math.PI * 0.92) * (36 - st * 14) + 5;
      for (const side of [-1, 1]) {
        const pAng = tipAngle + side * (Math.PI * 0.42);
        fnCtx.fillStyle = isDark
          ? rand() > 0.5
            ? '#1f3918'
            : '#29481f'
          : isYoung
            ? '#5b7d35'
            : rand() > 0.45
              ? '#3b5d26'
              : '#4d702f';
        fnCtx.beginPath();
        fnCtx.ellipse(
          cx + Math.cos(pAng) * pinnaLen * 0.5,
          cy + Math.sin(pAng) * pinnaLen * 0.5,
          pinnaLen * 0.56,
          4.2,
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

  // 3. Pinnate Palm Frond (512x512 Areca & Coconut Palm Leaflets — muted tropical greens)
  const pSize = 512;
  const pCanvas = document.createElement('canvas');
  pCanvas.width = pSize;
  pCanvas.height = pSize;
  const pCtx = pCanvas.getContext('2d')!;
  pCtx.clearRect(0, 0, pSize, pSize);

  const rachisGrad = pCtx.createLinearGradient(256, 504, 256, 20);
  rachisGrad.addColorStop(0, '#4f5d29');
  rachisGrad.addColorStop(1, '#788e3d');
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
      pCtx.fillStyle = row % 3 === 0 ? '#476926' : row % 3 === 1 ? '#5b7e31' : '#6f8e3d';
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
  for (let i = 0; i < 145; i++) {
    const cx = 68 + rand() * 376;
    const cy = 68 + rand() * 376;
    const ang = -1.05 + rand() * 2.1;
    const len = 56 + rand() * 68;
    bmCtx.save();
    bmCtx.translate(cx, cy);
    bmCtx.rotate(ang);
    const tone = rand();
    bmCtx.fillStyle = tone < 0.34 ? '#355422' : tone < 0.70 ? '#4d6f2e' : '#67843a';
    bmCtx.beginPath();
    bmCtx.moveTo(0, -len * 0.5);
    bmCtx.quadraticCurveTo(10.0, 0, 0, len * 0.5);
    bmCtx.quadraticCurveTo(-10.0, 0, 0, -len * 0.5);
    bmCtx.fill();
    bmCtx.restore();
  }
  const bambooLeafMap = new THREE.CanvasTexture(bmCanvas);
  bambooLeafMap.colorSpace = THREE.SRGBColorSpace;
  bambooLeafMap.anisotropy = maxAnisotropy;

  // 5. Wild Grass & Meadow Blade Tuft (512x512 dense multi-height arching olive/straw/green blades + wild seed heads)
  const gSize = 512;
  const gCanvas = document.createElement('canvas');
  gCanvas.width = gSize;
  gCanvas.height = gSize;
  const gCtx = gCanvas.getContext('2d')!;
  gCtx.clearRect(0, 0, gSize, gSize);
  for (let b = 0; b < 94; b++) {
    const bx = 36 + rand() * 440;
    const isShortBasal = b < 28;
    const tipX = bx + (rand() - 0.5) * (isShortBasal ? 115 : 175);
    const tipY = isShortBasal ? 210 + rand() * 145 : 22 + rand() * 210;
    const midX = (bx + tipX) * 0.5 + (rand() - 0.5) * 42;
    const midY = (gSize + tipY) * 0.5;
    const w = isShortBasal ? 4.2 + rand() * 5.2 : 5.0 + rand() * 8.4;
    const isDryBlade = rand() > 0.74;

    const grad = gCtx.createLinearGradient(bx, gSize, tipX, tipY);
    if (isDryBlade) {
      grad.addColorStop(0, '#33311b');
      grad.addColorStop(0.22, '#4c4927');
      grad.addColorStop(0.62, '#7b743e');
      grad.addColorStop(1, '#a5965d');
    } else {
      grad.addColorStop(0, '#1f2c13');
      grad.addColorStop(0.20, '#32491d');
      grad.addColorStop(0.58, '#55712f');
      grad.addColorStop(1, '#7c9248');
    }
    gCtx.fillStyle = grad;

    gCtx.beginPath();
    gCtx.moveTo(bx - w, gSize);
    gCtx.quadraticCurveTo(midX - w * 0.42, midY, tipX, tipY);
    gCtx.quadraticCurveTo(midX + w * 0.42, midY, bx + w, gSize);
    gCtx.closePath();
    gCtx.fill();

    // Subtle delicate wild grass seed wisps on a few tall stalks
    if (!isShortBasal && b % 11 === 0 && tipY < 130) {
      gCtx.fillStyle = 'rgba(204, 191, 142, 0.80)';
      for (let sp = 0; sp < 5; sp++) {
        const sy = tipY + sp * 8;
        const sx = tipX + (sp % 2 === 0 ? -4 : 4) + (rand() - 0.5) * 3;
        gCtx.beginPath();
        gCtx.ellipse(sx, sy, 2.2, 4.4, sp % 2 === 0 ? -0.4 : 0.4, 0, Math.PI * 2);
        gCtx.fill();
      }
    }
  }
  const grassTuftMap = new THREE.CanvasTexture(gCanvas);
  grassTuftMap.colorSpace = THREE.SRGBColorSpace;
  grassTuftMap.anisotropy = maxAnisotropy;

  // 6. Riverbank Kashful / Elephant Grass Reeds (512x512 tall olive blades + feathery cream plumes)
  const rCanvas = document.createElement('canvas');
  rCanvas.width = gSize;
  rCanvas.height = gSize;
  const rCtx = rCanvas.getContext('2d')!;
  rCtx.clearRect(0, 0, gSize, gSize);
  for (let b = 0; b < 38; b++) {
    const bx = 70 + rand() * 372;
    const tipX = bx + (rand() - 0.5) * 130;
    const tipY = 64 + rand() * 210;
    const midX = (bx + tipX) * 0.5 + (rand() - 0.5) * 24;
    const midY = (gSize + tipY) * 0.52;
    const w = 5 + rand() * 7;
    const grad = rCtx.createLinearGradient(bx, gSize, tipX, tipY);
    grad.addColorStop(0, '#2c411d');
    grad.addColorStop(0.6, '#4c652c');
    grad.addColorStop(1, '#7e8a4a');
    rCtx.fillStyle = grad;
    rCtx.beginPath();
    rCtx.moveTo(bx - w, gSize);
    rCtx.quadraticCurveTo(midX - w * 0.35, midY, tipX, tipY);
    rCtx.quadraticCurveTo(midX + w * 0.35, midY, bx + w, gSize);
    rCtx.closePath();
    rCtx.fill();
  }
  for (let p = 0; p < 10; p++) {
    const bx = 110 + rand() * 292;
    const tipX = bx + (rand() - 0.5) * 90;
    const tipY = 26 + rand() * 90;
    rCtx.strokeStyle = '#53662c';
    rCtx.lineWidth = 3.0;
    rCtx.beginPath();
    rCtx.moveTo(bx, gSize);
    rCtx.quadraticCurveTo((bx + tipX) * 0.5, gSize * 0.55, tipX, tipY + 45);
    rCtx.stroke();

    for (let f = 0; f < 18; f++) {
      const ft = f / 17;
      const px = tipX + (rand() - 0.5) * 14;
      const py = tipY + ft * 64;
      rCtx.strokeStyle = rand() > 0.4 ? 'rgba(236, 229, 210, 0.85)' : 'rgba(204, 194, 168, 0.78)';
      rCtx.lineWidth = 2.1;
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
    coniferBarkMap,
    barkNormal,
    broadleafCardMap,
    teaLeafCardMap,
    pineNeedleCardMap,
    mountainFirCardMap,
    spruceNeedleCardMap,
    rhododendronCardMap,
    understoryLeafCardMap,
    fernFrondMap,
    palmFrondMap,
    bambooLeafMap,
    grassTuftMap,
    reedTuftMap,
    rockDetailMap,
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
    const g = Math.floor(142 + wave * 88);
    ctx.fillStyle = `rgb(${g},${g},${g})`;
    ctx.fillRect(x, 0, 1, size);
  }
  const rand = createSeededRandom(5512);
  // Subtle weathered oxidation & moss streaks along roof troughs
  for (let i = 0; i < 950; i++) {
    const isMoss = rand() > 0.84;
    ctx.fillStyle = isMoss
      ? `rgba(68,84,48,${0.06 + rand() * 0.1})`
      : `rgba(128,74,45,${0.08 + rand() * 0.16})`;
    ctx.fillRect(rand() * size, rand() * size, 3 + rand() * 14, 4 + rand() * 12);
  }
  // Horizontal sheet overlap seams with subtle rivet dots
  for (const sy of [170, 340]) {
    ctx.fillStyle = 'rgba(20,20,20,0.26)';
    ctx.fillRect(0, sy, size, 4);
    ctx.fillStyle = 'rgba(240,240,240,0.16)';
    ctx.fillRect(0, sy - 2, size, 2);
    ctx.fillStyle = 'rgba(220,224,230,0.34)';
    for (let rx = 10; rx < size; rx += 32) {
      ctx.fillRect(rx, sy - 6, 3, 3);
    }
  }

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
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

  ctx.fillStyle = '#e5e1d8';
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal floor-band plaster reveals
  ctx.fillStyle = 'rgba(120,112,98,0.10)';
  ctx.fillRect(0, 266, size, 12);
  ctx.fillStyle = 'rgba(255,252,245,0.22)';
  ctx.fillRect(0, 263, size, 3);

  // Weathered plaster & subtle monsoon water streaks
  const fImgData = ctx.getImageData(0, 0, size, size);
  const fPixels = fImgData.data;
  for (let i = 0; i < 8200; i++) {
    const shade = (182 + rand() * 60) | 0;
    stampSpeck(fPixels, size, rand() * size, rand() * size, 2.5, 2.5, shade, shade - 3, shade - 8, 0.28);
  }
  ctx.putImageData(fImgData, 0, 0);
  for (let s = 0; s < 42; s++) {
    const sx = rand() * size;
    const sy = rand() * size;
    ctx.fillStyle = 'rgba(86,80,68,0.13)';
    ctx.fillRect(sx, sy, 3 + rand() * 9, 24 + rand() * 72);
  }

  // Subtle ground-level dampness & splash darkening
  const baseGrad = ctx.createLinearGradient(0, size * 0.82, 0, size);
  baseGrad.addColorStop(0, 'rgba(62,58,50,0)');
  baseGrad.addColorStop(1, 'rgba(62,58,50,0.24)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, size * 0.82, size, size * 0.18);

  // Ground-floor corrugated steel shop shutters
  for (const sx of [44, 286]) {
    ctx.fillStyle = '#334155';
    ctx.fillRect(sx, 304, 180, 188);
    ctx.fillStyle = '#64748b';
    for (let y = 314; y < 486; y += 11) {
      ctx.fillRect(sx + 4, y, 172, 4.5);
    }
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(sx - 6, 294, 192, 13);
    // Bottom lock bar & center handle plate
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(sx + 4, 480, 172, 9);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(sx + 80, 474, 20, 12);
  }

  // Upper residential windows with deep frames, chhajja shadow & metal grilles
  for (const wx of [62, 212, 362]) {
    // Under-lintel shadow
    ctx.fillStyle = 'rgba(30,28,24,0.22)';
    ctx.fillRect(wx - 10, 64, 106, 12);
    ctx.fillStyle = '#683114';
    ctx.fillRect(wx - 6, 66, 98, 120);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(wx, 72, 86, 108);
    // Subtle sky reflection gradient inside glass
    const gGrad = ctx.createLinearGradient(wx, 72, wx, 180);
    gGrad.addColorStop(0, 'rgba(148,186,218,0.24)');
    gGrad.addColorStop(1, 'rgba(15,23,42,0.05)');
    ctx.fillStyle = gGrad;
    ctx.fillRect(wx + 2, 74, 82, 104);
    // Window mullion & grille bars
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(wx + 41, 72, 4, 108);
    ctx.fillRect(wx, 124, 86, 4);
    ctx.fillStyle = 'rgba(203,213,225,0.45)';
    ctx.fillRect(wx + 20, 74, 2, 104);
    ctx.fillRect(wx + 64, 74, 2, 104);
    // Concrete window lintel & lower sill
    ctx.fillStyle = '#d6d3cd';
    ctx.fillRect(wx - 12, 52, 110, 14);
    ctx.fillStyle = '#c4bfb6';
    ctx.fillRect(wx - 9, 184, 104, 10);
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
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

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

  const cImgData = ctx.getImageData(0, 0, size, size);
  const cPixels = cImgData.data;
  for (let i = 0; i < 22000; i++) {
    const shade = (132 + rand() * 74) | 0;
    stampSpeck(cPixels, size, rand() * size, rand() * size, 2, 2, shade, shade - 2, shade - 5, 0.34);
  }
  ctx.putImageData(cImgData, 0, 0);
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

export function createStoneMasonryTexture(maxAnisotropy = 4): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
} {
  const size = 512;
  const rand = createSeededRandom(7129);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Recessed dark lime-earth mortar bed
  ctx.fillStyle = '#534f48';
  ctx.fillRect(0, 0, size, size);

  const nSize = 256;
  const hData = new Float32Array(nSize * nSize);
  hData.fill(-0.42);

  // Irregular semi-coursed dry/mortared mountain fieldstone blocks
  const rowHeights = [54, 68, 52, 74, 56, 66, 58, 84];
  let yCursor = 0;
  for (let r = 0; r < rowHeights.length; r++) {
    const rowH = rowHeights[r];
    const y0 = yCursor;
    yCursor += rowH;
    const cols = 4 + (r % 3);
    const stagger = (r % 2) * (size / (cols * 2)) + (rand() - 0.5) * 18;
    let xCursor = -stagger;
    while (xCursor < size) {
      const w = size / cols + (rand() - 0.5) * 34;
      const pad = 5 + rand() * 4;
      const bx = xCursor + pad * 0.5;
      const by = y0 + pad * 0.5 + (rand() - 0.5) * 3;
      const bw = Math.max(24, w - pad);
      const bh = Math.max(26, rowH - pad);

      // Natural Himalayan gneiss / slate / sandstone / granite fieldstone variation
      const toneRoll = rand();
      const baseV = 98 + Math.floor(rand() * 52);
      const rCol = toneRoll > 0.66 ? baseV + 16 : toneRoll < 0.28 ? baseV - 9 : baseV + 2;
      const gCol = toneRoll > 0.66 ? baseV + 8 : toneRoll < 0.28 ? baseV - 3 : baseV;
      const bCol = toneRoll < 0.28 ? baseV + 9 : baseV - 7;

      // Irregular chamfered polygon stone face instead of crisp rectangles
      const cTL = 3 + rand() * 5;
      const cTR = 3 + rand() * 5;
      const cBR = 3 + rand() * 5;
      const cBL = 3 + rand() * 5;
      ctx.fillStyle = `rgb(${rCol},${gCol},${bCol})`;
      ctx.beginPath();
      ctx.moveTo(bx + cTL, by);
      ctx.lineTo(bx + bw - cTR, by);
      ctx.lineTo(bx + bw, by + cTR);
      ctx.lineTo(bx + bw, by + bh - cBR);
      ctx.lineTo(bx + bw - cBR, by + bh);
      ctx.lineTo(bx + cBL, by + bh);
      ctx.lineTo(bx, by + bh - cBL);
      ctx.lineTo(bx, by + cTL);
      ctx.closePath();
      ctx.fill();

      // Subtle split-stone top highlight & bottom under-shadow
      ctx.fillStyle = 'rgba(242,238,228,0.18)';
      ctx.fillRect(bx + cTL, by + 1, Math.max(4, bw - cTL - cTR), 4);
      ctx.fillStyle = 'rgba(22,20,18,0.28)';
      ctx.fillRect(bx + cBL, by + bh - 5, Math.max(4, bw - cBL - cBR), 5);

      // Stone mineral grain & hillside moss / lichen flecks
      for (let s = 0; s < 56; s++) {
        const sx = bx + 2 + rand() * Math.max(4, bw - 4);
        const sy = by + 2 + rand() * Math.max(4, bh - 4);
        const dv = Math.floor((rand() - 0.5) * 48);
        ctx.fillStyle = `rgba(${Math.max(22, rCol + dv)},${Math.max(22, gCol + dv)},${Math.max(22, bCol + dv)},0.34)`;
        ctx.fillRect(sx, sy, 2 + rand() * 4.5, 2 + rand() * 3.5);
      }
      if (rand() > 0.52) {
        ctx.fillStyle = 'rgba(64,88,42,0.24)';
        ctx.fillRect(bx + rand() * bw * 0.45, by + bh - 10, bw * (0.28 + rand() * 0.44), 8);
      }

      // Write raised chamfered stone relief into heightfield (256-scale)
      const nx0 = Math.floor(((bx + 2) / size) * nSize);
      const nx1 = Math.ceil(((bx + bw - 2) / size) * nSize);
      const ny0 = Math.floor(((by + 2) / size) * nSize);
      const ny1 = Math.ceil(((by + bh - 2) / size) * nSize);
      const blockTilt = (rand() - 0.5) * 0.2;
      for (let ny = ny0; ny < ny1; ny++) {
        const wy = ((ny % nSize) + nSize) % nSize;
        for (let nx = nx0; nx < nx1; nx++) {
          const wx = ((nx % nSize) + nSize) % nSize;
          hData[wy * nSize + wx] = 0.34 + blockTilt + (rand() - 0.5) * 0.22;
        }
      }

      xCursor += w;
    }
  }

  // Vertical monsoon weathering & soil splash streaks near base
  for (let s = 0; s < 28; s++) {
    ctx.fillStyle = 'rgba(34,36,30,0.16)';
    ctx.fillRect(rand() * size, rand() * size, 5 + rand() * 14, 34 + rand() * 110);
  }
  const dampGrad = ctx.createLinearGradient(0, size * 0.68, 0, size);
  dampGrad.addColorStop(0, 'rgba(38,44,28,0)');
  dampGrad.addColorStop(1, 'rgba(38,44,28,0.26)');
  ctx.fillStyle = dampGrad;
  ctx.fillRect(0, size * 0.68, size, size * 0.32);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const normalMap = buildNormalFromHeight(hData, nSize, 1.75, true);
  normalMap.anisotropy = maxAnisotropy;
  return { map, normalMap };
}

export function createVergeNormalTexture(maxAnisotropy = 4): THREE.DataTexture {
  const size = 256;
  const rand = createSeededRandom(5197);
  const hData = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const clod = Math.sin(u * Math.PI * 14) * Math.cos(v * Math.PI * 14) * 0.20;
      const pebble = (rand() - 0.5) * 0.72;
      hData[y * size + x] = clod + pebble;
    }
  }
  // Embed small crushed aggregate pebbles into the gravel normal map
  for (let p = 0; p < 340; p++) {
    const px = Math.floor(rand() * size);
    const py = Math.floor(rand() * size);
    const pr = 1 + Math.floor(rand() * 2);
    const hVal = 0.45 + rand() * 0.45;
    for (let dy = -pr; dy <= pr; dy++) {
      for (let dx = -pr; dx <= pr; dx++) {
        if (dx * dx + dy * dy <= pr * pr) {
          const sx = Math.max(0, Math.min(size - 1, px + dx));
          const sy = ((py + dy) % size + size) % size;
          hData[sy * size + sx] += hVal * 0.65;
        }
      }
    }
  }
  const tex = buildNormalFromHeight(hData, size, 1.42, false);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createIkraWallTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 256;
  const rand = createSeededRandom(8842);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

  // Whitewashed lime plaster panels framed by dark Assamese timber posts
  ctx.fillStyle = '#e7e1d4';
  ctx.fillRect(0, 0, size, size);

  const ikImgData = ctx.getImageData(0, 0, size, size);
  const ikPixels = ikImgData.data;
  for (let i = 0; i < 5200; i++) {
    const v = (194 + rand() * 46) | 0;
    stampSpeck(ikPixels, size, rand() * size, rand() * size, 2, 2, v, v - 5, v - 14, 0.3);
  }
  ctx.putImageData(ikImgData, 0, 0);
  // Subtle plaster troweling & monsoon dampness near plinth
  for (let s = 0; s < 16; s++) {
    ctx.fillStyle = 'rgba(110,98,78,0.11)';
    ctx.fillRect(rand() * size, rand() * size, 3 + rand() * 6, 14 + rand() * 34);
  }
  const ikDamp = ctx.createLinearGradient(0, size * 0.78, 0, size);
  ikDamp.addColorStop(0, 'rgba(66,58,44,0)');
  ikDamp.addColorStop(1, 'rgba(66,58,44,0.22)');
  ctx.fillStyle = ikDamp;
  ctx.fillRect(0, size * 0.78, size, size * 0.22);

  // Subtle bamboo-lath weave imprint beneath plaster
  ctx.strokeStyle = 'rgba(130,118,98,0.15)';
  ctx.lineWidth = 1.5;
  for (let y = 8; y < size; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }
  // Traditional Assam timber framing battens with subtle bevel highlight
  ctx.fillStyle = '#4b311e';
  ctx.fillRect(0, 0, size, 12);
  ctx.fillRect(0, size - 14, size, 14);
  ctx.fillRect(0, 122, size, 10);
  ctx.fillRect(0, 0, 10, size);
  ctx.fillRect(123, 0, 10, size);
  ctx.fillRect(size - 10, 0, 10, size);
  ctx.fillStyle = 'rgba(205,170,130,0.16)';
  ctx.fillRect(0, 122, size, 2);
  ctx.fillRect(123, 0, 2, size);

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

export function createSignTexture(kind: IndianSignKind, maxAnisotropy = 4): THREE.CanvasTexture {
  const applySignFinish = (canvas: HTMLCanvasElement, seed: number) => {
    const ctx = canvas.getContext('2d')!;
    const rand = createSeededRandom(seed);
    // Subtle sun-fade & dust specks so signs feel naturally weathered
    for (let i = 0; i < 42; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(62,52,40,0.08)';
      ctx.fillRect(rand() * canvas.width, rand() * canvas.height, 2 + rand() * 4, 2 + rand() * 4);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAnisotropy;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return tex;
  };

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

    return applySignFinish(canvas, kind === 'gantry-nh' ? 911 : 912);
  }

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const drawRedTriangleFrame = () => {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 24;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(size / 2, 16);
    ctx.lineTo(size - 16, size - 16);
    ctx.lineTo(16, size - 16);
    ctx.closePath();
    ctx.stroke();
  };

  if (kind.startsWith('speed-')) {
    const limit = kind.replace('speed-', '');
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.43, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = limit.length >= 3 ? '800 76px sans-serif' : '800 94px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(limit, size / 2, size / 2 - 6);
    ctx.font = '700 22px sans-serif';
    ctx.fillText('KM/H', size / 2, size * 0.76);
  } else if (kind === 'no-overtake') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.43, 0, Math.PI * 2);
    ctx.stroke();
    // Red overtaking car silhouette (left) & dark car (right)
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(66, 98, 52, 54);
    ctx.fillRect(74, 82, 36, 18);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(138, 98, 52, 54);
    ctx.fillRect(146, 82, 36, 18);
    // Diagonal prohibition slash
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(58, 58);
    ctx.lineTo(198, 198);
    ctx.stroke();
  } else if (kind === 'breaker-warn') {
    drawRedTriangleFrame();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(size / 2, size - 48, 42, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(68, size - 50, 120, 10);
  } else if (kind === 'narrow-bridge') {
    drawRedTriangleFrame();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(96, size - 44);
    ctx.lineTo(96, size - 88);
    ctx.lineTo(110, size - 110);
    ctx.lineTo(110, size - 142);
    ctx.moveTo(160, size - 44);
    ctx.lineTo(160, size - 88);
    ctx.lineTo(146, size - 110);
    ctx.lineTo(146, size - 142);
    ctx.stroke();
  } else if (kind === 'steep-climb' || kind === 'steep-descent') {
    drawRedTriangleFrame();
    const isClimb = kind === 'steep-climb';
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    if (isClimb) {
      ctx.moveTo(64, size - 46);
      ctx.lineTo(192, size - 46);
      ctx.lineTo(192, size - 118);
    } else {
      ctx.moveTo(64, size - 46);
      ctx.lineTo(192, size - 46);
      ctx.lineTo(64, size - 118);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = '800 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('12%', isClimb ? 148 : 108, size - 124);
  } else if (kind === 'hairpin-left' || kind === 'hairpin-right') {
    drawRedTriangleFrame();
    const flip = kind === 'hairpin-left' ? -1 : 1;
    ctx.save();
    ctx.translate(size / 2, size * 0.62);
    ctx.scale(flip, 1);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-26, 46);
    ctx.lineTo(-26, -24);
    ctx.arc(0, -24, 26, Math.PI, 0, false);
    ctx.lineTo(26, 22);
    ctx.stroke();
    // Arrowhead
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(26, 42);
    ctx.lineTo(10, 14);
    ctx.lineTo(42, 14);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  } else if (kind === 'pedestrian-warn') {
    drawRedTriangleFrame();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(size / 2, 92, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(size / 2, 106);
    ctx.lineTo(size / 2, 148);
    ctx.lineTo(size / 2 - 22, 188);
    ctx.moveTo(size / 2, 148);
    ctx.lineTo(size / 2 + 22, 188);
    ctx.moveTo(size / 2 - 22, 128);
    ctx.lineTo(size / 2 + 22, 120);
    ctx.stroke();
    ctx.fillRect(68, size - 48, 22, 8);
    ctx.fillRect(104, size - 48, 22, 8);
    ctx.fillRect(140, size - 48, 22, 8);
    ctx.fillRect(174, size - 48, 18, 8);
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
  } else if (kind === 'village-ahead') {
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, size - 20, size - 20);
    ctx.fillStyle = '#fde047';
    ctx.textAlign = 'center';
    ctx.font = '800 28px sans-serif';
    ctx.fillText('DIKHOWMUKH', size / 2, 78);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 32px sans-serif';
    ctx.fillText('VILLAGE', size / 2, 124);
    ctx.fillStyle = '#bfdbfe';
    ctx.font = '700 21px sans-serif';
    ctx.fillText('SCHOOL & BAZAAR', size / 2, 174);
    ctx.fillText('DRIVE SLOW', size / 2, 208);
  } else if (kind === 'route-nh37' || kind === 'route-sh21') {
    const isNH = kind === 'route-nh37';
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = isNH ? '#facc15' : '#15803d';
    ctx.fillRect(14, 14, size - 28, 92);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, size - 28, size - 28);
    ctx.fillStyle = isNH ? '#0f172a' : '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '800 42px sans-serif';
    ctx.fillText(isNH ? 'NH' : 'SH', size / 2, 74);
    ctx.fillStyle = '#0f172a';
    ctx.font = '900 76px sans-serif';
    ctx.fillText(isNH ? '37' : '21', size / 2, 184);
    ctx.font = '700 18px sans-serif';
    ctx.fillText(isNH ? 'ASSAM CORRIDOR' : 'STATE HIGHWAY', size / 2, 224);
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

  return applySignFinish(canvas, kind.length * 131 + kind.charCodeAt(0));
}

export function createMilestoneAtlasTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 1024;
  const cols = 8;
  const rows = 8;
  const cw = size / cols;
  const ch = size / rows;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#eef2f6';
  ctx.fillRect(0, 0, size, size);

  const rand = createSeededRandom(3181);
  for (let i = 0; i < 64; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x0 = col * cw;
    const y0 = row * ch;
    const km = i + 1;

    ctx.strokeStyle = 'rgba(100,116,139,0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x0 + 4, y0 + 4, cw - 8, ch - 8);

    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 54px sans-serif';
    ctx.fillText(String(km), x0 + cw * 0.5, y0 + ch * 0.44);

    ctx.fillStyle = '#334155';
    ctx.font = '700 22px sans-serif';
    ctx.fillText('KM', x0 + cw * 0.5, y0 + ch * 0.78);

    for (let s = 0; s < 10; s++) {
      ctx.fillStyle = 'rgba(71,85,105,0.14)';
      ctx.fillRect(x0 + rand() * cw, y0 + rand() * ch, 3, 3);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

export function createBusRouteBoardTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 512, 54);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 240);

  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.font = '800 28px sans-serif';
  ctx.fillText('ASTC RURAL BUS STOP · SH-21 / NH-37', 256, 36);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.font = '700 24px sans-serif';
  ctx.fillText('JORHAT TOWN  ↔  KOPILI BRIDGE  ↔  NH-37', 28, 102);
  ctx.fillStyle = '#fde047';
  ctx.font = '600 21px sans-serif';
  ctx.fillText('UPPER ASSAM TEA ESTATE  ·  SELA PASS', 28, 146);
  ctx.fillStyle = '#dbeafe';
  ctx.font = '600 19px sans-serif';
  ctx.fillText('FIRST BUS 05:30   ·   LAST BUS 20:30', 28, 198);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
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

export function createWoodPlankTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 256;
  const rand = createSeededRandom(4421);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#8b5e3c';
  ctx.fillRect(0, 0, size, size);

  const plankCount = 8;
  const plankH = size / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const y0 = p * plankH;
    const toneShift = Math.floor((rand() - 0.5) * 28);
    const r = Math.min(220, Math.max(82, 146 + toneShift));
    const g = Math.min(180, Math.max(58, 104 + Math.floor(toneShift * 0.78)));
    const b = Math.min(140, Math.max(38, 68 + Math.floor(toneShift * 0.55)));
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y0, size, plankH - 2);

    // Horizontal wood grain streaks
    for (let s = 0; s < 16; s++) {
      const gy = y0 + 2 + rand() * (plankH - 5);
      ctx.fillStyle = `rgba(42,24,14,${0.09 + rand() * 0.14})`;
      ctx.fillRect(0, gy, size, 1 + rand() * 1.5);
    }

    // Subtle knot & plank seam bevel
    if (rand() > 0.4) {
      const kx = 24 + rand() * (size - 48);
      const ky = y0 + plankH * (0.3 + rand() * 0.4);
      ctx.fillStyle = 'rgba(48,26,14,0.36)';
      ctx.beginPath();
      ctx.ellipse(kx, ky, 6 + rand() * 5, 3 + rand() * 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(28,16,8,0.48)';
    ctx.fillRect(0, y0 + plankH - 2, size, 2);
    ctx.fillStyle = 'rgba(235,210,180,0.14)';
    ctx.fillRect(0, y0, size, 1.5);
  }

  // Lower dampness & soil-splash gradient for weathered mountain cabins
  const damp = ctx.createLinearGradient(0, size * 0.68, 0, size);
  damp.addColorStop(0, 'rgba(30,28,22,0)');
  damp.addColorStop(1, 'rgba(30,28,22,0.26)');
  ctx.fillStyle = damp;
  ctx.fillRect(0, size * 0.68, size, size * 0.32);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1.5);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createFenceWoodTexture(maxAnisotropy = 4): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
} {
  const size = 256;
  const rand = createSeededRandom(5591);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const hData = new Float32Array(size * size);

  ctx.fillStyle = '#92795f';
  ctx.fillRect(0, 0, size, size);

  // Rough-sawn weathered timber grain, splits, knots & subtle lichen
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const grain =
        Math.sin((x / size) * Math.PI * 22 + Math.sin((y / size) * Math.PI * 3) * 1.4) * 0.25 +
        Math.sin((x / size) * Math.PI * 48) * 0.12 +
        (rand() - 0.5) * 0.22;
      hData[y * size + x] = grain;
    }
  }
  for (let s = 0; s < 110; s++) {
    const sx = rand() * size;
    const sw = 1.5 + rand() * 4.5;
    const tone = rand();
    ctx.fillStyle =
      tone < 0.35
        ? `rgba(54,42,30,${0.18 + rand() * 0.2})`
        : tone < 0.72
          ? `rgba(128,108,86,${0.16 + rand() * 0.16})`
          : `rgba(164,154,138,${0.12 + rand() * 0.12})`; // weathered silvering
    ctx.fillRect(sx, 0, sw, size);
  }
  // Vertical seasoning checks/splits & knots
  for (let c = 0; c < 12; c++) {
    const cx = rand() * size;
    const cy = rand() * size;
    ctx.fillStyle = 'rgba(34,24,16,0.45)';
    ctx.fillRect(cx, cy, 1.5, 28 + rand() * 68);
  }
  for (let k = 0; k < 5; k++) {
    ctx.fillStyle = 'rgba(46,32,20,0.4)';
    ctx.beginPath();
    ctx.ellipse(24 + rand() * (size - 48), 24 + rand() * (size - 48), 4 + rand() * 4, 8 + rand() * 7, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Subtle mossy base tint
  if (rand() > 0.2) {
    const moss = ctx.createLinearGradient(0, size * 0.75, 0, size);
    moss.addColorStop(0, 'rgba(64,82,42,0)');
    moss.addColorStop(1, 'rgba(64,82,42,0.28)');
    ctx.fillStyle = moss;
    ctx.fillRect(0, size * 0.75, size, size * 0.25);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const normalMap = buildNormalFromHeight(hData, size, 1.45, true);
  normalMap.anisotropy = maxAnisotropy;
  return { map, normalMap };
}

export function createSlateRoofTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 256;
  const rand = createSeededRandom(6299);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#474f57';
  ctx.fillRect(0, 0, size, size);

  const rows = 10;
  const rowH = size / rows;
  const cols = 8;
  const colW = size / cols;
  for (let r = 0; r < rows; r++) {
    const stagger = (r % 2) * (colW * 0.5);
    const y0 = r * rowH;
    for (let c = -1; c <= cols; c++) {
      const x0 = c * colW + stagger;
      const shade = 74 + Math.floor(rand() * 34);
      const warm = rand() > 0.72 ? 12 : 0;
      ctx.fillStyle = `rgb(${shade + warm},${shade + 4},${shade + 9})`;
      ctx.fillRect(x0 + 1, y0 + 1, colW - 2, rowH - 2);

      // Subtle lichen & moss flecks on older mountain shingles
      if (rand() > 0.62) {
        ctx.fillStyle = 'rgba(72,96,52,0.22)';
        ctx.fillRect(x0 + 4 + rand() * 14, y0 + rowH - 7, 6 + rand() * 10, 5);
      }
    }
    ctx.fillStyle = 'rgba(15,18,22,0.42)';
    ctx.fillRect(0, y0 + rowH - 2, size, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.5, 2.5);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createBrickPlasterTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 256;
  const rand = createSeededRandom(7823);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

  ctx.fillStyle = '#ddd4c4';
  ctx.fillRect(0, 0, size, size);

  // Subtle weathered plaster blotches & rain streaks
  const bpImgData = ctx.getImageData(0, 0, size, size);
  const bpPixels = bpImgData.data;
  for (let i = 0; i < 4800; i++) {
    const v = (184 + rand() * 50) | 0;
    stampSpeck(bpPixels, size, rand() * size, rand() * size, 2.5, 2.5, v, v - 6, v - 14, 0.28);
  }
  ctx.putImageData(bpImgData, 0, 0);
  for (let s = 0; s < 30; s++) {
    ctx.fillStyle = 'rgba(84,78,66,0.16)';
    ctx.fillRect(rand() * size, rand() * size, 3 + rand() * 8, 18 + rand() * 58);
  }
  // Fine plaster hairline weathering cracks
  for (let cr = 0; cr < 6; cr++) {
    let cx = rand() * size;
    let cy = rand() * (size * 0.72);
    ctx.strokeStyle = 'rgba(72,66,58,0.24)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let st = 0; st < 5; st++) {
      cx += (rand() - 0.5) * 26;
      cy += 10 + rand() * 18;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  // Exposed lower brick/stone wainscot band near ground moisture
  ctx.fillStyle = '#735a4b';
  ctx.fillRect(0, size * 0.77, size, size * 0.23);
  ctx.fillStyle = '#a89f92';
  ctx.fillRect(0, size * 0.76, size, 4);
  const bRows = 4;
  const bH = (size * 0.22) / bRows;
  for (let r = 0; r < bRows; r++) {
    const by = size * 0.78 + r * bH;
    const stag = (r % 2) * 16;
    for (let x = -16; x < size; x += 32) {
      const d = Math.floor((rand() - 0.5) * 28);
      ctx.fillStyle = `rgb(${134 + d},${92 + Math.floor(d * 0.7)},${76 + Math.floor(d * 0.6)})`;
      ctx.fillRect(x + stag + 1, by + 1, 30, bH - 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createAwningStripeTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 256;
  const rand = createSeededRandom(9413);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const stripeW = 32;
  for (let x = 0; x < size; x += stripeW) {
    const isLight = (x / stripeW) % 2 === 0;
    ctx.fillStyle = isLight ? '#f4efe2' : '#d6d3cb';
    ctx.fillRect(x, 0, stripeW, size);
  }
  // Subtle canvas weave & monsoon weathering gradient toward lower edge
  ctx.fillStyle = 'rgba(28,25,23,0.08)';
  for (let y = 0; y < size; y += 6) {
    ctx.fillRect(0, y, size, 2);
  }
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = `rgba(74,62,48,${0.05 + rand() * 0.08})`;
    ctx.fillRect(rand() * size, rand() * size, 3 + rand() * 8, 3 + rand() * 10);
  }
  const edgeWear = ctx.createLinearGradient(0, size * 0.72, 0, size);
  edgeWear.addColorStop(0, 'rgba(32,28,24,0)');
  edgeWear.addColorStop(1, 'rgba(32,28,24,0.22)');
  ctx.fillStyle = edgeWear;
  ctx.fillRect(0, size * 0.72, size, size * 0.28);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(2, 1);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createInfoBoardTexture(variant: number): THREE.CanvasTexture {
  const boards = [
    {
      title: 'KOPILI RIVER VALLEY',
      line1: 'RURAL BRIDGE & FISHING GHATS',
      line2: 'DRIVE SLOW  ·  PROTECT RIVERBANK',
      bg: '#1c3d2e',
      accent: '#eab308',
    },
    {
      title: 'UPPER ASSAM TEA CIRCUIT',
      line1: 'HERITAGE GARDENS · FACTORY 1.2 KM',
      line2: 'VILLAGE ACCESS  ·  TEA BUYERS WELCOME',
      bg: '#14532d',
      accent: '#facc15',
    },
    {
      title: 'EASTERN RIDGE OVERLOOK',
      line1: 'ELEVATION 1,480 M  ·  SCENIC TRAILHEAD',
      line2: 'ALPINE CONIFER FOREST & MEADOWS',
      bg: '#1e3a5f',
      accent: '#fbbf24',
    },
    {
      title: 'HIGHLAND PINE TRAIL',
      line1: 'UNPAVED FOREST TRACK · STEEP GRADES',
      line2: '4WD RECOMMENDED  ·  KEEP TO TRACK',
      bg: '#422006',
      accent: '#f59e0b',
    },
    {
      title: 'VALLEY REST & PICNIC AREA',
      line1: 'SHADED BENCHES · WATER STAND · PARKING',
      line2: 'USE BINS  ·  NO FIRES IN FOREST',
      bg: '#273526',
      accent: '#fde047',
    },
  ];
  const spec = boards[Math.abs(variant) % boards.length];
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = spec.bg;
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = spec.accent;
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, 488, 232);

  // Subtle decorative map contour motif on left side
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(28, 206);
  ctx.quadraticCurveTo(75, 148, 124, 178);
  ctx.quadraticCurveTo(165, 198, 212, 152);
  ctx.stroke();

  ctx.fillStyle = spec.accent;
  ctx.textAlign = 'center';
  ctx.font = '800 32px sans-serif';
  ctx.fillText(spec.title, 256, 74);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 22px sans-serif';
  ctx.fillText(spec.line1, 256, 134);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 18px sans-serif';
  ctx.fillText(spec.line2, 256, 186);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Reference-counted shared texture pools to avoid duplicate procedural canvas/data generation across scene modules
let sharedContactShadow: { tex: THREE.CanvasTexture; refs: number } | null = null;
export function acquireContactShadowTexture(): {
  texture: THREE.CanvasTexture;
  release: () => void;
} {
  if (!sharedContactShadow) {
    sharedContactShadow = { tex: createContactShadowTexture(), refs: 0 };
  }
  const entry = sharedContactShadow;
  entry.refs += 1;
  let released = false;
  return {
    texture: entry.tex,
    release: () => {
      if (released) return;
      released = true;
      entry.refs -= 1;
      if (entry.refs <= 0) {
        entry.tex.dispose();
        if (sharedContactShadow === entry) sharedContactShadow = null;
      }
    },
  };
}

let sharedTireTex: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture; refs: number } | null = null;
export function acquireTireTexture(): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  release: () => void;
} {
  if (!sharedTireTex) {
    const built = createTireTexture();
    sharedTireTex = { map: built.map, bump: built.bump, refs: 0 };
  }
  const entry = sharedTireTex;
  entry.refs += 1;
  let released = false;
  return {
    map: entry.map,
    bump: entry.bump,
    release: () => {
      if (released) return;
      released = true;
      entry.refs -= 1;
      if (entry.refs <= 0) {
        entry.map.dispose();
        entry.bump.dispose();
        if (sharedTireTex === entry) sharedTireTex = null;
      }
    },
  };
}

let sharedConcreteTex: { tex: THREE.CanvasTexture; refs: number } | null = null;
export function acquireConcreteTexture(maxAnisotropy = 4): {
  texture: THREE.CanvasTexture;
  release: () => void;
} {
  if (!sharedConcreteTex) {
    sharedConcreteTex = { tex: createConcreteTexture(maxAnisotropy), refs: 0 };
  } else if (maxAnisotropy > sharedConcreteTex.tex.anisotropy) {
    sharedConcreteTex.tex.anisotropy = maxAnisotropy;
    sharedConcreteTex.tex.needsUpdate = true;
  }
  const entry = sharedConcreteTex;
  entry.refs += 1;
  let released = false;
  return {
    texture: entry.tex,
    release: () => {
      if (released) return;
      released = true;
      entry.refs -= 1;
      if (entry.refs <= 0) {
        entry.tex.dispose();
        if (sharedConcreteTex === entry) sharedConcreteTex = null;
      }
    },
  };
}

let sharedConcreteNormal: { tex: THREE.DataTexture; refs: number } | null = null;
export function acquireConcreteNormalTexture(maxAnisotropy = 4): {
  texture: THREE.DataTexture;
  release: () => void;
} {
  if (!sharedConcreteNormal) {
    sharedConcreteNormal = { tex: createConcreteNormalTexture(maxAnisotropy), refs: 0 };
  } else if (maxAnisotropy > sharedConcreteNormal.tex.anisotropy) {
    sharedConcreteNormal.tex.anisotropy = maxAnisotropy;
    sharedConcreteNormal.tex.needsUpdate = true;
  }
  const entry = sharedConcreteNormal;
  entry.refs += 1;
  let released = false;
  return {
    texture: entry.tex,
    release: () => {
      if (released) return;
      released = true;
      entry.refs -= 1;
      if (entry.refs <= 0) {
        entry.tex.dispose();
        if (sharedConcreteNormal === entry) sharedConcreteNormal = null;
      }
    },
  };
}

let sharedStoneMasonry: {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  refs: number;
} | null = null;
export function acquireStoneMasonryTexture(maxAnisotropy = 4): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  release: () => void;
} {
  if (!sharedStoneMasonry) {
    const built = createStoneMasonryTexture(maxAnisotropy);
    sharedStoneMasonry = { map: built.map, normalMap: built.normalMap, refs: 0 };
  } else if (maxAnisotropy > sharedStoneMasonry.map.anisotropy) {
    sharedStoneMasonry.map.anisotropy = maxAnisotropy;
    sharedStoneMasonry.map.needsUpdate = true;
    sharedStoneMasonry.normalMap.anisotropy = maxAnisotropy;
    sharedStoneMasonry.normalMap.needsUpdate = true;
  }
  const entry = sharedStoneMasonry;
  entry.refs += 1;
  let released = false;
  return {
    map: entry.map,
    normalMap: entry.normalMap,
    release: () => {
      if (released) return;
      released = true;
      entry.refs -= 1;
      if (entry.refs <= 0) {
        entry.map.dispose();
        entry.normalMap.dispose();
        if (sharedStoneMasonry === entry) sharedStoneMasonry = null;
      }
    },
  };
}

