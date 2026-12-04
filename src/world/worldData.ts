import * as THREE from 'three';
import { RIVER_WATER_Y, queryRiver } from './riverMath';
import {
  LANDMARK_T,
  ROAD_SAMPLES_COUNT,
  type RoadId,
  type WorldRegionId,
  roadSpline,
} from './roadSpline';
import { getMedianIntervals, shouldHaveGuardrailOnRoad } from './terrainGeometry';
import {
  ASSAM_PONDS,
  getSpurRoadSpecs,
  getTerrainHeight,
  getTerrainSlope,
  sampleTerrain,
} from './terrainMath';

export interface FloraInstanceData {
  position: [number, number, number];
  scale: number;
  rotationY: number;
  tint: [number, number, number];
}

export interface RockInstanceData {
  position: [number, number, number];
  scale: [number, number, number];
  rotation: [number, number, number];
}

export type IndianSignKind =
  | 'speed-30'
  | 'speed-40'
  | 'speed-60'
  | 'speed-80'
  | 'speed-100'
  | 'chevron-left'
  | 'chevron-right'
  | 'breaker-warn'
  | 'gantry-nh'
  | 'gantry-town';

export interface SignPlacement {
  position: [number, number, number];
  rotationY: number;
  kind: IndianSignKind;
  isGantry?: boolean;
}

export interface MilestonePlacement {
  position: [number, number, number];
  rotationY: number;
  km: number;
}

export interface ElectricPolePlacement {
  position: [number, number, number];
  rotationY: number;
  topPos: [number, number, number];
  roadId: RoadId;
}

export interface GuardrailPost {
  position: [number, number, number];
  rotationY: number;
}

export interface MedianBlock {
  position: [number, number, number];
  rotationY: number;
}

export type StructureKind =
  | 'assam-house'
  | 'tea-stall'
  | 'fruit-vendor'
  | 'kirana-shop'
  | 'town-building'
  | 'market-stall'
  | 'bus-stop'
  | 'temple'
  | 'viewpoint'
  | 'billboard';

export interface StructurePlacement {
  kind: StructureKind;
  position: [number, number, number];
  rotationY: number;
  scale: number;
  variant: number;
  colorHex: string;
  accentHex: string;
}

export interface HeroLandmark {
  position: [number, number, number];
  rotationY: number;
  roadY: number;
}

export interface SpurRoadSlab {
  position: [number, number, number];
  rotationY: number;
  width: number;
  length: number;
  kind: 'forecourt' | 'town-street';
}

export interface CulvertPlacement {
  position: [number, number, number];
  rotationY: number;
  halfWidth: number;
}

export interface BridgePierPlacement {
  position: [number, number, number];
  rotationY: number;
  width: number;
  height: number;
}

export interface WorldPropsData {
  bambooClumps: FloraInstanceData[];
  betelPalms: FloraInstanceData[];
  coconutPalms: FloraInstanceData[];
  bananaTrees: FloraInstanceData[];
  teaBushes: FloraInstanceData[];
  broadleafTrees: FloraInstanceData[];
  hillTrees: FloraInstanceData[];
  roadsideShrubs: FloraInstanceData[];
  grassTufts: FloraInstanceData[];
  rocks: RockInstanceData[];
  signs: SignPlacement[];
  milestones: MilestonePlacement[];
  electricPoles: ElectricPolePlacement[];
  guardrailPosts: GuardrailPost[];
  medianBlocks: MedianBlock[];
  structures: StructurePlacement[];
  tollPlaza: HeroLandmark;
  petrolPump: HeroLandmark;
  highwayDhaba: HeroLandmark;
  spurRoads: SpurRoadSlab[];
  culverts: CulvertPlacement[];
  bridgePiers: BridgePierPlacement[];
}

function seededRandom(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

let cachedWorldProps: WorldPropsData | null = null;

function isNearPond(x: number, z: number, pad = 2.0): boolean {
  for (let i = 0; i < ASSAM_PONDS.length; i++) {
    const p = ASSAM_PONDS[i];
    const dx = x - p.x;
    const dz = z - p.z;
    if (dx * dx + dz * dz < (p.radius + pad) * (p.radius + pad)) {
      return true;
    }
  }
  return false;
}

function isInOrNearWater(x: number, z: number, extraPad = 2.5): boolean {
  if (isNearPond(x, z, extraPad)) return true;
  const rq = queryRiver(x, z);
  return rq.distToCenter < rq.halfWidth + extraPad;
}

function isNearJunction(x: number, z: number, radiusPad = 22): boolean {
  for (let i = 0; i < roadSpline.junctions.length; i++) {
    const j = roadSpline.junctions[i];
    const dx = x - j.x;
    const dz = z - j.z;
    if (dx * dx + dz * dz < radiusPad * radiusPad) return true;
  }
  return false;
}

function placeSidePlot(
  t: number,
  side: -1 | 1,
  extraOffset: number,
  faceRoad = true,
  roadId: RoadId = 'main',
): { position: [number, number, number]; rotationY: number; regionId: WorldRegionId } {
  const s = roadSpline.getSampleAtT(t, roadId);
  const lat = side * (s.halfWidth + extraOffset);
  const x = s.point.x + s.right.x * lat;
  const z = s.point.z + s.right.z * lat;
  const rawY = getTerrainHeight(x, z);
  // Prevent roadside buildings/stalls immediately adjacent to road shoulder from sinking
  const y = extraOffset <= 7.0 ? Math.max(rawY, s.point.y - 0.28) : rawY;
  const roadYaw = Math.atan2(s.tangent.x, s.tangent.z);
  const rotationY = faceRoad
    ? side === 1
      ? roadYaw - Math.PI * 0.5
      : roadYaw + Math.PI * 0.5
    : roadYaw;
  return {
    position: [x, y, z],
    rotationY,
    regionId: s.regionId,
  };
}

export function getWorldPropsData(): WorldPropsData {
  if (cachedWorldProps) return cachedWorldProps;

  const rand = seededRandom(94721);

  const bambooClumps: FloraInstanceData[] = [];
  const betelPalms: FloraInstanceData[] = [];
  const coconutPalms: FloraInstanceData[] = [];
  const bananaTrees: FloraInstanceData[] = [];
  const teaBushes: FloraInstanceData[] = [];
  const broadleafTrees: FloraInstanceData[] = [];
  const hillTrees: FloraInstanceData[] = [];
  const roadsideShrubs: FloraInstanceData[] = [];
  const grassTufts: FloraInstanceData[] = [];
  const rocks: RockInstanceData[] = [];

  const signs: SignPlacement[] = [];
  const milestones: MilestonePlacement[] = [];
  const electricPoles: ElectricPolePlacement[] = [];
  const guardrailPosts: GuardrailPost[] = [];
  const medianBlocks: MedianBlock[] = [];
  const structures: StructurePlacement[] = [];
  const spurRoads: SpurRoadSlab[] = [];
  const culverts: CulvertPlacement[] = [];
  const bridgePiers: BridgePierPlacement[] = [];

  // 1. Guardrail posts & Bridge Piers across ALL roads
  for (const road of roadSpline.roads) {
    const count = road.samples.length;
    const postStep = road.id === 'main' ? 3 : 2;
    for (let i = 0; i < count; i += postStep) {
      const s = road.samples[i];
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);
      const railOffset = s.halfWidth + 0.68;

      for (const side of [-1, 1] as const) {
        if (!shouldHaveGuardrailOnRoad(road, i, side)) continue;
        guardrailPosts.push({
          position: [
            s.point.x + s.right.x * side * railOffset,
            s.point.y,
            s.point.z + s.right.z * side * railOffset,
          ],
          rotationY: yaw,
        });
      }
    }

    // Bridge concrete support piers every ~6 samples inside bridge spans
    for (let i = 3; i < count - 3; i += 6) {
      const s = road.samples[i];
      if (!s.isBridge) continue;
      const bedY = RIVER_WATER_Y - 3.6;
      const height = Math.max(4.5, s.point.y - bedY);
      bridgePiers.push({
        position: [s.point.x, bedY + height * 0.5, s.point.z],
        rotationY: Math.atan2(s.tangent.x, s.tangent.z),
        width: s.halfWidth * 1.65,
        height,
      });
    }
  }

  // 2. Concrete Median Blocks in Region C (4-lane divided highway)
  for (const [startIdx, endIdx] of getMedianIntervals()) {
    for (let i = startIdx; i <= endIdx; i++) {
      const s = roadSpline.samples[i % ROAD_SAMPLES_COUNT];
      medianBlocks.push({
        position: [s.point.x, s.point.y, s.point.z],
        rotationY: Math.atan2(s.tangent.x, s.tangent.z),
      });
    }
  }

  // 3. Indian Highway Kilometre Milestones along left shoulder (Main + Central Link)
  const milestoneStep = Math.floor(ROAD_SAMPLES_COUNT / 28);
  for (let m = 0; m < 28; m++) {
    const idx = (m * milestoneStep + 14) % ROAD_SAMPLES_COUNT;
    const s = roadSpline.samples[idx];
    if (s.regionId === 'indian-town' || s.isBridge) continue;
    if (isNearJunction(s.point.x, s.point.z, 26)) continue;
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);
    const offset = s.halfWidth + 1.35;
    const x = s.point.x - s.right.x * offset;
    const z = s.point.z - s.right.z * offset;
    if (isInOrNearWater(x, z, 2.0)) continue;
    // Ground precisely atop the gravel verge shoulder surface
    const shoulderVergeY = s.point.y - 0.14;
    milestones.push({
      position: [x, Math.max(getTerrainHeight(x, z), shoulderVergeY), z],
      rotationY: yaw + Math.PI,
      km: 8 + m * 2,
    });
  }

  // 4. Indian Road Signs (Speed limits, chevrons, speed breaker warnings, Overhead Gantries)
  const speedSignSpecs: { roadId: RoadId; t: number; kind: IndianSignKind }[] = [
    { roadId: 'main', t: 0.02, kind: 'speed-60' },
    { roadId: 'main', t: 0.14, kind: 'speed-60' },
    { roadId: 'main', t: 0.25, kind: 'speed-40' },
    { roadId: 'main', t: 0.39, kind: 'speed-40' },
    { roadId: 'main', t: 0.565, kind: 'speed-100' },
    { roadId: 'main', t: 0.672, kind: 'speed-40' },
    { roadId: 'main', t: 0.677, kind: 'breaker-warn' },
    { roadId: 'main', t: 0.72, kind: 'speed-80' },
    { roadId: 'main', t: 0.805, kind: 'speed-30' },
    { roadId: 'main', t: 0.815, kind: 'breaker-warn' },
    { roadId: 'main', t: 0.87, kind: 'breaker-warn' },
    { roadId: 'main', t: 0.92, kind: 'breaker-warn' },
    { roadId: 'rural-tea-link', t: 0.12, kind: 'speed-40' },
    { roadId: 'rural-tea-link', t: 0.43, kind: 'breaker-warn' },
    { roadId: 'central-valley-road', t: 0.14, kind: 'speed-80' },
    { roadId: 'riverside-boulevard', t: 0.18, kind: 'speed-60' },
    { roadId: 'hill-valley-connector', t: 0.25, kind: 'speed-40' },
  ];

  for (const spec of speedSignSpecs) {
    const s = roadSpline.getSampleAtT(spec.t, spec.roadId);
    if (s.isBridge || isNearJunction(s.point.x, s.point.z, 22)) continue;
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);
    const off = s.halfWidth + 1.45;
    const x = s.point.x - s.right.x * off;
    const z = s.point.z - s.right.z * off;
    if (isInOrNearWater(x, z, 2.0)) continue;
    // Align with verge shoulder slope rather than recessed terrain bed
    const shoulderVergeY = s.point.y - 0.15;
    signs.push({
      position: [x, Math.max(getTerrainHeight(x, z), shoulderVergeY), z],
      rotationY: yaw + Math.PI,
      kind: spec.kind,
    });
  }

  for (const gSpec of [
    { t: 0.582, kind: 'gantry-nh' as const },
    { t: 0.798, kind: 'gantry-town' as const },
  ]) {
    const s = roadSpline.getSampleAtT(gSpec.t);
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);
    signs.push({
      position: [s.point.x, s.point.y, s.point.z],
      rotationY: yaw,
      kind: gSpec.kind,
      isGantry: true,
    });
  }

  // Mountain & sharp curve chevrons across main and foothill connector
  for (const road of [roadSpline.getRoad('main'), roadSpline.getRoad('hill-valley-connector')]) {
    const count = road.samples.length;
    for (let i = 18; i < count - 18; i += 24) {
      const s = road.samples[i];
      if (s.isBridge || isNearJunction(s.point.x, s.point.z, 25)) continue;
      if (Math.abs(s.curvature) > 0.055) {
        const turnRight = s.curvature > 0;
        const side = turnRight ? -1 : 1;
        const yaw = Math.atan2(s.tangent.x, s.tangent.z);
        const off = s.halfWidth + 1.35;
        const x = s.point.x + s.right.x * side * off;
        const z = s.point.z + s.right.z * side * off;
        if (isInOrNearWater(x, z, 2.0)) continue;
        const shoulderVergeY = s.point.y - 0.14;
        signs.push({
          position: [x, Math.max(getTerrainHeight(x, z), shoulderVergeY), z],
          rotationY: yaw + Math.PI,
          kind: turnRight ? 'chevron-right' : 'chevron-left',
        });
      }
    }
  }

  // 5. Electric Poles & Overhead Wires along Countryside, Villages & Town
  for (const road of [
    roadSpline.getRoad('main'),
    roadSpline.getRoad('rural-tea-link'),
    roadSpline.getRoad('central-valley-road'),
  ]) {
    const count = road.samples.length;
    for (let i = 8; i < count - 8; i += 14) {
      const s = road.samples[i];
      if (
        s.isBridge ||
        (s.regionId !== 'assam-countryside' && s.regionId !== 'indian-town')
      ) {
        continue;
      }
      if (isNearJunction(s.point.x, s.point.z, 24)) continue;
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);
      const off = s.halfWidth + 2.6;
      const side = s.regionId === 'indian-town' ? -1 : 1;
      const x = s.point.x + s.right.x * side * off;
      const z = s.point.z + s.right.z * side * off;
      if (isInOrNearWater(x, z, 2.4)) continue;
      const y = Math.max(getTerrainHeight(x, z), s.point.y - 0.22);
      electricPoles.push({
        position: [x, y, z],
        rotationY: yaw,
        topPos: [x, y + 6.8, z],
        roadId: road.id,
      });
    }
  }

  // 6. Hero Landmarks: Toll Plaza, Petrol Pump, Highway Dhaba
  const tollS = roadSpline.getSampleAtT(LANDMARK_T.TOLL_PLAZA);
  const tollPlaza: HeroLandmark = {
    position: [tollS.point.x, tollS.point.y, tollS.point.z],
    rotationY: Math.atan2(tollS.tangent.x, tollS.tangent.z),
    roadY: tollS.point.y,
  };

  const pumpPlot = placeSidePlot(LANDMARK_T.PETROL_PUMP, 1, 12.5, true);
  const petrolPump: HeroLandmark = {
    position: pumpPlot.position,
    rotationY: pumpPlot.rotationY,
    roadY: roadSpline.getSampleAtT(LANDMARK_T.PETROL_PUMP).point.y,
  };

  const dhabaPlot = placeSidePlot(LANDMARK_T.HIGHWAY_DHABA, -1, 13.5, true);
  const highwayDhaba: HeroLandmark = {
    position: dhabaPlot.position,
    rotationY: dhabaPlot.rotationY,
    roadY: roadSpline.getSampleAtT(LANDMARK_T.HIGHWAY_DHABA).point.y,
  };

  // Paved Aprons & Town Cross-Streets (synchronized with terrain flattening specs)
  spurRoads.push(...getSpurRoadSpecs());

  // Occasional Concrete Box/Pipe Drainage Culverts across countryside, tea gardens & hill roads
  const culvertSpecs: { roadId: RoadId; t: number }[] = [
    { roadId: 'main', t: 0.062 },
    { roadId: 'main', t: 0.175 },
    { roadId: 'main', t: 0.285 },
    { roadId: 'main', t: 0.365 },
    { roadId: 'main', t: 0.455 },
    { roadId: 'rural-tea-link', t: 0.31 },
    { roadId: 'rural-tea-link', t: 0.65 },
    { roadId: 'hill-valley-connector', t: 0.38 },
    { roadId: 'hill-valley-connector', t: 0.72 },
    { roadId: 'central-valley-road', t: 0.42 },
  ];
  for (const cs of culvertSpecs) {
    const s = roadSpline.getSampleAtT(cs.t, cs.roadId);
    if (s.isBridge || isNearJunction(s.point.x, s.point.z, 26)) continue;
    if (isInOrNearWater(s.point.x, s.point.z, 4.0)) continue;
    culverts.push({
      position: [s.point.x, s.point.y, s.point.z],
      rotationY: Math.atan2(s.tangent.x, s.tangent.z),
      halfWidth: s.halfWidth,
    });
  }

  // 7. Assamese Villages (Countryside, Tea Valley Village, Central Valley Village)
  const assamHouseSpecs: { roadId: RoadId; t: number; side: -1 | 1; off: number }[] = [
    // Main Countryside start village
    { roadId: 'main', t: 0.010, side: 1, off: 9.5 },
    { roadId: 'main', t: 0.028, side: -1, off: 11.0 },
    { roadId: 'main', t: 0.048, side: 1, off: 11.5 },
    { roadId: 'main', t: 0.075, side: -1, off: 12.0 },
    { roadId: 'main', t: 0.980, side: 1, off: 11.0 },
    { roadId: 'main', t: 0.990, side: -1, off: 10.5 },
    // Rural Tea-Valley Village along rural-tea-link
    { roadId: 'rural-tea-link', t: 0.14, side: 1, off: 9.5 },
    { roadId: 'rural-tea-link', t: 0.20, side: -1, off: 10.5 },
    { roadId: 'rural-tea-link', t: 0.42, side: 1, off: 10.0 },
    { roadId: 'rural-tea-link', t: 0.49, side: -1, off: 11.0 },
    { roadId: 'rural-tea-link', t: 0.56, side: 1, off: 10.5 },
    { roadId: 'rural-tea-link', t: 0.68, side: -1, off: 11.5 },
    // Central Valley Village along central-valley-road
    { roadId: 'central-valley-road', t: 0.24, side: 1, off: 10.5 },
    { roadId: 'central-valley-road', t: 0.30, side: -1, off: 11.0 },
    { roadId: 'central-valley-road', t: 0.52, side: 1, off: 10.0 },
    { roadId: 'central-valley-road', t: 0.58, side: -1, off: 11.5 },
    { roadId: 'central-valley-road', t: 0.74, side: 1, off: 10.5 },
    // Riverside village huts near Kopili Riverside
    { roadId: 'riverside-boulevard', t: 0.16, side: -1, off: 11.0 },
    { roadId: 'riverside-boulevard', t: 0.32, side: -1, off: 10.5 },
  ];
  const tinRoofColors = ['#1f5c3a', '#8c3328', '#4e5d6c', '#255a6e'];
  const wallColors = ['#f0ead6', '#e6dcc5', '#d9d2c0', '#ece4d0'];

  assamHouseSpecs.forEach((h, idx) => {
    const p = placeSidePlot(h.t, h.side, h.off, true, h.roadId);
    if (!isInOrNearWater(p.position[0], p.position[2], 4.5) && !isNearJunction(p.position[0], p.position[2], 22)) {
      structures.push({
        kind: 'assam-house',
        position: p.position,
        rotationY: p.rotationY,
        scale: 0.92 + (idx % 3) * 0.1,
        variant: idx % 3,
        colorHex: wallColors[idx % wallColors.length],
        accentHex: tinRoofColors[idx % tinRoofColors.length],
      });
    }
  });

  // Chai Tea Stalls, Fruit Vendors, Kirana Shops across villages & town
  [
    { roadId: 'main' as RoadId, t: 0.022, side: -1 as const, off: 5.5, kind: 'tea-stall' as const },
    { roadId: 'main' as RoadId, t: 0.044, side: -1 as const, off: 5.2, kind: 'fruit-vendor' as const },
    { roadId: 'main' as RoadId, t: 0.082, side: 1 as const, off: 6.2, kind: 'kirana-shop' as const },
    { roadId: 'main' as RoadId, t: 0.155, side: -1 as const, off: 6.0, kind: 'tea-stall' as const },
    { roadId: 'main' as RoadId, t: 0.592, side: -1 as const, off: 7.2, kind: 'tea-stall' as const },
    { roadId: 'main' as RoadId, t: 0.762, side: 1 as const, off: 7.2, kind: 'fruit-vendor' as const },
    { roadId: 'main' as RoadId, t: 0.822, side: -1 as const, off: 6.2, kind: 'tea-stall' as const },
    { roadId: 'main' as RoadId, t: 0.858, side: 1 as const, off: 6.4, kind: 'kirana-shop' as const },
    { roadId: 'main' as RoadId, t: 0.892, side: -1 as const, off: 5.8, kind: 'fruit-vendor' as const },
    { roadId: 'main' as RoadId, t: 0.916, side: 1 as const, off: 6.4, kind: 'kirana-shop' as const },
    { roadId: 'rural-tea-link' as RoadId, t: 0.45, side: -1 as const, off: 5.4, kind: 'tea-stall' as const },
    { roadId: 'central-valley-road' as RoadId, t: 0.54, side: -1 as const, off: 5.8, kind: 'kirana-shop' as const },
    { roadId: 'riverside-boulevard' as RoadId, t: 0.24, side: -1 as const, off: 5.6, kind: 'tea-stall' as const },
  ].forEach((item, idx) => {
    const p = placeSidePlot(item.t, item.side, item.off, true, item.roadId);
    if (!isInOrNearWater(p.position[0], p.position[2], 3.5)) {
      structures.push({
        kind: item.kind,
        position: p.position,
        rotationY: p.rotationY,
        scale: 1.0,
        variant: idx,
        colorHex: ['#d97706', '#0284c7', '#15803d', '#b91c1c'][idx % 4],
        accentHex: ['#fef3c7', '#e0f2fe', '#dcfce7'][idx % 3],
      });
    }
  });

  // Jorhat Town 2-3 Storey Shops & Residential Buildings
  const townPalette = ['#e8d4b4', '#d8e4dc', '#ebd2c6', '#dcd8cf', '#e4d6a7', '#cfdbe6'];
  const townTrim = ['#9a3412', '#1e40af', '#166534', '#92400e', '#7f1d1d'];
  for (let i = 0; i < 24; i++) {
    const t = 0.798 + (i / 24) * 0.122;
    if (
      Math.abs(t - LANDMARK_T.TOWN_INTERSECTION_1) < 0.009 ||
      Math.abs(t - LANDMARK_T.TOWN_INTERSECTION_2) < 0.009
    ) {
      continue;
    }
    const side: -1 | 1 = i % 2 === 0 ? -1 : 1;
    const p = placeSidePlot(t, side, 9.4 + (i % 3) * 1.4, true);
    if (isInOrNearWater(p.position[0], p.position[2], 5.0)) continue;
    structures.push({
      kind: 'town-building',
      position: p.position,
      rotationY: p.rotationY,
      scale: 0.95 + (i % 4) * 0.08,
      variant: i % 4,
      colorHex: townPalette[i % townPalette.length],
      accentHex: townTrim[i % townTrim.length],
    });
  }

  // Local Bazaar Market Stalls cluster in Jorhat Town
  for (let i = 0; i < 10; i++) {
    const t = 0.87 + i * 0.0038;
    const side: -1 | 1 = i % 2 === 0 ? 1 : -1;
    const p = placeSidePlot(t, side, 4.8, true);
    structures.push({
      kind: 'market-stall',
      position: p.position,
      rotationY: p.rotationY,
      scale: 1.0,
      variant: i,
      colorHex: ['#ea580c', '#2563eb', '#dc2626', '#16a34a'][i % 4],
      accentHex: '#fef08a',
    });
  }

  // Temples (Mandirs)
  for (const tp of [
    { roadId: 'main' as RoadId, t: 0.068, side: 1 as const, off: 12.5 },
    { roadId: 'main' as RoadId, t: 0.864, side: -1 as const, off: 10.5 },
    { roadId: 'central-valley-road' as RoadId, t: 0.50, side: -1 as const, off: 12.0 },
  ]) {
    const p = placeSidePlot(tp.t, tp.side, tp.off, true, tp.roadId);
    if (!isInOrNearWater(p.position[0], p.position[2], 4.5)) {
      structures.push({
        kind: 'temple',
        position: p.position,
        rotationY: p.rotationY,
        scale: 1.0,
        variant: 0,
        colorHex: '#f5ebd6',
        accentHex: '#ea580c',
      });
    }
  }

  // Indian Bus Stops
  for (const bs of [
    { roadId: 'main' as RoadId, t: 0.088, side: -1 as const, off: 4.8 },
    { roadId: 'main' as RoadId, t: 0.772, side: -1 as const, off: 5.5 },
    { roadId: 'main' as RoadId, t: 0.912, side: -1 as const, off: 4.8 },
    { roadId: 'rural-tea-link' as RoadId, t: 0.48, side: 1 as const, off: 4.6 },
  ]) {
    const p = placeSidePlot(bs.t, bs.side, bs.off, true, bs.roadId);
    structures.push({
      kind: 'bus-stop',
      position: p.position,
      rotationY: p.rotationY,
      scale: 1.0,
      variant: 0,
      colorHex: '#1d4ed8',
      accentHex: '#facc15',
    });
  }

  // Mountain & Riverside Viewpoints / Ghat Pavilions
  for (const vp of [
    { roadId: 'main' as RoadId, t: LANDMARK_T.VIEWPOINT_1, side: 1 as const, off: 7.4 },
    { roadId: 'main' as RoadId, t: LANDMARK_T.VIEWPOINT_2, side: 1 as const, off: 7.4 },
    { roadId: 'hill-valley-connector' as RoadId, t: 0.52, side: 1 as const, off: 7.2 },
    { roadId: 'riverside-boulevard' as RoadId, t: 0.36, side: 1 as const, off: 8.2 },
  ]) {
    const p = placeSidePlot(vp.t, vp.side, vp.off, true, vp.roadId);
    if (!isInOrNearWater(p.position[0], p.position[2], 2.5)) {
      structures.push({
        kind: 'viewpoint',
        position: p.position,
        rotationY: p.rotationY,
        scale: 1.0,
        variant: 0,
        colorHex: '#64748b',
        accentHex: '#b45309',
      });
    }
  }

  // Highway & Town Advertising Hoardings / Billboards
  [
    { t: 0.588, side: -1 as const, off: 9.0, variant: 0 },
    { t: 0.635, side: 1 as const, off: 9.0, variant: 1 },
    { t: 0.755, side: 1 as const, off: 9.2, variant: 2 },
    { t: 0.835, side: 1 as const, off: 8.5, variant: 3 },
  ].forEach((b) => {
    const p = placeSidePlot(b.t, b.side, b.off, false);
    structures.push({
      kind: 'billboard',
      position: p.position,
      rotationY: p.rotationY + (b.side === 1 ? -0.35 : 0.35),
      scale: 1.0,
      variant: b.variant,
      colorHex: '#1e293b',
      accentHex: '#f59e0b',
    });
  });

  // 8. Assam Tea Garden Rows (Main Tea Gardens + Rural Tea Link Estates)
  const teaRoads: { roadId: RoadId; startT: number; endT: number; step: number }[] = [
    { roadId: 'main', startT: 0.098, endT: 0.220, step: 4 },
    { roadId: 'rural-tea-link', startT: 0.55, endT: 0.94, step: 2 },
  ];
  for (const tr of teaRoads) {
    const road = roadSpline.getRoad(tr.roadId);
    const startI = Math.floor(tr.startT * road.samples.length);
    const endI = Math.floor(tr.endT * road.samples.length);
    for (let idx = startI; idx < endI; idx += tr.step) {
      const s = road.samples[idx];
      if (isNearJunction(s.point.x, s.point.z, 18)) continue;
      for (const side of [-1, 1] as const) {
        for (let row = 0; row < 7; row++) {
          const lat = s.halfWidth + 6.8 + row * 4.5;
          for (let sub = 0; sub < 2; sub++) {
            if (teaBushes.length >= 1450) break;
            const along = sub * 2.5 + (rand() - 0.5) * 0.5;
            const x = s.point.x + s.right.x * side * lat + s.tangent.x * along;
            const z = s.point.z + s.right.z * side * lat + s.tangent.z * along;
            if (isInOrNearWater(x, z, 3.0)) continue;
            const sample = sampleTerrain(x, z);
            if (sample.roadDist < sample.halfWidth + 5.5) continue;
            if (sample.height > 30) continue;
            teaBushes.push({
              position: [x, sample.height - 0.06, z],
              scale: 0.88 + rand() * 0.28,
              rotationY: Math.atan2(s.tangent.x, s.tangent.z) + (rand() - 0.5) * 0.3,
              tint: [0.14 + rand() * 0.06, 0.42 + rand() * 0.14, 0.15 + rand() * 0.05],
            });
          }
        }
      }
    }
  }

  // 9. Roadside Assam Bamboo, Betel Nut Palms, Coconut Palms & Banana Trees across valley corridors
  for (const road of roadSpline.roads) {
    const count = road.samples.length;
    const step = road.id === 'main' ? 3 : 2;
    for (let i = 0; i < count; i += step) {
      const s = road.samples[i];
      if (s.isBridge) continue;
      if (
        s.regionId !== 'assam-countryside' &&
        s.regionId !== 'tea-gardens' &&
        s.regionId !== 'riverside'
      ) {
        continue;
      }
      const spawnsPerStep = s.regionId === 'tea-gardens' ? 1 : 2;
      for (let k = 0; k < spawnsPerStep; k++) {
        const side = rand() > 0.5 ? 1 : -1;
        const lat = s.halfWidth + 5.8 + rand() * 38;
        const x = s.point.x + s.right.x * side * lat + (rand() - 0.5) * 5;
        const z = s.point.z + s.right.z * side * lat + (rand() - 0.5) * 5;
        if (isInOrNearWater(x, z, 2.5)) continue;
        const sample = sampleTerrain(x, z);
        if (sample.roadDist < sample.halfWidth + 5.4) continue;
        if (sample.isPaddyPlot && rand() > 0.22) continue;

        const pick = rand();
        if (pick < 0.35 && bambooClumps.length < 360) {
          bambooClumps.push({
            position: [x, sample.height - 0.1, z],
            scale: 0.85 + rand() * 0.48,
            rotationY: rand() * Math.PI * 2,
            tint: [0.38 + rand() * 0.12, 0.58 + rand() * 0.12, 0.2 + rand() * 0.06],
          });
        } else if (pick < 0.60 && betelPalms.length < 300) {
          betelPalms.push({
            position: [x, sample.height - 0.08, z],
            scale: 0.85 + rand() * 0.42,
            rotationY: rand() * Math.PI * 2,
            tint: [0.24 + rand() * 0.08, 0.5 + rand() * 0.12, 0.17 + rand() * 0.05],
          });
        } else if (pick < 0.80 && coconutPalms.length < 220) {
          coconutPalms.push({
            position: [x, sample.height - 0.08, z],
            scale: 0.86 + rand() * 0.44,
            rotationY: rand() * Math.PI * 2,
            tint: [0.28 + rand() * 0.1, 0.52 + rand() * 0.12, 0.16 + rand() * 0.05],
          });
        } else if (bananaTrees.length < 240) {
          bananaTrees.push({
            position: [x, sample.height - 0.06, z],
            scale: 0.84 + rand() * 0.4,
            rotationY: rand() * Math.PI * 2,
            tint: [0.3 + rand() * 0.1, 0.58 + rand() * 0.12, 0.17 + rand() * 0.05],
          });
        }
      }
    }
  }

  // Pond-bank Coconut Palms leaning naturally over Assamese Pukhuris
  for (const pond of ASSAM_PONDS) {
    for (let k = 0; k < 5; k++) {
      const ang = (k / 5) * Math.PI * 2 + rand() * 0.5;
      const r = pond.radius + 2.8 + rand() * 3.5;
      const px = pond.x + Math.cos(ang) * r;
      const pz = pond.z + Math.sin(ang) * r;
      const sample = sampleTerrain(px, pz);
      if (sample.roadDist < sample.halfWidth + 4.5) continue;
      coconutPalms.push({
        position: [px, sample.height - 0.08, pz],
        scale: 0.92 + rand() * 0.35,
        rotationY: ang + Math.PI,
        tint: [0.3, 0.54, 0.18],
      });
    }
  }

  // Broad scatter for Tropical Broadleaf Trees & Northeast Mountain Forests across 3.2km open world
  for (let attempt = 0; attempt < 7200 && broadleafTrees.length + hillTrees.length < 1600; attempt++) {
    const x = -1150 + rand() * 2850;
    const z = -1550 + rand() * 2850;
    if (isInOrNearWater(x, z, 4.0)) continue;

    const sample = sampleTerrain(x, z);
    if (sample.roadDist < sample.halfWidth + 10.5) continue;
    if (sample.isPaddyPlot && rand() > 0.06) continue;
    if (sample.isTeaZone && rand() > 0.16) continue;
    if (sample.height > 96 || sample.height < RIVER_WATER_Y + 0.8) continue;

    const slope = getTerrainSlope(x, z);
    if (slope > 0.94) continue;
    if (sample.roadDist > 210 && rand() > 0.28) continue;

    if (sample.regionId === 'northeast-mountains' && sample.height > 24 && hillTrees.length < 720) {
      hillTrees.push({
        position: [x, sample.height - 0.15, z],
        scale: 0.82 + rand() * 0.72,
        rotationY: rand() * Math.PI * 2,
        tint: [0.14 + rand() * 0.08, 0.32 + rand() * 0.12, 0.15 + rand() * 0.06],
      });
    } else if (broadleafTrees.length < 880) {
      broadleafTrees.push({
        position: [x, sample.height - 0.15, z],
        scale: 0.82 + rand() * 0.65,
        rotationY: rand() * Math.PI * 2,
        tint: [0.18 + rand() * 0.1, 0.38 + rand() * 0.14, 0.14 + rand() * 0.06],
      });
    }
  }

  // 10. Paddy Rice Shoots & Roadside Tropical Grass Tufts across roads
  for (const road of roadSpline.roads) {
    const count = road.samples.length;
    const step = road.id === 'main' ? 2 : 1;
    for (let i = 0; i < count; i += step) {
      if (grassTufts.length >= 2400) break;
      const s = road.samples[i];
      if (s.isBridge) continue;
      for (const side of [-1, 1] as const) {
        const tuftsPerSide = s.regionId === 'assam-countryside' ? 2 : 1;
        for (let g = 0; g < tuftsPerSide; g++) {
          const lat = s.halfWidth + 2.2 + rand() * (s.regionId === 'assam-countryside' ? 28 : 10);
          const along = (rand() - 0.5) * 4.5;
          const gx = s.point.x + s.right.x * side * lat + s.tangent.x * along;
          const gz = s.point.z + s.right.z * side * lat + s.tangent.z * along;
          if (isInOrNearWater(gx, gz, 1.5)) continue;
          const tSample = sampleTerrain(gx, gz);
          if (tSample.roadDist < tSample.halfWidth + 2.0) continue;
          if (tSample.isPaddyBund || tSample.height < RIVER_WATER_Y + 0.4) continue;

          const isPaddy = tSample.isPaddyPlot;
          grassTufts.push({
            position: [gx, tSample.height - 0.04, gz],
            scale: isPaddy ? 0.95 + rand() * 0.45 : 0.7 + rand() * 0.6,
            rotationY: rand() * Math.PI * 2,
            tint: isPaddy
              ? [0.42 + rand() * 0.14, 0.66 + rand() * 0.14, 0.16 + rand() * 0.06]
              : [0.26 + rand() * 0.1, 0.46 + rand() * 0.14, 0.16 + rand() * 0.06],
          });
        }
      }
    }
  }

  // 10b. Roadside Subtropical Shrubs & Wild Ferns
  for (const road of roadSpline.roads) {
    const count = road.samples.length;
    for (let i = 0; i < count; i += 4) {
      if (roadsideShrubs.length >= 640) break;
      const s = road.samples[i];
      if (s.isBridge || s.regionId === 'indian-town') continue;
      for (const side of [-1, 1] as const) {
        if (rand() > 0.6) continue;
        const lat = s.halfWidth + 2.8 + rand() * 5.2;
        const along = (rand() - 0.5) * 3.0;
        const sx = s.point.x + s.right.x * side * lat + s.tangent.x * along;
        const sz = s.point.z + s.right.z * side * lat + s.tangent.z * along;
        if (isInOrNearWater(sx, sz, 1.8)) continue;
        const tSample = sampleTerrain(sx, sz);
        if (tSample.roadDist < tSample.halfWidth + 2.4) continue;
        if (tSample.isPaddyBund || tSample.isPaddyPlot) continue;
        roadsideShrubs.push({
          position: [sx, tSample.height - 0.08, sz],
          scale: 0.72 + rand() * 0.62,
          rotationY: rand() * Math.PI * 2,
          tint: [0.22 + rand() * 0.1, 0.45 + rand() * 0.14, 0.15 + rand() * 0.06],
        });
      }
    }
  }

  // 11. Mountain Granite Outcrops & Riverside Boulders
  for (let attempt = 0; attempt < 900 && rocks.length < 210; attempt++) {
    const x = -1050 + rand() * 2550;
    const z = -1450 + rand() * 2450;
    const sample = sampleTerrain(x, z);
    if (sample.roadDist < sample.halfWidth + 7.5) continue;
    if (
      sample.regionId !== 'northeast-mountains' &&
      !sample.isRiverBank &&
      sample.height < 20
    ) {
      continue;
    }

    const baseScale = 0.85 + rand() * 2.2;
    rocks.push({
      position: [x, sample.height - 0.25, z],
      scale: [
        baseScale * (0.8 + rand() * 0.5),
        baseScale * (0.55 + rand() * 0.45),
        baseScale * (0.8 + rand() * 0.5),
      ],
      rotation: [rand() * 0.4, rand() * Math.PI * 2, rand() * 0.4],
    });
  }

  cachedWorldProps = {
    bambooClumps,
    betelPalms,
    coconutPalms,
    bananaTrees,
    teaBushes,
    broadleafTrees,
    hillTrees,
    roadsideShrubs,
    grassTufts,
    rocks,
    signs,
    milestones,
    electricPoles,
    guardrailPosts,
    medianBlocks,
    structures,
    tollPlaza,
    petrolPump,
    highwayDhaba,
    spurRoads,
    culverts,
    bridgePiers,
  };
  return cachedWorldProps;
}

function findNearestMainSample(x: number, z: number) {
  const mainSamples = roadSpline.roads[0].samples;
  let best = mainSamples[0];
  let bestDSq = Infinity;
  for (let i = 0; i < mainSamples.length; i += 4) {
    const p = mainSamples[i].point;
    const dSq = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
    if (dSq < bestDSq) {
      bestDSq = dSq;
      best = mainSamples[i];
    }
  }
  const count = mainSamples.length;
  const centerIdx = best.indexInRoad;
  for (let off = -6; off <= 6; off++) {
    const idx = (centerIdx + off + count) % count;
    const s = mainSamples[idx];
    const dSq = (s.point.x - x) * (s.point.x - x) + (s.point.z - z) * (s.point.z - z);
    if (dSq < bestDSq) {
      bestDSq = dSq;
      best = s;
    }
  }
  return best;
}

function pushUpwardTri(
  verts: number[],
  uvs: number[],
  indices: number[],
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  uvScale = 0.08,
) {
  const ax = p1[0] - p0[0];
  const ay = p1[1] - p0[1];
  const az = p1[2] - p0[2];
  const bx = p2[0] - p0[0];
  const by = p2[1] - p0[1];
  const bz = p2[2] - p0[2];
  const crossY = az * bx - ax * bz;
  const base = verts.length / 3;

  if (crossY >= 0) {
    verts.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
    uvs.push(p0[0] * uvScale, p0[2] * uvScale, p1[0] * uvScale, p1[2] * uvScale, p2[0] * uvScale, p2[2] * uvScale);
  } else {
    verts.push(p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p1[0], p1[1], p1[2]);
    uvs.push(p0[0] * uvScale, p0[2] * uvScale, p2[0] * uvScale, p2[2] * uvScale, p1[0] * uvScale, p1[2] * uvScale);
  }
  void ay;
  void by;
  indices.push(base, base + 1, base + 2);
}

export function buildRoadMeshData(): {
  geometry2Lane: THREE.BufferGeometry;
  geometry4Lane: THREE.BufferGeometry;
  geometryTown: THREE.BufferGeometry;
  geometryRural: THREE.BufferGeometry;
  junctionApronGeo: THREE.BufferGeometry;
  bridgeDeckGeo: THREE.BufferGeometry;
  bridgeCurbGeo: THREE.BufferGeometry;
  physicsVertices: Float32Array;
  physicsIndices: Uint32Array;
} {
  const physicsVerts: number[] = [];
  const physicsIndices: number[] = [];

  const visVerts: number[] = [];
  const visUvs: number[] = [];
  const indices2Lane: number[] = [];
  const indices4Lane: number[] = [];
  const indicesTown: number[] = [];
  const indicesRural: number[] = [];

  const bridgeVerts: number[] = [];
  const bridgeIndices: number[] = [];

  const curbVerts: number[] = [];
  const curbIndices: number[] = [];

  for (const road of roadSpline.roads) {
    const count = road.samples.length;
    const vertSteps = road.closed ? count + 1 : count;
    const segCount = road.closed ? count : count - 1;
    const segLen = road.totalLength / segCount;
    const physBase = physicsVerts.length / 3;
    const visBase = visVerts.length / 3;

    let accumDist = 0;

    for (let i = 0; i < vertSteps; i++) {
      const idx = i % count;
      const s = road.samples[idx];
      const hw = s.halfWidth;
      const lx = s.point.x - s.right.x * hw;
      const lz = s.point.z - s.right.z * hw;
      const rx = s.point.x + s.right.x * hw;
      const rz = s.point.z + s.right.z * hw;
      const y = s.point.y;

      // For non-closed branch vertices near main road endpoints, clip edges cleanly to main's outer boundary
      let vlx = lx;
      let vly = y;
      let vlz = lz;
      let vrx = rx;
      let vry = y;
      let vrz = rz;

      if (!road.closed && (i < 24 || i > count - 25)) {
        const anchorEnd = i < 24 ? 0 : count - 1;
        const mS = findNearestMainSample(
          road.samples[anchorEnd].point.x,
          road.samples[anchorEnd].point.z,
        );
        const clampEdge = (ex: number, ey: number, ez: number): [number, number, number] => {
          const dx = ex - mS.point.x;
          const dz = ez - mS.point.z;
          const lat = dx * mS.right.x + dz * mS.right.z;
          const along = dx * mS.tangent.x + dz * mS.tangent.z;
          if (Math.abs(lat) < mS.halfWidth - 0.02 && Math.abs(along) < 42) {
            const sign = lat >= 0 ? 1 : -1;
            const edgeLat = sign * (mS.halfWidth - 0.02);
            return [
              mS.point.x + mS.right.x * edgeLat + mS.tangent.x * along,
              mS.point.y - 0.004,
              mS.point.z + mS.right.z * edgeLat + mS.tangent.z * along,
            ];
          }
          return [ex, ey, ez];
        };
        [vlx, vly, vlz] = clampEdge(lx, y, lz);
        [vrx, vry, vrz] = clampEdge(rx, y, rz);
      }

      physicsVerts.push(vlx, vly, vlz);
      physicsVerts.push(vrx, vry, vrz);

      visVerts.push(vlx, vly, vlz);
      visVerts.push(vrx, vry, vrz);

      const vCoord = accumDist / 12.0;
      visUvs.push(0, vCoord);
      visUvs.push(1, vCoord);
      accumDist += segLen;
    }

    for (let i = 0; i < segCount; i++) {
      const s = road.samples[i];

      // Skip branch quads whose midpoint lies completely inside the main roadbed
      let skipVisualQuad = false;
      if (!road.closed && (i < 22 || i > segCount - 23)) {
        const sNext = road.samples[i + 1];
        const mx = (s.point.x + sNext.point.x) * 0.5;
        const mz = (s.point.z + sNext.point.z) * 0.5;
        const mS = findNearestMainSample(mx, mz);
        const dx = mx - mS.point.x;
        const dz = mz - mS.point.z;
        const absLat = Math.abs(dx * mS.right.x + dz * mS.right.z);
        const absAlong = Math.abs(dx * mS.tangent.x + dz * mS.tangent.z);
        if (absLat < mS.halfWidth - 0.15 && absAlong < 30) {
          skipVisualQuad = true;
        }
      }

      if (!skipVisualQuad) {
        const pa = physBase + i * 2;
        const pb = physBase + i * 2 + 1;
        const pc = physBase + (i + 1) * 2;
        const pd = physBase + (i + 1) * 2 + 1;
        // Upward-wound triangles: (L0, R0, L1) and (R0, R1, L1)
        physicsIndices.push(pa, pb, pc, pb, pd, pc);

        const a = visBase + i * 2;
        const b = visBase + i * 2 + 1;
        const c = visBase + (i + 1) * 2;
        const d = visBase + (i + 1) * 2 + 1;
        if (s.roadKind === 'highway-4lane') {
          indices4Lane.push(a, b, c, b, d, c);
        } else if (s.roadKind === 'town') {
          indicesTown.push(a, b, c, b, d, c);
        } else if (s.roadKind === 'rural') {
          indicesRural.push(a, b, c, b, d, c);
        } else {
          indices2Lane.push(a, b, c, b, d, c);
        }
      }

      // Concrete bridge deck box girder & raised concrete parapet curbs
      if (s.isBridge) {
        const sNext = road.samples[(i + 1) % count];
        const hw0 = s.halfWidth + 0.78;
        const hw1 = sNext.halfWidth + 0.78;
        const y0Top = s.point.y - 0.03;
        const y0Bot = s.point.y - 1.15;
        const y1Top = sNext.point.y - 0.03;
        const y1Bot = sNext.point.y - 1.15;

        const bBase = bridgeVerts.length / 3;
        // 0:L0Top, 1:R0Top, 2:L0Bot, 3:R0Bot, 4:L1Top, 5:R1Top, 6:L1Bot, 7:R1Bot
        bridgeVerts.push(
          s.point.x - s.right.x * hw0, y0Top, s.point.z - s.right.z * hw0,
          s.point.x + s.right.x * hw0, y0Top, s.point.z + s.right.z * hw0,
          s.point.x - s.right.x * hw0, y0Bot, s.point.z - s.right.z * hw0,
          s.point.x + s.right.x * hw0, y0Bot, s.point.z + s.right.z * hw0,
          sNext.point.x - sNext.right.x * hw1, y1Top, sNext.point.z - sNext.right.z * hw1,
          sNext.point.x + sNext.right.x * hw1, y1Top, sNext.point.z + sNext.right.z * hw1,
          sNext.point.x - sNext.right.x * hw1, y1Bot, sNext.point.z - sNext.right.z * hw1,
          sNext.point.x + sNext.right.x * hw1, y1Bot, sNext.point.z + sNext.right.z * hw1,
        );
        // Outward-wound top deck underside (-Y), bottom (-Y), left girder (-right), right girder (+right)
        bridgeIndices.push(
          bBase + 0, bBase + 1, bBase + 4, bBase + 1, bBase + 5, bBase + 4, // Top deck backing
          bBase + 2, bBase + 6, bBase + 3, bBase + 3, bBase + 6, bBase + 7, // Underside (-Y)
          bBase + 0, bBase + 4, bBase + 2, bBase + 2, bBase + 4, bBase + 6, // Left girder (-right)
          bBase + 1, bBase + 3, bBase + 5, bBase + 3, bBase + 7, bBase + 5, // Right girder (+right)
        );

        // Raised concrete bridge parapet curbs on left & right shoulders (inside steel guardrails)
        for (const side of [-1, 1] as const) {
          const inOff0 = s.halfWidth + 0.04;
          const outOff0 = s.halfWidth + 0.56;
          const inOff1 = sNext.halfWidth + 0.04;
          const outOff1 = sNext.halfWidth + 0.56;
          const cy0B = s.point.y - 0.03;
          const cy0T = s.point.y + 0.26;
          const cy1B = sNext.point.y - 0.03;
          const cy1T = sNext.point.y + 0.26;

          const cBase = curbVerts.length / 3;
          // 0:In0B, 1:In0T, 2:Out0T, 3:Out0B, 4:In1B, 5:In1T, 6:Out1T, 7:Out1B
          curbVerts.push(
            s.point.x + s.right.x * side * inOff0, cy0B, s.point.z + s.right.z * side * inOff0,
            s.point.x + s.right.x * side * inOff0, cy0T, s.point.z + s.right.z * side * inOff0,
            s.point.x + s.right.x * side * outOff0, cy0T, s.point.z + s.right.z * side * outOff0,
            s.point.x + s.right.x * side * outOff0, cy0B, s.point.z + s.right.z * side * outOff0,
            sNext.point.x + sNext.right.x * side * inOff1, cy1B, sNext.point.z + sNext.right.z * side * inOff1,
            sNext.point.x + sNext.right.x * side * inOff1, cy1T, sNext.point.z + sNext.right.z * side * inOff1,
            sNext.point.x + sNext.right.x * side * outOff1, cy1T, sNext.point.z + sNext.right.z * side * outOff1,
            sNext.point.x + sNext.right.x * side * outOff1, cy1B, sNext.point.z + sNext.right.z * side * outOff1,
          );
          if (side === 1) {
            curbIndices.push(
              cBase + 1, cBase + 2, cBase + 5, cBase + 2, cBase + 6, cBase + 5, // Top
              cBase + 0, cBase + 1, cBase + 4, cBase + 1, cBase + 5, cBase + 4, // Inner face (-right)
              cBase + 2, cBase + 3, cBase + 6, cBase + 3, cBase + 7, cBase + 6, // Outer face (+right)
            );
          } else {
            curbIndices.push(
              cBase + 1, cBase + 5, cBase + 2, cBase + 2, cBase + 5, cBase + 6, // Top
              cBase + 0, cBase + 4, cBase + 1, cBase + 1, cBase + 4, cBase + 5, // Inner face (+right)
              cBase + 2, cBase + 6, cBase + 3, cBase + 3, cBase + 6, cBase + 7, // Outer face (-right)
            );
          }
        }
      }
    }
  }

  // Build smooth flared T-junction bell-mouth aprons at all 8 branch intersections + 4 town/landmark mouths
  const apronVerts: number[] = [];
  const apronUvs: number[] = [];
  const apronIndices: number[] = [];
  const mainSamples = roadSpline.roads[0].samples;
  const mainCount = mainSamples.length;

  for (const junc of roadSpline.junctions) {
    const branch = roadSpline.getRoad(junc.branchId);
    const isStart = junc.mainIndex === findNearestMainSample(branch.samples[0].point.x, branch.samples[0].point.z).indexInRoad;
    const exitIdx = isStart
      ? Math.min(branch.samples.length - 1, 7)
      : Math.max(0, branch.samples.length - 8);
    const exitS = branch.samples[exitIdx];
    const mCenter = mainSamples[junc.mainIndex];

    // Direction from main centerline out along branch throat
    const outDirX = exitS.point.x - mCenter.point.x;
    const outDirZ = exitS.point.z - mCenter.point.z;
    const outLen = Math.hypot(outDirX, outDirZ) || 1;
    const ox = outDirX / outLen;
    const oz = outDirZ / outLen;
    const bRightX = -oz;
    const bRightZ = ox;

    const mouthDist = Math.max(mCenter.halfWidth + 11.5, outLen + 2.5);
    const branchHw = exitS.halfWidth + 0.12;
    const mouthCenter: [number, number, number] = [
      mCenter.point.x + ox * mouthDist,
      exitS.point.y - 0.008,
      mCenter.point.z + oz * mouthDist,
    ];
    const mouthLeft: [number, number, number] = [
      mouthCenter[0] - bRightX * branchHw,
      mouthCenter[1],
      mouthCenter[2] - bRightZ * branchHw,
    ];
    const mouthRight: [number, number, number] = [
      mouthCenter[0] + bRightX * branchHw,
      mouthCenter[1],
      mouthCenter[2] + bRightZ * branchHw,
    ];

    // Span along main around junction for smooth curved flare radii
    const spanSteps = 5;
    const arcPts: [number, number, number][] = [];
    for (let k = -spanSteps; k <= spanSteps; k++) {
      const idx = (junc.mainIndex + k + mainCount) % mainCount;
      const ms = mainSamples[idx];
      const lat = junc.side * (ms.halfWidth - 0.35);
      arcPts.push([
        ms.point.x + ms.right.x * lat,
        ms.point.y - 0.012,
        ms.point.z + ms.right.z * lat,
      ]);
    }

    // Fan curved fillet strips from main edge arc to branch throat points
    const midIdx = spanSteps;
    for (let k = 0; k < arcPts.length - 1; k++) {
      const pA = arcPts[k];
      const pB = arcPts[k + 1];
      const dAL = (pA[0] - mouthLeft[0]) ** 2 + (pA[2] - mouthLeft[2]) ** 2;
      const dAR = (pA[0] - mouthRight[0]) ** 2 + (pA[2] - mouthRight[2]) ** 2;
      const target =
        k < midIdx - 1
          ? dAL < dAR
            ? mouthLeft
            : mouthRight
          : k >= midIdx + 1
            ? dAR < dAL
              ? mouthRight
              : mouthLeft
            : mouthCenter;
      pushUpwardTri(apronVerts, apronUvs, apronIndices, pA, pB, target);
    }
    pushUpwardTri(apronVerts, apronUvs, apronIndices, arcPts[midIdx - 1], mouthCenter, mouthLeft);
    pushUpwardTri(apronVerts, apronUvs, apronIndices, arcPts[midIdx + 1], mouthRight, mouthCenter);
  }

  // Smooth corner fillets at town cross-streets & highway forecourt mouths
  for (const sp of [
    { t: LANDMARK_T.PETROL_PUMP, side: 1 as const, halfMouth: 11.5 },
    { t: LANDMARK_T.HIGHWAY_DHABA, side: -1 as const, halfMouth: 11.5 },
    { t: LANDMARK_T.TOWN_INTERSECTION_1, side: 1 as const, halfMouth: 5.2 },
    { t: LANDMARK_T.TOWN_INTERSECTION_1, side: -1 as const, halfMouth: 5.2 },
    { t: LANDMARK_T.TOWN_INTERSECTION_2, side: 1 as const, halfMouth: 4.9 },
    { t: LANDMARK_T.TOWN_INTERSECTION_2, side: -1 as const, halfMouth: 4.9 },
  ]) {
    const s = roadSpline.getSampleAtT(sp.t);
    const y = s.point.y - 0.012;
    const edgeBaseX = s.point.x + s.right.x * sp.side * (s.halfWidth - 0.3);
    const edgeBaseZ = s.point.z + s.right.z * sp.side * (s.halfWidth - 0.3);
    const outX = edgeBaseX + s.right.x * sp.side * 4.5;
    const outZ = edgeBaseZ + s.right.z * sp.side * 4.5;
    const flare = sp.halfMouth + 5.2;

    const pBack: [number, number, number] = [edgeBaseX - s.tangent.x * flare, y, edgeBaseZ - s.tangent.z * flare];
    const pFwd: [number, number, number] = [edgeBaseX + s.tangent.x * flare, y, edgeBaseZ + s.tangent.z * flare];
    const pOutBack: [number, number, number] = [outX - s.tangent.x * sp.halfMouth, y, outZ - s.tangent.z * sp.halfMouth];
    const pOutFwd: [number, number, number] = [outX + s.tangent.x * sp.halfMouth, y, outZ + s.tangent.z * sp.halfMouth];

    pushUpwardTri(apronVerts, apronUvs, apronIndices, pBack, pFwd, pOutFwd);
    pushUpwardTri(apronVerts, apronUvs, apronIndices, pBack, pOutFwd, pOutBack);
  }

  // Include all T-junction bell-mouth aprons & corner fillets in road physics trimesh
  const apronPhysBase = physicsVerts.length / 3;
  for (let i = 0; i < apronVerts.length; i++) {
    physicsVerts.push(apronVerts[i]);
  }
  for (let i = 0; i < apronIndices.length; i++) {
    physicsIndices.push(apronPhysBase + apronIndices[i]);
  }

  // Include paved Petrol Pump forecourt, Dhaba forecourt, and Jorhat Town cross-streets in road physics trimesh
  const tmpEuler = new THREE.Euler(-Math.PI * 0.5, 0, 0);
  const tmpQuat = new THREE.Quaternion();
  const tmpVec = new THREE.Vector3();
  const dummyUvs: number[] = [];
  for (const sp of getSpurRoadSpecs()) {
    tmpEuler.set(-Math.PI * 0.5, 0, sp.rotationY);
    tmpQuat.setFromEuler(tmpEuler);
    const hx = sp.width * 0.5;
    const hz = sp.length * 0.5;
    const toWorld = (lx: number, ly: number): [number, number, number] => {
      tmpVec.set(lx, ly, 0).applyQuaternion(tmpQuat);
      return [
        sp.position[0] + tmpVec.x,
        sp.position[1] + tmpVec.y,
        sp.position[2] + tmpVec.z,
      ];
    };
    const pTL = toWorld(-hx, hz);
    const pTR = toWorld(hx, hz);
    const pBL = toWorld(-hx, -hz);
    const pBR = toWorld(hx, -hz);
    pushUpwardTri(physicsVerts, dummyUvs, physicsIndices, pTL, pBL, pTR);
    pushUpwardTri(physicsVerts, dummyUvs, physicsIndices, pTR, pBL, pBR);
  }

  const physPosAttr = new Float32Array(physicsVerts);
  const visPosAttr = new Float32Array(visVerts);
  const visUvAttr = new Float32Array(visUvs);

  const makeRoadGeo = (idxList: number[]) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(visPosAttr, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(visUvAttr, 2));
    geo.setIndex(idxList);
    geo.computeVertexNormals();
    return geo;
  };

  const geometry2Lane = makeRoadGeo(indices2Lane);
  const geometry4Lane = makeRoadGeo(indices4Lane);
  const geometryTown = makeRoadGeo(indicesTown);
  const geometryRural = makeRoadGeo(indicesRural);

  const junctionApronGeo = new THREE.BufferGeometry();
  junctionApronGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array(apronVerts), 3),
  );
  junctionApronGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(apronUvs), 2));
  junctionApronGeo.setIndex(apronIndices);
  junctionApronGeo.computeVertexNormals();

  const bridgeDeckGeo = new THREE.BufferGeometry();
  bridgeDeckGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array(bridgeVerts), 3),
  );
  bridgeDeckGeo.setIndex(bridgeIndices);
  bridgeDeckGeo.computeVertexNormals();

  const bridgeCurbGeo = new THREE.BufferGeometry();
  bridgeCurbGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array(curbVerts), 3),
  );
  bridgeCurbGeo.setIndex(curbIndices);
  bridgeCurbGeo.computeVertexNormals();

  return {
    geometry2Lane,
    geometry4Lane,
    geometryTown,
    geometryRural,
    junctionApronGeo,
    bridgeDeckGeo,
    bridgeCurbGeo,
    physicsVertices: physPosAttr,
    physicsIndices: new Uint32Array(physicsIndices),
  };
}

export function buildRoadVergeGeometry(): THREE.BufferGeometry {
  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (const road of roadSpline.roads) {
    const count = road.samples.length;
    const vertSteps = road.closed ? count + 1 : count;
    const segCount = road.closed ? count : count - 1;
    const segLen = road.totalLength / segCount;

    for (const side of [-1, 1] as const) {
      const base = vertices.length / 3;
      let accum = 0;

      for (let i = 0; i < vertSteps; i++) {
        const idx = i % count;
        const s = road.samples[idx];
        const prevS = road.samples[road.closed ? (idx - 1 + count) % count : Math.max(0, idx - 1)];
        const nextS = road.samples[road.closed ? (idx + 1) % count : Math.min(count - 1, idx + 1)];
        const isBridgeAbutment = s.isBridge && (!prevS.isBridge || !nextS.isBridge);

        const innerOff = isBridgeAbutment ? s.halfWidth + 0.52 : s.halfWidth - 0.12;
        const outerOff = isBridgeAbutment ? s.halfWidth + 0.80 : s.halfWidth + 2.25;

        const ix = s.point.x + s.right.x * side * innerOff;
        const iz = s.point.z + s.right.z * side * innerOff;
        const ox = s.point.x + s.right.x * side * outerOff;
        const oz = s.point.z + s.right.z * side * outerOff;

        vertices.push(ix, s.point.y - 0.02, iz);
        vertices.push(ox, s.point.y - (isBridgeAbutment ? 0.05 : 0.22), oz);

        const vCoord = accum / 10.0;
        uvs.push(0, vCoord);
        uvs.push(1, vCoord);
        accum += segLen;
      }

      for (let i = 0; i < segCount; i++) {
        const s = road.samples[i];
        const sNext = road.samples[(i + 1) % count];
        if (s.isBridge && sNext.isBridge) continue;

        if (road.id === 'main') {
          let blockedByJunction = false;
          for (let j = 0; j < roadSpline.junctions.length; j++) {
            const junc = roadSpline.junctions[j];
            if (junc.side !== side) continue;
            const dx = s.point.x - junc.x;
            const dz = s.point.z - junc.z;
            if (dx * dx + dz * dz < 16 * 16) {
              blockedByJunction = true;
              break;
            }
          }
          if (blockedByJunction) continue;

          // Clear verges cleanly across forecourt & town cross-street mouths
          if (side === 1 && Math.abs(s.t - LANDMARK_T.PETROL_PUMP) < 0.011) continue;
          if (side === -1 && Math.abs(s.t - LANDMARK_T.HIGHWAY_DHABA) < 0.011) continue;
          if (
            Math.abs(s.t - LANDMARK_T.TOWN_INTERSECTION_1) < 0.003 ||
            Math.abs(s.t - LANDMARK_T.TOWN_INTERSECTION_2) < 0.003
          ) {
            continue;
          }
        } else {
          // Skip branch verges overlapping the main road corridor
          const sNext = road.samples[i + 1];
          const mx = (s.point.x + sNext.point.x) * 0.5;
          const mz = (s.point.z + sNext.point.z) * 0.5;
          const mS = findNearestMainSample(mx, mz);
          const dx = mx - mS.point.x;
          const dz = mz - mS.point.z;
          const absLat = Math.abs(dx * mS.right.x + dz * mS.right.z);
          const absAlong = Math.abs(dx * mS.tangent.x + dz * mS.tangent.z);
          if (absLat < mS.halfWidth + 2.5 && absAlong < 30) continue;
        }

        const a = base + i * 2;
        const b = base + i * 2 + 1;
        const c = base + (i + 1) * 2;
        const d = base + (i + 1) * 2 + 1;
        // Upward-wound verge triangles for both road edges
        if (side === 1) {
          indices.push(a, b, c, b, d, c);
        } else {
          indices.push(a, c, b, b, c, d);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertices), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
