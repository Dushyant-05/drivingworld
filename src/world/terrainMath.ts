import { createDirtTrailQueryResult, getDirtTrailNetwork } from './dirtTrails';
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
  cosY: number;
  sinY: number;
  width: number;
  length: number;
  kind: 'forecourt' | 'town-street';
}

let cachedSpurSpecs: SpurRoadSpec[] | null = null;

export function getSpurRoadSpecs(): SpurRoadSpec[] {
  if (cachedSpurSpecs) return cachedSpurSpecs;
  const specs: SpurRoadSpec[] = [];

  const pumpS = roadSpline.getSampleAtT(LANDMARK_T.PETROL_PUMP);
  const pumpYaw = Math.atan2(pumpS.tangent.x, pumpS.tangent.z);
  specs.push({
    position: [
      pumpS.point.x + pumpS.right.x * (pumpS.halfWidth + 10.5),
      pumpS.point.y - 0.02,
      pumpS.point.z + pumpS.right.z * (pumpS.halfWidth + 10.5),
    ],
    rotationY: pumpYaw,
    cosY: Math.cos(pumpYaw),
    sinY: Math.sin(pumpYaw),
    width: 22,
    length: 36,
    kind: 'forecourt',
  });

  const dhabaS = roadSpline.getSampleAtT(LANDMARK_T.HIGHWAY_DHABA);
  const dhabaYaw = Math.atan2(dhabaS.tangent.x, dhabaS.tangent.z);
  specs.push({
    position: [
      dhabaS.point.x - dhabaS.right.x * (dhabaS.halfWidth + 10.5),
      dhabaS.point.y - 0.02,
      dhabaS.point.z - dhabaS.right.z * (dhabaS.halfWidth + 10.5),
    ],
    rotationY: dhabaYaw,
    cosY: Math.cos(dhabaYaw),
    sinY: Math.sin(dhabaYaw),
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
    const rotY = yaw + Math.PI * 0.5;
    const offset = s.halfWidth + sp.length * 0.5 - 1.2;
    specs.push({
      position: [
        s.point.x + s.right.x * sp.side * offset,
        s.point.y - 0.02,
        s.point.z + s.right.z * sp.side * offset,
      ],
      rotationY: rotY,
      cosY: Math.cos(rotY),
      sinY: Math.sin(rotY),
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

function fbm2D(x: number, z: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    const sx = x * freq;
    const sz = z * freq;
    const ix = Math.floor(sx);
    const iz = Math.floor(sz);
    const fx = sx - ix;
    const fz = sz - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uz = fz * fz * (3 - 2 * fz);
    const base = ix * 127.1 + iz * 311.7;
    const n00 = Math.sin(base) * 43758.5453123;
    const a = n00 - Math.floor(n00);
    const n10 = Math.sin(base + 127.1) * 43758.5453123;
    const b = n10 - Math.floor(n10);
    const n01 = Math.sin(base + 311.7) * 43758.5453123;
    const c = n01 - Math.floor(n01);
    const n11 = Math.sin(base + 438.8) * 43758.5453123;
    const d = n11 - Math.floor(n11);
    const vn = a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
    value += amp * (vn * 2 - 1);
    freq *= 2.05;
    amp *= 0.5;
  }
  return value;
}

export { fbm2D };

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Pure continuous Assam & Meghalaya topography free of road-Voronoi discontinuities:
 * - Southern/central Brahmaputra floodplains with gentle rolling contours
 * - Northern & northeastern Khasi/Karbi layered ridges, domain-warped rounded domes,
 *   terraced plateau benches, and soft natural erosion gullies
 * - Smooth outer valley rim framing the basin without vertical cliffs inside playable bounds
 */
export function getBaseLandscapeHeight(x: number, z: number): number {
  const northFoothill = smoothstep(-290, -1380, z);
  const westShoulder = smoothstep(-1300, -560, x);
  const eastPlainsFade = 1 - smoothstep(760, 1320, x) * 0.45 * (1 - smoothstep(-620, -1100, z));
  const karbiHump =
    (1 - smoothstep(220, 680, Math.hypot(x - 390, z + 610))) * 0.42 +
    (1 - smoothstep(260, 740, Math.hypot(x - 820, z + 780))) * 0.55;
  const hillMask = Math.min(1.15, Math.max(northFoothill * westShoulder * eastPlainsFade, karbiHump));

  const dx = (x - 300) / 1280;
  const dz = (z + 150) / 1280;
  const radial = Math.sqrt(dx * dx + dz * dz);
  const rimFactor = smoothstep(1.02, 1.58, radial);

  const rolling = fbm2D(x * 0.0028 + 2.4, z * 0.0028 - 1.9, 4);
  const detail = fbm2D(x * 0.013, z * 0.013, 3);
  const microSlope = fbm2D(x * 0.038, z * 0.038, 2) * 0.30;
  const valleyBase = 9.2 + rolling * 2.8 + detail * 0.65 + microSlope;

  let h = valleyBase;

  if (hillMask > 0 || rimFactor > 0) {
    // Smooth domain warping breaks up axis-aligned ridges into natural meandering spurs & saddles
    const warpX = fbm2D(x * 0.0017 + 4.1, z * 0.0017 - 2.3, 3) * 140;
    const warpZ = fbm2D(x * 0.0017 - 3.7, z * 0.0017 + 1.9, 3) * 140;
    const wx = x + warpX;
    const wz = z + warpZ;

    // Rounded Meghalaya hill domes & soft crests (C1 continuous, no sharp |fbm| cusps)
    const macroRaw = 0.5 + 0.5 * fbm2D(wx * 0.0022 + 1.2, wz * 0.0022 + 0.8, 4);
    const domeRelief = macroRaw * macroRaw * (3 - 2 * macroRaw);
    const ridgeNoise = fbm2D(wx * 0.0044 - 2.1, wz * 0.0044 + 3.4, 3);
    const roundedRidge = Math.max(0, 1 - Math.sqrt(ridgeNoise * ridgeNoise + 0.085)) * 1.15;

    if (hillMask > 0) {
      const ridgeCrag = fbm2D(wx * 0.021 + 5.7, wz * 0.021 - 4.1, 2);
      const rawHills = domeRelief * 46 + roundedRidge * 28;
      const terracedHills = rawHills + Math.sin(rawHills * 0.24) * 1.3;
      const gullyNoise = fbm2D(wx * 0.0054 + 7.2, wz * 0.0054 - 5.1, 2);
      const gullyCarve = Math.exp(-(gullyNoise * gullyNoise) / 0.042) * 6.8;

      const mountainTarget =
        17.0 +
        northFoothill * 31.0 +
        (terracedHills - gullyCarve) * (0.45 + hillMask * 0.68) +
        detail * 2.3 +
        ridgeCrag * (0.55 * Math.min(1, hillMask));

      h += (mountainTarget - valleyBase) * Math.min(1, hillMask);
    }

    if (rimFactor > 0) {
      h += rimFactor * (52 + domeRelief * 84 + roundedRidge * 46 + detail * 3.2);
    }
  }

  // Continuous rolling tea estate mounds around Upper Assam Tea Gardens (-560, -640)
  if (x > -940 && x < -180 && z > -1020 && z < -260) {
    const teaZoneMask = 1 - smoothstep(160, 380, Math.hypot(x + 560, z + 640));
    if (teaZoneMask > 0.001) {
      const teaMound =
        Math.max(0, rolling) * 4.6 + Math.sin(x * 0.036 + z * 0.025) * 0.42;
      h += teaZoneMask * teaMound;
    }
  }

  return h;
}

export function getNaturalLandscapeHeight(
  x: number,
  z: number,
  _regionId?: WorldRegionId,
  _nearestRoadY?: number,
): number {
  return getBaseLandscapeHeight(x, z);
}

export interface TerrainSample {
  height: number;
  roadDist: number;
  signedLateral: number;
  halfWidth: number;
  regionId: WorldRegionId;
  isRoadBed: boolean;
  isDirtTrail: boolean;
  trailFactor: number;
  dirtTrackRut: number;
  isPaddyPlot: boolean;
  isPaddyBund: boolean;
  isTeaZone: boolean;
  isPond: boolean;
  isRiverBed: boolean;
  isRiverBank: boolean;
}

const _roadQueryScratch = createRoadQueryResult();
const _trailQueryScratch = createDirtTrailQueryResult();

export function createTerrainSample(): TerrainSample {
  return {
    height: 0,
    roadDist: 0,
    signedLateral: 0,
    halfWidth: 5.4,
    regionId: 'assam-countryside',
    isRoadBed: false,
    isDirtTrail: false,
    trailFactor: 0,
    dirtTrackRut: 0,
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

  const riverQ = queryRiver(x, z);

  // Broaden flat roadside apron around Town, Toll Plaza, Petrol Pump, Dhaba, and Viewpoints
  let shoulderPad = ROAD_SHOULDER_WIDTH;

  const nearPetrol = isMain && Math.abs(nt - LANDMARK_T.PETROL_PUMP) < 0.022;
  const nearDhaba = isMain && Math.abs(nt - LANDMARK_T.HIGHWAY_DHABA) < 0.022;
  const nearToll = isMain && Math.abs(nt - LANDMARK_T.TOLL_PLAZA) < 0.02;
  const nearView =
    isMain &&
    (Math.abs(nt - LANDMARK_T.VIEWPOINT_1) < 0.014 ||
      Math.abs(nt - LANDMARK_T.VIEWPOINT_2) < 0.014);

  if (roadInfo.regionId === 'indian-town') {
    shoulderPad = 24.0;
  } else if (nearPetrol || nearDhaba || nearToll) {
    shoulderPad = 25.0;
  } else if (nearView) {
    shoulderPad = 10.5;
  } else if (roadInfo.regionId === 'northeast-mountains') {
    shoulderPad = 3.2;
  }

  const innerClear = hw + 2.4;
  const flatEnd = hw + Math.max(shoulderPad, 3.6);

  let height: number;
  let isRoadBed = false;

  const inRiverWaterSpan = riverQ.distToCenter < riverQ.halfWidth + 5.5;
  if (dist <= innerClear && !roadInfo.isBridge) {
    // Recessed cleanly below asphalt deck to prevent Z-fighting
    height = roadInfo.roadY - 0.24;
    isRoadBed = true;
  } else if (dist <= flatEnd && !roadInfo.isBridge) {
    const tSh = smoothstep(innerClear, flatEnd, dist);
    height = roadInfo.roadY - 0.20 + tSh * 0.12;
  } else {
    const natural = getBaseLandscapeHeight(x, z);
    const heightDiff = Math.abs(natural - roadInfo.roadY);
    let blendSpan =
      roadInfo.regionId === 'northeast-mountains' || heightDiff > 8
        ? 42.0 + Math.min(34.0, heightDiff * 0.85)
        : 24.0;
    if (roadInfo.regionId === 'indian-town' || nearPetrol || nearDhaba || nearToll) {
      blendSpan = 26.0;
    } else if (nearView) {
      blendSpan = 38.0;
    }
    // Gentle C1 slope transition away from road shoulder into surrounding hills/valley
    const blend = smoothstep(flatEnd, flatEnd + blendSpan, dist);
    const baseShoulder =
      roadInfo.isBridge && inRiverWaterSpan
        ? Math.min(roadInfo.roadY - 0.5, natural)
        : roadInfo.roadY - 0.08;
    height = baseShoulder + (natural - baseShoulder) * blend;
  }

  // Ground paved town cross-streets & highway forecourt aprons flush against terrain
  if (!isRoadBed && !roadInfo.isBridge && !inRiverWaterSpan) {
    const spurs = getSpurRoadSpecs();
    for (let i = 0; i < spurs.length; i++) {
      const sp = spurs[i];
      const dx = x - sp.position[0];
      const dz = z - sp.position[2];
      const c = sp.cosY;
      const s = sp.sinY;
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

  // Blend driveable mountain & foothill dirt tracks smoothly into landscape
  let isDirtTrail = false;
  let trailFactor = 0;
  let dirtTrackRut = 0;
  if (!isRoadBed && !inRiverWaterSpan) {
    const dirtTrails = getDirtTrailNetwork(getBaseLandscapeHeight);
    const trailQ = dirtTrails.queryXZInto(x, z, _trailQueryScratch);
    if (trailQ.blendWeight > 0.001) {
      const roadClear = smoothstep(hw + 2.0, hw + 7.2, dist);
      const trailBlend = trailQ.blendWeight * roadClear;
      height = height + (trailQ.trailY - height) * trailBlend;
      trailFactor = trailBlend;
      if (trailQ.isOnTrail && dist > hw + 1.8) {
        isDirtTrail = true;
        dirtTrackRut = Math.max(0, 1 - Math.abs(Math.abs(trailQ.signedLateral) - 0.88) / 0.65);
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
      isDirtTrail = false;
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
      if (pDist < pond.radius + 1.5) {
        isPond = true;
        isDirtTrail = false;
      }
    }
  }

  // Paddy field cells & bunds in flat Assam Countryside away from roads, rivers & ponds
  let isPaddyPlot = false;
  let isPaddyBund = false;
  const isTeaZone =
    roadInfo.regionId === 'tea-gardens' &&
    dist > hw + 5.0 &&
    !isRiverBed &&
    !isRiverBank &&
    !isDirtTrail;

  if (
    roadInfo.regionId === 'assam-countryside' &&
    !isTeaZone &&
    !isPond &&
    !isRiverBed &&
    !isRiverBank &&
    !isDirtTrail &&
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
  out.isDirtTrail = isDirtTrail;
  out.trailFactor = trailFactor;
  out.dirtTrackRut = dirtTrackRut;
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
