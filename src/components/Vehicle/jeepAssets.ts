import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const JEEP_WHEEL_MOUNTS: readonly [number, number, number][] = [
  [-0.76, 0.36, -1.19], // FL
  [0.76, 0.36, -1.19], // FR
  [-0.76, 0.36, 1.19], // RL
  [0.76, 0.36, 1.19], // RR
];

export const JEEP_TIRE_RADIUS = 0.39;
export const JEEP_TIRE_WIDTH = 0.255;
export const JEEP_EQ_SUSP_OFFSET = -0.135;

/**
 * Generates deterministic planar/triplanar-like meter-scaled UVs on any BufferGeometry
 * that lacks UVs or needs consistent world-unit texel density for procedural bump/roughness maps.
 */
export function applyBoxPlanarUVs(
  geo: THREE.BufferGeometry,
  scale = 1.4,
): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  const pos = g.getAttribute('position');
  const norm = g.getAttribute('normal');
  const uvs = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));

    let u = 0;
    let v = 0;
    if (ny >= nx && ny >= nz) {
      u = x * scale;
      v = z * scale;
    } else if (nx >= ny && nx >= nz) {
      u = z * scale;
      v = y * scale;
    } else {
      u = x * scale;
      v = y * scale;
    }
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }

  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return g;
}

/**
 * Merges solid mechanical geometries without UVs (for solid powder-coated / chrome hardware).
 */
export function mergeSolidParts(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared: THREE.BufferGeometry[] = [];
  for (let i = 0; i < geometries.length; i++) {
    const src = geometries[i];
    const g = src.index ? src.toNonIndexed() : src.clone();
    g.clearGroups();
    g.computeVertexNormals();
    if (g.getAttribute('uv')) g.deleteAttribute('uv');
    if (g.getAttribute('tangent')) g.deleteAttribute('tangent');
    prepared.push(g);
    src.dispose();
  }
  const merged = mergeGeometries(prepared, false);
  for (let i = 0; i < prepared.length; i++) prepared[i].dispose();
  if (!merged) {
    throw new Error('Failed to merge Jeep solid sub-geometries');
  }
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Merges textured geometries while ensuring unified UVs for PBR bump/roughness maps.
 */
export function mergeTexturedParts(
  geometries: THREE.BufferGeometry[],
  uvScale = 1.5,
): THREE.BufferGeometry {
  const prepared: THREE.BufferGeometry[] = [];
  for (let i = 0; i < geometries.length; i++) {
    const src = geometries[i];
    const g = src.index ? src.toNonIndexed() : src.clone();
    g.clearGroups();
    if (!g.getAttribute('uv')) {
      applyBoxPlanarUVs(g, uvScale);
    } else {
      g.computeVertexNormals();
    }
    if (g.getAttribute('tangent')) g.deleteAttribute('tangent');
    prepared.push(g);
    src.dispose();
  }
  const merged = mergeGeometries(prepared, false);
  for (let i = 0; i < prepared.length; i++) prepared[i].dispose();
  if (!merged) {
    throw new Error('Failed to merge Jeep textured sub-geometries');
  }
  merged.computeBoundingSphere();
  return merged;
}

/* -------------------------------------------------------------------------- */
/*                     PROCEDURAL AUTOMOTIVE TEXTURES                          */
/* -------------------------------------------------------------------------- */

export function createJeepPaintTextures(maxAnisotropy: number): {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#cfcfcf';
  rCtx.fillRect(0, 0, size, size);

  // Subtle automotive orange-peel + metallic micro-flake texture (no toy-plastic mirror sheen)
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const n1 = Math.sin(x * 0.27 + y * 0.19) * Math.cos(x * 0.14 - y * 0.31);
      const n2 = Math.sin(x * 0.08 + y * 0.06);
      const hash = ((x * 73856093) ^ (y * 19349663)) & 255;
      const bVal = Math.round(128 + n1 * 7 + ((hash - 128) * 0.05));
      bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bCtx.fillRect(x, y, 2, 2);

      const rVal = Math.round(202 + n1 * 14 + n2 * 10 + (hash % 15));
      rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rCtx.fillRect(x, y, 2, 2);
    }
  }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 3);
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 2);
  roughnessMap.anisotropy = maxAnisotropy;

  return { bumpMap, roughnessMap };
}

export function createAllTerrainTireTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  // Lathe UV: u = circumference (0..1), v = profile arc from inner bead (0) -> tread center (0.5) -> outer bead (1)
  const w = 1024;
  const h = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext('2d')!;

  // Base vulcanized dark charcoal rubber with subtle road-dust warmth
  cCtx.fillStyle = '#191c21';
  cCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#363636';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#eaeaea';
  rCtx.fillRect(0, 0, w, h);

  // Sidewall concentric curb ribs & molded shoulder scallops
  for (const bandStart of [0, 0.74]) {
    const y0 = bandStart * h;
    const bandH = 0.26 * h;
    cCtx.fillStyle = '#1d2128';
    cCtx.fillRect(0, y0, w, bandH);
    rCtx.fillStyle = '#d6d6d6';
    rCtx.fillRect(0, y0, w, bandH);

    for (let r = 0; r < 6; r++) {
      const ry = y0 + bandH * (0.18 + r * 0.13);
      bCtx.fillStyle = r === 2 ? '#a4a4a4' : '#686868';
      bCtx.fillRect(0, ry, w, 3);
      cCtx.fillStyle = r === 2 ? '#292e37' : '#171a1f';
      cCtx.fillRect(0, ry, w, 2);
    }
  }

  // Molded vintage off-road sidewall lettering on outer & inner sidewall bands
  const stampSidewallText = (yCenter: number, flip: boolean) => {
    for (let rep = 0; rep < 3; rep++) {
      const cx = (rep + 0.5) * (w / 3);
      for (const [ctx, col] of [
        [cCtx, '#373e4a'],
        [bCtx, '#b2b2b2'],
      ] as const) {
        ctx.save();
        ctx.translate(cx, yCenter);
        if (flip) ctx.scale(1, -1);
        ctx.fillStyle = col;
        ctx.font = 'bold 17px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('MM540 · 4X4 ALL-TERRAIN   235/75 R15', 0, 0);
        ctx.restore();
      }
    }
  };
  stampSidewallText(h * 0.135, true);
  stampSidewallText(h * 0.865, false);

  // Sidewall mud-biting shoulder buttresses (32 around circumference)
  for (let i = 0; i < 32; i++) {
    const bx = (i / 32) * w;
    const bw = w / 32;
    bCtx.fillStyle = '#a8a8a8';
    cCtx.fillStyle = '#242931';
    bCtx.fillRect(bx + 3, 108, bw * 0.55, 28);
    cCtx.fillRect(bx + 3, 108, bw * 0.55, 28);
    bCtx.fillRect(bx + bw * 0.25, 376, bw * 0.55, 28);
    cCtx.fillRect(bx + bw * 0.25, 376, bw * 0.55, 28);
  }

  // Tread crown band: V = 0.26..0.74 -> y = 134..378
  const treadTop = 134;
  const treadBot = 378;
  const treadH = treadBot - treadTop;
  cCtx.fillStyle = '#121417';
  cCtx.fillRect(0, treadTop, w, treadH);
  bCtx.fillStyle = '#161616';
  bCtx.fillRect(0, treadTop, w, treadH);
  rCtx.fillStyle = '#f5f5f5';
  rCtx.fillRect(0, treadTop, w, treadH);

  // Subtle dusty groove recesses (realistic Assam road dust settled in tread voids)
  cCtx.fillStyle = 'rgba(72, 62, 50, 0.22)';
  cCtx.fillRect(0, treadTop + 44, w, 12);
  cCtx.fillRect(0, treadBot - 56, w, 12);
  cCtx.fillRect(0, treadTop + 114, w, 16);

  // Staggered off-road mud/AT tread lugs with sipes & slightly scuffed top rubber
  const pitches = 28;
  const pitchW = w / pitches;
  for (let i = 0; i < pitches; i++) {
    const xBase = i * pitchW;
    const stag = (i % 2) * (pitchW * 0.44);

    // Outer shoulder biting lugs
    bCtx.fillStyle = '#f5f5f5';
    cCtx.fillStyle = '#23272f';
    rCtx.fillStyle = '#c8c8c8';
    for (const ctx of [bCtx, cCtx, rCtx]) {
      ctx.fillRect(xBase + 2, treadTop - 4, pitchW * 0.68, 48);
      ctx.fillRect((xBase + pitchW * 0.36) % w, treadBot - 44, pitchW * 0.68, 48);
    }

    // Inner interlocking AT center blocks
    const midTop = treadTop + 56;
    const midBot = treadTop + 132;
    bCtx.fillStyle = '#eaeaea';
    cCtx.fillStyle = '#20242c';
    rCtx.fillStyle = '#cccccc';
    for (const ctx of [bCtx, cCtx, rCtx]) {
      ctx.fillRect((xBase + stag) % w, midTop, pitchW * 0.64, 58);
      ctx.fillRect((xBase + pitchW * 0.5 - stag * 0.4 + w) % w, midBot, pitchW * 0.64, 58);
    }

    // Angled micro-sipes inside blocks
    bCtx.fillStyle = '#444444';
    bCtx.fillRect((xBase + stag + 5) % w, midTop + 26, pitchW * 0.46, 3);
    bCtx.fillRect((xBase + pitchW * 0.5 - stag * 0.4 + 5 + w) % w, midBot + 26, pitchW * 0.46, 3);
  }

  // Rubber grain speckle
  for (let i = 0; i < 4800; i++) {
    const gx = (i * 131) % w;
    const gy = (i * 73) % h;
    cCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.07)';
    cCtx.fillRect(gx, gy, 2, 2);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.ClampToEdgeWrapping;
  bump.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  return { map, bump, roughnessMap };
}

export function createBrakeRotorTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = size;
  b.height = size;
  const bCtx = b.getContext('2d')!;

  const cx = size * 0.5;
  const cy = size * 0.5;
  ctx.fillStyle = '#6c7480';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Turned concentric rotor sweep grooves
  for (let r = 38; r < 124; r += 3) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = r % 6 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(15,20,28,0.12)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    bCtx.beginPath();
    bCtx.arc(cx, cy, r, 0, Math.PI * 2);
    bCtx.strokeStyle = r % 6 === 0 ? '#989898' : '#6e6e6e';
    bCtx.lineWidth = 1.5;
    bCtx.stroke();
  }

  // Cross-drilled ventilation holes & radial slots
  for (let s = 0; s < 8; s++) {
    const a = (s / 8) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.fillStyle = '#2d333c';
    ctx.fillRect(58, -2, 48, 4);
    ctx.restore();

    bCtx.save();
    bCtx.translate(cx, cy);
    bCtx.rotate(a);
    bCtx.fillStyle = '#262626';
    bCtx.fillRect(58, -2, 48, 4);
    bCtx.restore();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(b);
  bumpMap.anisotropy = maxAnisotropy;
  return { map, bumpMap };
}

export function createStitchedLeatherTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  // Rich heritage saddle-tan leatherette base
  cCtx.fillStyle = '#6c4428';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#888888';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#b0b0b0';
  rCtx.fillRect(0, 0, size, size);

  // Subtle leather pebble grain
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const h = ((x * 57 + y * 131) ^ (x * y)) & 31;
      const tone = 112 + h;
      bCtx.fillStyle = `rgb(${tone},${tone},${tone})`;
      bCtx.fillRect(x, y, 2, 2);

      const shade = h - 15;
      cCtx.fillStyle = shade > 0 ? 'rgba(255,220,185,0.04)' : 'rgba(20,10,4,0.055)';
      cCtx.fillRect(x, y, 2, 2);
    }
  }

  // Horizontal stitched vintage Jeep seat ribs + twin thread stitches
  for (const sy of [42, 84, 128, 170, 212]) {
    bCtx.fillStyle = '#3c3c3c';
    bCtx.fillRect(0, sy - 1, size, 3);
    cCtx.fillStyle = '#482a15';
    cCtx.fillRect(0, sy - 1, size, 3);
    rCtx.fillStyle = '#dfdfdf';
    rCtx.fillRect(0, sy - 1, size, 3);

    // Cream contrast stitch dashes along seam
    cCtx.fillStyle = '#dfc9aa';
    for (let sx = 4; sx < size; sx += 12) {
      cCtx.fillRect(sx, sy - 4, 6, 1.5);
      cCtx.fillRect(sx, sy + 4, 6, 1.5);
    }
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2.2, 2.2);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2.2, 2.2);
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2.2, 2.2);
  roughnessMap.anisotropy = maxAnisotropy;

  return { map, bumpMap, roughnessMap };
}

export function createSteeringWheelLeatherTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const w = 256;
  const h = 128;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = w;
  cCanvas.height = h;
  const cCtx = cCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = w;
  bCanvas.height = h;
  const bCtx = bCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = w;
  rCanvas.height = h;
  const rCtx = rCanvas.getContext('2d')!;

  cCtx.fillStyle = '#1c1f25';
  cCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#848484';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#aaaaaa';
  rCtx.fillRect(0, 0, w, h);

  // Perforated leather micro-dimples + grip grain
  for (let y = 0; y < h; y += 4) {
    for (let x = 0; x < w; x += 4) {
      const alt = ((x >> 2) + (y >> 2)) & 1;
      if (alt === 0) {
        cCtx.fillStyle = 'rgba(0,0,0,0.22)';
        cCtx.fillRect(x + 1, y + 1, 2, 2);
        bCtx.fillStyle = '#505050';
        bCtx.fillRect(x + 1, y + 1, 2, 2);
      } else {
        rCtx.fillStyle = '#9a9a9a';
        rCtx.fillRect(x, y, 3, 3);
      }
    }
  }

  // Inner circumferential twin cross-stitching seam along steering wheel rim
  for (const sy of [h * 0.48, h * 0.52]) {
    cCtx.fillStyle = '#d4a373';
    bCtx.fillStyle = '#d4d4d4';
    for (let sx = 2; sx < w; sx += 10) {
      cCtx.fillRect(sx, sy - 1, 5, 2);
      bCtx.fillRect(sx, sy - 1, 5, 2);
    }
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(8, 2);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(8, 2);
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(8, 2);
  roughnessMap.anisotropy = maxAnisotropy;

  return { map, bumpMap, roughnessMap };
}

export function createCabinTrimTextures(maxAnisotropy: number): {
  vinylBump: THREE.CanvasTexture;
  vinylRoughness: THREE.CanvasTexture;
  floorMatMap: THREE.CanvasTexture;
  floorMatBump: THREE.CanvasTexture;
} {
  // 1. Pebbled ABS / Vinyl Dash Pad Grain
  const s = 256;
  const vb = document.createElement('canvas');
  vb.width = s;
  vb.height = s;
  const vbCtx = vb.getContext('2d')!;

  const vr = document.createElement('canvas');
  vr.width = s;
  vr.height = s;
  const vrCtx = vr.getContext('2d')!;

  vbCtx.fillStyle = '#808080';
  vbCtx.fillRect(0, 0, s, s);
  vrCtx.fillStyle = '#c4c4c4';
  vrCtx.fillRect(0, 0, s, s);

  for (let y = 0; y < s; y += 2) {
    for (let x = 0; x < s; x += 2) {
      const h = ((x * 91 + y * 47) ^ (x * 19 + y * 71)) & 63;
      const g = 96 + h;
      vbCtx.fillStyle = `rgb(${g},${g},${g})`;
      vbCtx.fillRect(x, y, 2, 2);
      const rg = 180 + (h >> 1);
      vrCtx.fillStyle = `rgb(${rg},${rg},${rg})`;
      vrCtx.fillRect(x, y, 2, 2);
    }
  }

  const vinylBump = new THREE.CanvasTexture(vb);
  vinylBump.wrapS = THREE.RepeatWrapping;
  vinylBump.wrapT = THREE.RepeatWrapping;
  vinylBump.repeat.set(4, 4);
  vinylBump.anisotropy = maxAnisotropy;

  const vinylRoughness = new THREE.CanvasTexture(vr);
  vinylRoughness.wrapS = THREE.RepeatWrapping;
  vinylRoughness.wrapT = THREE.RepeatWrapping;
  vinylRoughness.repeat.set(4, 4);
  vinylRoughness.anisotropy = maxAnisotropy;

  // 2. Heavy-Duty Ribbed Rubber Floor Mat
  const fm = document.createElement('canvas');
  fm.width = s;
  fm.height = s;
  const fmCtx = fm.getContext('2d')!;

  const fb = document.createElement('canvas');
  fb.width = s;
  fb.height = s;
  const fbCtx = fb.getContext('2d')!;

  fmCtx.fillStyle = '#15181d';
  fmCtx.fillRect(0, 0, s, s);
  fbCtx.fillStyle = '#404040';
  fbCtx.fillRect(0, 0, s, s);

  for (let y = 0; y < s; y += 16) {
    fmCtx.fillStyle = '#20252d';
    fmCtx.fillRect(0, y, s, 6);
    fbCtx.fillStyle = '#dcdcdc';
    fbCtx.fillRect(0, y, s, 6);
    fmCtx.fillStyle = '#101216';
    fmCtx.fillRect(0, y + 6, s, 2);
  }
  for (let y = 10; y < s; y += 16) {
    for (let x = 4; x < s; x += 12) {
      fmCtx.fillStyle = '#1c2026';
      fmCtx.fillRect(x, y, 4, 4);
      fbCtx.fillStyle = '#9c9c9c';
      fbCtx.fillRect(x, y, 4, 4);
    }
  }

  const floorMatMap = new THREE.CanvasTexture(fm);
  floorMatMap.wrapS = THREE.RepeatWrapping;
  floorMatMap.wrapT = THREE.RepeatWrapping;
  floorMatMap.repeat.set(3, 4);
  floorMatMap.colorSpace = THREE.SRGBColorSpace;
  floorMatMap.anisotropy = maxAnisotropy;

  const floorMatBump = new THREE.CanvasTexture(fb);
  floorMatBump.wrapS = THREE.RepeatWrapping;
  floorMatBump.wrapT = THREE.RepeatWrapping;
  floorMatBump.repeat.set(3, 4);
  floorMatBump.anisotropy = maxAnisotropy;

  return { vinylBump, vinylRoughness, floorMatMap, floorMatBump };
}

export function createDashboardClusterTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const em = document.createElement('canvas');
  em.width = w;
  em.height = h;
  const eCtx = em.getContext('2d')!;

  // Matte brushed charcoal instrument fascia backing
  ctx.fillStyle = '#0f1217';
  ctx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  // Subtle horizontal brushed-metal lines on fascia
  for (let y = 0; y < h; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, y, w, 1);
  }

  const drawDial = (
    cx: number,
    cy: number,
    r: number,
    title: string,
    sub: string,
    ticks: number,
    maxLabel: number,
    showNumbers: boolean,
    redFromIdx: number,
    staticNeedleAngle?: number,
    odometer?: string,
  ) => {
    for (const [target, isEmissive] of [
      [ctx, false],
      [eCtx, true],
    ] as const) {
      if (!isEmissive) {
        target.beginPath();
        target.arc(cx, cy, r + 10, 0, Math.PI * 2);
        target.fillStyle = '#333945';
        target.fill();

        target.beginPath();
        target.arc(cx, cy, r, 0, Math.PI * 2);
        target.fillStyle = '#080a0e';
        target.fill();
        target.lineWidth = 3;
        target.strokeStyle = '#64748b';
        target.stroke();
      } else {
        target.beginPath();
        target.arc(cx, cy, r * 0.96, 0, Math.PI * 2);
        target.fillStyle = '#181108';
        target.fill();
      }

      const startA = Math.PI * 0.75;
      const sweepA = Math.PI * 1.5;

      // Subtle inner precision ring
      target.beginPath();
      target.arc(cx, cy, r * 0.71, startA, startA + sweepA);
      target.strokeStyle = isEmissive ? '#47361e' : '#334155';
      target.lineWidth = 1.8;
      target.stroke();

      for (let i = 0; i <= ticks; i++) {
        const frac = i / ticks;
        const a = startA + frac * sweepA;
        const isMajor = i % 2 === 0;
        const rIn = r * (isMajor ? 0.72 : 0.82);
        const rOut = r * 0.92;
        target.beginPath();
        target.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
        target.lineTo(cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut);
        target.strokeStyle =
          i >= redFromIdx ? '#ef4444' : isEmissive ? '#fde68a' : '#f8fafc';
        target.lineWidth = isMajor ? 4.4 : 2.2;
        target.stroke();

        if (isMajor && showNumbers) {
          const val = Math.round(frac * maxLabel);
          const rTxt = r * 0.55;
          target.fillStyle =
            i >= redFromIdx ? '#fca5a5' : isEmissive ? '#fef3c7' : '#f1f5f9';
          target.font = `bold ${Math.round(r * 0.17)}px sans-serif`;
          target.textAlign = 'center';
          target.textBaseline = 'middle';
          target.fillText(String(val), cx + Math.cos(a) * rTxt, cy + Math.sin(a) * rTxt);
        }
      }

      target.fillStyle = isEmissive ? '#fde68a' : '#cbd5e1';
      target.font = `700 ${Math.round(r * 0.13)}px sans-serif`;
      target.textAlign = 'center';
      target.fillText(title, cx, cy - r * 0.24);

      target.fillStyle = isEmissive ? '#d97706' : '#94a3b8';
      target.font = `600 ${Math.round(r * 0.105)}px sans-serif`;
      target.fillText(sub, cx, cy + r * 0.34);

      if (odometer) {
        target.fillStyle = isEmissive ? '#1f2937' : '#181e28';
        target.fillRect(cx - r * 0.32, cy + r * 0.45, r * 0.64, r * 0.16);
        target.strokeStyle = '#475569';
        target.lineWidth = 1.5;
        target.strokeRect(cx - r * 0.32, cy + r * 0.45, r * 0.64, r * 0.16);
        target.fillStyle = isEmissive ? '#fcd34d' : '#f1f5f9';
        target.font = `bold ${Math.round(r * 0.11)}px monospace`;
        target.fillText(odometer, cx, cy + r * 0.535);
      }

      if (staticNeedleAngle !== undefined) {
        target.beginPath();
        target.moveTo(
          cx - Math.cos(staticNeedleAngle) * 14,
          cy - Math.sin(staticNeedleAngle) * 14,
        );
        target.lineTo(
          cx + Math.cos(staticNeedleAngle) * (r * 0.78),
          cy + Math.sin(staticNeedleAngle) * (r * 0.78),
        );
        target.strokeStyle = '#f97316';
        target.lineWidth = 5;
        target.stroke();
      }

      if (!isEmissive) {
        target.beginPath();
        target.arc(cx, cy, r * 0.095, 0, Math.PI * 2);
        target.fillStyle = '#334155';
        target.fill();
      }
    }
  };

  // Left: Tachometer (0..6 x1000 RPM)
  drawDial(236, 260, 158, 'RPM', 'x1000', 12, 6, true, 10, undefined);
  // Center: Large Speedometer (0..140 KM/H)
  drawDial(546, 256, 174, 'KM/H', 'MM 540', 14, 140, true, 99, undefined, '048219');
  // Right small upper & lower: Fuel & Coolant Temp
  drawDial(846, 166, 92, 'FUEL', 'E / F', 4, 1, false, 99, -Math.PI * 0.25);
  drawDial(846, 362, 92, 'TEMP', '°C', 4, 100, false, 4, -Math.PI * 0.52);

  // Telltale warning housing slots (4WD & BEAM always lit; PARK & REV & turn arrows have live 3D lamps over/beside them)
  const telltales: [number, string, string, boolean][] = [
    [418, '#22c55e', '4WD', true],
    [470, '#38bdf8', 'BEAM', true],
    [522, '#f59e0b', 'GLOW', false],
  ];
  for (const [tx, col, lbl, lit] of telltales) {
    ctx.fillStyle = lit ? col : '#1e293b';
    ctx.fillRect(tx, 30, 40, 16);
    if (lit) {
      eCtx.fillStyle = col;
      eCtx.fillRect(tx, 30, 40, 16);
    }
    ctx.fillStyle = lit ? '#090b10' : '#64748b';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lbl, tx + 20, 38);
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const emissiveMap = new THREE.CanvasTexture(em);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = maxAnisotropy;

  return { map, emissiveMap };
}

export function createHeadlampLensBump(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  for (let x = 0; x < size; x++) {
    const wave = Math.sin((x / size) * Math.PI * 28);
    const v = Math.round(128 + wave * 64);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, 0, 1, size);
  }
  const cx = size * 0.5;
  const cy = size * 0.5;
  for (let r = 24; r < size * 0.48; r += 16) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(220,220,220,0.45)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createGearPatternTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#14161b';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(32, 34);
  ctx.lineTo(32, 94);
  ctx.moveTo(64, 34);
  ctx.lineTo(64, 94);
  ctx.moveTo(96, 34);
  ctx.lineTo(96, 94);
  ctx.moveTo(32, 64);
  ctx.lineTo(96, 64);
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('1', 32, 26);
  ctx.fillText('3', 64, 26);
  ctx.fillText('5', 96, 26);
  ctx.fillText('2', 32, 112);
  ctx.fillText('4', 64, 112);
  ctx.fillStyle = '#ef4444';
  ctx.fillText('R', 96, 112);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/* -------------------------------------------------------------------------- */
/*                     SCULPTED SIMULATOR GEOMETRIES                          */
/* -------------------------------------------------------------------------- */

export function createLatheTireGeometry(
  radius: number,
  width: number,
  radialSegs: number,
): THREE.BufferGeometry {
  const halfW = width * 0.5;
  const rRim = 0.228;
  const rSideMax = radius * 0.92;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(rRim, -halfW * 0.84),
    new THREE.Vector2(rRim + 0.028, -halfW * 0.95),
    new THREE.Vector2(radius * 0.76, -halfW * 1.03),
    new THREE.Vector2(rSideMax, -halfW * 0.97),
    new THREE.Vector2(radius - 0.014, -halfW * 0.86),
    new THREE.Vector2(radius, -halfW * 0.68),
    new THREE.Vector2(radius + 0.002, 0),
    new THREE.Vector2(radius, halfW * 0.68),
    new THREE.Vector2(radius - 0.014, halfW * 0.86),
    new THREE.Vector2(rSideMax, halfW * 0.97),
    new THREE.Vector2(radius * 0.76, halfW * 1.03),
    new THREE.Vector2(rRim + 0.028, halfW * 0.95),
    new THREE.Vector2(rRim, halfW * 0.84),
  ];
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export function createDeepDishRimGeometry(): {
  dishGeo: THREE.BufferGeometry;
  chromeTrimGeo: THREE.BufferGeometry;
  brakeDiscGeo: THREE.BufferGeometry;
  caliperGeo: THREE.BufferGeometry;
} {
  // Stamped 5-slot off-road steel wheel center disc
  const disc = new THREE.Shape();
  disc.absarc(0, 0, 0.215, 0, Math.PI * 2, false);

  for (let i = 0; i < 5; i++) {
    const a0 = (i / 5) * Math.PI * 2 - 0.24;
    const a1 = (i / 5) * Math.PI * 2 + 0.24;
    const aMid = (a0 + a1) * 0.5;
    const hole = new THREE.Path();
    hole.moveTo(Math.cos(a0) * 0.13, Math.sin(a0) * 0.13);
    hole.quadraticCurveTo(
      Math.cos(aMid) * 0.122,
      Math.sin(aMid) * 0.122,
      Math.cos(a1) * 0.13,
      Math.sin(a1) * 0.13,
    );
    hole.lineTo(Math.cos(a1 - 0.04) * 0.186, Math.sin(a1 - 0.04) * 0.186);
    hole.quadraticCurveTo(
      Math.cos(aMid) * 0.196,
      Math.sin(aMid) * 0.196,
      Math.cos(a0 + 0.04) * 0.186,
      Math.sin(a0 + 0.04) * 0.186,
    );
    hole.closePath();
    disc.holes.push(hole);
  }

  const plate = new THREE.ExtrudeGeometry(disc, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 14,
  });
  plate.rotateY(Math.PI / 2);
  plate.translate(0.055, 0, 0);

  // Raised center hub flange collar around lug circle
  const hubCollar = new THREE.CylinderGeometry(0.118, 0.126, 0.022, 24);
  hubCollar.rotateZ(Math.PI / 2);
  hubCollar.translate(0.072, 0, 0);

  // Outer deep-dish stepped rim barrel via LatheGeometry
  const halfW = JEEP_TIRE_WIDTH * 0.45;
  const barrelPts = [
    new THREE.Vector2(0.195, -halfW),
    new THREE.Vector2(0.232, -halfW),
    new THREE.Vector2(0.232, -halfW + 0.018),
    new THREE.Vector2(0.214, -halfW + 0.032),
    new THREE.Vector2(0.208, 0.045),
    new THREE.Vector2(0.222, halfW - 0.02),
    new THREE.Vector2(0.234, halfW),
    new THREE.Vector2(0.212, halfW + 0.006),
  ];
  const barrel = new THREE.LatheGeometry(barrelPts, 32);
  barrel.rotateZ(-Math.PI / 2);

  // Chrome outer lip + 6 hex lug nuts + brass/chrome valve stem
  const trimParts: THREE.BufferGeometry[] = [];
  const outerLip = new THREE.TorusGeometry(0.222, 0.012, 10, 32);
  outerLip.rotateY(Math.PI / 2);
  outerLip.translate(halfW, 0, 0);
  trimParts.push(outerLip);

  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const lug = new THREE.CylinderGeometry(0.011, 0.013, 0.024, 6);
    lug.rotateZ(Math.PI / 2);
    lug.translate(0.088, Math.cos(ang) * 0.095, Math.sin(ang) * 0.095);
    trimParts.push(lug);
  }

  const valveStem = new THREE.CylinderGeometry(0.004, 0.005, 0.028, 8);
  valveStem.rotateZ(-0.45);
  valveStem.translate(0.086, 0.198, 0);
  trimParts.push(valveStem);

  // Ventilated slotted brake rotor disc + hat visible behind the 5 rim slots
  const discParts: THREE.BufferGeometry[] = [];
  const rotor = new THREE.CylinderGeometry(0.168, 0.168, 0.022, 24);
  rotor.rotateZ(Math.PI / 2);
  rotor.translate(-0.022, 0, 0);
  discParts.push(rotor);

  const rotorHat = new THREE.CylinderGeometry(0.092, 0.098, 0.048, 18);
  rotorHat.rotateZ(Math.PI / 2);
  rotorHat.translate(-0.005, 0, 0);
  discParts.push(rotorHat);

  const brakeDiscGeo = mergeSolidParts(discParts);
  const posAttr = brakeDiscGeo.getAttribute('position');
  const discUvs = new Float32Array(posAttr.count * 2);
  for (let i = 0; i < posAttr.count; i++) {
    discUvs[i * 2] = posAttr.getZ(i) / 0.34 + 0.5;
    discUvs[i * 2 + 1] = posAttr.getY(i) / 0.34 + 0.5;
  }
  brakeDiscGeo.setAttribute('uv', new THREE.BufferAttribute(discUvs, 2));

  // Dual-piston stationary brake caliper mounted to steering knuckle
  const calParts: THREE.BufferGeometry[] = [];
  const calMain = new THREE.BoxGeometry(0.056, 0.118, 0.072);
  calMain.translate(-0.022, 0.116, -0.092);
  calParts.push(calMain);
  for (const dz of [-0.022, 0.022]) {
    const piston = new THREE.CylinderGeometry(0.019, 0.019, 0.062, 10);
    piston.rotateZ(Math.PI / 2);
    piston.translate(-0.022, 0.116, -0.092 + dz);
    calParts.push(piston);
  }

  return {
    dishGeo: mergeSolidParts([plate, hubCollar, barrel]),
    chromeTrimGeo: mergeSolidParts(trimParts),
    brakeDiscGeo,
    caliperGeo: mergeSolidParts(calParts),
  };
}

export function createSideTubGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-1.76, 0.56);
  s.lineTo(-1.76, 0.89);
  s.lineTo(-0.34, 0.935);
  s.lineTo(-0.20, 0.90);
  // Classic Jeep contoured half-door cut
  s.quadraticCurveTo(-0.14, 0.88, -0.10, 0.72);
  s.lineTo(0.42, 0.72);
  s.quadraticCurveTo(0.46, 0.89, 0.52, 0.895);
  s.lineTo(1.73, 0.895);
  s.quadraticCurveTo(1.76, 0.89, 1.76, 0.85);
  s.lineTo(1.76, 0.37);
  s.lineTo(1.62, 0.37);
  s.absarc(1.19, 0.34, 0.43, 0.08, Math.PI - 0.08, false);
  s.lineTo(0.75, 0.36);
  s.lineTo(-0.74, 0.265);
  s.lineTo(-0.79, 0.52);
  s.lineTo(-0.92, 0.57);
  s.lineTo(-1.54, 0.57);
  s.lineTo(-1.76, 0.56);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.085,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.015,
    bevelSegments: 3,
    curveSegments: 16,
  });
  geo.rotateY(-Math.PI / 2);
  return applyBoxPlanarUVs(geo, 1.3);
}

/**
 * Flush-set stamped steel door skins with subtle raised sill crease for crisp panel definition.
 */
export function createDoorPanelGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.30, 0.32);
  s.lineTo(-0.30, 0.86);
  s.lineTo(-0.17, 0.86);
  s.quadraticCurveTo(-0.12, 0.84, -0.09, 0.695);
  s.lineTo(0.40, 0.695);
  s.lineTo(0.40, 0.32);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.rotateY(-Math.PI / 2);
  return applyBoxPlanarUVs(geo, 1.4);
}

/**
 * Compound-curved clamshell bonnet with center spine crease, side lip & planar UVs.
 */
export function createCompoundBonnetGeometry(): THREE.BufferGeometry {
  const zStations = [
    -1.79, -1.76, -1.71, -1.62, -1.48, -1.32, -1.14,
    -0.96, -0.78, -0.62, -0.48, -0.34,
  ];
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < zStations.length; i++) {
    const z = zStations[i];
    const t = (z - -1.79) / (-0.34 - -1.79);
    const noseCurve = Math.min(1, t / 0.14);
    const lipDrop = (1 - Math.sin(noseCurve * Math.PI * 0.5)) * 0.055;

    const halfW = 0.455 + Math.pow(t, 0.92) * 0.255;
    const edgeY = 0.875 + t * 0.058 - lipDrop;
    const shoulderY = edgeY + 0.042;
    const crownY = edgeY + 0.068;

    const ring: [number, number][] = [
      [-halfW, edgeY - 0.052],
      [-halfW, edgeY],
      [-halfW * 0.86, shoulderY - 0.008],
      [-halfW * 0.56, crownY - 0.014],
      [-halfW * 0.20, crownY - 0.003],
      [0, crownY + 0.003], // subtle center crest spine
      [halfW * 0.20, crownY - 0.003],
      [halfW * 0.56, crownY - 0.014],
      [halfW * 0.86, shoulderY - 0.008],
      [halfW, edgeY],
      [halfW, edgeY - 0.052],
    ];
    for (let k = 0; k < ring.length; k++) {
      positions.push(ring[k][0], ring[k][1], z);
      uvs.push(ring[k][0] * 1.4, z * 1.4);
    }
  }

  const ptsPerRing = 11;
  for (let i = 0; i < zStations.length - 1; i++) {
    for (let k = 0; k < ptsPerRing - 1; k++) {
      const a = i * ptsPerRing + k;
      const b = i * ptsPerRing + k + 1;
      const c = (i + 1) * ptsPerRing + k;
      const d = (i + 1) * ptsPerRing + k + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Contoured beveled front fender wing deck (replaces flat box fenders).
 */
export function createFrontWingDeckGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-1.74, 0.82);
  s.quadraticCurveTo(-1.69, 0.88, -1.56, 0.892);
  s.lineTo(-0.44, 0.908);
  s.lineTo(-0.44, 0.858);
  s.lineTo(-1.66, 0.838);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.225,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.rotateY(-Math.PI / 2);
  return applyBoxPlanarUVs(geo, 1.4);
}

/**
 * Contoured beveled cowl panel bridging bonnet rear edge to windshield base.
 */
export function createCowlPanelGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.44, 0.86);
  s.lineTo(-0.44, 0.942);
  s.quadraticCurveTo(-0.36, 0.962, -0.26, 0.955);
  s.lineTo(-0.26, 0.86);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 1.42,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.rotateY(-Math.PI / 2);
  geo.translate(0.71, 0, 0);
  return applyBoxPlanarUVs(geo, 1.4);
}

/**
 * Beveled rear tailgate body panel.
 */
export function createTailgateGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const hw = 0.68;
  const hh = 0.255;
  const r = 0.022;
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.048,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.center();
  return applyBoxPlanarUVs(geo, 1.4);
}

export function createSevenSlotGrilleGeometry(): THREE.BufferGeometry {
  const outer = new THREE.Shape();
  const hw = 0.62;
  const hh = 0.22;
  const rCorner = 0.038;
  outer.moveTo(-hw + rCorner, -hh);
  outer.lineTo(hw - rCorner, -hh);
  outer.quadraticCurveTo(hw, -hh, hw, -hh + rCorner);
  outer.lineTo(hw, hh - rCorner);
  outer.quadraticCurveTo(hw, hh, hw - rCorner, hh);
  outer.lineTo(-hw + rCorner, hh);
  outer.quadraticCurveTo(-hw, hh, -hw, hh - rCorner);
  outer.lineTo(-hw, -hh + rCorner);
  outer.quadraticCurveTo(-hw, -hh, -hw + rCorner, -hh);

  for (let i = -3; i <= 3; i++) {
    const cx = i * 0.082;
    const sw = 0.023;
    const sh = 0.115;
    const r = 0.018;
    const slot = new THREE.Path();
    slot.moveTo(cx - sw + r, -sh);
    slot.lineTo(cx + sw - r, -sh);
    slot.quadraticCurveTo(cx + sw, -sh, cx + sw, -sh + r);
    slot.lineTo(cx + sw, sh - r);
    slot.quadraticCurveTo(cx + sw, sh, cx + sw - r, sh);
    slot.lineTo(cx - sw + r, sh);
    slot.quadraticCurveTo(cx - sw, sh, cx - sw, sh - r);
    slot.lineTo(cx - sw, -sh + r);
    slot.quadraticCurveTo(cx - sw, -sh, cx - sw + r, -sh);
    outer.holes.push(slot);
  }

  for (const hx of [-0.45, 0.45]) {
    const hl = new THREE.Path();
    hl.absarc(hx, 0.035, 0.098, 0, Math.PI * 2, true);
    outer.holes.push(hl);
  }

  const geo = new THREE.ExtrudeGeometry(outer, {
    depth: 0.042,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.center();
  return applyBoxPlanarUVs(geo, 1.4);
}

export function createWindshieldFrameGeometry(): {
  frameGeo: THREE.BufferGeometry;
  gasketGeo: THREE.BufferGeometry;
} {
  const outer = new THREE.Shape();
  const hw = 0.725;
  const hh = 0.28;
  const r = 0.042;
  outer.moveTo(-hw + r, -hh);
  outer.lineTo(hw - r, -hh);
  outer.quadraticCurveTo(hw, -hh, hw, -hh + r);
  outer.lineTo(hw, hh - r);
  outer.quadraticCurveTo(hw, hh, hw - r, hh);
  outer.lineTo(-hw + r, hh);
  outer.quadraticCurveTo(-hw, hh, -hw, hh - r);
  outer.lineTo(-hw, -hh + r);
  outer.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const ihw = 0.655;
  const ihh = 0.215;
  const ir = 0.025;
  const hole = new THREE.Path();
  hole.moveTo(-ihw + ir, -ihh);
  hole.lineTo(-ihw, -ihh + ir);
  hole.lineTo(-ihw, ihh - ir);
  hole.quadraticCurveTo(-ihw, ihh, -ihw + ir, ihh);
  hole.lineTo(ihw - ir, ihh);
  hole.quadraticCurveTo(ihw, ihh, ihw, ihh - ir);
  hole.lineTo(ihw, -ihh + ir);
  hole.quadraticCurveTo(ihw, -ihh, ihw - ir, -ihh);
  hole.lineTo(-ihw + ir, -ihh);
  outer.holes.push(hole);

  const frameGeo = new THREE.ExtrudeGeometry(outer, {
    depth: 0.038,
    bevelEnabled: true,
    bevelThickness: 0.009,
    bevelSize: 0.009,
    bevelSegments: 2,
    curveSegments: 14,
  });
  frameGeo.center();
  frameGeo.computeVertexNormals();

  // Inner molded rubber weatherstrip gasket visible cleanly from driver cockpit
  const gOuter = new THREE.Shape();
  gOuter.moveTo(-ihw + ir, -ihh);
  gOuter.lineTo(ihw - ir, -ihh);
  gOuter.quadraticCurveTo(ihw, -ihh, ihw, -ihh + ir);
  gOuter.lineTo(ihw, ihh - ir);
  gOuter.quadraticCurveTo(ihw, ihh, ihw - ir, ihh);
  gOuter.lineTo(-ihw + ir, ihh);
  gOuter.quadraticCurveTo(-ihw, ihh, -ihw, ihh - ir);
  gOuter.lineTo(-ihw, -ihh + ir);
  gOuter.quadraticCurveTo(-ihw, -ihh, -ihw + ir, -ihh);

  const gInW = ihw - 0.017;
  const gInH = ihh - 0.017;
  const gInR = 0.018;
  const gHole = new THREE.Path();
  gHole.moveTo(-gInW + gInR, -gInH);
  gHole.lineTo(-gInW, -gInH + gInR);
  gHole.lineTo(-gInW, gInH - gInR);
  gHole.quadraticCurveTo(-gInW, gInH, -gInW + gInR, gInH);
  gHole.lineTo(gInW - gInR, gInH);
  gHole.quadraticCurveTo(gInW, gInH, gInW, gInH - gInR);
  gHole.lineTo(gInW, -gInH + gInR);
  gHole.quadraticCurveTo(gInW, -gInH, gInW - gInR, -gInH);
  gHole.lineTo(-gInW + gInR, -gInH);
  gOuter.holes.push(gHole);

  const gasketGeo = new THREE.ExtrudeGeometry(gOuter, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 12,
  });
  gasketGeo.center();
  gasketGeo.computeVertexNormals();

  return { frameGeo, gasketGeo };
}

export function createFrontFenderFlareGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-1.76, 0.56);
  s.lineTo(-1.63, 0.875);
  s.quadraticCurveTo(-1.58, 0.89, -1.52, 0.885);
  s.lineTo(-0.84, 0.885);
  s.lineTo(-0.63, 0.295);
  s.lineTo(-0.74, 0.285);
  s.lineTo(-0.88, 0.725);
  s.quadraticCurveTo(-1.20, 0.76, -1.54, 0.725);
  s.lineTo(-1.69, 0.545);
  s.lineTo(-1.76, 0.56);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.21,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geo.rotateY(-Math.PI / 2);
  return applyBoxPlanarUVs(geo, 1.5);
}

export function createRearFenderFlareGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0.71, 0.34);
  s.absarc(1.19, 0.32, 0.49, Math.PI - 0.05, 0.05, true);
  s.lineTo(1.67, 0.34);
  s.lineTo(1.58, 0.34);
  s.absarc(1.19, 0.33, 0.405, 0.05, Math.PI - 0.05, false);
  s.lineTo(0.80, 0.34);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.135,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geo.rotateY(-Math.PI / 2);
  return applyBoxPlanarUVs(geo, 1.5);
}

export function createSeatProfileGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Contoured central quilted cushion & backrest core
  const s = new THREE.Shape();
  s.moveTo(-0.22, 0.0);
  s.lineTo(0.18, 0.0);
  s.quadraticCurveTo(0.24, 0.01, 0.25, 0.08);
  s.lineTo(0.32, 0.56);
  s.quadraticCurveTo(0.32, 0.62, 0.25, 0.63);
  s.lineTo(0.19, 0.62);
  s.lineTo(0.14, 0.16);
  s.quadraticCurveTo(0.10, 0.11, -0.18, 0.12);
  s.quadraticCurveTo(-0.24, 0.11, -0.24, 0.04);
  s.closePath();

  const centerCore = new THREE.ExtrudeGeometry(s, {
    depth: 0.30,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.02,
    bevelSegments: 3,
    curveSegments: 12,
  });
  centerCore.rotateY(-Math.PI / 2);
  centerCore.translate(0.15, 0, 0);
  parts.push(centerCore);

  // Left & right raised thigh + torso side bolsters for supportive 4x4 bucket silhouette
  const bolsterSideShape = new THREE.Shape();
  bolsterSideShape.moveTo(-0.22, 0.0);
  bolsterSideShape.lineTo(0.20, 0.0);
  bolsterSideShape.quadraticCurveTo(0.25, 0.02, 0.26, 0.10);
  bolsterSideShape.lineTo(0.30, 0.52);
  bolsterSideShape.quadraticCurveTo(0.29, 0.58, 0.22, 0.59);
  bolsterSideShape.lineTo(0.15, 0.55);
  bolsterSideShape.lineTo(0.10, 0.17);
  bolsterSideShape.quadraticCurveTo(0.06, 0.14, -0.18, 0.15);
  bolsterSideShape.quadraticCurveTo(-0.24, 0.13, -0.24, 0.05);
  bolsterSideShape.closePath();

  for (const sx of [-0.185, 0.185]) {
    const sideWing = new THREE.ExtrudeGeometry(bolsterSideShape, {
      depth: 0.065,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.016,
      bevelSegments: 3,
      curveSegments: 10,
    });
    sideWing.rotateY(-Math.PI / 2);
    sideWing.translate(sx + 0.0325, 0.008, -0.008);
    parts.push(sideWing);
  }

  return mergeTexturedParts(parts, 1.8);
}

export function createHeadrestGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.04, 0);
  s.lineTo(0.04, 0);
  s.quadraticCurveTo(0.055, 0.01, 0.055, 0.07);
  s.lineTo(0.048, 0.12);
  s.quadraticCurveTo(0.042, 0.14, 0, 0.14);
  s.quadraticCurveTo(-0.045, 0.14, -0.048, 0.115);
  s.lineTo(-0.052, 0.03);
  s.quadraticCurveTo(-0.052, 0, -0.04, 0);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.21,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.016,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.rotateY(-Math.PI / 2);
  geo.translate(0.105, -0.07, 0);
  return applyBoxPlanarUVs(geo, 2.0);
}

export function createRearBenchGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const panShape = new THREE.Shape();
  panShape.moveTo(-0.21, -0.055);
  panShape.lineTo(0.21, -0.055);
  panShape.quadraticCurveTo(0.23, 0, 0.21, 0.055);
  panShape.lineTo(-0.20, 0.062);
  panShape.quadraticCurveTo(-0.23, 0.03, -0.21, -0.055);

  const pan = new THREE.ExtrudeGeometry(panShape, {
    depth: 1.14,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.016,
    bevelSegments: 2,
    curveSegments: 8,
  });
  pan.rotateY(-Math.PI / 2);
  pan.translate(0.57, 0, 0);
  parts.push(pan);

  const backShape = new THREE.Shape();
  backShape.moveTo(-0.045, 0);
  backShape.lineTo(0.045, 0);
  backShape.lineTo(0.052, 0.40);
  backShape.quadraticCurveTo(0, 0.43, -0.048, 0.40);
  backShape.closePath();

  const back = new THREE.ExtrudeGeometry(backShape, {
    depth: 1.12,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.015,
    bevelSegments: 2,
    curveSegments: 8,
  });
  back.rotateY(-Math.PI / 2);
  back.rotateX(-0.12);
  back.translate(0.56, 0.06, 0.165);
  parts.push(back);

  return mergeTexturedParts(parts, 1.6);
}

export function createShiftBootGeometry(
  height: number,
  baseR: number,
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const ribs = 4;
  pts.push(new THREE.Vector2(baseR, 0));
  for (let i = 0; i < ribs; i++) {
    const f0 = i / ribs;
    const f1 = (i + 0.5) / ribs;
    const rOuter = THREE.MathUtils.lerp(baseR, 0.018, f0);
    const rInner = THREE.MathUtils.lerp(baseR * 0.78, 0.014, f1);
    pts.push(new THREE.Vector2(rOuter, f0 * height));
    pts.push(new THREE.Vector2(rInner, f1 * height));
  }
  pts.push(new THREE.Vector2(0.015, height));
  const geo = new THREE.LatheGeometry(pts, 16);
  return applyBoxPlanarUVs(geo, 3.0);
}

/**
 * Contoured dashboard upper crash pad + sculpted rounded gauge binnacle hood + glovebox fascia.
 */
export function createSculptedDashboardGeometries(): {
  dashSteelGeo: THREE.BufferGeometry;
  dashPadVinylGeo: THREE.BufferGeometry;
  cabinFloorAndTunnelGeo: THREE.BufferGeometry;
} {
  // 1. Painted metal dashboard fascia (beveled slab with rounded lower lip)
  const fasciaShape = new THREE.Shape();
  fasciaShape.moveTo(-0.06, -0.105);
  fasciaShape.lineTo(0.065, -0.105);
  fasciaShape.lineTo(0.065, 0.102);
  fasciaShape.lineTo(-0.06, 0.102);
  fasciaShape.closePath();

  const fascia = new THREE.ExtrudeGeometry(fasciaShape, {
    depth: 1.32,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
    curveSegments: 6,
  });
  fascia.rotateY(-Math.PI / 2);
  fascia.translate(0.66, 0.805, -0.25);

  // Recessed glovebox door on passenger side (left side in RHD: x = -0.37)
  const gloveShape = new THREE.Shape();
  gloveShape.moveTo(-0.165, -0.052);
  gloveShape.lineTo(0.165, -0.052);
  gloveShape.quadraticCurveTo(0.18, -0.052, 0.18, -0.038);
  gloveShape.lineTo(0.18, 0.038);
  gloveShape.quadraticCurveTo(0.18, 0.052, 0.165, 0.052);
  gloveShape.lineTo(-0.165, 0.052);
  gloveShape.quadraticCurveTo(-0.18, 0.052, -0.18, 0.038);
  gloveShape.lineTo(-0.18, -0.038);
  gloveShape.quadraticCurveTo(-0.18, -0.052, -0.165, -0.052);

  const glove = new THREE.ExtrudeGeometry(gloveShape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 8,
  });
  glove.translate(-0.36, 0.785, -0.184);

  const dashSteelGeo = mergeTexturedParts([fascia, glove], 1.5);

  // 2. Sculpted vinyl crash pad + rounded arched binnacle glare hood + knee bolster + inner door cards
  const vinylParts: THREE.BufferGeometry[] = [];

  // Contoured upper dash crash pad (extruded along X)
  const padShape = new THREE.Shape();
  padShape.moveTo(-0.085, -0.016);
  padShape.lineTo(0.075, -0.016);
  padShape.quadraticCurveTo(0.105, -0.016, 0.105, 0.004);
  padShape.quadraticCurveTo(0.105, 0.024, 0.07, 0.026);
  padShape.lineTo(-0.085, 0.022);
  padShape.closePath();

  const upperPad = new THREE.ExtrudeGeometry(padShape, {
    depth: 1.35,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 3,
    curveSegments: 10,
  });
  upperPad.rotateY(-Math.PI / 2);
  upperPad.translate(0.675, 0.916, -0.245);
  vinylParts.push(upperPad);

  // Sculpted arched instrument binnacle hood centered around driver axis x = +0.35
  const archShape = new THREE.Shape();
  archShape.moveTo(-0.205, -0.065);
  archShape.lineTo(-0.205, 0.028);
  archShape.quadraticCurveTo(-0.195, 0.082, -0.115, 0.095);
  archShape.lineTo(0.115, 0.095);
  archShape.quadraticCurveTo(0.195, 0.082, 0.205, 0.028);
  archShape.lineTo(0.205, -0.065);
  archShape.lineTo(0.176, -0.065);
  archShape.lineTo(0.176, 0.02);
  archShape.quadraticCurveTo(0.168, 0.066, 0.105, 0.072);
  archShape.lineTo(-0.105, 0.072);
  archShape.quadraticCurveTo(-0.168, 0.066, -0.176, 0.02);
  archShape.lineTo(-0.176, -0.065);
  archShape.closePath();

  const binnacleHood = new THREE.ExtrudeGeometry(archShape, {
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 3,
    curveSegments: 14,
  });
  binnacleHood.translate(0.35, 0.878, -0.252);
  vinylParts.push(binnacleHood);

  // Lower padded knee bolster strip
  const bolsterShape = new THREE.Shape();
  bolsterShape.moveTo(-0.075, -0.014);
  bolsterShape.lineTo(0.082, -0.014);
  bolsterShape.quadraticCurveTo(0.098, 0, 0.082, 0.016);
  bolsterShape.lineTo(-0.075, 0.016);
  bolsterShape.closePath();

  const bolster = new THREE.ExtrudeGeometry(bolsterShape, {
    depth: 1.32,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 8,
  });
  bolster.rotateY(-Math.PI / 2);
  bolster.translate(0.66, 0.692, -0.235);
  vinylParts.push(bolster);

  // Inner door trim cards + padded contoured armrests (both sides)
  for (const side of [-1, 1]) {
    const cardShape = new THREE.Shape();
    cardShape.moveTo(-0.27, 0.38);
    cardShape.lineTo(-0.27, 0.80);
    cardShape.lineTo(-0.15, 0.80);
    cardShape.quadraticCurveTo(-0.11, 0.78, -0.08, 0.675);
    cardShape.lineTo(0.38, 0.675);
    cardShape.lineTo(0.38, 0.38);
    cardShape.closePath();

    const card = new THREE.ExtrudeGeometry(cardShape, {
      depth: 0.016,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 2,
      curveSegments: 8,
    });
    card.rotateY(-Math.PI / 2);
    card.translate(side > 0 ? 0.646 : -0.63, 0, 0);
    vinylParts.push(card);

    // Padded contoured armrest grip + recessed lower map pocket + speaker grille rim
    const arm = new THREE.CapsuleGeometry(0.022, 0.28, 6, 10);
    arm.rotateX(Math.PI / 2);
    arm.translate(side * 0.618, 0.62, 0.14);
    vinylParts.push(arm);

    const mapPocket = new THREE.BoxGeometry(0.024, 0.11, 0.34);
    mapPocket.translate(side * 0.622, 0.455, 0.06);
    vinylParts.push(mapPocket);

    const speakerRim = new THREE.TorusGeometry(0.056, 0.008, 8, 18);
    speakerRim.rotateY(Math.PI / 2);
    speakerRim.translate(side * 0.622, 0.47, -0.18);
    vinylParts.push(speakerRim);
  }

  // Center console lower bridge housing & storage tray connecting dash to transmission tunnel
  const consoleBridge = new THREE.BoxGeometry(0.23, 0.20, 0.14);
  consoleBridge.rotateX(0.22);
  consoleBridge.translate(0.01, 0.60, -0.22);
  vinylParts.push(consoleBridge);

  const consoleTray = new THREE.BoxGeometry(0.21, 0.045, 0.34);
  consoleTray.translate(0.01, 0.475, 0.24);
  vinylParts.push(consoleTray);

  // Upper dash windshield defroster vent bezels
  for (const dx of [-0.36, 0.35]) {
    const defVent = new THREE.BoxGeometry(0.24, 0.012, 0.036);
    defVent.translate(dx, 0.948, -0.28);
    vinylParts.push(defVent);
  }

  // Padded overhead roll-bar foam sleeves along B-hoop & longitudinal side bars
  const rollPadTop = new THREE.CylinderGeometry(0.036, 0.036, 1.06, 12);
  rollPadTop.rotateZ(Math.PI / 2);
  rollPadTop.translate(0, 1.51, 0.58);
  vinylParts.push(rollPadTop);

  for (const rx of [-0.57, 0.57]) {
    const sidePad = new THREE.CylinderGeometry(0.031, 0.031, 0.86, 10);
    sidePad.rotateX(Math.PI / 2);
    sidePad.translate(rx * 1.04, 1.482, 0.12);
    vinylParts.push(sidePad);
  }

  // Folded overhead padded sun visors (left & right)
  for (const vx of [-0.32, 0.32]) {
    const vShape = new THREE.Shape();
    vShape.moveTo(-0.155, -0.048);
    vShape.lineTo(0.155, -0.048);
    vShape.quadraticCurveTo(0.165, 0, 0.155, 0.048);
    vShape.lineTo(-0.155, 0.048);
    vShape.quadraticCurveTo(-0.165, 0, -0.155, -0.048);

    const visor = new THREE.ExtrudeGeometry(vShape, {
      depth: 0.014,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 2,
      curveSegments: 6,
    });
    visor.rotateX(Math.PI / 2 + 0.30);
    visor.translate(vx, 1.435, -0.34);
    vinylParts.push(visor);
  }

  const dashPadVinylGeo = mergeTexturedParts(vinylParts, 2.5);

  // 3. Ribbed Cabin Floor + Rounded Transmission/4WD Tunnel
  const floorParts: THREE.BufferGeometry[] = [];
  const mainFloor = new THREE.BoxGeometry(1.40, 0.06, 2.94);
  mainFloor.translate(0, 0.33, 0.25);
  floorParts.push(mainFloor);

  // Rounded extruded transmission tunnel + toe-board kick panel
  const tunnelShape = new THREE.Shape();
  tunnelShape.moveTo(-0.165, 0);
  tunnelShape.lineTo(-0.135, 0.135);
  tunnelShape.quadraticCurveTo(0, 0.17, 0.135, 0.135);
  tunnelShape.lineTo(0.165, 0);
  tunnelShape.closePath();

  const tunnel = new THREE.ExtrudeGeometry(tunnelShape, {
    depth: 0.96,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
    curveSegments: 10,
  });
  tunnel.translate(0, 0.355, -0.62);
  floorParts.push(tunnel);

  // Sloped front firewall toe-board
  const firewall = new THREE.BoxGeometry(1.36, 0.42, 0.045);
  firewall.rotateX(-0.34);
  firewall.translate(0, 0.53, -0.44);
  floorParts.push(firewall);

  const cabinFloorAndTunnelGeo = mergeTexturedParts(floorParts, 1.8);

  return { dashSteelGeo, dashPadVinylGeo, cabinFloorAndTunnelGeo };
}

/**
 * Builds realistic helical coil spring geometry along vertical Y axis.
 */
function createHelicalSpringGeometry(
  coilRadius: number,
  wireRadius: number,
  height: number,
  turns: number,
): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const steps = Math.round(turns * 14);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ang = t * turns * Math.PI * 2;
    pts.push(
      new THREE.Vector3(
        Math.cos(ang) * coilRadius,
        (t - 0.5) * height,
        Math.sin(ang) * coilRadius,
      ),
    );
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, steps, wireRadius, 6, false);
}

/**
 * Heavy chassis ladder frame, beveled channel bumpers, A-bar, 4-point roll cage,
 * helical coil springs, telescopic shocks, trailing arms, door hinges, exhaust & carriers.
 */
export function createChassisAndMechanicalsGeometry(): {
  powderSteelGeo: THREE.BufferGeometry;
  shockBodyGeo: THREE.BufferGeometry;
  chromeHardwareGeo: THREE.BufferGeometry;
} {
  const steelParts: THREE.BufferGeometry[] = [];
  const shockParts: THREE.BufferGeometry[] = [];
  const chromeParts: THREE.BufferGeometry[] = [];

  // Ladder frame rails & rock sliders
  for (const sx of [-0.42, 0.42]) {
    const rail = new THREE.BoxGeometry(0.072, 0.105, 3.58);
    rail.translate(sx, 0.23, 0);
    steelParts.push(rail);

    const slider = new THREE.BoxGeometry(0.165, 0.036, 1.18);
    slider.translate(sx * 1.85, 0.295, -0.02);
    steelParts.push(slider);

    // Side step mounting brackets
    for (const sz of [-0.45, 0.41]) {
      const brk = new THREE.BoxGeometry(0.28, 0.032, 0.045);
      brk.translate(sx * 1.48, 0.265, sz);
      steelParts.push(brk);
    }
  }

  // Front bash/skid plate + transmission transfer skid + rear crossmember
  const frontSkid = new THREE.BoxGeometry(0.92, 0.055, 0.28);
  frontSkid.rotateX(0.26);
  frontSkid.translate(0, 0.24, -1.48);
  steelParts.push(frontSkid);

  const midCross = new THREE.BoxGeometry(0.92, 0.08, 0.20);
  midCross.translate(0, 0.215, 0.08);
  steelParts.push(midCross);

  const rearCross = new THREE.BoxGeometry(0.92, 0.08, 0.14);
  rearCross.translate(0, 0.24, 1.34);
  steelParts.push(rearCross);

  // Longitudinal radius / trailing arms linking chassis to front & rear solid axles
  for (const sx of [-0.44, 0.44]) {
    const frontArm = new THREE.CylinderGeometry(0.017, 0.017, 0.72, 8);
    frontArm.rotateX(Math.PI / 2 - 0.08);
    frontArm.translate(sx, 0.245, -0.84);
    steelParts.push(frontArm);

    const rearArm = new THREE.CylinderGeometry(0.017, 0.017, 0.74, 8);
    rearArm.rotateX(Math.PI / 2 + 0.06);
    rearArm.translate(sx, 0.245, 0.84);
    steelParts.push(rearArm);
  }

  // Beveled heavy-duty front channel bumper + angled end caps + A-frame nudge bar
  const fbShape = new THREE.Shape();
  fbShape.moveTo(-0.06, -0.054);
  fbShape.lineTo(0.06, -0.054);
  fbShape.lineTo(0.06, 0.054);
  fbShape.lineTo(-0.06, 0.054);
  fbShape.closePath();

  const fBumper = new THREE.ExtrudeGeometry(fbShape, {
    depth: 1.60,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  fBumper.rotateY(-Math.PI / 2);
  fBumper.translate(0.80, 0.40, -1.91);
  steelParts.push(fBumper);

  for (const bx of [-0.825, 0.825]) {
    const cap = new THREE.ExtrudeGeometry(fbShape, {
      depth: 0.11,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.008,
      bevelSegments: 2,
    });
    cap.rotateY(-Math.PI / 2 + (bx > 0 ? -0.34 : 0.34));
    cap.translate(bx > 0 ? 0.895 : -0.785, 0.40, bx > 0 ? -1.875 : -1.91);
    steelParts.push(cap);
  }

  // Bumper rubber overriders
  for (const ox of [-0.34, 0.34]) {
    const ov = new THREE.BoxGeometry(0.048, 0.14, 0.046);
    ov.translate(ox, 0.415, -1.98);
    steelParts.push(ov);
  }

  // Tubular A-frame nudge bar + aux spot tabs
  const nudgeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.34, 0.45, -1.90),
    new THREE.Vector3(-0.27, 0.70, -1.90),
    new THREE.Vector3(0.27, 0.70, -1.90),
    new THREE.Vector3(0.34, 0.45, -1.90),
  ]);
  steelParts.push(new THREE.TubeGeometry(nudgeCurve, 22, 0.022, 10, false));

  // Beveled heavy-duty rear channel bumper + corner bumperettes
  const rBumper = new THREE.ExtrudeGeometry(fbShape, {
    depth: 1.62,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  rBumper.rotateY(-Math.PI / 2);
  rBumper.translate(0.81, 0.34, 1.83);
  steelParts.push(rBumper);

  for (const rx of [-0.74, 0.74]) {
    const btte = new THREE.BoxGeometry(0.085, 0.15, 0.055);
    btte.translate(rx, 0.40, 1.86);
    steelParts.push(btte);
  }

  // Tubular 4-point roll cage (B-hoop behind driver z=0.58, C-hoop at z=1.58)
  const ptsB = [
    new THREE.Vector3(-0.67, 0.88, 0.56),
    new THREE.Vector3(-0.65, 1.47, 0.58),
    new THREE.Vector3(-0.55, 1.51, 0.58),
    new THREE.Vector3(0.55, 1.51, 0.58),
    new THREE.Vector3(0.65, 1.47, 0.58),
    new THREE.Vector3(0.67, 0.88, 0.56),
  ];
  steelParts.push(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(ptsB, false, 'centripetal', 0.12),
      28,
      0.026,
      10,
      false,
    ),
  );

  const ptsC = [
    new THREE.Vector3(-0.67, 0.89, 1.66),
    new THREE.Vector3(-0.64, 1.45, 1.58),
    new THREE.Vector3(-0.54, 1.48, 1.58),
    new THREE.Vector3(0.54, 1.48, 1.58),
    new THREE.Vector3(0.64, 1.45, 1.58),
    new THREE.Vector3(0.67, 0.89, 1.66),
  ];
  steelParts.push(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(ptsC, false, 'centripetal', 0.12),
      24,
      0.024,
      10,
      false,
    ),
  );

  for (const rx of [-0.57, 0.57]) {
    const rearBar = new THREE.CylinderGeometry(0.022, 0.022, 1.02, 10);
    rearBar.rotateX(Math.PI / 2);
    rearBar.translate(rx, 1.49, 1.08);
    steelParts.push(rearBar);

    const frontBar = new THREE.CylinderGeometry(0.019, 0.019, 0.94, 10);
    frontBar.rotateX(Math.PI / 2 - 0.03);
    frontBar.translate(rx * 1.05, 1.48, 0.10);
    steelParts.push(frontBar);
  }

  // Visible Helical Coil Springs + Twin-Tube Telescopic Shock Dampers in all 4 wheel arches
  for (const coord of JEEP_WHEEL_MOUNTS) {
    const sx = coord[0] * 0.68;
    const sz = coord[2];
    const tilt = coord[0] > 0 ? 0.11 : -0.11;

    // 5.5-turn helical spring coil
    const coil = createHelicalSpringGeometry(0.044, 0.0085, 0.25, 5.5);
    coil.rotateZ(tilt);
    coil.translate(sx, 0.37, sz);
    steelParts.push(coil);

    // Upper & lower coil spring perches
    for (const py of [0.24, 0.50]) {
      const perch = new THREE.CylinderGeometry(0.052, 0.052, 0.016, 12);
      perch.rotateZ(tilt);
      perch.translate(sx + (py > 0.37 ? -tilt * 0.12 : tilt * 0.12), py, sz);
      steelParts.push(perch);
    }

    // Telescopic hydraulic shock body (off-road amber/gold tube) + chrome shaft
    const shockX = coord[0] * 0.60;
    const shockZ = sz + (coord[2] < 0 ? 0.075 : -0.075);
    const shockBody = new THREE.CylinderGeometry(0.021, 0.021, 0.22, 10);
    shockBody.rotateZ(tilt * 1.3);
    shockBody.translate(shockX, 0.34, shockZ);
    shockParts.push(shockBody);

    const shockRod = new THREE.CylinderGeometry(0.01, 0.01, 0.18, 8);
    shockRod.rotateZ(tilt * 1.3);
    shockRod.translate(shockX - tilt * 0.14, 0.45, shockZ);
    chromeParts.push(shockRod);
  }

  // Underbody exhaust system: muffler canister + bent tailpipe + chrome tip
  const muffler = new THREE.CylinderGeometry(0.068, 0.068, 0.46, 14);
  muffler.rotateX(Math.PI / 2);
  muffler.translate(-0.34, 0.24, 0.65);
  steelParts.push(muffler);

  const exhaustCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.30, 0.24, -0.20),
    new THREE.Vector3(-0.34, 0.24, 0.88),
    new THREE.Vector3(-0.46, 0.23, 1.35),
    new THREE.Vector3(-0.50, 0.21, 1.72),
  ]);
  steelParts.push(new THREE.TubeGeometry(exhaustCurve, 20, 0.022, 8, false));

  const exhaustTip = new THREE.CylinderGeometry(0.027, 0.025, 0.16, 14);
  exhaustTip.rotateX(Math.PI / 2);
  exhaustTip.translate(-0.50, 0.21, 1.78);
  chromeParts.push(exhaustTip);

  // Forged Door Hinges, Tailgate Hinges & Exterior/Interior Handles
  for (const side of [-1, 1]) {
    for (const hy of [0.51, 0.66]) {
      const hingePlate = new THREE.BoxGeometry(0.024, 0.036, 0.068);
      hingePlate.translate(side * 0.748, hy, -0.31);
      steelParts.push(hingePlate);

      const hingePin = new THREE.CylinderGeometry(0.008, 0.008, 0.044, 8);
      hingePin.translate(side * 0.76, hy, -0.295);
      chromeParts.push(hingePin);
    }

    // Outer recessed door pull handle
    const handle = new THREE.BoxGeometry(0.028, 0.024, 0.098);
    handle.translate(side * 0.752, 0.64, 0.31);
    chromeParts.push(handle);

    // Interior door release handle & grab pull
    const innerPull = new THREE.CylinderGeometry(0.007, 0.007, 0.105, 8);
    innerPull.rotateX(Math.PI / 2);
    innerPull.translate(side * 0.615, 0.655, -0.08);
    chromeParts.push(innerPull);
  }

  // Inner curved wheel-well arch liners & tub shields (closes open gap behind tires)
  const makeArchLiner = (innerR: number, outerR: number, widthX: number) => {
    const s = new THREE.Shape();
    s.absarc(0, 0, outerR, 0, Math.PI, false);
    s.absarc(0, 0, innerR, Math.PI, 0, true);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth: widthX,
      bevelEnabled: false,
      curveSegments: 16,
    });
    g.translate(0, 0, -widthX * 0.5);
    g.rotateY(Math.PI / 2);
    return g;
  };

  for (const side of [-1, 1]) {
    // Front wheel well curved inner fender splash apron (clears max steering lock & bump travel)
    const frontLiner = makeArchLiner(0.47, 0.49, 0.27);
    frontLiner.translate(side * 0.615, 0.36, -1.19);
    steelParts.push(frontLiner);

    const frontInnerWall = new THREE.BoxGeometry(0.028, 0.42, 0.88);
    frontInnerWall.translate(side * 0.475, 0.58, -1.19);
    steelParts.push(frontInnerWall);

    // Rear wheel well inner arch liner & tub wall
    const rearLiner = makeArchLiner(0.46, 0.48, 0.26);
    rearLiner.translate(side * 0.605, 0.34, 1.19);
    steelParts.push(rearLiner);

    const rearInnerWall = new THREE.BoxGeometry(0.028, 0.42, 0.86);
    rearInnerWall.translate(side * 0.47, 0.55, 1.19);
    steelParts.push(rearInnerWall);

    // Lower protective stone-chip rocker sill trim strip along flank
    const rockerTrim = new THREE.BoxGeometry(0.024, 0.055, 1.46);
    rockerTrim.translate(side * 0.742, 0.30, 0.01);
    steelParts.push(rockerTrim);

    // Interior A-pillar passenger & driver entry assist grab handles
    const grabCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.64, 1.03, -0.29),
      new THREE.Vector3(side * 0.60, 1.08, -0.26),
      new THREE.Vector3(side * 0.60, 1.24, -0.28),
      new THREE.Vector3(side * 0.64, 1.28, -0.32),
    ]);
    steelParts.push(new THREE.TubeGeometry(grabCurve, 12, 0.012, 8, false));

    // Recessed door handle backing pockets + interior window regulator crank stem
    const pocket = new THREE.BoxGeometry(0.016, 0.048, 0.125);
    pocket.translate(side * 0.744, 0.64, 0.31);
    steelParts.push(pocket);

    const crankArm = new THREE.BoxGeometry(0.016, 0.016, 0.078);
    crankArm.rotateX(0.45);
    crankArm.translate(side * 0.625, 0.56, -0.05);
    chromeParts.push(crankArm);

    const crankKnob = new THREE.CylinderGeometry(0.009, 0.009, 0.024, 8);
    crankKnob.rotateZ(Math.PI / 2);
    crankKnob.translate(side * 0.608, 0.59, -0.02);
    steelParts.push(crankKnob);
  }

  // Tailgate exterior strap hinges + spare tire mounting carrier frame
  for (const ty of [0.46, 0.76]) {
    const tHinge = new THREE.BoxGeometry(0.075, 0.03, 0.022);
    tHinge.translate(-0.62, ty, 1.748);
    steelParts.push(tHinge);
  }

  const spareCarrier = new THREE.BoxGeometry(0.18, 0.18, 0.09);
  spareCarrier.translate(0.14, 0.72, 1.77);
  steelParts.push(spareCarrier);

  // Chrome front & rear license plate frames
  const fPlateFrame = new THREE.BoxGeometry(0.40, 0.102, 0.012);
  fPlateFrame.translate(0, 0.39, -1.97);
  chromeParts.push(fPlateFrame);

  const rPlateFrame = new THREE.BoxGeometry(0.38, 0.102, 0.012);
  rPlateFrame.translate(-0.45, 0.52, 1.752);
  chromeParts.push(rPlateFrame);

  return {
    powderSteelGeo: mergeSolidParts(steelParts),
    shockBodyGeo: mergeSolidParts(shockParts),
    chromeHardwareGeo: mergeSolidParts(chromeParts),
  };
}

/**
 * Sculpted leather-wrapped 3-spoke Jeep steering wheel with 10-and-2 thumb grips and brushed center spokes.
 */
export function createSteeringWheelGeometries(): {
  rimLeatherGeo: THREE.BufferGeometry;
  hornPadVinylGeo: THREE.BufferGeometry;
  spokesBrushedGeo: THREE.BufferGeometry;
} {
  // 1. Stitched leather rim + ergonomic 10-and-2 thumb bolsters
  const rim = new THREE.TorusGeometry(0.162, 0.0185, 18, 44);
  const bolsterL = new THREE.CapsuleGeometry(0.0215, 0.042, 6, 12);
  bolsterL.rotateZ(-0.55);
  bolsterL.translate(-0.135, 0.088, 0.002);
  const bolsterR = new THREE.CapsuleGeometry(0.0215, 0.042, 6, 12);
  bolsterR.rotateZ(0.55);
  bolsterR.translate(0.135, 0.088, 0.002);
  const rimLeatherGeo = mergeTexturedParts([rim, bolsterL, bolsterR], 6.0);

  // 2. Sculpted center horn pad & rear column boss shroud
  const padShape = new THREE.Shape();
  padShape.moveTo(-0.048, -0.036);
  padShape.quadraticCurveTo(0, -0.05, 0.048, -0.036);
  padShape.quadraticCurveTo(0.056, 0.01, 0.044, 0.042);
  padShape.quadraticCurveTo(0, 0.052, -0.044, 0.042);
  padShape.quadraticCurveTo(-0.056, 0.01, -0.048, -0.036);
  const hornPad = new THREE.ExtrudeGeometry(padShape, {
    depth: 0.026,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 10,
  });
  hornPad.translate(0, 0, -0.004);
  const hubRear = new THREE.CylinderGeometry(0.044, 0.046, 0.036, 22);
  hubRear.rotateX(Math.PI / 2);
  hubRear.translate(0, 0, -0.014);
  const hornPadVinylGeo = mergeTexturedParts([hornPad, hubRear], 3.5);

  // 3. Three brushed-aluminum contoured spokes (left, right, bottom)
  const spokeParts: THREE.BufferGeometry[] = [];
  for (const ang of [Math.PI, 1.72, -1.72]) {
    const s = new THREE.BoxGeometry(0.027, 0.138, 0.01);
    s.rotateZ(-ang);
    s.translate(Math.sin(ang) * 0.086, Math.cos(ang) * 0.086, -0.002);
    spokeParts.push(s);
  }
  const spokesBrushedGeo = mergeSolidParts(spokeParts);

  return { rimLeatherGeo, hornPadVinylGeo, spokesBrushedGeo };
}
