import * as THREE from 'three';
import { createDirtTrailQueryResult, getDirtTrailNetwork } from './dirtTrails';
import {
  LANDMARK_T,
  ROAD_SAMPLES_COUNT,
  SPEED_BREAKER_T_LIST,
  type RoadBranch,
  roadSpline,
} from './roadSpline';
import { RIVER_WATER_Y } from './riverMath';
import {
  ASSAM_PONDS,
  createTerrainSample,
  fbm2D,
  getBaseLandscapeHeight,
  getTerrainHeight,
  sampleTerrainInto,
} from './terrainMath';

export const WORLD_BOUNDS = {
  minX: -1300,
  maxX: 1900,
  minZ: -1750,
  maxZ: 1450,
  size: 3200,
  chunkSize: 400,
  chunksPerAxis: 8,
} as const;

export interface TerrainMeshBuffers {
  geometry: THREE.BufferGeometry;
  physicsVertices: Float32Array;
  physicsIndices: Uint32Array;
}

const FLAG_RIVER_BED = 1 << 0;
const FLAG_RIVER_BANK = 1 << 1;
const FLAG_POND = 1 << 2;
const FLAG_PADDY_BUND = 1 << 3;
const FLAG_PADDY_PLOT = 1 << 4;
const FLAG_TEA_ZONE = 1 << 5;
const FLAG_MOUNTAIN_REGION = 1 << 6;
const FLAG_URBAN_SHOULDER = 1 << 7;

const paddyLush = new THREE.Color('#426b26');
const paddyGold = new THREE.Color('#6f7f34');
const paddyBund = new THREE.Color('#534b34');
const teaEmerald = new THREE.Color('#1f4c22');
const valleyGrass = new THREE.Color('#355028');
const hillMeadowGrass = new THREE.Color('#42592c');
const mountainForest = new THREE.Color('#22391f');
const forestHumus = new THREE.Color('#383123');
const highlandShrub = new THREE.Color('#4c5532');
const alpineDrySedge = new THREE.Color('#625b3c');
const lateriteShoulder = new THREE.Color('#664f3c');
const dirtTrailBase = new THREE.Color('#734e36');
const dirtTrailRut = new THREE.Color('#523726');
const townDustShoulder = new THREE.Color('#645f57');
const screeTransition = new THREE.Color('#5c4f40');
const khasiRock = new THREE.Color('#595752');
const pondBankMud = new THREE.Color('#444030');
const riverSandColor = new THREE.Color('#867358');
const riverSiltColor = new THREE.Color('#524938');
const tmpColor = new THREE.Color();

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

const valleyPasture = new THREE.Color('#4a662b');
const fallowFieldSoil = new THREE.Color('#5c4f38');
const villageClearingEarth = new THREE.Color('#6b5a44');
const foothillMeadow = new THREE.Color('#4b6230');

function paintTerrainVertexColorFromPacked(
  flags: number,
  roadProx: number,
  trailFactor: number,
  rutFactor: number,
  x: number,
  y: number,
  z: number,
  slopeGrad: number,
  out: THREE.Color,
) {
  const noiseVar = fbm2D(x * 0.022, z * 0.022, 2) * 0.5 + 0.5;
  const macroPatch = fbm2D(x * 0.0065 + 3.1, z * 0.0065 - 1.7, 2) * 0.5 + 0.5;
  const groveDuff = fbm2D(x * 0.0046 - 0.7, z * 0.0046 + 1.9, 2) * 0.5 + 0.5;
  const landMosaic = fbm2D(x * 0.0038 + 6.4, z * 0.0038 - 4.8, 2) * 0.5 + 0.5;

  if (flags & FLAG_RIVER_BED) {
    out.lerpColors(riverSiltColor, riverSandColor, noiseVar * 0.55 + macroPatch * 0.20);
  } else if (flags & FLAG_RIVER_BANK) {
    out.lerpColors(riverSandColor, valleyGrass, smoothstep(0.22, 0.85, noiseVar * 0.55 + macroPatch * 0.35));
  } else if (flags & FLAG_POND) {
    out.lerpColors(pondBankMud, riverSiltColor, noiseVar * 0.45);
  } else if (flags & FLAG_PADDY_BUND) {
    out.copy(paddyBund);
  } else if (flags & FLAG_PADDY_PLOT) {
    // Natural field-by-field crop variation: lush green rice, golden mustard/ripening plots & loamy fallow beds
    if (landMosaic > 0.68) {
      out.lerpColors(paddyGold, fallowFieldSoil, smoothstep(0.68, 0.92, landMosaic) * 0.52);
    } else {
      out.lerpColors(paddyLush, paddyGold, noiseVar * 0.58 + landMosaic * 0.22);
    }
  } else if (flags & FLAG_TEA_ZONE) {
    out.lerpColors(teaEmerald, valleyGrass, noiseVar * 0.30);
  } else if ((flags & FLAG_MOUNTAIN_REGION) !== 0 || y > 22) {
    // Natural Eastern Himalayan slopes: conifer humus, sage-olive meadows & alpine sedge
    const meadowBlend = smoothstep(0.28, 0.78, macroPatch);
    out.lerpColors(mountainForest, hillMeadowGrass, meadowBlend * 0.72 + noiseVar * 0.16);
    // Warm sunlit mountain benches & foothill pasture glades on gentle terrain
    if (slopeGrad < 0.24 && y < 48 && landMosaic > 0.54) {
      out.lerp(foothillMeadow, smoothstep(0.54, 0.80, landMosaic) * 0.48);
    }
    if (groveDuff > 0.50 && slopeGrad < 0.42) {
      const duffAmt = smoothstep(0.50, 0.78, groveDuff) * 0.46;
      out.lerp(forestHumus, duffAmt);
    }
    if (y > 44) {
      const altT = smoothstep(44, 88, y);
      out.lerp(highlandShrub, altT * 0.42);
      if (y > 58 && macroPatch > 0.48) {
        out.lerp(alpineDrySedge, smoothstep(58, 95, y) * 0.38);
      }
    }
  } else {
    // Valley lowlands: blend pasture meadows, rice greens, woodland duff & warm village clearing earth
    out.lerpColors(valleyGrass, paddyLush, noiseVar * 0.34);
    if (landMosaic > 0.52 && slopeGrad < 0.22) {
      out.lerp(valleyPasture, smoothstep(0.52, 0.80, landMosaic) * 0.46);
    }
    if (macroPatch > 0.62 && slopeGrad < 0.16 && y < 18) {
      out.lerp(villageClearingEarth, smoothstep(0.62, 0.88, macroPatch) * 0.28);
    }
    if (groveDuff > 0.54) {
      out.lerp(forestHumus, smoothstep(0.54, 0.82, groveDuff) * 0.30);
    }
  }

  // Slope-driven natural erosion: soil/gravel scree bridging grassy slopes & exposed rock strata
  if (
    (flags & (FLAG_RIVER_BED | FLAG_POND | FLAG_PADDY_PLOT | FLAG_PADDY_BUND)) === 0 &&
    slopeGrad > 0.25
  ) {
    const screeT = smoothstep(0.25, 0.48, slopeGrad);
    out.lerp(screeTransition, screeT * 0.62);
    if (slopeGrad > 0.46) {
      const rockT = smoothstep(0.46, 0.78, slopeGrad);
      out.lerp(khasiRock, rockT * 0.88);
    }
  }

  // Blend red-laterite dirt track and compacted dual wheel ruts over mountain & foothill trails
  if (trailFactor > 0.02 && (flags & (FLAG_POND | FLAG_RIVER_BED)) === 0) {
    const trailT = Math.min(0.95, smoothstep(0.08, 0.85, trailFactor));
    out.lerp(dirtTrailBase, trailT);
    if (rutFactor > 0.05) {
      out.lerp(dirtTrailRut, rutFactor * trailT * 0.65);
    }
  }

  if (roadProx > 0 && (flags & (FLAG_POND | FLAG_RIVER_BED)) === 0) {
    const edgeCol = (flags & FLAG_URBAN_SHOULDER) !== 0 ? townDustShoulder : lateriteShoulder;
    out.lerp(edgeCol, Math.min(0.84, roadProx * 0.92));
  }
}

const chunkHeightCache = new Map<string, Float32Array>();
const chunkIndexCache = new Map<number, Uint32Array>();

export function getTerrainChunkCoords(x: number, z: number): [number, number] {
  const maxC = WORLD_BOUNDS.chunksPerAxis - 1;
  const cx = Math.max(
    0,
    Math.min(maxC, Math.floor((x - WORLD_BOUNDS.minX) / WORLD_BOUNDS.chunkSize)),
  );
  const cz = Math.max(
    0,
    Math.min(maxC, Math.floor((z - WORLD_BOUNDS.minZ) / WORLD_BOUNDS.chunkSize)),
  );
  return [cx, cz];
}

function getSharedChunkIndices(segsPerChunk: number): Uint32Array {
  const existing = chunkIndexCache.get(segsPerChunk);
  if (existing) return existing;

  const cols = segsPerChunk + 1;
  const indices = new Uint32Array(segsPerChunk * segsPerChunk * 6);
  let ptr = 0;
  for (let r = 0; r < segsPerChunk; r++) {
    for (let c = 0; c < segsPerChunk; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;

      indices[ptr++] = a;
      indices[ptr++] = d;
      indices[ptr++] = b;

      indices[ptr++] = b;
      indices[ptr++] = d;
      indices[ptr++] = e;
    }
  }
  chunkIndexCache.set(segsPerChunk, indices);
  return indices;
}

export function getOrBuildChunkHeights(
  cx: number,
  cz: number,
  segsPerChunk = 72,
): Float32Array {
  const key = `${cx}_${cz}_${segsPerChunk}`;
  const cached = chunkHeightCache.get(key);
  if (cached) return cached;

  const { minX, minZ, chunkSize } = WORLD_BOUNDS;
  const x0 = minX + cx * chunkSize;
  const z0 = minZ + cz * chunkSize;
  const cols = segsPerChunk + 1;
  const heights = new Float32Array(cols * cols);

  for (let r = 0; r < cols; r++) {
    const z = z0 + (r / segsPerChunk) * chunkSize;
    for (let c = 0; c < cols; c++) {
      const x = x0 + (c / segsPerChunk) * chunkSize;
      heights[r * cols + c] = getTerrainHeight(x, z);
    }
  }

  chunkHeightCache.set(key, heights);
  return heights;
}

export function buildTerrainChunkPhysicsBuffers(
  cx: number,
  cz: number,
  segsPerChunk = 72,
): {
  vertices: Float32Array;
  indices: Uint32Array;
} {
  const { minX, minZ, chunkSize } = WORLD_BOUNDS;
  const x0 = minX + cx * chunkSize;
  const z0 = minZ + cz * chunkSize;
  const cols = segsPerChunk + 1;
  const heights = getOrBuildChunkHeights(cx, cz, segsPerChunk);
  const vertices = new Float32Array(cols * cols * 3);

  for (let r = 0; r < cols; r++) {
    const z = z0 + (r / segsPerChunk) * chunkSize;
    for (let c = 0; c < cols; c++) {
      const x = x0 + (c / segsPerChunk) * chunkSize;
      const idx = r * cols + c;
      vertices[idx * 3] = x;
      vertices[idx * 3 + 1] = heights[idx];
      vertices[idx * 3 + 2] = z;
    }
  }

  return {
    vertices,
    indices: getSharedChunkIndices(segsPerChunk),
  };
}

const _chunkSampleScratch = createTerrainSample();

function computeChunkNormalsAndColors(
  cx: number,
  cz: number,
  segsPerChunk: number,
  cachedHeights: Float32Array,
  normals: Float32Array,
  colors: Float32Array,
  flags: Uint8Array,
  roadProx: Float32Array,
  trailFactor: Float32Array,
  rutFactor: Float32Array,
  rStart: number,
  rEnd: number,
) {
  const { minX, minZ, chunkSize } = WORLD_BOUNDS;
  const x0 = minX + cx * chunkSize;
  const z0 = minZ + cz * chunkSize;
  const cols = segsPerChunk + 1;
  const step = chunkSize / segsPerChunk;
  const twoStep = 2 * step;
  const normEps = 2.6;
  const twoEps = 2 * normEps;

  for (let r = rStart; r <= rEnd; r++) {
    const z = z0 + (r / segsPerChunk) * chunkSize;
    const isRowEdge = r === 0 || r === segsPerChunk;
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const x = x0 + (c / segsPerChunk) * chunkSize;
      const isEdge = isRowEdge || c === 0 || c === segsPerChunk;
      let nx: number;
      let ny: number;
      let nz: number;
      if (isEdge) {
        const hL = getTerrainHeight(x - normEps, z);
        const hR = getTerrainHeight(x + normEps, z);
        const hD = getTerrainHeight(x, z - normEps);
        const hU = getTerrainHeight(x, z + normEps);
        nx = hL - hR;
        ny = twoEps;
        nz = hD - hU;
      } else {
        const hL = cachedHeights[idx - 1];
        const hR = cachedHeights[idx + 1];
        const hD = cachedHeights[idx - cols];
        const hU = cachedHeights[idx + cols];
        nx = hL - hR;
        ny = twoStep;
        nz = hD - hU;
      }
      const invN = 1 / Math.hypot(nx, ny, nz);
      const nnx = nx * invN;
      const nny = ny * invN;
      const nnz = nz * invN;
      normals[idx * 3] = nnx;
      normals[idx * 3 + 1] = nny;
      normals[idx * 3 + 2] = nnz;

      const slopeGrad = Math.hypot(nnx, nnz) / Math.max(0.12, nny);
      paintTerrainVertexColorFromPacked(
        flags[idx],
        roadProx[idx],
        trailFactor[idx],
        rutFactor[idx],
        x,
        cachedHeights[idx],
        z,
        slopeGrad,
        tmpColor,
      );
      colors[idx * 3] = tmpColor.r;
      colors[idx * 3 + 1] = tmpColor.g;
      colors[idx * 3 + 2] = tmpColor.b;
    }
  }
}

export interface IncrementalTerrainChunkBuilder {
  cx: number;
  cz: number;
  key: string;
  segsPerChunk: number;
  cols: number;
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  uvs: Float32Array;
  cachedHeights: Float32Array;
  flags: Uint8Array;
  roadProx: Float32Array;
  trailFactor: Float32Array;
  rutFactor: Float32Array;
  shoreWet: Float32Array;
  sampleRow: number;
  normalRow: number;
}

export function createIncrementalTerrainChunkBuilder(
  cx: number,
  cz: number,
  segsPerChunk = 48,
): IncrementalTerrainChunkBuilder {
  const cols = segsPerChunk + 1;
  const vertCount = cols * cols;
  return {
    cx,
    cz,
    key: `${cx}_${cz}`,
    segsPerChunk,
    cols,
    positions: new Float32Array(vertCount * 3),
    normals: new Float32Array(vertCount * 3),
    colors: new Float32Array(vertCount * 3),
    uvs: new Float32Array(vertCount * 2),
    cachedHeights: new Float32Array(vertCount),
    flags: new Uint8Array(vertCount),
    roadProx: new Float32Array(vertCount),
    trailFactor: new Float32Array(vertCount),
    rutFactor: new Float32Array(vertCount),
    shoreWet: new Float32Array(vertCount),
    sampleRow: 0,
    normalRow: 0,
  };
}

function packVertexSample(
  sample: ReturnType<typeof createTerrainSample>,
  x: number,
  z: number,
  idx: number,
  flags: Uint8Array,
  roadProx: Float32Array,
  trailFactor: Float32Array,
  rutFactor: Float32Array,
  shoreWet: Float32Array,
) {
  let f = 0;
  if (sample.isRiverBed) f |= FLAG_RIVER_BED;
  if (sample.isRiverBank) f |= FLAG_RIVER_BANK;
  if (sample.isPond) f |= FLAG_POND;
  if (sample.isPaddyBund) f |= FLAG_PADDY_BUND;
  if (sample.isPaddyPlot) f |= FLAG_PADDY_PLOT;
  if (sample.isTeaZone) f |= FLAG_TEA_ZONE;
  if (sample.regionId === 'northeast-mountains') f |= FLAG_MOUNTAIN_REGION;
  if (sample.regionId === 'indian-town' || sample.regionId === 'indian-highway') {
    f |= FLAG_URBAN_SHOULDER;
  }
  flags[idx] = f;
  roadProx[idx] = Math.max(0, 1 - (sample.roadDist - sample.halfWidth) / 5.5);
  trailFactor[idx] = sample.trailFactor;
  rutFactor[idx] = sample.dirtTrackRut;

  let wet = 0;
  if (sample.isPond) {
    let pondY = 8.85;
    let bestD2 = Infinity;
    for (let i = 0; i < ASSAM_PONDS.length; i++) {
      const p = ASSAM_PONDS[i];
      const dx = x - p.x;
      const dz = z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        pondY = p.waterY;
      }
    }
    wet = 1 - smoothstep(-0.1, 1.15, sample.height - pondY);
  } else if (sample.isRiverBed || sample.isRiverBank) {
    wet = 1 - smoothstep(-0.15, 1.35, sample.height - RIVER_WATER_Y);
  }
  shoreWet[idx] = wet;
}

export function stepIncrementalTerrainChunkBuilder(
  b: IncrementalTerrainChunkBuilder,
  budgetMs = 2.2,
): THREE.BufferGeometry | null {
  const { minX, minZ, chunkSize, size } = WORLD_BOUNDS;
  const x0 = minX + b.cx * chunkSize;
  const z0 = minZ + b.cz * chunkSize;
  const cols = b.cols;
  const invSpan = 1 / size;
  const tStart = performance.now();

  while (b.sampleRow < cols) {
    const r = b.sampleRow;
    const z = z0 + (r / b.segsPerChunk) * chunkSize;
    const v = (z - minZ) * invSpan;
    for (let c = 0; c < cols; c++) {
      const x = x0 + (c / b.segsPerChunk) * chunkSize;
      const u = (x - minX) * invSpan;
      const idx = r * cols + c;
      const sample = sampleTerrainInto(x, z, _chunkSampleScratch);
      const y = sample.height;
      b.cachedHeights[idx] = y;

      b.positions[idx * 3] = x;
      b.positions[idx * 3 + 1] = y;
      b.positions[idx * 3 + 2] = z;

      b.uvs[idx * 2] = u;
      b.uvs[idx * 2 + 1] = v;

      packVertexSample(
        sample,
        x,
        z,
        idx,
        b.flags,
        b.roadProx,
        b.trailFactor,
        b.rutFactor,
        b.shoreWet,
      );
    }
    b.sampleRow++;
    if (b.sampleRow < cols && (b.sampleRow & 3) === 0 && performance.now() - tStart >= budgetMs) {
      return null;
    }
  }

  while (b.normalRow < cols) {
    const rEnd = Math.min(cols - 1, b.normalRow + 7);
    computeChunkNormalsAndColors(
      b.cx,
      b.cz,
      b.segsPerChunk,
      b.cachedHeights,
      b.normals,
      b.colors,
      b.flags,
      b.roadProx,
      b.trailFactor,
      b.rutFactor,
      b.normalRow,
      rEnd,
    );
    b.normalRow = rEnd + 1;
    if (b.normalRow < cols && performance.now() - tStart >= budgetMs) {
      return null;
    }
  }

  chunkHeightCache.set(`${b.cx}_${b.cz}_${b.segsPerChunk}`, b.cachedHeights);
  const indices = getSharedChunkIndices(b.segsPerChunk);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(b.positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(b.normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(b.colors, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(b.uvs, 2));
  geometry.setAttribute('aShoreWet', new THREE.BufferAttribute(b.shoreWet, 1));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Builds a single seamless 400m x 400m visual terrain chunk with zero height,
 * UV, color, or lighting seams. Interior normals reuse cached grid heights.
 */
export function buildTerrainChunkGeometry(
  cx: number,
  cz: number,
  segsPerChunk = 48,
): THREE.BufferGeometry {
  const { minX, minZ, chunkSize } = WORLD_BOUNDS;
  const x0 = minX + cx * chunkSize;
  const z0 = minZ + cz * chunkSize;

  const cols = segsPerChunk + 1;
  const rows = segsPerChunk + 1;
  const vertCount = cols * rows;

  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const cachedHeights = new Float32Array(vertCount);
  const flags = new Uint8Array(vertCount);
  const roadProx = new Float32Array(vertCount);
  const trailFactor = new Float32Array(vertCount);
  const rutFactor = new Float32Array(vertCount);
  const shoreWet = new Float32Array(vertCount);

  const invSpan = 1 / WORLD_BOUNDS.size;

  for (let r = 0; r < rows; r++) {
    const z = z0 + (r / segsPerChunk) * chunkSize;
    const v = (z - minZ) * invSpan;
    for (let c = 0; c < cols; c++) {
      const x = x0 + (c / segsPerChunk) * chunkSize;
      const u = (x - minX) * invSpan;

      const idx = r * cols + c;
      const sample = sampleTerrainInto(x, z, _chunkSampleScratch);
      const y = sample.height;
      cachedHeights[idx] = y;

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;

      packVertexSample(sample, x, z, idx, flags, roadProx, trailFactor, rutFactor, shoreWet);
    }
  }

  computeChunkNormalsAndColors(
    cx,
    cz,
    segsPerChunk,
    cachedHeights,
    normals,
    colors,
    flags,
    roadProx,
    trailFactor,
    rutFactor,
    0,
    rows - 1,
  );

  chunkHeightCache.set(`${cx}_${cz}_${segsPerChunk}`, cachedHeights);

  const indices = getSharedChunkIndices(segsPerChunk);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('aShoreWet', new THREE.BufferAttribute(shoreWet, 1));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Full-world physics terrain heightfield mesh for Rapier static collision.
 */
export function buildTerrainPhysicsData(): {
  physicsVertices: Float32Array;
  physicsIndices: Uint32Array;
} {
  const segX = 224;
  const segZ = 224;
  const cols = segX + 1;
  const rows = segZ + 1;
  const vertCount = cols * rows;
  const { minX, minZ, size } = WORLD_BOUNDS;

  const physicsVertices = new Float32Array(vertCount * 3);
  for (let r = 0; r < rows; r++) {
    const z = minZ + (r / segZ) * size;
    for (let c = 0; c < cols; c++) {
      const x = minX + (c / segX) * size;
      const idx = r * cols + c;
      const y = getTerrainHeight(x, z);
      physicsVertices[idx * 3] = x;
      physicsVertices[idx * 3 + 1] = y;
      physicsVertices[idx * 3 + 2] = z;
    }
  }

  const physicsIndices = new Uint32Array(segX * segZ * 6);
  let ptr = 0;
  for (let r = 0; r < segZ; r++) {
    for (let c = 0; c < segX; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;

      physicsIndices[ptr++] = a;
      physicsIndices[ptr++] = d;
      physicsIndices[ptr++] = b;

      physicsIndices[ptr++] = b;
      physicsIndices[ptr++] = d;
      physicsIndices[ptr++] = e;
    }
  }

  return { physicsVertices, physicsIndices };
}

export function buildTerrainMeshData(): TerrainMeshBuffers {
  const { physicsVertices, physicsIndices } = buildTerrainPhysicsData();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(physicsVertices, 3));
  geometry.setIndex(new THREE.BufferAttribute(physicsIndices, 1));
  return {
    geometry,
    physicsVertices,
    physicsIndices,
  };
}

const _guardrailTrailScratch = createDirtTrailQueryResult();

export function shouldHaveGuardrailOnRoad(
  road: RoadBranch,
  sampleIndex: number,
  side: -1 | 1,
): boolean {
  const s = road.samples[sampleIndex];
  const nt = s.t;

  // Never place a guardrail across an intersection / junction opening!
  for (let j = 0; j < roadSpline.junctions.length; j++) {
    const junc = roadSpline.junctions[j];
    const dx = s.point.x - junc.x;
    const dz = s.point.z - junc.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < junc.radius * junc.radius) {
      if (road.id === 'main') {
        if (side === junc.side || dSq < 11 * 11) return false;
      } else if (road.id === junc.branchId) {
        return false;
      }
    }
  }

  // Always protect bridges on both sides (or parapet handles them visually)
  if (s.isBridge) return true;

  // Open generous access openings wherever an off-road dirt trail branches off a paved road
  const dirtTrails = getDirtTrailNetwork(getBaseLandscapeHeight);
  const trailEntryX = s.point.x + s.right.x * side * (s.halfWidth + 4.5);
  const trailEntryZ = s.point.z + s.right.z * side * (s.halfWidth + 4.5);
  const trailQ = dirtTrails.queryXZInto(trailEntryX, trailEntryZ, _guardrailTrailScratch);
  if (trailQ.distance < 15.0) return false;

  if (road.id === 'main') {
    if (Math.abs(nt - LANDMARK_T.TOLL_PLAZA) < 0.0045) return false;
    if (side === 1 && Math.abs(nt - LANDMARK_T.PETROL_PUMP) < 0.016) return false;
    if (side === -1 && Math.abs(nt - LANDMARK_T.HIGHWAY_DHABA) < 0.016) return false;
    if (
      side === 1 &&
      (Math.abs(nt - LANDMARK_T.VIEWPOINT_1) < 0.012 ||
        Math.abs(nt - LANDMARK_T.VIEWPOINT_2) < 0.012)
    ) {
      return false;
    }
    if (s.regionId === 'indian-town') return false;
    // Open scenic paddy fields & riverside shoulders in countryside
    if (nt >= 0.01 && nt <= 0.095 && side === -1) return false;
    if (s.regionId === 'riverside' && side === 1) return false;

    // On mountain & tea-hill stretches, guard steep valley drop-offs and exposed outer bends while leaving gentle slopes open
    if (s.regionId === 'northeast-mountains' || s.regionId === 'tea-gardens') {
      const outerX = s.point.x + s.right.x * side * (s.halfWidth + 22.0);
      const outerZ = s.point.z + s.right.z * side * (s.halfWidth + 22.0);
      const outerY = getBaseLandscapeHeight(outerX, outerZ);
      const isOuterBend = side * s.curvature < -0.028;
      return outerY < s.point.y - (isOuterBend ? 3.6 : 4.8);
    }
    return true;
  }

  // Secondary roads: protect steep outer cliff drops & sharp exposed hill bends; leave grassy hillsides & trailheads open
  if (road.id === 'hill-valley-connector' || s.point.y > 14.5) {
    const outerX = s.point.x + s.right.x * side * (s.halfWidth + 22.0);
    const outerZ = s.point.z + s.right.z * side * (s.halfWidth + 22.0);
    const outerY = getBaseLandscapeHeight(outerX, outerZ);
    const isOuterBend = side * s.curvature < -0.028;
    return outerY < s.point.y - (isOuterBend ? 3.6 : 4.8);
  }
  return false;
}

export function shouldHaveGuardrailAt(t: number, side: -1 | 1): boolean {
  const idx = Math.floor((((t % 1) + 1) % 1) * ROAD_SAMPLES_COUNT) % ROAD_SAMPLES_COUNT;
  return shouldHaveGuardrailOnRoad(roadSpline.getRoad('main'), idx, side);
}

export function buildGuardrailColliderData(): {
  vertices: Float32Array;
  indices: Uint32Array;
} {
  const vertices: number[] = [];
  const indices: number[] = [];

  for (const road of roadSpline.roads) {
    const count = road.samples.length;
    const segCount = road.closed ? count : count - 1;

    for (const side of [-1, 1] as const) {
      const baseVertex = vertices.length / 3;
      const vertSteps = road.closed ? count + 1 : count;

      for (let i = 0; i < vertSteps; i++) {
        const s = road.samples[i % count];
        const railOffset = s.halfWidth + 0.62;
        const x = s.point.x + s.right.x * side * railOffset;
        const z = s.point.z + s.right.z * side * railOffset;
        const yBottom = s.point.y - 1.2;
        const yTop = s.point.y + 3.2;
        vertices.push(x, yBottom, z);
        vertices.push(x, yTop, z);
      }

      for (let i = 0; i < segCount; i++) {
        if (!shouldHaveGuardrailOnRoad(road, i, side)) continue;
        const a = baseVertex + i * 2;
        const b = baseVertex + i * 2 + 1;
        const c = baseVertex + (i + 1) * 2;
        const d = baseVertex + (i + 1) * 2 + 1;
        if (side === 1) {
          indices.push(a, b, c, b, d, c);
        } else {
          indices.push(a, c, b, b, c, d);
        }

        // Flared outward terminal wings at guardrail openings
        const prevIdx = road.closed ? (i - 1 + count) % count : Math.max(0, i - 1);
        const nextIdx = road.closed ? (i + 1) % count : Math.min(segCount - 1, i + 1);
        const hasPrev =
          (road.closed || i > 0) && shouldHaveGuardrailOnRoad(road, prevIdx, side);
        const hasNext =
          (road.closed || i < segCount - 1) &&
          shouldHaveGuardrailOnRoad(road, nextIdx, side);

        if (!hasPrev) {
          const s0 = road.samples[i];
          const flareOff = s0.halfWidth + 1.55;
          const fx = s0.point.x + s0.right.x * side * flareOff - s0.tangent.x * 1.1;
          const fz = s0.point.z + s0.right.z * side * flareOff - s0.tangent.z * 1.1;
          const vBase = vertices.length / 3;
          vertices.push(fx, s0.point.y - 1.2, fz);
          vertices.push(fx, s0.point.y + 3.2, fz);
          if (side === 1) {
            indices.push(vBase, vBase + 1, a, vBase + 1, b, a);
          } else {
            indices.push(vBase, a, vBase + 1, vBase + 1, a, b);
          }
        }
        if (!hasNext) {
          const s1 = road.samples[(i + 1) % count];
          const flareOff = s1.halfWidth + 1.55;
          const fx = s1.point.x + s1.right.x * side * flareOff + s1.tangent.x * 1.1;
          const fz = s1.point.z + s1.right.z * side * flareOff + s1.tangent.z * 1.1;
          const vBase = vertices.length / 3;
          vertices.push(fx, s1.point.y - 1.2, fz);
          vertices.push(fx, s1.point.y + 3.2, fz);
          if (side === 1) {
            indices.push(c, d, vBase, d, vBase + 1, vBase);
          } else {
            indices.push(c, vBase, d, d, vBase, vBase + 1);
          }
        }
      }
    }
  }

  return {
    vertices: new Float32Array(vertices),
    indices: new Uint32Array(indices),
  };
}

export function getMedianIntervals(): [number, number][] {
  // Region C Concrete Median on NH-37, cleanly paused across Toll Plaza (0.695) and Riverside junction (0.7311)
  return [
    [Math.floor(0.576 * ROAD_SAMPLES_COUNT), Math.floor(0.684 * ROAD_SAMPLES_COUNT)],
    [Math.floor(0.706 * ROAD_SAMPLES_COUNT), Math.floor(0.724 * ROAD_SAMPLES_COUNT)],
    [Math.floor(0.738 * ROAD_SAMPLES_COUNT), Math.floor(0.778 * ROAD_SAMPLES_COUNT)],
  ];
}

export function buildMedianColliderData(): {
  vertices: Float32Array;
  indices: Uint32Array;
} {
  const halfMedW = 0.42;
  const vertices: number[] = [];
  const indices: number[] = [];

  for (const [startIdx, endIdx] of getMedianIntervals()) {
    for (const side of [-1, 1] as const) {
      const base = vertices.length / 3;
      for (let i = startIdx; i <= endIdx; i++) {
        const s = roadSpline.samples[i % ROAD_SAMPLES_COUNT];
        const x = s.point.x + s.right.x * side * halfMedW;
        const z = s.point.z + s.right.z * side * halfMedW;
        vertices.push(x, s.point.y - 0.35, z);
        vertices.push(x, s.point.y + 1.35, z);
      }

      const span = endIdx - startIdx;
      for (let k = 0; k < span; k++) {
        const a = base + k * 2;
        const b = base + k * 2 + 1;
        const c = base + (k + 1) * 2;
        const d = base + (k + 1) * 2 + 1;
        if (side === 1) {
          indices.push(a, c, b, b, c, d);
        } else {
          indices.push(a, b, c, b, d, c);
        }
      }
    }

    const sStart = roadSpline.samples[startIdx % ROAD_SAMPLES_COUNT];
    const sEnd = roadSpline.samples[endIdx % ROAD_SAMPLES_COUNT];

    const startCapBase = vertices.length / 3;
    const startTipX = sStart.point.x - sStart.tangent.x * 0.9;
    const startTipZ = sStart.point.z - sStart.tangent.z * 0.9;
    vertices.push(
      sStart.point.x - sStart.right.x * halfMedW, sStart.point.y - 0.35, sStart.point.z - sStart.right.z * halfMedW,
      sStart.point.x - sStart.right.x * halfMedW, sStart.point.y + 1.35, sStart.point.z - sStart.right.z * halfMedW,
      startTipX, sStart.point.y - 0.35, startTipZ,
      startTipX, sStart.point.y + 1.35, startTipZ,
      sStart.point.x + sStart.right.x * halfMedW, sStart.point.y - 0.35, sStart.point.z + sStart.right.z * halfMedW,
      sStart.point.x + sStart.right.x * halfMedW, sStart.point.y + 1.35, sStart.point.z + sStart.right.z * halfMedW,
    );
    indices.push(
      startCapBase + 0, startCapBase + 1, startCapBase + 2,
      startCapBase + 1, startCapBase + 3, startCapBase + 2,
      startCapBase + 2, startCapBase + 3, startCapBase + 4,
      startCapBase + 3, startCapBase + 5, startCapBase + 4,
    );

    const endCapBase = vertices.length / 3;
    const endTipX = sEnd.point.x + sEnd.tangent.x * 0.9;
    const endTipZ = sEnd.point.z + sEnd.tangent.z * 0.9;
    vertices.push(
      sEnd.point.x + sEnd.right.x * halfMedW, sEnd.point.y - 0.35, sEnd.point.z + sEnd.right.z * halfMedW,
      sEnd.point.x + sEnd.right.x * halfMedW, sEnd.point.y + 1.35, sEnd.point.z + sEnd.right.z * halfMedW,
      endTipX, sEnd.point.y - 0.35, endTipZ,
      endTipX, sEnd.point.y + 1.35, endTipZ,
      sEnd.point.x - sEnd.right.x * halfMedW, sEnd.point.y - 0.35, sEnd.point.z - sEnd.right.z * halfMedW,
      sEnd.point.x - sEnd.right.x * halfMedW, sEnd.point.y + 1.35, sEnd.point.z - sEnd.right.z * halfMedW,
    );
    indices.push(
      endCapBase + 0, endCapBase + 1, endCapBase + 2,
      endCapBase + 1, endCapBase + 3, endCapBase + 2,
      endCapBase + 2, endCapBase + 3, endCapBase + 4,
      endCapBase + 3, endCapBase + 5, endCapBase + 4,
    );
  }

  return {
    vertices: new Float32Array(vertices),
    indices: new Uint32Array(indices),
  };
}

export interface SpeedBreakerBox {
  position: [number, number, number];
  quaternion: [number, number, number, number];
  halfExtents: [number, number, number];
  width: number;
}

export function getSpeedBreakerPlacements(): SpeedBreakerBox[] {
  const list: SpeedBreakerBox[] = [];
  const specs: { roadId: 'main' | 'rural-tea-link'; t: number }[] = [
    ...SPEED_BREAKER_T_LIST.map((t) => ({ roadId: 'main' as const, t })),
    { roadId: 'rural-tea-link', t: 0.45 },
  ];

  for (const spec of specs) {
    const s = roadSpline.getSampleAtT(spec.t, spec.roadId);
    const m = new THREE.Matrix4();
    const fwd = s.tangent.clone().normalize();
    const right = s.right.clone().normalize();
    const orthoUp = new THREE.Vector3().crossVectors(right, fwd).normalize();
    m.makeBasis(right, orthoUp, fwd.clone().negate());
    const q = new THREE.Quaternion().setFromRotationMatrix(m);
    const width = s.halfWidth * 1.92;
    list.push({
      position: [s.point.x, s.point.y + 0.02, s.point.z],
      quaternion: [q.x, q.y, q.z, q.w],
      halfExtents: [width * 0.5, 0.035, 0.55],
      width,
    });
  }
  return list;
}
