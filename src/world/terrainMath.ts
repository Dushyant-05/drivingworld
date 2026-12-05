import { RIVER_WATER_Y, queryRiver } from './riverMath';
import {
  LANDMARK_T,
  ROAD_SHOULDER_WIDTH,
  createRoadQueryResult,
  type WorldRegionId,
  roadSpline,
} from './roadSpline';

export interface PondDescriptor {
  x: number;
  z: number;
  radius: number;
  waterY: number;
}

export interface SpurRoadSpec {
  position: [number, number, number];
  rotationY: number;
  width: number;
  length: number;
  kind: 'forecourt' | 'town-street';
}

let cachedSpurSpecs: SpurRoadSpec[] | null = null;

export function getSpurRoadSpecs(): SpurRoadSpec[] {
  if (cachedSpurSpecs) return cachedSpurSpecs;
  const specs: SpurRoadSpec[] = [];

  const pumpS = roadSpline.getSampleAtT(LANDMARK_T.PETROL_PUMP);
  specs.push({
    position: [
      pumpS.point.x + pumpS.right.x * (pumpS.halfWidth + 10.5),
      pumpS.point.y - 0.02,
      pumpS.point.z + pumpS.right.z * (pumpS.halfWidth + 10.5),
    ],
    rotationY: Math.atan2(pumpS.tangent.x, pumpS.tangent.z),
    width: 22,
    length: 36,
    kind: 'forecourt',
  });

  const dhabaS = roadSpline.getSampleAtT(LANDMARK_T.HIGHWAY_DHABA);
  specs.push({
    position: [
      dhabaS.point.x - dhabaS.right.x * (dhabaS.halfWidth + 10.5),
      dhabaS.point.y - 0.02,
      dhabaS.point.z - dhabaS.right.z * (dhabaS.halfWidth + 10.5),
    ],
    rotationY: Math.atan2(dhabaS.tangent.x, dhabaS.tangent.z),
    width: 22,
    length: 36,
    kind: 'forecourt',
  });

  for (const sp of [
    { t: LANDMARK_T.TOWN_INTERSECTION_1, side: 1 as const, width: 9.2, length: 38 },
    { t: LANDMARK_T.TOWN_INTERSECTION_1, side: -1 as const, width: 9.2, length: 38 },
    { t: LANDMARK_T.TOWN_INTERSECTION_2, side: 1 as const, width: 8.6, length: 36 },
    { t: LANDMARK_T.TOWN_INTERSECTION_2, side: -1 as const, width: 8.6, length: 36 },
  ]) {
    const s = roadSpline.getSampleAtT(sp.t);
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);
    const offset = s.halfWidth + sp.length * 0.5 - 1.2;
    specs.push({
      position: [
        s.point.x + s.right.x * sp.side * offset,
        s.point.y - 0.02,
        s.point.z + s.right.z * sp.side * offset,
      ],
      rotationY: yaw + Math.PI * 0.5,
      width: sp.width,
      length: sp.length,
      kind: 'town-street',
    });
  }

  cachedSpurSpecs = specs;
  return specs;
}

// Traditional Assamese village ponds (Pukhuri) situated beside countryside & village roads
export const ASSAM_PONDS: PondDescriptor[] = [
  { x: 34, z: -95, radius: 19, waterY: 8.65 },
  { x: -42, z: -295, radius: 22, waterY: 8.85 },
  { x: -485, z: -318, radius: 24, waterY: 9.75 },
  { x: 425, z: -135, radius: 21, waterY: 9.15 },
];

// Deterministic smooth 2D value noise
function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;

  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x: number, z: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * (valueNoise2D(x * freq, z * freq) * 2 - 1);
    freq *= 2.05;
    amp *= 0.5;
  }
  return value;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function getNaturalLandscapeHeight(
  x: number,
  z: number,
  regionId: WorldRegionId,
  nearestRoadY: number,
): number {
  // Northern/Northeastern sector rises into lush Khasi & Eastern Himalayan foothills;
  // Southern/Central Brahmaputra plains stay fertile, spacious, and gently undulating.
  const northHills = smoothstep(-490, -960, z) * smoothstep(-760, -260, x);
  const neSlope = smoothstep(520, 960, x) * smoothstep(-280, -820, z) * 0.72;
  const mFactor = Math.min(1.15, northHills + neSlope);

  const rolling = fbm2D(x * 0.0032 + 2.4, z * 0.0032 - 1.9, 4);
  const ridged = Math.pow(
    1 - Math.abs(fbm2D(x * 0.0044 - 1.1, z * 0.0044 + 3.2, 3)),
    2,
  );
  const detail = fbm2D(x * 0.016, z * 0.016, 3);
  const microSlope = fbm2D(x * 0.042, z * 0.042, 2) * 0.34;

  // Outer perimeter basin hills around expanded world center (300, -150)
  const dx = (x - 300) / 1180;
  const dz = (z + 150) / 1180;
  const radial = Math.sqrt(dx * dx + dz * dz);
  const rimFactor = smoothstep(0.95, 1.42, radial);
  const ridgePeaks =
    rimFactor *
    (58 + ridged * 155 + Math.abs(fbm2D(x * 0.0038, z * 0.0038, 3)) * 62);

  const valleyBase = 9.0 + rolling * 3.8 + detail * 0.85 + microSlope;
  const mountainHeight =
    nearestRoadY * 0.45 + 21 + ridged * 52 + Math.abs(rolling) * 30 + detail * 4.5;

  let h =
    valleyBase + (mountainHeight - valleyBase) * Math.min(1, mFactor) + ridgePeaks;

  // Rolling contoured tea estate mounds in Upper Assam Tea Gardens
  if (regionId === 'tea-gardens') {
    const teaMound =
      Math.max(0, rolling) * 6.5 + Math.sin(x * 0.04 + z * 0.028) * 0.52;
    h += teaMound * 0.68;
  }

  return h;
}

export interface TerrainSample {
  height: number;
  roadDist: number;
  signedLateral: number;
  halfWidth: number;
  regionId: WorldRegionId;
  isRoadBed: boolean;
  isPaddyPlot: boolean;
  isPaddyBund: boolean;
  isTeaZone: boolean;
  isPond: boolean;
  isRiverBed: boolean;
  isRiverBank: boolean;
}

const _roadQueryScratch = createRoadQueryResult();

export function createTerrainSample(): TerrainSample {
  return {
    height: 0,
    roadDist: 0,
    signedLateral: 0,
    halfWidth: 5.4,
    regionId: 'assam-countryside',
    isRoadBed: false,
    isPaddyPlot: false,
    isPaddyBund: false,
    isTeaZone: false,
    isPond: false,
    isRiverBed: false,
    isRiverBank: false,
  };
}

export function sampleTerrainInto(
  x: number,
  z: number,
  out: TerrainSample,
): TerrainSample {
  const roadInfo = roadSpline.queryXZInto(x, z, _roadQueryScratch);
  const absLat = Math.abs(roadInfo.signedLateral);
  const dist = Math.max(absLat, roadInfo.distance * 0.96);
  const hw = roadInfo.halfWidth;
  const nt = roadInfo.t;
  const isMain = roadInfo.roadId === 'main';

  const natural = getNaturalLandscapeHeight(x, z, roadInfo.regionId, roadInfo.roadY);
  const riverQ = queryRiver(x, z);

  // Broaden flat roadside apron around Town, Toll Plaza, Petrol Pump, Dhaba, and Viewpoints
  let shoulderPad = ROAD_SHOULDER_WIDTH;
  let blendSpan = 19.0;
  const nearPetrol = isMain && Math.abs(nt - LANDMARK_T.PETROL_PUMP) < 0.022;
  const nearDhaba = isMain && Math.abs(nt - LANDMARK_T.HIGHWAY_DHABA) < 0.022;
  const nearToll = isMain && Math.abs(nt - LANDMARK_T.TOLL_PLAZA) < 0.02;
  const nearView =
    isMain &&
    (Math.abs(nt - LANDMARK_T.VIEWPOINT_1) < 0.014 ||
      Math.abs(nt - LANDMARK_T.VIEWPOINT_2) < 0.014);

  if (roadInfo.regionId === 'indian-town') {
    shoulderPad = 24.0;
    blendSpan = 22.0;
  } else if (nearPetrol || nearDhaba || nearToll) {
    shoulderPad = 25.0;
    blendSpan = 20.0;
  } else if (nearView) {
    shoulderPad = 10.5;
    blendSpan = 16.0;
  }

  const innerClear = hw + 2.6;
  const flatEnd = hw + Math.max(shoulderPad, 3.8);

  let height: number;
  let isRoadBed = false;

  const inRiverWaterSpan = riverQ.distToCenter < riverQ.halfWidth + 5.5;
  if (dist <= innerClear && !roadInfo.isBridge) {
    // Recessed cleanly below asphalt deck to prevent Z-fighting
    height = roadInfo.roadY - 0.24;
    isRoadBed = true;
  } else if (dist <= flatEnd && !roadInfo.isBridge) {
    const tSh = smoothstep(innerClear, flatEnd, dist);
    height = roadInfo.roadY - 0.20 + tSh * 0.10;
  } else {
    const blend = smoothstep(flatEnd, flatEnd + blendSpan, dist);
    const baseShoulder =
      roadInfo.isBridge && inRiverWaterSpan
        ? Math.min(roadInfo.roadY - 0.5, natural)
        : roadInfo.roadY - 0.10;
    const curveBlend = natural > baseShoulder ? Math.pow(blend, 2.2) : blend;
    height = baseShoulder + (natural - baseShoulder) * curveBlend;
  }

  // Ground paved town cross-streets & highway forecourt aprons flush against terrain
  if (!isRoadBed && !roadInfo.isBridge && !inRiverWaterSpan) {
    const spurs = getSpurRoadSpecs();
    for (let i = 0; i < spurs.length; i++) {
      const sp = spurs[i];
      const dx = x - sp.position[0];
      const dz = z - sp.position[2];
      const c = Math.cos(sp.rotationY);
      const s = Math.sin(sp.rotationY);
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      const hx = sp.width * 0.5;
      const hz = sp.length * 0.5;
      const ox = Math.max(0, Math.abs(lx) - hx);
      const oz = Math.max(0, Math.abs(lz) - hz);
      const outDist = Math.hypot(ox, oz);
      if (outDist < 4.5) {
        const flatMask = 1 - smoothstep(0.0, 4.5, outDist);
        const targetY = sp.position[1] - 0.14;
        height = height + (targetY - height) * flatMask;
      }
    }
  }

  // Carve winding Assam River & Tributary Stream smoothly (including underneath bridges!)
  let isRiverBed = false;
  let isRiverBank = false;
  if (riverQ.bankFactor > 0.005) {
    const channelBlend =
      1 - smoothstep(riverQ.halfWidth * 0.94, riverQ.halfWidth + 15, riverQ.distToCenter);
    // Keep embankment smooth near road bridge ends outside actual bridge spans
    const roadProtect =
      dist < hw + 5 && !roadInfo.isBridge
        ? 1 - smoothstep(hw + 1, hw + 5, dist)
        : 0;
    const finalCarve = channelBlend * (1 - roadProtect);
    height = height + (riverQ.bedTargetY - height) * finalCarve;
    if (riverQ.distToCenter < riverQ.halfWidth + 1.5) {
      isRiverBed = true;
    } else if (riverQ.bankFactor > 0.25 && height < RIVER_WATER_Y + 2.3) {
      isRiverBank = true;
    }
  }

  // Carve Assam village ponds (Pukhuri) smoothly into valley floor
  let isPond = false;
  for (let i = 0; i < ASSAM_PONDS.length; i++) {
    const pond = ASSAM_PONDS[i];
    const pdx = x - pond.x;
    const pdz = z - pond.z;
    const pDist = Math.sqrt(pdx * pdx + pdz * pdz);
    if (pDist < pond.radius + 7) {
      const bowl = 1 - smoothstep(pond.radius * 0.55, pond.radius + 6, pDist);
      const targetBed = pond.waterY - 1.65;
      height = height + (targetBed - height) * bowl;
      if (pDist < pond.radius + 1.5) isPond = true;
    }
  }

  // Paddy field cells & bunds in flat Assam Countryside away from roads, rivers & ponds
  let isPaddyPlot = false;
  let isPaddyBund = false;
  const isTeaZone =
    roadInfo.regionId === 'tea-gardens' && dist > hw + 5.0 && !isRiverBed && !isRiverBank;

  if (
    roadInfo.regionId === 'assam-countryside' &&
    !isTeaZone &&
    !isPond &&
    !isRiverBed &&
    !isRiverBank &&
    dist > hw + 4.5 &&
    dist < 260 &&
    height > RIVER_WATER_Y + 1.1 &&
    height < 13.0
  ) {
    const cellW = 36;
    const cellD = 44;
    const mx = (((x + 1400) % cellW) + cellW) % cellW;
    const mz = (((z + 1800) % cellD) + cellD) % cellD;
    const edgeDist = Math.min(mx, cellW - mx, mz, cellD - mz);

    isPaddyPlot = true;
    if (edgeDist < 2.2) {
      isPaddyBund = true;
      height += 0.28 * (1 - edgeDist / 2.2);
    } else {
      height -= 0.14;
    }
  }

  out.height = height;
  out.roadDist = dist;
  out.signedLateral = roadInfo.signedLateral;
  out.halfWidth = hw;
  out.regionId = roadInfo.regionId;
  out.isRoadBed = isRoadBed;
  out.isPaddyPlot = isPaddyPlot;
  out.isPaddyBund = isPaddyBund;
  out.isTeaZone = isTeaZone;
  out.isPond = isPond;
  out.isRiverBed = isRiverBed;
  out.isRiverBank = isRiverBank;
  return out;
}

const _heightSampleScratch = createTerrainSample();

export function sampleTerrain(x: number, z: number): TerrainSample {
  return sampleTerrainInto(x, z, createTerrainSample());
}

export function getTerrainHeight(x: number, z: number): number {
  return sampleTerrainInto(x, z, _heightSampleScratch).height;
}

export function getTerrainSlope(x: number, z: number): number {
  const eps = 2.0;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  const dx = (hR - hL) / (2 * eps);
  const dz = (hU - hD) / (2 * eps);
  return Math.sqrt(dx * dx + dz * dz);
}
