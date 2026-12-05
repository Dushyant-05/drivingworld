import * as THREE from 'three';
import {
  RIVER_WATER_Y,
  getMainRiverCenterZ,
  getMainRiverHalfWidth,
  getStreamCenterX,
  getStreamHalfWidth,
  queryRiver,
} from './riverMath';
import {
  LANDMARK_T,
  ROAD_SAMPLES_COUNT,
  type RoadId,
  type WorldRegionId,
  roadSpline,
} from './roadSpline';
import { createDirtTrailQueryResult, getDirtTrailNetwork } from './dirtTrails';
import { getMedianIntervals, shouldHaveGuardrailOnRoad } from './terrainGeometry';
import {
  ASSAM_PONDS,
  fbm2D,
  getBaseLandscapeHeight,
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
  | 'narrow-bridge'
  | 'tea-estate-sign'
  | 'junction-jorhat'
  | 'junction-tea'
  | 'gantry-nh'
  | 'gantry-town'
  | 'pass-sikkim'
  | 'monastery-sign'
  | 'waterfall-warn';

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
  capColor: string;
}

export interface ElectricPolePlacement {
  position: [number, number, number];
  rotationY: number;
  topPos: [number, number, number];
  roadId: RoadId;
  hasStreetLamp?: boolean;
  hasTransformer?: boolean;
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
  | 'tea-factory'
  | 'tea-bungalow'
  | 'bhoral'
  | 'tea-gate'
  | 'tea-stall'
  | 'fruit-vendor'
  | 'kirana-shop'
  | 'town-building'
  | 'market-stall'
  | 'bus-stop'
  | 'temple'
  | 'monastery'
  | 'chorten'
  | 'prayer-wheel-shrine'
  | 'himalayan-house'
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

export type ParkedVehicleKind =
  | 'sedan'
  | 'suv'
  | 'van'
  | 'hatchback'
  | 'truck'
  | 'auto'
  | 'scooter';

export interface ParkedVehiclePlacement {
  kind: ParkedVehicleKind;
  position: [number, number, number];
  rotationY: number;
  primaryColor: string;
  secondaryColor: string;
}

export type RoadsidePropKind =
  | 'bamboo-fence'
  | 'haystack'
  | 'wood-stack'
  | 'village-well'
  | 'tea-baskets'
  | 'bunting';

export interface RoadsidePropPlacement {
  kind: RoadsidePropKind;
  position: [number, number, number];
  rotationY: number;
  scale: number;
}

export interface RiverBoatPlacement {
  position: [number, number, number];
  rotationY: number;
  scale: number;
  hasCanopy: boolean;
  stakePos: [number, number, number];
}

export interface LotusPadPlacement {
  position: [number, number, number];
  scale: number;
  rotationY: number;
  hasBloom: boolean;
  bloomTint: [number, number, number];
}

export type WildlifeKind = 'egret' | 'cattle' | 'rhino' | 'elephant';

export interface WildlifePlacement {
  kind: WildlifeKind;
  position: [number, number, number];
  rotationY: number;
  scale: number;
  colorHex: string;
  phase: number;
}

export interface BirdFlockPlacement {
  center: [number, number, number];
  orbitRadius: number;
  speed: number;
  count: number;
  isVFormation: boolean;
  scale: number;
  phase: number;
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

export interface WaterfallPlacement {
  crestPos: [number, number, number];
  poolPos: [number, number, number];
  rotationY: number;
  width: number;
  height: number;
}

export interface PrayerFlagSpan {
  startPos: [number, number, number];
  endPos: [number, number, number];
  sag: number;
  flagCount: number;
  scale: number;
}

export interface PrayerFlagPole {
  position: [number, number, number];
  rotationY: number;
  height: number;
}

export interface WorldPropsData {
  bambooClumps: FloraInstanceData[];
  betelPalms: FloraInstanceData[];
  coconutPalms: FloraInstanceData[];
  bananaTrees: FloraInstanceData[];
  teaBushes: FloraInstanceData[];
  albiziaShadeTrees: FloraInstanceData[];
  broadleafTrees: FloraInstanceData[];
  jungleCanopyTrees: FloraInstanceData[];
  hillTrees: FloraInstanceData[];
  hillPineTrees: FloraInstanceData[];
  mountainFirTrees: FloraInstanceData[];
  rhododendronTrees: FloraInstanceData[];
  hillFerns: FloraInstanceData[];
  roadsideShrubs: FloraInstanceData[];
  reedClumps: FloraInstanceData[];
  grassTufts: FloraInstanceData[];
  rocks: RockInstanceData[];
  signs: SignPlacement[];
  milestones: MilestonePlacement[];
  electricPoles: ElectricPolePlacement[];
  guardrailPosts: GuardrailPost[];
  medianBlocks: MedianBlock[];
  structures: StructurePlacement[];
  parkedVehicles: ParkedVehiclePlacement[];
  roadsideProps: RoadsidePropPlacement[];
  riverBoats: RiverBoatPlacement[];
  lotusPads: LotusPadPlacement[];
  wildlife: WildlifePlacement[];
  birdFlocks: BirdFlockPlacement[];
  tollPlaza: HeroLandmark;
  petrolPump: HeroLandmark;
  highwayDhaba: HeroLandmark;
  spurRoads: SpurRoadSlab[];
  culverts: CulvertPlacement[];
  bridgePiers: BridgePierPlacement[];
  waterfalls: WaterfallPlacement[];
  prayerFlagSpans: PrayerFlagSpan[];
  prayerFlagPoles: PrayerFlagPole[];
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
  const albiziaShadeTrees: FloraInstanceData[] = [];
  const broadleafTrees: FloraInstanceData[] = [];
  const jungleCanopyTrees: FloraInstanceData[] = [];
  const hillTrees: FloraInstanceData[] = [];
  const hillPineTrees: FloraInstanceData[] = [];
  const mountainFirTrees: FloraInstanceData[] = [];
  const rhododendronTrees: FloraInstanceData[] = [];
  const hillFerns: FloraInstanceData[] = [];
  const roadsideShrubs: FloraInstanceData[] = [];
  const reedClumps: FloraInstanceData[] = [];
  const grassTufts: FloraInstanceData[] = [];
  const rocks: RockInstanceData[] = [];

  const signs: SignPlacement[] = [];
  const milestones: MilestonePlacement[] = [];
  const electricPoles: ElectricPolePlacement[] = [];
  const guardrailPosts: GuardrailPost[] = [];
  const medianBlocks: MedianBlock[] = [];
  const structures: StructurePlacement[] = [];
  const parkedVehicles: ParkedVehiclePlacement[] = [];
  const roadsideProps: RoadsidePropPlacement[] = [];
  const riverBoats: RiverBoatPlacement[] = [];
  const lotusPads: LotusPadPlacement[] = [];
  const wildlife: WildlifePlacement[] = [];
  const birdFlocks: BirdFlockPlacement[] = [];
  const spurRoads: SpurRoadSlab[] = [];
  const culverts: CulvertPlacement[] = [];
  const bridgePiers: BridgePierPlacement[] = [];
  const waterfalls: WaterfallPlacement[] = [];
  const prayerFlagSpans: PrayerFlagSpan[] = [];
  const prayerFlagPoles: PrayerFlagPole[] = [];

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

  // 3. Indian Highway & State Road Kilometre Milestones along left shoulder (Main + Secondary Roads)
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
    const shoulderVergeY = s.point.y - 0.14;
    const capColor =
      s.roadKind === 'highway-4lane'
        ? '#eab308'
        : s.regionId === 'northeast-mountains' || s.regionId === 'tea-gardens'
          ? '#15803d'
          : '#334155';
    milestones.push({
      position: [x, Math.max(getTerrainHeight(x, z), shoulderVergeY), z],
      rotationY: yaw + Math.PI,
      km: 8 + m * 2,
      capColor,
    });
  }
  for (const branchSpec of [
    { roadId: 'rural-tea-link' as RoadId, ts: [0.22, 0.55, 0.84], cap: '#1e293b', baseKm: 4 },
    { roadId: 'central-valley-road' as RoadId, ts: [0.20, 0.48, 0.78], cap: '#15803d', baseKm: 6 },
    { roadId: 'hill-valley-connector' as RoadId, ts: [0.30, 0.65], cap: '#15803d', baseKm: 11 },
    { roadId: 'riverside-boulevard' as RoadId, ts: [0.26, 0.68], cap: '#15803d', baseKm: 3 },
  ]) {
    branchSpec.ts.forEach((bt, bi) => {
      const s = roadSpline.getSampleAtT(bt, branchSpec.roadId);
      if (s.isBridge || isNearJunction(s.point.x, s.point.z, 24)) return;
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);
      const offset = s.halfWidth + 1.3;
      const x = s.point.x - s.right.x * offset;
      const z = s.point.z - s.right.z * offset;
      if (isInOrNearWater(x, z, 2.0)) return;
      milestones.push({
        position: [x, Math.max(getTerrainHeight(x, z), s.point.y - 0.14), z],
        rotationY: yaw + Math.PI,
        km: branchSpec.baseKm + bi * 2,
        capColor: branchSpec.cap,
      });
    });
  }

  // 4. Indian Road Signs (Speed limits, chevrons, bridge/tea/junction boards, Overhead Gantries)
  const speedSignSpecs: { roadId: RoadId; t: number; kind: IndianSignKind; side?: -1 | 1 }[] = [
    { roadId: 'main', t: 0.02, kind: 'speed-60' },
    { roadId: 'main', t: 0.095, kind: 'tea-estate-sign' },
    { roadId: 'main', t: 0.14, kind: 'speed-60' },
    { roadId: 'main', t: 0.25, kind: 'speed-40' },
    { roadId: 'main', t: 0.23, kind: 'waterfall-warn' },
    { roadId: 'main', t: 0.305, kind: 'pass-sikkim' },
    { roadId: 'main', t: 0.334, kind: 'monastery-sign' },
    { roadId: 'main', t: 0.39, kind: 'speed-40' },
    { roadId: 'main', t: 0.565, kind: 'speed-100' },
    { roadId: 'main', t: 0.625, kind: 'narrow-bridge' },
    { roadId: 'main', t: 0.672, kind: 'speed-40' },
    { roadId: 'main', t: 0.677, kind: 'breaker-warn' },
    { roadId: 'main', t: 0.72, kind: 'speed-80' },
    { roadId: 'main', t: 0.785, kind: 'junction-jorhat' },
    { roadId: 'main', t: 0.805, kind: 'speed-30' },
    { roadId: 'main', t: 0.815, kind: 'breaker-warn' },
    { roadId: 'main', t: 0.87, kind: 'breaker-warn' },
    { roadId: 'main', t: 0.92, kind: 'breaker-warn' },
    { roadId: 'main', t: 0.946, kind: 'narrow-bridge' },
    { roadId: 'rural-tea-link', t: 0.12, kind: 'speed-40' },
    { roadId: 'rural-tea-link', t: 0.34, kind: 'tea-estate-sign' },
    { roadId: 'rural-tea-link', t: 0.43, kind: 'breaker-warn' },
    { roadId: 'central-valley-road', t: 0.14, kind: 'speed-80' },
    { roadId: 'central-valley-road', t: 0.64, kind: 'junction-tea' },
    { roadId: 'riverside-boulevard', t: 0.18, kind: 'speed-60' },
    { roadId: 'riverside-boulevard', t: 0.45, kind: 'narrow-bridge' },
    { roadId: 'hill-valley-connector', t: 0.25, kind: 'speed-40' },
    { roadId: 'hill-valley-connector', t: 0.31, kind: 'monastery-sign' },
    { roadId: 'hill-valley-connector', t: 0.61, kind: 'waterfall-warn' },
    { roadId: 'hill-valley-connector', t: 0.78, kind: 'junction-jorhat' },
  ];

  for (const spec of speedSignSpecs) {
    const s = roadSpline.getSampleAtT(spec.t, spec.roadId);
    if (s.isBridge || isNearJunction(s.point.x, s.point.z, 22)) continue;
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);
    const off = s.halfWidth + 1.45;
    const side = spec.side ?? -1;
    const x = s.point.x + s.right.x * side * off;
    const z = s.point.z + s.right.z * side * off;
    if (isInOrNearWater(x, z, 2.0)) continue;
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

  // 5. Electric Poles, Streetlights, Distribution Transformers & Overhead Wires along Countryside, Villages & Town
  let poleSerial = 0;
  for (const road of [
    roadSpline.getRoad('main'),
    roadSpline.getRoad('rural-tea-link'),
    roadSpline.getRoad('central-valley-road'),
    roadSpline.getRoad('riverside-boulevard'),
  ]) {
    const count = road.samples.length;
    const poleStep = road.id === 'main' ? 14 : 16;
    for (let i = 8; i < count - 8; i += poleStep) {
      const s = road.samples[i];
      if (
        s.isBridge ||
        (s.regionId !== 'assam-countryside' &&
          s.regionId !== 'indian-town' &&
          s.regionId !== 'riverside')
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
      const isTownPole = s.regionId === 'indian-town';
      const hasStreetLamp = isTownPole || (s.regionId === 'assam-countryside' && poleSerial % 3 === 0);
      const hasTransformer = (isTownPole && poleSerial % 5 === 1) || (!isTownPole && poleSerial % 11 === 3);
      poleSerial++;
      electricPoles.push({
        position: [x, y, z],
        rotationY: yaw + (side === -1 ? Math.PI : 0),
        topPos: [x, y + 6.8, z],
        roadId: road.id,
        hasStreetLamp,
        hasTransformer,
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
        variant: idx % 4,
        colorHex: wallColors[idx % wallColors.length],
        accentHex: tinRoofColors[idx % tinRoofColors.length],
      });
      // Add bamboo & thatch Assam rice granary (Bhoral) beside selected homesteads
      if (idx % 2 === 0) {
        const bPlot = placeSidePlot(h.t + 0.004, h.side, h.off + 2.4, true, h.roadId);
        if (!isInOrNearWater(bPlot.position[0], bPlot.position[2], 3.5) && !isNearJunction(bPlot.position[0], bPlot.position[2], 22)) {
          structures.push({
            kind: 'bhoral',
            position: bPlot.position,
            rotationY: bPlot.rotationY,
            scale: 0.95 + (idx % 2) * 0.12,
            variant: idx % 2,
            colorHex: '#b48a52',
            accentHex: '#926736',
          });
        }
      }
    }
  });

  // Upper Assam Tea Estate Heritage Structures (Tea Factory, Burra Bungalow, Tea Gate Arch)
  for (const ts of [
    { roadId: 'rural-tea-link' as RoadId, t: 0.56, side: 1 as const, off: 17.5, kind: 'tea-factory' as const },
    { roadId: 'main' as RoadId, t: 0.165, side: -1 as const, off: 16.0, kind: 'tea-bungalow' as const },
    { roadId: 'rural-tea-link' as RoadId, t: 0.78, side: -1 as const, off: 15.0, kind: 'tea-bungalow' as const },
  ]) {
    const p = placeSidePlot(ts.t, ts.side, ts.off, true, ts.roadId);
    if (!isInOrNearWater(p.position[0], p.position[2], 5.5) && !isNearJunction(p.position[0], p.position[2], 24)) {
      structures.push({
        kind: ts.kind,
        position: p.position,
        rotationY: p.rotationY,
        scale: 1.0,
        variant: 0,
        colorHex: ts.kind === 'tea-factory' ? '#9c4221' : '#f5f0e4',
        accentHex: ts.kind === 'tea-factory' ? '#1e4d2b' : '#7f2d1b',
      });
    }
  }
  {
    const gateS = roadSpline.getSampleAtT(0.104, 'main');
    structures.push({
      kind: 'tea-gate',
      position: [gateS.point.x, gateS.point.y, gateS.point.z],
      rotationY: Math.atan2(gateS.tangent.x, gateS.tangent.z),
      scale: 1.0,
      variant: 0,
      colorHex: '#14532d',
      accentHex: '#facc15',
    });
  }

  // Chai Tea Stalls, Fruit Vendors, Kirana Shops across villages & town
  [
    { roadId: 'main' as RoadId, t: 0.022, side: -1 as const, off: 5.5, kind: 'tea-stall' as const },
    { roadId: 'main' as RoadId, t: 0.044, side: -1 as const, off: 5.2, kind: 'fruit-vendor' as const },
    { roadId: 'main' as RoadId, t: 0.082, side: 1 as const, off: 6.2, kind: 'kirana-shop' as const },
    { roadId: 'main' as RoadId, t: 0.155, side: -1 as const, off: 6.0, kind: 'tea-stall' as const },
    { roadId: 'main' as RoadId, t: 0.348, side: 1 as const, off: 6.4, kind: 'tea-stall' as const },
    { roadId: 'main' as RoadId, t: 0.412, side: -1 as const, off: 6.4, kind: 'tea-stall' as const },
    { roadId: 'main' as RoadId, t: 0.592, side: -1 as const, off: 7.2, kind: 'tea-stall' as const },
    { roadId: 'main' as RoadId, t: 0.762, side: 1 as const, off: 7.2, kind: 'fruit-vendor' as const },
    { roadId: 'main' as RoadId, t: 0.822, side: -1 as const, off: 6.2, kind: 'tea-stall' as const },
    { roadId: 'main' as RoadId, t: 0.858, side: 1 as const, off: 6.4, kind: 'kirana-shop' as const },
    { roadId: 'main' as RoadId, t: 0.892, side: -1 as const, off: 5.8, kind: 'fruit-vendor' as const },
    { roadId: 'main' as RoadId, t: 0.916, side: 1 as const, off: 6.4, kind: 'kirana-shop' as const },
    { roadId: 'rural-tea-link' as RoadId, t: 0.45, side: -1 as const, off: 5.4, kind: 'tea-stall' as const },
    { roadId: 'rural-tea-link' as RoadId, t: 0.54, side: 1 as const, off: 5.4, kind: 'fruit-vendor' as const },
    { roadId: 'central-valley-road' as RoadId, t: 0.27, side: -1 as const, off: 5.8, kind: 'tea-stall' as const },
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

  // Jorhat Town 2-4 Storey Shops & Residential Buildings (varied layouts, facades & silhouettes)
  const townPalette = ['#e8d4b4', '#d8e4dc', '#ebd2c6', '#dcd8cf', '#e4d6a7', '#cfdbe6'];
  const townTrim = ['#9a3412', '#1e40af', '#166534', '#92400e', '#7f1d1d', '#0f766e'];
  for (let i = 0; i < 26; i++) {
    const t = 0.796 + (i / 26) * 0.126;
    if (
      Math.abs(t - LANDMARK_T.TOWN_INTERSECTION_1) < 0.009 ||
      Math.abs(t - LANDMARK_T.TOWN_INTERSECTION_2) < 0.009
    ) {
      continue;
    }
    const side: -1 | 1 = i % 2 === 0 ? -1 : 1;
    const p = placeSidePlot(t, side, 9.6 + (i % 3) * 1.5, true);
    if (isInOrNearWater(p.position[0], p.position[2], 5.0)) continue;
    structures.push({
      kind: 'town-building',
      position: p.position,
      rotationY: p.rotationY,
      scale: 0.94 + (i % 4) * 0.08,
      variant: i % 6,
      colorHex: townPalette[i % townPalette.length],
      accentHex: townTrim[i % townTrim.length],
    });
  }

  // Local Bazaar Market Stalls cluster in Jorhat Town
  for (let i = 0; i < 10; i++) {
    const t = 0.87 + i * 0.0038;
    const side: -1 | 1 = i % 2 === 0 ? 1 : -1;
    const p = placeSidePlot(t, side, 4.9, true);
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

  // Arunachal Pradesh & Sikkim Buddhist Monasteries (Gompas), Chorten Stupas, Prayer-Wheel Shrines & Mountain Houses
  for (const mp of [
    { roadId: 'main' as RoadId, t: 0.345, side: 1 as const, off: 23.0, scale: 1.08, variant: 0 },
    { roadId: 'hill-valley-connector' as RoadId, t: 0.35, side: 1 as const, off: 22.0, scale: 0.98, variant: 1 },
  ]) {
    const p = placeSidePlot(mp.t, mp.side, mp.off, true, mp.roadId);
    if (!isInOrNearWater(p.position[0], p.position[2], 5.0) && !isNearJunction(p.position[0], p.position[2], 24)) {
      structures.push({
        kind: 'monastery',
        position: p.position,
        rotationY: p.rotationY,
        scale: mp.scale,
        variant: mp.variant,
        colorHex: '#f5f0e4',
        accentHex: '#991b1b',
      });
    }
  }

  for (const cp of [
    { roadId: 'main' as RoadId, t: 0.310, side: 1 as const, off: 10.5 },
    { roadId: 'main' as RoadId, t: 0.342, side: -1 as const, off: 10.5 },
    { roadId: 'main' as RoadId, t: 0.415, side: -1 as const, off: 11.2 },
    { roadId: 'main' as RoadId, t: 0.482, side: 1 as const, off: 11.0 },
    { roadId: 'hill-valley-connector' as RoadId, t: 0.22, side: 1 as const, off: 11.5 },
  ]) {
    const p = placeSidePlot(cp.t, cp.side, cp.off, true, cp.roadId);
    if (!isInOrNearWater(p.position[0], p.position[2], 3.5) && !isNearJunction(p.position[0], p.position[2], 20)) {
      structures.push({
        kind: 'chorten',
        position: p.position,
        rotationY: p.rotationY,
        scale: 1.0,
        variant: 0,
        colorHex: '#f8fafc',
        accentHex: '#d97706',
      });
    }
  }

  for (const pw of [
    { roadId: 'main' as RoadId, t: 0.265, side: 1 as const, off: 8.2 },
    { roadId: 'main' as RoadId, t: 0.355, side: -1 as const, off: 8.2 },
    { roadId: 'main' as RoadId, t: 0.422, side: 1 as const, off: 8.4 },
    { roadId: 'hill-valley-connector' as RoadId, t: 0.42, side: -1 as const, off: 8.2 },
  ]) {
    const p = placeSidePlot(pw.t, pw.side, pw.off, true, pw.roadId);
    if (!isInOrNearWater(p.position[0], p.position[2], 3.0) && !isNearJunction(p.position[0], p.position[2], 20)) {
      structures.push({
        kind: 'prayer-wheel-shrine',
        position: p.position,
        rotationY: p.rotationY,
        scale: 1.0,
        variant: 0,
        colorHex: '#b91c1c',
        accentHex: '#facc15',
      });
    }
  }

  const himalayanHousePalette = ['#efe8da', '#e6dfd0', '#dce2d9', '#ede4d3'];
  const himalayanRoofPalette = ['#1e3a5f', '#7f1d1d', '#14532d', '#374151'];
  [
    { roadId: 'main' as RoadId, t: 0.295, side: 1 as const, off: 11.2 },
    { roadId: 'main' as RoadId, t: 0.325, side: -1 as const, off: 10.8 },
    { roadId: 'main' as RoadId, t: 0.368, side: 1 as const, off: 11.2 },
    { roadId: 'main' as RoadId, t: 0.402, side: -1 as const, off: 11.4 },
    { roadId: 'main' as RoadId, t: 0.442, side: 1 as const, off: 11.2 },
    { roadId: 'hill-valley-connector' as RoadId, t: 0.28, side: 1 as const, off: 11.0 },
    { roadId: 'hill-valley-connector' as RoadId, t: 0.56, side: -1 as const, off: 11.4 },
  ].forEach((hp, idx) => {
    const p = placeSidePlot(hp.t, hp.side, hp.off, true, hp.roadId);
    if (!isInOrNearWater(p.position[0], p.position[2], 4.0) && !isNearJunction(p.position[0], p.position[2], 22)) {
      structures.push({
        kind: 'himalayan-house',
        position: p.position,
        rotationY: p.rotationY,
        scale: 0.94 + (idx % 3) * 0.08,
        variant: idx % 3,
        colorHex: himalayanHousePalette[idx % himalayanHousePalette.length],
        accentHex: himalayanRoofPalette[idx % himalayanRoofPalette.length],
      });
    }
  });

  // Indian Bus Stops
  for (const bs of [
    { roadId: 'main' as RoadId, t: 0.088, side: -1 as const, off: 4.8 },
    { roadId: 'main' as RoadId, t: 0.772, side: -1 as const, off: 5.5 },
    { roadId: 'main' as RoadId, t: 0.912, side: -1 as const, off: 4.8 },
    { roadId: 'rural-tea-link' as RoadId, t: 0.48, side: 1 as const, off: 4.6 },
    { roadId: 'central-valley-road' as RoadId, t: 0.56, side: 1 as const, off: 5.0 },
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

  // Scenic Arunachal & Sikkim Cliff Waterfalls (strictly anchored on natural cliff slopes off-road)
  for (const wfSpec of [
    { roadId: 'main' as RoadId, t: 0.240, side: -1 as const, poolOff: 12.8, crestOff: 40.0, width: 4.8 },
    { roadId: 'main' as RoadId, t: 0.280, side: -1 as const, poolOff: 12.8, crestOff: 44.0, width: 4.2 },
    { roadId: 'hill-valley-connector' as RoadId, t: 0.650, side: -1 as const, poolOff: 13.0, crestOff: 41.0, width: 4.4 },
    { roadId: 'hill-valley-connector' as RoadId, t: 0.800, side: 1 as const, poolOff: 13.0, crestOff: 42.0, width: 4.6 },
  ]) {
    const s = roadSpline.getSampleAtT(wfSpec.t, wfSpec.roadId);
    const poolX = s.point.x + s.right.x * wfSpec.side * (s.halfWidth + wfSpec.poolOff);
    const poolZ = s.point.z + s.right.z * wfSpec.side * (s.halfWidth + wfSpec.poolOff);
    const crestX = s.point.x + s.right.x * wfSpec.side * (s.halfWidth + wfSpec.crestOff);
    const crestZ = s.point.z + s.right.z * wfSpec.side * (s.halfWidth + wfSpec.crestOff);
    const poolY = getTerrainHeight(poolX, poolZ);
    const crestY = Math.max(poolY + 12.5, getTerrainHeight(crestX, crestZ));
    const dx = poolX - crestX;
    const dz = poolZ - crestZ;
    const yaw = Math.atan2(dx, dz);
    waterfalls.push({
      crestPos: [crestX, crestY, crestZ],
      poolPos: [poolX, poolY, poolZ],
      rotationY: yaw,
      width: wfSpec.width,
      height: crestY - poolY,
    });
  }

  // Buddhist 5-Color Prayer Flags (Lungta Overhead Pass Garlands >= 6.8m clearance + Vertical Darchor Poles)
  for (const spanSpec of [
    { roadId: 'main' as RoadId, t: 0.252, extraSpan: 2.8, clearance: 7.1, flags: 18 },
    { roadId: 'main' as RoadId, t: 0.312, extraSpan: 3.0, clearance: 7.2, flags: 20 },
    { roadId: 'main' as RoadId, t: 0.345, extraSpan: 3.2, clearance: 7.4, flags: 22 },
    { roadId: 'main' as RoadId, t: 0.415, extraSpan: 3.0, clearance: 7.2, flags: 20 },
    { roadId: 'main' as RoadId, t: 0.478, extraSpan: 2.8, clearance: 7.0, flags: 18 },
    { roadId: 'hill-valley-connector' as RoadId, t: 0.225, extraSpan: 2.8, clearance: 7.0, flags: 18 },
    { roadId: 'hill-valley-connector' as RoadId, t: 0.352, extraSpan: 3.0, clearance: 7.2, flags: 18 },
    { roadId: 'hill-valley-connector' as RoadId, t: 0.520, extraSpan: 2.8, clearance: 7.0, flags: 18 },
  ]) {
    const s = roadSpline.getSampleAtT(spanSpec.t, spanSpec.roadId);
    const halfSpan = s.halfWidth + spanSpec.extraSpan;
    const lx = s.point.x - s.right.x * halfSpan;
    const lz = s.point.z - s.right.z * halfSpan;
    const rx = s.point.x + s.right.x * halfSpan;
    const rz = s.point.z + s.right.z * halfSpan;
    const ly = Math.max(getTerrainHeight(lx, lz), s.point.y);
    const ry = Math.max(getTerrainHeight(rx, rz), s.point.y);
    const topY = Math.max(ly, ry, s.point.y) + spanSpec.clearance;
    prayerFlagPoles.push(
      { position: [lx, getTerrainHeight(lx, lz) - 0.15, lz], rotationY: 0, height: topY - getTerrainHeight(lx, lz) + 0.55 },
      { position: [rx, getTerrainHeight(rx, rz) - 0.15, rz], rotationY: 0, height: topY - getTerrainHeight(rx, rz) + 0.55 },
    );
    prayerFlagSpans.push({
      startPos: [lx, topY, lz],
      endPos: [rx, topY, rz],
      sag: 0.65,
      flagCount: spanSpec.flags,
      scale: 1.0,
    });
  }

  // Additional Darchor vertical prayer-flag pole clusters & swags beside mountain overlooks, chortens & monasteries
  for (const cluster of [
    { roadId: 'main' as RoadId, t: 0.300, side: -1 as const, off: 8.6, count: 4 },
    { roadId: 'main' as RoadId, t: 0.340, side: 1 as const, off: 13.5, count: 5 },
    { roadId: 'main' as RoadId, t: 0.382, side: 1 as const, off: 9.2, count: 4 },
    { roadId: 'main' as RoadId, t: 0.420, side: -1 as const, off: 9.2, count: 4 },
    { roadId: 'hill-valley-connector' as RoadId, t: 0.345, side: 1 as const, off: 13.5, count: 4 },
    { roadId: 'hill-valley-connector' as RoadId, t: 0.525, side: 1 as const, off: 11.2, count: 3 },
  ]) {
    const s = roadSpline.getSampleAtT(cluster.t, cluster.roadId);
    const roadYaw = Math.atan2(s.tangent.x, s.tangent.z);
    for (let k = 0; k < cluster.count; k++) {
      const along = (k - (cluster.count - 1) * 0.5) * 3.8;
      const lat = cluster.side * (s.halfWidth + cluster.off + (k % 2) * 1.4);
      const px = s.point.x + s.right.x * lat + s.tangent.x * along;
      const pz = s.point.z + s.right.z * lat + s.tangent.z * along;
      if (isInOrNearWater(px, pz, 2.5)) continue;
      const py = getTerrainHeight(px, pz);
      const h = 5.2 + (k % 3) * 0.85;
      prayerFlagPoles.push({
        position: [px, py - 0.15, pz],
        rotationY: roadYaw + k * 0.4,
        height: h,
      });
      if (k > 0) {
        const prev = prayerFlagPoles[prayerFlagPoles.length - 2];
        prayerFlagSpans.push({
          startPos: [prev.position[0], prev.position[1] + prev.height - 0.3, prev.position[2]],
          endPos: [px, py - 0.15 + h - 0.3, pz],
          sag: 0.45,
          flagCount: 9,
          scale: 0.82,
        });
      }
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

  // 7b. Parked Vehicles near Buildings, Petrol Pump, Dhaba, Tea Factory & Jorhat Town (strictly off main carriageway)
  const localOffset = (
    origin: [number, number, number],
    yaw: number,
    lx: number,
    lz: number,
  ): [number, number, number] => {
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    const wx = origin[0] + lx * c + lz * sn;
    const wz = origin[2] - lx * sn + lz * c;
    return [wx, origin[1], wz];
  };

  // Petrol Pump forecourt parked cars near dispensers (aligned parallel to fuel islands)
  parkedVehicles.push(
    {
      kind: 'suv',
      position: localOffset(petrolPump.position, petrolPump.rotationY, -5.2, 0.2),
      rotationY: petrolPump.rotationY,
      primaryColor: '#f8fafc',
      secondaryColor: '#334155',
    },
    {
      kind: 'hatchback',
      position: localOffset(petrolPump.position, petrolPump.rotationY, 1.4, -0.4),
      rotationY: petrolPump.rotationY + Math.PI,
      primaryColor: '#dc2626',
      secondaryColor: '#1e293b',
    },
    {
      kind: 'auto',
      position: localOffset(petrolPump.position, petrolPump.rotationY, 6.2, -3.2),
      rotationY: petrolPump.rotationY + 0.35,
      primaryColor: '#15803d',
      secondaryColor: '#facc15',
    },
  );

  // Highway Dhaba forecourt parked trucks & traveller SUV
  parkedVehicles.push(
    {
      kind: 'truck',
      position: localOffset(highwayDhaba.position, highwayDhaba.rotationY, -7.8, 3.8),
      rotationY: highwayDhaba.rotationY + Math.PI * 0.5,
      primaryColor: '#ea580c',
      secondaryColor: '#1e40af',
    },
    {
      kind: 'truck',
      position: localOffset(highwayDhaba.position, highwayDhaba.rotationY, 8.2, 3.6),
      rotationY: highwayDhaba.rotationY - Math.PI * 0.45,
      primaryColor: '#15803d',
      secondaryColor: '#f59e0b',
    },
    {
      kind: 'sedan',
      position: localOffset(highwayDhaba.position, highwayDhaba.rotationY, 0.5, 5.2),
      rotationY: highwayDhaba.rotationY + Math.PI * 0.48,
      primaryColor: '#94a3b8',
      secondaryColor: '#1e293b',
    },
    {
      kind: 'van',
      position: localOffset(highwayDhaba.position, highwayDhaba.rotationY, 4.2, 5.1),
      rotationY: highwayDhaba.rotationY + Math.PI * 0.48,
      primaryColor: '#f8fafc',
      secondaryColor: '#0284c7',
    },
  );

  // Roadside & Town parked cars, vans, scooters & autos near shops/houses/tea factory
  const roadsideParkSpecs: {
    roadId: RoadId;
    t: number;
    side: -1 | 1;
    off: number;
    kind: ParkedVehicleKind;
    primaryColor: string;
    secondaryColor: string;
    yawBias?: number;
  }[] = [
    { roadId: 'main', t: 0.015, side: 1, off: 4.1, kind: 'scooter', primaryColor: '#1e3a8a', secondaryColor: '#e2e8f0', yawBias: 0.2 },
    { roadId: 'main', t: 0.032, side: -1, off: 4.5, kind: 'hatchback', primaryColor: '#f8fafc', secondaryColor: '#1e293b' },
    { roadId: 'main', t: 0.085, side: 1, off: 3.4, kind: 'scooter', primaryColor: '#b91c1c', secondaryColor: '#cbd5e1', yawBias: -0.25 },
    { roadId: 'main', t: 0.342, side: 1, off: 4.6, kind: 'van', primaryColor: '#f8fafc', secondaryColor: '#b91c1c' },
    { roadId: 'main', t: 0.816, side: 1, off: 3.3, kind: 'auto', primaryColor: '#15803d', secondaryColor: '#facc15' },
    { roadId: 'main', t: 0.834, side: -1, off: 3.5, kind: 'sedan', primaryColor: '#e2e8f0', secondaryColor: '#334155' },
    { roadId: 'main', t: 0.854, side: 1, off: 3.6, kind: 'hatchback', primaryColor: '#2563eb', secondaryColor: '#1e293b' },
    { roadId: 'main', t: 0.869, side: -1, off: 3.3, kind: 'scooter', primaryColor: '#0f172a', secondaryColor: '#f97316', yawBias: 0.3 },
    { roadId: 'main', t: 0.888, side: 1, off: 3.5, kind: 'suv', primaryColor: '#1e293b', secondaryColor: '#94a3b8' },
    { roadId: 'main', t: 0.905, side: -1, off: 3.4, kind: 'auto', primaryColor: '#15803d', secondaryColor: '#facc15' },
    { roadId: 'rural-tea-link', t: 0.548, side: 1, off: 7.4, kind: 'truck', primaryColor: '#b45309', secondaryColor: '#facc15', yawBias: Math.PI * 0.48 },
    { roadId: 'rural-tea-link', t: 0.44, side: -1, off: 3.1, kind: 'scooter', primaryColor: '#dc2626', secondaryColor: '#cbd5e1' },
    { roadId: 'central-valley-road', t: 0.53, side: 1, off: 3.5, kind: 'hatchback', primaryColor: '#f1f5f9', secondaryColor: '#334155' },
    { roadId: 'hill-valley-connector', t: 0.50, side: 1, off: 4.5, kind: 'van', primaryColor: '#e2e8f0', secondaryColor: '#0f766e' },
  ];
  for (const pv of roadsideParkSpecs) {
    const s = roadSpline.getSampleAtT(pv.t, pv.roadId);
    const lat = pv.side * (s.halfWidth + pv.off);
    const px = s.point.x + s.right.x * lat;
    const pz = s.point.z + s.right.z * lat;
    if (isInOrNearWater(px, pz, 2.5) || isNearJunction(px, pz, 18)) continue;
    const rq = roadSpline.queryXZ(px, pz);
    if (rq.distance < rq.halfWidth + 2.2) continue;
    const rawY = getTerrainHeight(px, pz);
    const py = Math.max(rawY, s.point.y - 0.24);
    const roadYaw = Math.atan2(s.tangent.x, s.tangent.z);
    parkedVehicles.push({
      kind: pv.kind,
      position: [px, py, pz],
      rotationY: roadYaw + (pv.yawBias ?? (pv.side === 1 ? 0 : Math.PI)),
      primaryColor: pv.primaryColor,
      secondaryColor: pv.secondaryColor,
    });
  }

  // Spatial clearance filter so dense vegetation never clips buildings, landmarks, spur roads, poles, or vehicle spawn
  const spawnTransform = roadSpline.getSpawnTransform(0);
  const spawnX = spawnTransform.position[0];
  const spawnZ = spawnTransform.position[2];

  const structureClearances = structures.map((st) => {
    let r = 4.6;
    if (st.kind === 'town-building') r = 8.4;
    else if (st.kind === 'assam-house') r = 6.8;
    else if (st.kind === 'tea-factory') r = 13.5;
    else if (st.kind === 'tea-bungalow') r = 9.5;
    else if (st.kind === 'bhoral') r = 3.4;
    else if (st.kind === 'tea-gate') r = 11.0;
    else if (st.kind === 'temple') r = 6.4;
    else if (st.kind === 'monastery') r = 13.5;
    else if (st.kind === 'chorten') r = 4.8;
    else if (st.kind === 'prayer-wheel-shrine') r = 4.2;
    else if (st.kind === 'himalayan-house') r = 7.2;
    else if (st.kind === 'viewpoint') r = 6.6;
    else if (st.kind === 'billboard') r = 4.5;
    return { x: st.position[0], z: st.position[2], r: r * st.scale };
  });

  const isBlockedByBuiltEnv = (x: number, z: number, floraRadius: number): boolean => {
    // Waterfalls cliff chute & plunge basin clearance
    for (let i = 0; i < waterfalls.length; i++) {
      const wf = waterfalls[i];
      const pdx = x - wf.poolPos[0];
      const pdz = z - wf.poolPos[2];
      if (pdx * pdx + pdz * pdz < (9.5 + floraRadius) * (9.5 + floraRadius)) return true;
      const midX = (wf.poolPos[0] + wf.crestPos[0]) * 0.5;
      const midZ = (wf.poolPos[2] + wf.crestPos[2]) * 0.5;
      const mdx = x - midX;
      const mdz = z - midZ;
      if (mdx * mdx + mdz * mdz < (11 + floraRadius) * (11 + floraRadius)) return true;
    }
    // Vehicle spawn overlook clearance
    const sdx = x - spawnX;
    const sdz = z - spawnZ;
    if (sdx * sdx + sdz * sdz < (16 + floraRadius) * (16 + floraRadius)) return true;

    // Hero landmarks
    const tdx = x - tollPlaza.position[0];
    const tdz = z - tollPlaza.position[2];
    if (tdx * tdx + tdz * tdz < (28 + floraRadius) * (28 + floraRadius)) return true;

    const pdx = x - petrolPump.position[0];
    const pdz = z - petrolPump.position[2];
    if (pdx * pdx + pdz * pdz < (24 + floraRadius) * (24 + floraRadius)) return true;

    const ddx = x - highwayDhaba.position[0];
    const ddz = z - highwayDhaba.position[2];
    if (ddx * ddx + ddz * ddz < (25 + floraRadius) * (25 + floraRadius)) return true;

    // Paved forecourts & town cross-streets
    for (let i = 0; i < spurRoads.length; i++) {
      const sp = spurRoads[i];
      const dx = x - sp.position[0];
      const dz = z - sp.position[2];
      const c = Math.cos(sp.rotationY);
      const sn = Math.sin(sp.rotationY);
      const lx = dx * c - dz * sn;
      const lz = dx * sn + dz * c;
      if (
        Math.abs(lx) < sp.width * 0.5 + floraRadius + 1.8 &&
        Math.abs(lz) < sp.length * 0.5 + floraRadius + 1.8
      ) {
        return true;
      }
    }

    // Villages, shops, temples, viewpoints, market stalls, tea estate buildings
    for (let i = 0; i < structureClearances.length; i++) {
      const sc = structureClearances[i];
      const dx = x - sc.x;
      const dz = z - sc.z;
      const minR = sc.r + floraRadius;
      if (dx * dx + dz * dz < minR * minR) return true;
    }

    // Parked vehicles clearance
    for (let i = 0; i < parkedVehicles.length; i++) {
      const pv = parkedVehicles[i];
      const dx = x - pv.position[0];
      const dz = z - pv.position[2];
      const minR = (pv.kind === 'truck' ? 5.2 : pv.kind === 'van' ? 4.0 : 3.2) + floraRadius;
      if (dx * dx + dz * dz < minR * minR) return true;
    }

    // Utility poles & non-gantry signs
    for (let i = 0; i < electricPoles.length; i++) {
      const ep = electricPoles[i];
      const dx = x - ep.position[0];
      const dz = z - ep.position[2];
      const minR = 1.6 + floraRadius;
      if (dx * dx + dz * dz < minR * minR) return true;
    }
    return false;
  };

  const dirtTrails = getDirtTrailNetwork(getBaseLandscapeHeight);
  const trailScratch = createDirtTrailQueryResult();
  const isNearDirtTrail = (x: number, z: number, extraPad: number): boolean => {
    const tq = dirtTrails.queryXZInto(x, z, trailScratch);
    return tq.distance < tq.halfWidth + extraPad;
  };

  // Spatial occupancy hash (8m cells) prevents overlapping trees, trunks & boulders
  const OCC_CELL = 8;
  const occupiedGrid = new Map<number, { x: number; z: number; r: number }[]>();
  const occKey = (gx: number, gz: number) => (gx + 2048) * 4096 + (gz + 2048);
  const canPlaceWithSpacing = (x: number, z: number, minDist: number): boolean => {
    const gx = Math.floor(x / OCC_CELL);
    const gz = Math.floor(z / OCC_CELL);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const list = occupiedGrid.get(occKey(gx + ox, gz + oz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const item = list[i];
          const req = Math.max(minDist, item.r);
          const dx = x - item.x;
          const dz = z - item.z;
          if (dx * dx + dz * dz < req * req) return false;
        }
      }
    }
    return true;
  };
  const markOccupied = (x: number, z: number, r: number) => {
    const gx = Math.floor(x / OCC_CELL);
    const gz = Math.floor(z / OCC_CELL);
    const key = occKey(gx, gz);
    let list = occupiedGrid.get(key);
    if (!list) {
      list = [];
      occupiedGrid.set(key, list);
    }
    list.push({ x, z, r });
  };

  // 8. Lush Contoured Assam Tea Garden Estates + Albizia Shade Trees
  const teaRoads: { roadId: RoadId; startT: number; endT: number; step: number; rows: number }[] = [
    { roadId: 'main', startT: 0.094, endT: 0.222, step: 2, rows: 10 },
    { roadId: 'rural-tea-link', startT: 0.34, endT: 0.96, step: 1, rows: 11 },
  ];
  for (const tr of teaRoads) {
    const road = roadSpline.getRoad(tr.roadId);
    const startI = Math.floor(tr.startT * road.samples.length);
    const endI = Math.floor(tr.endT * road.samples.length);
    for (let idx = startI; idx < endI; idx += tr.step) {
      const s = road.samples[idx];
      if (s.isBridge || isNearJunction(s.point.x, s.point.z, 19)) continue;
      for (const side of [-1, 1] as const) {
        for (let row = 0; row < tr.rows; row++) {
          const lat = s.halfWidth + 5.8 + row * 3.4 + (rand() - 0.5) * 0.45;
          for (let sub = 0; sub < 2; sub++) {
            if (teaBushes.length >= 4200) break;
            const along = sub * 2.1 + (rand() - 0.5) * 0.48;
            const x = s.point.x + s.right.x * side * lat + s.tangent.x * along;
            const z = s.point.z + s.right.z * side * lat + s.tangent.z * along;
            if (isInOrNearWater(x, z, 2.8) || isBlockedByBuiltEnv(x, z, 1.4)) continue;
            if (isNearDirtTrail(x, z, 2.2)) continue;
            const sample = sampleTerrain(x, z);
            if (sample.roadDist < sample.halfWidth + 5.2) continue;
            if (sample.height > 32) continue;
            const slope = getTerrainSlope(x, z);
            if (slope > 0.36) continue;
            const flushShift = fbm2D(x * 0.035, z * 0.035, 2) * 0.06;
            teaBushes.push({
              position: [x, sample.height - (0.06 + slope * 0.25), z],
              scale: 0.9 + rand() * 0.34,
              rotationY: Math.atan2(s.tangent.x, s.tangent.z) + (rand() - 0.5) * 0.35,
              tint: [
                Math.max(0.1, 0.14 + flushShift + rand() * 0.06),
                Math.min(0.62, 0.43 + flushShift + rand() * 0.15),
                Math.max(0.1, 0.14 + rand() * 0.05),
              ],
            });
          }
        }

        // Authentic Upper Assam Albizia umbrella shade trees rising gracefully above tea bushes
        if (idx % (tr.step * 2) === 0 && rand() < 0.82 && albiziaShadeTrees.length < 300) {
          const lat = s.halfWidth + 11.2 + rand() * 38;
          const x = s.point.x + s.right.x * side * lat + (rand() - 0.5) * 6;
          const z = s.point.z + s.right.z * side * lat + (rand() - 0.5) * 6;
          if (!isInOrNearWater(x, z, 3.2) && !isBlockedByBuiltEnv(x, z, 2.8) && !isNearDirtTrail(x, z, 4.5)) {
            const sample = sampleTerrain(x, z);
            const slope = getTerrainSlope(x, z);
            if (
              sample.roadDist >= sample.halfWidth + 10.0 &&
              sample.height < 34 &&
              slope <= 0.38 &&
              canPlaceWithSpacing(x, z, 5.2)
            ) {
              markOccupied(x, z, 4.5);
              albiziaShadeTrees.push({
                position: [x, sample.height - (0.14 + slope * 0.42), z],
                scale: 0.94 + rand() * 0.48,
                rotationY: rand() * Math.PI * 2,
                tint: [0.24 + rand() * 0.08, 0.48 + rand() * 0.12, 0.17 + rand() * 0.05],
              });
            }
          }
        }
      }
    }
  }

  // 9. Zonal Assam & Foothill Homestead Pockets (Organic bamboo, Tamul betel palms, coconut & banana clusters — zero uniform roadside rows)
  const homesteadStep = 3;
  for (const road of roadSpline.roads) {
    const count = road.samples.length;
    const step = road.id === 'main' ? homesteadStep : 2;
    for (let i = 0; i < count; i += step) {
      const s = road.samples[i];
      if (s.isBridge || isNearJunction(s.point.x, s.point.z, 20)) continue;
      if (
        s.regionId !== 'assam-countryside' &&
        s.regionId !== 'tea-gardens' &&
        s.regionId !== 'riverside' &&
        s.regionId !== 'indian-highway'
      ) {
        continue;
      }

      // Low-frequency valley vista mask so open paddies & river panoramas stay airy between pockets
      const vistaMask = fbm2D(s.point.x * 0.0044 + 2.7, s.point.z * 0.0044 - 1.9, 3) * 0.5 + 0.5;
      const pocketThreshold =
        s.regionId === 'indian-highway'
          ? 0.56
          : s.regionId === 'tea-gardens'
            ? 0.62
            : 0.44;
      if (vistaMask < pocketThreshold) continue;

      const anchorSide: -1 | 1 = fbm2D(s.point.x * 0.009, s.point.z * 0.009, 2) > 0 ? 1 : -1;
      const latCenter = s.halfWidth + 10.5 + rand() * 52;
      const cx = s.point.x + s.right.x * anchorSide * latCenter + (rand() - 0.5) * 9;
      const cz = s.point.z + s.right.z * anchorSide * latCenter + (rand() - 0.5) * 9;
      if (isInOrNearWater(cx, cz, 2.8) || isBlockedByBuiltEnv(cx, cz, 2.6) || isNearDirtTrail(cx, cz, 4.4)) {
        continue;
      }
      const baseSample = sampleTerrain(cx, cz);
      if (baseSample.roadDist < baseSample.halfWidth + 7.2) continue;
      if (baseSample.isPaddyPlot && rand() > 0.08) continue;
      if (baseSample.isTeaZone && rand() > 0.16) continue;
      const baseSlope = getTerrainSlope(cx, cz);
      if (baseSlope > 0.34) continue;

      // Sub-tropical foothill edge vs lowland Assamese village homestead mix
      const isFoothillClimb = baseSample.height > 11.5;
      const members = isFoothillClimb ? 2 + Math.floor(rand() * 2) : 2 + Math.floor(rand() * 3);
      for (let m = 0; m < members; m++) {
        const ang = rand() * Math.PI * 2;
        const dist = m === 0 ? 0 : 2.6 + rand() * 5.8;
        const x = cx + Math.cos(ang) * dist;
        const z = cz + Math.sin(ang) * dist;
        if (isInOrNearWater(x, z, 2.4) || isBlockedByBuiltEnv(x, z, 2.2) || isNearDirtTrail(x, z, 4.0)) {
          continue;
        }
        const sample = m === 0 ? baseSample : sampleTerrain(x, z);
        if (sample.roadDist < sample.halfWidth + 6.8 || (sample.isPaddyPlot && rand() > 0.08)) continue;
        const slope = m === 0 ? baseSlope : getTerrainSlope(x, z);
        if (slope > 0.35) continue;

        const pick = rand();
        if (isFoothillClimb) {
          if (pick < 0.72 && bambooClumps.length < 780 && canPlaceWithSpacing(x, z, 3.2)) {
            markOccupied(x, z, 2.8);
            bambooClumps.push({
              position: [x, sample.height - (0.1 + slope * 0.28), z],
              scale: 0.92 + rand() * 0.56,
              rotationY: rand() * Math.PI * 2,
              tint: [0.34 + rand() * 0.12, 0.54 + rand() * 0.14, 0.18 + rand() * 0.06],
            });
          } else if (bananaTrees.length < 560 && canPlaceWithSpacing(x, z, 2.6)) {
            markOccupied(x, z, 2.2);
            bananaTrees.push({
              position: [x, sample.height - (0.06 + slope * 0.24), z],
              scale: 0.85 + rand() * 0.42,
              rotationY: rand() * Math.PI * 2,
              tint: [0.28 + rand() * 0.11, 0.55 + rand() * 0.13, 0.17 + rand() * 0.06],
            });
          }
        } else if (pick < 0.36 && bambooClumps.length < 780 && canPlaceWithSpacing(x, z, 3.1)) {
          markOccupied(x, z, 2.8);
          bambooClumps.push({
            position: [x, sample.height - (0.1 + slope * 0.28), z],
            scale: 0.84 + rand() * 0.52,
            rotationY: rand() * Math.PI * 2,
            tint: [0.35 + rand() * 0.13, 0.55 + rand() * 0.14, 0.19 + rand() * 0.06],
          });
        } else if (pick < 0.62 && betelPalms.length < 620 && canPlaceWithSpacing(x, z, 2.6)) {
          markOccupied(x, z, 2.4);
          betelPalms.push({
            position: [x, sample.height - (0.08 + slope * 0.28), z],
            scale: 0.86 + rand() * 0.46,
            rotationY: rand() * Math.PI * 2,
            tint: [0.22 + rand() * 0.09, 0.48 + rand() * 0.13, 0.16 + rand() * 0.05],
          });
        } else if (pick < 0.82 && coconutPalms.length < 480 && canPlaceWithSpacing(x, z, 3.2)) {
          markOccupied(x, z, 2.8);
          coconutPalms.push({
            position: [x, sample.height - (0.08 + slope * 0.28), z],
            scale: 0.88 + rand() * 0.46,
            rotationY: rand() * Math.PI * 2,
            tint: [0.26 + rand() * 0.1, 0.5 + rand() * 0.13, 0.16 + rand() * 0.05],
          });
        } else if (bananaTrees.length < 560 && canPlaceWithSpacing(x, z, 2.6)) {
          markOccupied(x, z, 2.2);
          bananaTrees.push({
            position: [x, sample.height - (0.06 + slope * 0.24), z],
            scale: 0.82 + rand() * 0.44,
            rotationY: rand() * Math.PI * 2,
            tint: [0.28 + rand() * 0.11, 0.56 + rand() * 0.13, 0.17 + rand() * 0.06],
          });
        }
      }
    }
  }

  // Pond-bank Coconut Palms, Betel Palms & Banana Clusters around Assamese Pukhuris
  for (const pond of ASSAM_PONDS) {
    for (let k = 0; k < 10; k++) {
      const ang = (k / 10) * Math.PI * 2 + (rand() - 0.5) * 0.4;
      const r = pond.radius + 2.6 + rand() * 5.2;
      const px = pond.x + Math.cos(ang) * r;
      const pz = pond.z + Math.sin(ang) * r;
      if (isBlockedByBuiltEnv(px, pz, 1.8) || !canPlaceWithSpacing(px, pz, 2.8)) continue;
      const sample = sampleTerrain(px, pz);
      if (sample.roadDist < sample.halfWidth + 5.2) continue;
      markOccupied(px, pz, 2.4);
      if (k % 3 === 0 && bananaTrees.length < 560) {
        bananaTrees.push({
          position: [px, sample.height - 0.06, pz],
          scale: 0.9 + rand() * 0.35,
          rotationY: ang + Math.PI,
          tint: [0.3, 0.58, 0.18],
        });
      } else if (coconutPalms.length < 480) {
        coconutPalms.push({
          position: [px, sample.height - 0.08, pz],
          scale: 0.9 + rand() * 0.38,
          rotationY: ang + Math.PI,
          tint: [0.28, 0.53, 0.18],
        });
      }
    }
  }

  // 9b. Elevation-Stratified Eastern Himalayan & Valley Woodland Groves (Broadleaf/Hollong -> Oak/Rhododendron -> Khasi Pine -> Alpine Deodar/Fir)
  const addForestTree = (
    x: number,
    z: number,
    sample: ReturnType<typeof sampleTerrain>,
    slope: number,
  ) => {
    const isTownCore = sample.regionId === 'indian-town';
    if (isTownCore && sample.roadDist < sample.halfWidth + 24) return;
    if (!canPlaceWithSpacing(x, z, 4.5)) return;

    const shadeNoise = fbm2D(x * 0.028 + 3.1, z * 0.028 - 1.7, 2) * 0.5 + 0.5;
    const warmShift = (rand() - 0.5) * 0.06 + (shadeNoise - 0.5) * 0.05;
    const groundSink = 0.14 + slope * 0.42;
    const h = sample.height;
    const zoneBias = fbm2D(x * 0.0062 - 4.3, z * 0.0062 + 1.8, 2) * 0.5 + 0.5;

    // Zone 5: Upper Arunachal / Sikkim Alpine Conifer & Rhododendron Belt (height >= 46m)
    if (h >= 46) {
      if (slope > 0.48) return;
      const roll = rand();
      if (roll < 0.48 && mountainFirTrees.length < 920) {
        markOccupied(x, z, 3.6);
        mountainFirTrees.push({
          position: [x, h - groundSink, z],
          scale: 0.88 + rand() * 0.72,
          rotationY: rand() * Math.PI * 2,
          tint: [0.8 + rand() * 0.14, 0.86 + rand() * 0.12, 0.84 + rand() * 0.12],
        });
      } else if (roll < 0.74 && hillPineTrees.length < 1050) {
        markOccupied(x, z, 3.6);
        hillPineTrees.push({
          position: [x, h - groundSink, z],
          scale: 0.85 + rand() * 0.7,
          rotationY: rand() * Math.PI * 2,
          tint: [0.14 + rand() * 0.05, 0.30 + rand() * 0.09, 0.17 + rand() * 0.05],
        });
      } else if (rhododendronTrees.length < 720 && slope <= 0.42) {
        markOccupied(x, z, 3.4);
        rhododendronTrees.push({
          position: [x, h - groundSink, z],
          scale: 0.76 + rand() * 0.44,
          rotationY: rand() * Math.PI * 2,
          tint: [0.88 + rand() * 0.12, 0.84 + rand() * 0.14, 0.84 + rand() * 0.12],
        });
      }
      return;
    }

    // Zone 4: Mid-Mountain Eastern Himalayan Oak, Flowering Rhododendron & Pine Belt (height 24..46m)
    if (sample.regionId === 'northeast-mountains' || h >= 24) {
      const roll = rand();
      const rhodoChance = zoneBias > 0.45 ? 0.30 : 0.16;
      const firChance = h > 33 ? 0.24 : 0.10;
      if (roll < rhodoChance && rhododendronTrees.length < 720) {
        if (slope > 0.44) return;
        markOccupied(x, z, 3.5);
        rhododendronTrees.push({
          position: [x, h - groundSink, z],
          scale: 0.82 + rand() * 0.52,
          rotationY: rand() * Math.PI * 2,
          tint: [0.9 + rand() * 0.1, 0.84 + rand() * 0.14, 0.84 + rand() * 0.12],
        });
      } else if (roll < rhodoChance + firChance && mountainFirTrees.length < 920) {
        if (slope > 0.50) return;
        markOccupied(x, z, 3.6);
        mountainFirTrees.push({
          position: [x, h - groundSink, z],
          scale: 0.9 + rand() * 0.68,
          rotationY: rand() * Math.PI * 2,
          tint: [0.82 + rand() * 0.14, 0.88 + rand() * 0.1, 0.86 + rand() * 0.12],
        });
      } else if (roll < rhodoChance + firChance + 0.30 && hillPineTrees.length < 1050) {
        if (slope > 0.50) return;
        markOccupied(x, z, 3.6);
        hillPineTrees.push({
          position: [x, h - groundSink, z],
          scale: 0.88 + rand() * 0.74,
          rotationY: rand() * Math.PI * 2,
          tint: [0.13 + rand() * 0.06, 0.29 + rand() * 0.1 + warmShift * 0.5, 0.15 + rand() * 0.05],
        });
      } else if (hillTrees.length < 1200) {
        if (slope > 0.44) return;
        markOccupied(x, z, 4.0);
        hillTrees.push({
          position: [x, h - groundSink, z],
          scale: 0.84 + rand() * 0.68,
          rotationY: rand() * Math.PI * 2,
          tint: [0.15 + rand() * 0.08 + warmShift, 0.33 + rand() * 0.12 + warmShift, 0.14 + rand() * 0.05],
        });
      }
      return;
    }

    // Zone 1-3: Subtropical Foothills & Brahmaputra Valley Broadleaf / Hollong Jungle
    if (rand() < (h > 10 ? 0.45 : 0.32) && jungleCanopyTrees.length < 1200) {
      if (slope > 0.40) return;
      markOccupied(x, z, 4.4);
      jungleCanopyTrees.push({
        position: [x, h - groundSink, z],
        scale: 0.88 + rand() * 0.68,
        rotationY: rand() * Math.PI * 2,
        tint: [0.16 + rand() * 0.08 + warmShift, 0.36 + rand() * 0.13 + warmShift, 0.13 + rand() * 0.05],
      });
    } else if (broadleafTrees.length < 2100) {
      if (slope > 0.42) return;
      markOccupied(x, z, 4.0);
      broadleafTrees.push({
        position: [x, h - groundSink, z],
        scale: 0.82 + rand() * 0.68,
        rotationY: rand() * Math.PI * 2,
        tint: [0.18 + rand() * 0.1 + warmShift, 0.38 + rand() * 0.14 + warmShift, 0.14 + rand() * 0.06],
      });
    }
  };

  // Pass A: Clustered Woodland Pockets & Scenic Open Panorama Alternation along Highways & Mountain Passes
  for (const road of roadSpline.roads) {
    const count = road.samples.length;
    const step = road.id === 'main' ? 3 : 2;
    for (let i = 0; i < count; i += step) {
      const s = road.samples[i];
      if (s.isBridge || isNearJunction(s.point.x, s.point.z, 22)) continue;
      const isTown = s.regionId === 'indian-town';
      // Alternate lush shaded forest glades with open sunlit scenic stretches
      const corridorWave = fbm2D(s.point.x * 0.0036 - 1.3, s.point.z * 0.0036 + 2.1, 2) * 0.5 + 0.5;
      if (corridorWave < 0.34) continue;

      const pocketsHere = isTown ? 1 : corridorWave > 0.68 ? 3 : 2;
      for (let g = 0; g < pocketsHere; g++) {
        // Offset asymmetrically so both sides don't mirror each other like a uniform hedge
        const side = (g + i) % 2 === 0 ? 1 : -1;
        const innerCurvePad = side * s.curvature > 0.04 ? 4.5 : 0.0;
        const minLat = s.halfWidth + (isTown ? 24 : 9.8) + innerCurvePad;
        const lat = minLat + Math.pow(rand(), 0.85) * 92;
        const along = (rand() - 0.5) * 18;
        const x = s.point.x + s.right.x * side * lat + s.tangent.x * along;
        const z = s.point.z + s.right.z * side * lat + s.tangent.z * along;
        if (isInOrNearWater(x, z, 3.6) || isBlockedByBuiltEnv(x, z, 3.4) || isNearDirtTrail(x, z, 5.2)) {
          continue;
        }

        const sample = sampleTerrain(x, z);
        if (sample.roadDist < sample.halfWidth + 9.2) continue;
        if (sample.isPaddyPlot && rand() > 0.04) continue;
        if (sample.isTeaZone && rand() > 0.06) continue;
        if (sample.height > 94 || sample.height < RIVER_WATER_Y + 0.75) continue;

        const groveDensity = fbm2D(x * 0.0052 + 1.4, z * 0.0052 - 2.2, 3) * 0.5 + 0.5;
        if (groveDensity < 0.42) continue;

        const slope = getTerrainSlope(x, z);
        if (slope > 0.48) continue;
        addForestTree(x, z, sample, slope);

        // Multi-tree natural copse (2-3 mixed companions around anchor tree)
        if (groveDensity > 0.52 && rand() < 0.76) {
          const compCount = groveDensity > 0.66 ? 3 : 2;
          for (let c = 0; c < compCount; c++) {
            const ang = rand() * Math.PI * 2;
            const dist = 5.4 + rand() * 11.5;
            const cx = x + Math.cos(ang) * dist;
            const cz = z + Math.sin(ang) * dist;
            if (isInOrNearWater(cx, cz, 3.6) || isBlockedByBuiltEnv(cx, cz, 3.0) || isNearDirtTrail(cx, cz, 5.2)) {
              continue;
            }
            const cSample = sampleTerrain(cx, cz);
            if (cSample.roadDist < cSample.halfWidth + 9.2) continue;
            if (cSample.isPaddyPlot || (cSample.isTeaZone && rand() > 0.08)) continue;
            if (cSample.height > 94 || cSample.height < RIVER_WATER_Y + 0.75) continue;
            const cSlope = getTerrainSlope(cx, cz);
            if (cSlope > 0.48) continue;
            addForestTree(cx, cz, cSample, cSlope);
          }
        }
      }
    }
  }

  // Pass B: Wide Open-World Clustered Forest Pockets across Foothills & Valley Glades
  for (
    let attempt = 0;
    attempt < 15000 &&
    broadleafTrees.length +
      jungleCanopyTrees.length +
      hillTrees.length +
      hillPineTrees.length +
      mountainFirTrees.length +
      rhododendronTrees.length <
      5900;
    attempt++
  ) {
    const x = -1240 + rand() * 3080;
    const z = -1680 + rand() * 3080;
    if (isInOrNearWater(x, z, 3.8) || isBlockedByBuiltEnv(x, z, 3.2) || isNearDirtTrail(x, z, 5.4)) continue;

    const sample = sampleTerrain(x, z);
    if (sample.roadDist < sample.halfWidth + 9.8) continue;
    if (sample.isPaddyPlot && rand() > 0.05) continue;
    if (sample.isTeaZone && rand() > 0.07) continue;
    if (sample.height > 96 || sample.height < RIVER_WATER_Y + 0.8) continue;

    // Coherent forest-cluster threshold (keeps mountain meadows & steep cliffs natural & driveable)
    const groveMask = fbm2D(x * 0.0046 - 0.7, z * 0.0046 + 1.9, 3) * 0.5 + 0.5;
    if (groveMask < 0.43) continue;

    const slope = getTerrainSlope(x, z);
    if (slope > 0.48) continue;
    if (sample.roadDist > 380 && rand() > 0.46) continue;

    addForestTree(x, z, sample, slope);

    if (groveMask > 0.58 && rand() < 0.72) {
      const mates = groveMask > 0.7 ? 2 : 1;
      for (let m = 0; m < mates; m++) {
        const ang = rand() * Math.PI * 2;
        const dist = 6.2 + rand() * 12;
        const cx = x + Math.cos(ang) * dist;
        const cz = z + Math.sin(ang) * dist;
        if (
          !isInOrNearWater(cx, cz, 3.6) &&
          !isBlockedByBuiltEnv(cx, cz, 2.8) &&
          !isNearDirtTrail(cx, cz, 5.2)
        ) {
          const cSample = sampleTerrain(cx, cz);
          const cSlope = getTerrainSlope(cx, cz);
          if (
            cSample.roadDist >= cSample.halfWidth + 9.6 &&
            !cSample.isPaddyPlot &&
            (!cSample.isTeaZone || rand() < 0.07) &&
            cSample.height <= 96 &&
            cSample.height >= RIVER_WATER_Y + 0.8 &&
            cSlope <= 0.48
          ) {
            addForestTree(cx, cz, cSample, cSlope);
          }
        }
      }
    }
  }

  // 10. Paddy Rice Shoots & Non-Uniform Meadow Grass Tufts
  for (const road of roadSpline.roads) {
    const count = road.samples.length;
    const step = road.id === 'main' ? 2 : 1;
    for (let i = 0; i < count; i += step) {
      if (grassTufts.length >= 5000) break;
      const s = road.samples[i];
      if (s.isBridge) continue;
      for (const side of [-1, 1] as const) {
        const isTown = s.regionId === 'indian-town';
        if (isTown) continue;
        // Modulate roadside grass clumps with patch noise so gravel shoulders alternate cleanly with wild clover grass
        const patchVal =
          fbm2D((s.point.x + side * 12) * 0.022, (s.point.z + side * 12) * 0.022, 2) * 0.5 + 0.5;
        if (s.regionId !== 'assam-countryside' && patchVal < 0.42) continue;

        const tuftsPerSide = s.regionId === 'assam-countryside' ? 3 : patchVal > 0.66 ? 3 : 1;
        for (let g = 0; g < tuftsPerSide; g++) {
          if (grassTufts.length >= 5000) break;
          const lat =
            s.halfWidth +
            2.4 +
            Math.pow(rand(), 1.35) * (s.regionId === 'assam-countryside' ? 36 : 16);
          const along = (rand() - 0.5) * 7.5;
          const gx = s.point.x + s.right.x * side * lat + s.tangent.x * along;
          const gz = s.point.z + s.right.z * side * lat + s.tangent.z * along;
          if (isInOrNearWater(gx, gz, 1.4) || isBlockedByBuiltEnv(gx, gz, 1.0) || isNearDirtTrail(gx, gz, 2.8)) {
            continue;
          }
          const tSample = sampleTerrain(gx, gz);
          if (tSample.roadDist < tSample.halfWidth + 2.2) continue;
          if (tSample.isPaddyBund || tSample.height < RIVER_WATER_Y + 0.35) continue;
          const slope = getTerrainSlope(gx, gz);
          if (slope > 0.32) continue;

          const isPaddy = tSample.isPaddyPlot;
          const isAlpine = tSample.height > 44;
          grassTufts.push({
            position: [gx, tSample.height - (0.05 + slope * 0.14), gz],
            scale: isPaddy ? 1.0 + rand() * 0.48 : 0.76 + rand() * 0.68,
            rotationY: rand() * Math.PI * 2,
            tint: isPaddy
              ? [0.4 + rand() * 0.14, 0.66 + rand() * 0.14, 0.15 + rand() * 0.06]
              : isAlpine
                ? [0.36 + rand() * 0.12, 0.49 + rand() * 0.12, 0.21 + rand() * 0.06]
                : [0.24 + rand() * 0.12, 0.46 + rand() * 0.15, 0.15 + rand() * 0.06],
          });
        }
      }
    }
  }
  // Open-meadow grass patches on gentle mountain benches & alpine glades
  for (let attempt = 0; attempt < 3600 && grassTufts.length < 6400; attempt++) {
    const gx = -1050 + rand() * 2400;
    const gz = -1520 + rand() * 1400;
    if (isInOrNearWater(gx, gz, 1.6) || isBlockedByBuiltEnv(gx, gz, 1.2) || isNearDirtTrail(gx, gz, 2.8)) continue;
    const tSample = sampleTerrain(gx, gz);
    if (tSample.roadDist < tSample.halfWidth + 3.2 || tSample.isTeaZone || tSample.isPaddyPlot) continue;
    if (tSample.height < 14 || tSample.height > 82) continue;
    const slope = getTerrainSlope(gx, gz);
    if (slope > 0.30) continue;
    const meadowMask = fbm2D(gx * 0.0085 + 2.1, gz * 0.0085 - 3.4, 2) * 0.5 + 0.5;
    if (meadowMask < 0.48) continue;
    const patchSize = 2 + Math.floor(rand() * 3);
    for (let k = 0; k < patchSize && grassTufts.length < 6400; k++) {
      const px = gx + (rand() - 0.5) * 3.8;
      const pz = gz + (rand() - 0.5) * 3.8;
      if (isNearDirtTrail(px, pz, 2.6)) continue;
      const pSample = sampleTerrain(px, pz);
      const pSlope = getTerrainSlope(px, pz);
      if (pSlope > 0.30 || pSample.roadDist < pSample.halfWidth + 2.8) continue;
      const isAlpine = pSample.height > 44;
      grassTufts.push({
        position: [px, pSample.height - (0.05 + pSlope * 0.14), pz],
        scale: 0.72 + rand() * 0.65,
        rotationY: rand() * Math.PI * 2,
        tint: isAlpine
          ? [0.35 + rand() * 0.12, 0.48 + rand() * 0.12, 0.21 + rand() * 0.06]
          : [0.27 + rand() * 0.12, 0.48 + rand() * 0.14, 0.16 + rand() * 0.05],
      });
    }
  }

  // 10b. Clustered Woodland-Edge Shrubs & Damp Himalayan Fern Gullies
  for (let attempt = 0; attempt < 4600 && roadsideShrubs.length < 1850; attempt++) {
    const cx = -1120 + rand() * 2700;
    const cz = -1520 + rand() * 2650;
    if (isInOrNearWater(cx, cz, 2.0) || isBlockedByBuiltEnv(cx, cz, 1.8) || isNearDirtTrail(cx, cz, 4.2)) continue;

    const cSample = sampleTerrain(cx, cz);
    if (cSample.roadDist < cSample.halfWidth + 4.4) continue;
    if (cSample.regionId === 'indian-town' || cSample.isPaddyPlot || cSample.isPaddyBund || cSample.isTeaZone) {
      continue;
    }
    if (cSample.height < RIVER_WATER_Y + 0.5 || cSample.height > 64) continue;
    const cSlope = getTerrainSlope(cx, cz);
    if (cSlope > 0.32) continue;

    const groveMask = fbm2D(cx * 0.0046 - 0.7, cz * 0.0046 + 1.9, 3) * 0.5 + 0.5;
    const shrubCluster = fbm2D(cx * 0.011 + 5.3, cz * 0.011 - 2.7, 2) * 0.5 + 0.5;
    const inEcotone = groveMask >= 0.35 && groveMask <= 0.60;
    if (!inEcotone && shrubCluster < 0.62) continue;

    // Hill terrain hollows & woodland edges host Himalayan fern clusters; lowlands host broadleaf shrubs
    const spawnFernPocket =
      (cSample.regionId === 'northeast-mountains' || cSample.height > 15) &&
      rand() < 0.58 &&
      hillFerns.length < 1250;

    const clumpCount = 2 + Math.floor(rand() * 3);
    for (let k = 0; k < clumpCount; k++) {
      const sx = cx + (rand() - 0.5) * 5.4;
      const sz = cz + (rand() - 0.5) * 5.4;
      if (isInOrNearWater(sx, sz, 1.8) || isBlockedByBuiltEnv(sx, sz, 1.4) || isNearDirtTrail(sx, sz, 4.0)) {
        continue;
      }
      const sSample = sampleTerrain(sx, sz);
      if (
        sSample.roadDist < sSample.halfWidth + 3.8 ||
        sSample.isPaddyPlot ||
        sSample.isPaddyBund ||
        sSample.isTeaZone ||
        sSample.height < RIVER_WATER_Y + 0.45
      ) {
        continue;
      }
      const sSlope = getTerrainSlope(sx, sz);
      if (sSlope > 0.34) continue;
      if (!canPlaceWithSpacing(sx, sz, 1.8)) continue;

      if (spawnFernPocket && hillFerns.length < 1250) {
        hillFerns.push({
          position: [sx, sSample.height - (0.07 + sSlope * 0.24), sz],
          scale: 0.78 + rand() * 0.58,
          rotationY: rand() * Math.PI * 2,
          tint: [0.80 + rand() * 0.16, 0.86 + rand() * 0.14, 0.74 + rand() * 0.16],
        });
      } else if (roadsideShrubs.length < 1850) {
        roadsideShrubs.push({
          position: [sx, sSample.height - (0.09 + sSlope * 0.28), sz],
          scale: 0.72 + rand() * 0.74,
          rotationY: rand() * Math.PI * 2,
          tint: [0.2 + rand() * 0.11, 0.42 + rand() * 0.15, 0.14 + rand() * 0.06],
        });
      }
    }
  }

  // Lush fern clusters flanking waterfall plunge basins & damp stream gullies
  for (const wf of waterfalls) {
    for (let k = 0; k < 10 && hillFerns.length < 1250; k++) {
      const ang = (k / 10) * Math.PI * 2 + rand() * 0.35;
      const dist = 5.5 + rand() * 5.2;
      const fx = wf.poolPos[0] + Math.cos(ang) * dist;
      const fz = wf.poolPos[2] + Math.sin(ang) * dist;
      const fSample = sampleTerrain(fx, fz);
      const fSlope = getTerrainSlope(fx, fz);
      if (fSample.roadDist < fSample.halfWidth + 3.2 || fSlope > 0.40) continue;
      hillFerns.push({
        position: [fx, fSample.height - (0.06 + fSlope * 0.22), fz],
        scale: 0.85 + rand() * 0.5,
        rotationY: rand() * Math.PI * 2,
        tint: [0.82 + rand() * 0.15, 0.90 + rand() * 0.1, 0.76 + rand() * 0.15],
      });
    }
  }

  // 10c. Riverbank & Pond-Edge Tall Reeds / Kashful Plumes
  for (let x = -1180; x <= 1820; x += 6.5) {
    if (reedClumps.length >= 1400) break;
    const riverZ = getMainRiverCenterZ(x);
    const riverHw = getMainRiverHalfWidth(x);
    for (const side of [-1, 1] as const) {
      if (rand() > 0.85) continue;
      const rx = x + (rand() - 0.5) * 4.5;
      const rz = riverZ + side * (riverHw + 1.4 + rand() * 8.5);
      const rSample = sampleTerrain(rx, rz);
      if (rSample.roadDist < rSample.halfWidth + 4.8 || isBlockedByBuiltEnv(rx, rz, 1.4)) continue;
      if (rSample.height < RIVER_WATER_Y - 0.08 || rSample.height > RIVER_WATER_Y + 2.5) continue;
      reedClumps.push({
        position: [rx, rSample.height - 0.08, rz],
        scale: 0.92 + rand() * 0.65,
        rotationY: rand() * Math.PI * 2,
        tint: [0.42 + rand() * 0.16, 0.58 + rand() * 0.14, 0.22 + rand() * 0.08],
      });
    }
  }
  for (let z = -395; z <= 325; z += 5.5) {
    if (reedClumps.length >= 1400) break;
    const sx = getStreamCenterX(z);
    const shw = getStreamHalfWidth(z);
    for (const side of [-1, 1] as const) {
      if (rand() > 0.78) continue;
      const rx = sx + side * (shw + 1.0 + rand() * 4.5);
      const rz = z + (rand() - 0.5) * 3.5;
      const rSample = sampleTerrain(rx, rz);
      if (rSample.roadDist < rSample.halfWidth + 4.5 || isBlockedByBuiltEnv(rx, rz, 1.2)) continue;
      if (rSample.height < RIVER_WATER_Y - 0.08 || rSample.height > RIVER_WATER_Y + 2.4) continue;
      reedClumps.push({
        position: [rx, rSample.height - 0.08, rz],
        scale: 0.85 + rand() * 0.55,
        rotationY: rand() * Math.PI * 2,
        tint: [0.38 + rand() * 0.15, 0.56 + rand() * 0.14, 0.2 + rand() * 0.07],
      });
    }
  }
  for (const pond of ASSAM_PONDS) {
    for (let k = 0; k < 22 && reedClumps.length < 1400; k++) {
      const ang = (k / 22) * Math.PI * 2 + (rand() - 0.5) * 0.35;
      const r = pond.radius + 0.8 + rand() * 2.2;
      const rx = pond.x + Math.cos(ang) * r;
      const rz = pond.z + Math.sin(ang) * r;
      const rSample = sampleTerrain(rx, rz);
      if (rSample.roadDist < rSample.halfWidth + 3.5 || isBlockedByBuiltEnv(rx, rz, 1.0)) continue;
      reedClumps.push({
        position: [rx, Math.max(pond.waterY - 0.05, rSample.height - 0.06), rz],
        scale: 0.85 + rand() * 0.5,
        rotationY: rand() * Math.PI * 2,
        tint: [0.42 + rand() * 0.14, 0.58 + rand() * 0.14, 0.22 + rand() * 0.08],
      });
    }
  }

  // 11. Clustered Geological Rock Outcrops & River Boulders (Deeply Seated on Slopes)
  for (let attempt = 0; attempt < 2200 && rocks.length < 300; attempt++) {
    const cx = -1140 + rand() * 2780;
    const cz = -1560 + rand() * 2650;
    if (isBlockedByBuiltEnv(cx, cz, 3.0) || isNearDirtTrail(cx, cz, 4.8)) continue;
    const sample = sampleTerrain(cx, cz);
    if (sample.roadDist < sample.halfWidth + 8.0) continue;
    const slope = getTerrainSlope(cx, cz);
    if (!sample.isRiverBank && slope < 0.24 && sample.height < 28) continue;

    const rockClusterMask = fbm2D(cx * 0.0085 - 4.1, cz * 0.0085 + 2.6, 3) * 0.5 + 0.5;
    if (!sample.isRiverBank && rockClusterMask < 0.50) continue;

    const clusterCount = sample.isRiverBank ? 2 : 1 + Math.floor(rand() * 3);
    for (let k = 0; k < clusterCount && rocks.length < 300; k++) {
      const rx = k === 0 ? cx : cx + (rand() - 0.5) * 7.5;
      const rz = k === 0 ? cz : cz + (rand() - 0.5) * 7.5;
      if (isBlockedByBuiltEnv(rx, rz, 2.5) || isNearDirtTrail(rx, rz, 4.8)) continue;
      const rSample = k === 0 ? sample : sampleTerrain(rx, rz);
      if (rSample.roadDist < rSample.halfWidth + 7.5) continue;
      const rSlope = k === 0 ? slope : getTerrainSlope(rx, rz);
      const baseScale = 0.85 + rand() * 2.1;
      if (!canPlaceWithSpacing(rx, rz, baseScale * 1.45)) continue;

      markOccupied(rx, rz, baseScale * 1.35);
      const seatSink = 0.28 + baseScale * (0.24 + rSlope * 0.54);
      rocks.push({
        position: [rx, rSample.height - seatSink, rz],
        scale: [
          baseScale * (0.85 + rand() * 0.48),
          baseScale * (0.58 + rand() * 0.42),
          baseScale * (0.85 + rand() * 0.48),
        ],
        rotation: [rand() * 0.35, rand() * Math.PI * 2, rand() * 0.35],
      });
    }
  }

  // 12. Roadside Living Props (Bamboo Fences, Haystacks, Timber Stacks, Village Wells, Tea Baskets & Temple Bunting)
  for (let i = 0; i < structures.length; i++) {
    const st = structures[i];
    if (st.kind === 'assam-house') {
      // Flanking split-bamboo fence segments along roadside homestead plot
      const fPos = localOffset(st.position, st.rotationY, st.variant % 2 === 0 ? -4.4 : 4.4, 3.8);
      const fq = roadSpline.queryXZ(fPos[0], fPos[2]);
      if (fq.distance > fq.halfWidth + 3.2 && !isInOrNearWater(fPos[0], fPos[2], 2.0)) {
        roadsideProps.push({
          kind: 'bamboo-fence',
          position: [fPos[0], getTerrainHeight(fPos[0], fPos[2]), fPos[2]],
          rotationY: st.rotationY,
          scale: st.scale,
        });
      }
      // Stacked firewood / bamboo poles or paddy haystack beside village homes
      const sPos = localOffset(st.position, st.rotationY, st.variant % 2 === 0 ? 4.8 : -4.8, -1.2);
      const sq = roadSpline.queryXZ(sPos[0], sPos[2]);
      if (sq.distance > sq.halfWidth + 5.0 && !isInOrNearWater(sPos[0], sPos[2], 2.2)) {
        roadsideProps.push({
          kind: i % 3 === 0 ? 'haystack' : 'wood-stack',
          position: [sPos[0], getTerrainHeight(sPos[0], sPos[2]), sPos[2]],
          rotationY: st.rotationY + 0.4,
          scale: 0.95 + (i % 3) * 0.12,
        });
      }
      // Occasional traditional masonry village well
      if (i % 5 === 1) {
        const wPos = localOffset(st.position, st.rotationY, -5.0, 2.2);
        const wq = roadSpline.queryXZ(wPos[0], wPos[2]);
        if (wq.distance > wq.halfWidth + 4.0 && !isInOrNearWater(wPos[0], wPos[2], 2.5)) {
          roadsideProps.push({
            kind: 'village-well',
            position: [wPos[0], getTerrainHeight(wPos[0], wPos[2]), wPos[2]],
            rotationY: st.rotationY,
            scale: 1.0,
          });
        }
      }
    } else if (st.kind === 'temple') {
      roadsideProps.push({
        kind: 'bunting',
        position: [st.position[0], st.position[1] + 2.8, st.position[2]],
        rotationY: st.rotationY,
        scale: 1.1,
      });
    } else if (st.kind === 'tea-factory' || st.kind === 'tea-bungalow') {
      const bPos = localOffset(st.position, st.rotationY, 5.2, 4.6);
      const bq = roadSpline.queryXZ(bPos[0], bPos[2]);
      if (bq.distance > bq.halfWidth + 4.5 && !isInOrNearWater(bPos[0], bPos[2], 2.0)) {
        roadsideProps.push({
          kind: 'tea-baskets',
          position: [bPos[0], getTerrainHeight(bPos[0], bPos[2]), bPos[2]],
          rotationY: st.rotationY + 0.3,
          scale: 1.05,
        });
      }
    }
  }
  // Extra Assam bamboo haystacks (Kheror Puj) on paddy margins
  for (const hSpec of [
    { roadId: 'main' as RoadId, t: 0.036, side: 1 as const, off: 16.5 },
    { roadId: 'main' as RoadId, t: 0.058, side: -1 as const, off: 18.0 },
    { roadId: 'central-valley-road' as RoadId, t: 0.36, side: 1 as const, off: 15.5 },
    { roadId: 'central-valley-road' as RoadId, t: 0.64, side: -1 as const, off: 16.5 },
  ]) {
    const p = placeSidePlot(hSpec.t, hSpec.side, hSpec.off, false, hSpec.roadId);
    if (!isInOrNearWater(p.position[0], p.position[2], 3.0) && !isBlockedByBuiltEnv(p.position[0], p.position[2], 2.5)) {
      roadsideProps.push({
        kind: 'haystack',
        position: p.position,
        rotationY: rand() * Math.PI * 2,
        scale: 1.05 + rand() * 0.25,
      });
    }
  }

  // 13. Assam Wooden Country Boats (Nao) moored cleanly along Riverbanks away from Bridges
  for (const bx of [-680, -520, -340, -180, 120, 460, 820, 1280]) {
    const rz = getMainRiverCenterZ(bx);
    const rhw = getMainRiverHalfWidth(bx);
    const side = bx % 320 === 0 ? -1 : 1;
    const boatX = bx + (rand() - 0.5) * 18;
    const boatZ = rz + side * (rhw - 4.8);
    const rq = roadSpline.queryXZ(boatX, boatZ);
    if (rq.distance < rq.halfWidth + 22) continue;
    const slope = Math.atan2(
      getMainRiverCenterZ(boatX + 10) - getMainRiverCenterZ(boatX - 10),
      20,
    );
    riverBoats.push({
      position: [boatX, RIVER_WATER_Y + 0.02, boatZ],
      rotationY: slope + (rand() - 0.5) * 0.45,
      scale: 0.92 + rand() * 0.22,
      hasCanopy: rand() > 0.35,
      stakePos: [
        boatX + (rand() - 0.5) * 1.4,
        RIVER_WATER_Y - 0.35,
        boatZ + side * 2.8,
      ],
    });
  }

  // 14. Floating Water Lilies & Pink/White Lotus Pads on Assamese Village Ponds (Pukhuri)
  for (const pond of ASSAM_PONDS) {
    for (let k = 0; k < 26; k++) {
      const ang = rand() * Math.PI * 2;
      const dist = (0.28 + rand() * 0.54) * pond.radius;
      const lx = pond.x + Math.cos(ang) * dist;
      const lz = pond.z + Math.sin(ang) * dist;
      const isWhite = rand() > 0.62;
      lotusPads.push({
        position: [lx, pond.waterY + 0.025, lz],
        scale: 0.65 + rand() * 0.55,
        rotationY: rand() * Math.PI * 2,
        hasBloom: rand() < 0.34,
        bloomTint: isWhite ? [0.98, 0.96, 0.92] : [0.96, 0.58, 0.72],
      });
    }
  }

  // 15. Natural Distant & Waterfront Wildlife (Egrets, Grazing Cattle/Buffalo, Kaziranga Rhinos & Elephants)
  // 15a. White wading Egrets along Riverbanks & Village Ponds
  for (const pond of ASSAM_PONDS) {
    for (let e = 0; e < 2; e++) {
      const ang = rand() * Math.PI * 2;
      const ex = pond.x + Math.cos(ang) * (pond.radius + 0.9);
      const ez = pond.z + Math.sin(ang) * (pond.radius + 0.9);
      const s = sampleTerrain(ex, ez);
      if (s.roadDist < s.halfWidth + 10) continue;
      wildlife.push({
        kind: 'egret',
        position: [ex, Math.max(pond.waterY + 0.02, s.height), ez],
        rotationY: ang + Math.PI,
        scale: 0.9 + rand() * 0.25,
        colorHex: '#f8fafc',
        phase: rand() * Math.PI * 2,
      });
    }
  }
  for (let x = -720; x <= 1420; x += 135) {
    const rz = getMainRiverCenterZ(x);
    const rhw = getMainRiverHalfWidth(x);
    const side = x % 270 === 0 ? 1 : -1;
    const ex = x + (rand() - 0.5) * 26;
    const ez = rz + side * (rhw + 1.8 + rand() * 3.5);
    const s = sampleTerrain(ex, ez);
    if (s.roadDist < s.halfWidth + 18 || isBlockedByBuiltEnv(ex, ez, 2.0)) continue;
    wildlife.push({
      kind: 'egret',
      position: [ex, Math.max(RIVER_WATER_Y + 0.04, s.height), ez],
      rotationY: rand() * Math.PI * 2,
      scale: 0.95 + rand() * 0.2,
      colorHex: '#f8fafc',
      phase: rand() * Math.PI * 2,
    });
  }

  // 15b. Grazing Assam Cattle & Water Buffalo herds on open countryside & riverside pastures
  const cattleCenters: [number, number][] = [
    [52, -165],
    [-110, -240],
    [160, 140],
    [-245, 220],
    [290, 310],
    [620, 490],
    [470, -195],
  ];
  const cattleColors = ['#f1ece1', '#574334', '#2d2a28', '#8c6d53'];
  for (const [cx, cz] of cattleCenters) {
    const count = 3 + Math.floor(rand() * 2);
    for (let c = 0; c < count; c++) {
      const wx = cx + (rand() - 0.5) * 20;
      const wz = cz + (rand() - 0.5) * 20;
      if (isInOrNearWater(wx, wz, 4.0) || isBlockedByBuiltEnv(wx, wz, 3.0)) continue;
      const s = sampleTerrain(wx, wz);
      if (s.roadDist < s.halfWidth + 20 || s.height < RIVER_WATER_Y + 0.6 || s.height > 20) continue;
      wildlife.push({
        kind: 'cattle',
        position: [wx, s.height, wz],
        rotationY: rand() * Math.PI * 2,
        scale: 0.88 + rand() * 0.24,
        colorHex: cattleColors[(c + Math.floor(cx)) % cattleColors.length],
        phase: rand() * Math.PI * 2,
      });
    }
  }

  // 15c. Iconic Distant Assam River-Meadow Wildlife (One-horned Rhino & Wild Elephants far off-road)
  for (const [rx, rz, rKind] of [
    [760, 520, 'rhino'] as const,
    [782, 535, 'rhino'] as const,
    [-640, 210, 'rhino'] as const,
    [540, 620, 'elephant'] as const,
    [562, 636, 'elephant'] as const,
    [-710, -140, 'elephant'] as const,
  ]) {
    if (isInOrNearWater(rx, rz, 4.5) || isBlockedByBuiltEnv(rx, rz, 4.0)) continue;
    const s = sampleTerrain(rx, rz);
    if (s.roadDist < s.halfWidth + 52) continue;
    wildlife.push({
      kind: rKind,
      position: [rx, s.height, rz],
      rotationY: rand() * Math.PI * 2,
      scale: rKind === 'elephant' ? 1.0 + rand() * 0.18 : 0.96 + rand() * 0.14,
      colorHex: rKind === 'rhino' ? '#52525b' : '#4b5563',
      phase: rand() * Math.PI * 2,
    });
  }

  // 16. Distant Sky Bird Flocks circling over River, Tea Estates, Paddy Plains & Mountain Ridges
  const flockDefs: Omit<BirdFlockPlacement, 'phase'>[] = [
    { center: [40, 62, -160], orbitRadius: 110, speed: 0.11, count: 7, isVFormation: true, scale: 1.0 },
    { center: [-360, 68, -560], orbitRadius: 125, speed: 0.095, count: 6, isVFormation: false, scale: 1.05 },
    { center: [-140, 88, -1040], orbitRadius: 140, speed: 0.085, count: 5, isVFormation: false, scale: 1.25 },
    { center: [420, 94, -980], orbitRadius: 150, speed: 0.08, count: 5, isVFormation: false, scale: 1.25 },
    { center: [1080, 66, 360], orbitRadius: 130, speed: 0.115, count: 7, isVFormation: true, scale: 1.05 },
    { center: [-380, 58, 310], orbitRadius: 105, speed: 0.12, count: 6, isVFormation: true, scale: 0.95 },
    { center: [560, 64, 520], orbitRadius: 120, speed: 0.105, count: 6, isVFormation: true, scale: 1.0 },
    { center: [120, 62, 820], orbitRadius: 100, speed: 0.125, count: 5, isVFormation: false, scale: 0.9 },
    { center: [480, 60, -140], orbitRadius: 115, speed: 0.105, count: 6, isVFormation: true, scale: 1.0 },
    { center: [-580, 74, -380], orbitRadius: 120, speed: 0.095, count: 5, isVFormation: false, scale: 1.1 },
  ];
  flockDefs.forEach((f, idx) => {
    birdFlocks.push({
      ...f,
      phase: idx * 0.77,
    });
  });

  cachedWorldProps = {
    bambooClumps,
    betelPalms,
    coconutPalms,
    bananaTrees,
    teaBushes,
    albiziaShadeTrees,
    broadleafTrees,
    jungleCanopyTrees,
    hillTrees,
    hillPineTrees,
    mountainFirTrees,
    rhododendronTrees,
    hillFerns,
    roadsideShrubs,
    reedClumps,
    grassTufts,
    rocks,
    signs,
    milestones,
    electricPoles,
    guardrailPosts,
    medianBlocks,
    structures,
    parkedVehicles,
    roadsideProps,
    riverBoats,
    lotusPads,
    wildlife,
    birdFlocks,
    tollPlaza,
    petrolPump,
    highwayDhaba,
    spurRoads,
    culverts,
    bridgePiers,
    waterfalls,
    prayerFlagSpans,
    prayerFlagPoles,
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
