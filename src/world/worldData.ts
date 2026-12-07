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
  scaleY?: number;
  rotationY: number;
  tiltX?: number;
  tiltZ?: number;
  tint: [number, number, number];
}

export interface RockInstanceData {
  position: [number, number, number];
  scale: [number, number, number];
  rotation: [number, number, number];
  tint?: [number, number, number];
  variant?: number;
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
  | 'steep-climb'
  | 'steep-descent'
  | 'hairpin-left'
  | 'hairpin-right'
  | 'no-overtake'
  | 'pedestrian-warn'
  | 'village-ahead'
  | 'route-nh37'
  | 'route-sh21'
  | 'tea-estate-sign'
  | 'junction-jorhat'
  | 'junction-tea'
  | 'gantry-nh'
  | 'gantry-town'
  | 'pass-sikkim'
  | 'monastery-sign';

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
  poleType: 'wood' | 'concrete';
  hasStreetLamp?: boolean;
  hasTransformer?: boolean;
}

export interface GuardrailPost {
  position: [number, number, number];
  rotationY: number;
  delineatorColor: string;
}

export interface GuardrailTerminal {
  position: [number, number, number];
  rotationY: number;
  isBridgeApproach: boolean;
}

export interface RoadStudPlacement {
  position: [number, number, number];
  rotationY: number;
  color: string;
}

export interface DrainGratePlacement {
  position: [number, number, number];
  rotationY: number;
  isTown: boolean;
}

export interface HectometreStonePlacement {
  position: [number, number, number];
  rotationY: number;
  bandColor: string;
}

export interface MedianBlock {
  position: [number, number, number];
  rotationY: number;
}

export interface MedianNosePlacement {
  position: [number, number, number];
  rotationY: number;
}

export interface RetainingWallBlock {
  position: [number, number, number];
  rotationY: number;
  length: number;
  height: number;
  width: number;
}

export interface BridgeAbutmentPlacement {
  position: [number, number, number];
  rotationY: number;
  halfWidth: number;
  isStart: boolean;
}

export interface EdgeMarkerPost {
  position: [number, number, number];
  rotationY: number;
  isCurveOuter: boolean;
}

export type StructureKind =
  | 'assam-house'
  | 'mountain-cabin'
  | 'modern-rural-house'
  | 'village-hall'
  | 'utility-shed'
  | 'bridgeside-hut'
  | 'water-tower'
  | 'rest-stop'
  | 'info-board'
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
  | 'pickup'
  | 'van'
  | 'hatchback'
  | 'truck'
  | 'auto'
  | 'scooter';

export interface ParkedVehiclePlacement {
  kind: ParkedVehicleKind;
  position: [number, number, number];
  rotationY: number;
  pitchX?: number;
  rollZ?: number;
  primaryColor: string;
  secondaryColor: string;
}

export type RoadsidePropKind =
  | 'bamboo-fence'
  | 'haystack'
  | 'wood-stack'
  | 'firewood-shed'
  | 'outdoor-bench'
  | 'village-notice'
  | 'village-well'
  | 'tea-baskets'
  | 'bunting'
  | 'roadside-signpost'
  | 'stone-marker'
  | 'wooden-cart'
  | 'bicycle-rack'
  | 'water-drums'
  | 'laundry-line'
  | 'shop-crates';

export interface RoadsidePropPlacement {
  kind: RoadsidePropKind;
  position: [number, number, number];
  rotationY: number;
  scale: number;
}

export interface BoundaryWallSegment {
  position: [number, number, number];
  rotationY: number;
  pitchX: number;
  length: number;
  height: number;
  width: number;
  style?: 'stone' | 'concrete';
  tint: [number, number, number];
}

export interface FenceSegment {
  position: [number, number, number];
  rotationY: number;
  pitchX: number;
  length: number;
  kind: 'wood-rail' | 'wire-post' | 'wood-picket';
  tint: [number, number, number];
}

export interface WoodGatePlacement {
  position: [number, number, number];
  rotationY: number;
  width: number;
  tint: [number, number, number];
}

export interface FootpathSlab {
  position: [number, number, number];
  rotationX: number;
  rotationY: number;
  rotationZ: number;
  scale: [number, number, number];
  tint: [number, number, number];
}

export interface CropRowInstance {
  position: [number, number, number];
  rotationY: number;
  pitchX: number;
  scale: [number, number, number];
  cropTint: [number, number, number];
  hasFoliage: boolean;
}

export interface HedgeRowInstance {
  position: [number, number, number];
  rotationY: number;
  pitchX: number;
  scale: [number, number, number];
  tint: [number, number, number];
}

export interface IrrigationChannelSegment {
  position: [number, number, number];
  rotationY: number;
  pitchX: number;
  length: number;
  width: number;
  style: 'earthen' | 'bamboo-trough';
  tint: [number, number, number];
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
  broadleafSpreadTrees: FloraInstanceData[];
  jungleCanopyTrees: FloraInstanceData[];
  hillTrees: FloraInstanceData[];
  hillPineTrees: FloraInstanceData[];
  spruceTrees: FloraInstanceData[];
  mountainFirTrees: FloraInstanceData[];
  rhododendronTrees: FloraInstanceData[];
  fallenLogs: FloraInstanceData[];
  hillFerns: FloraInstanceData[];
  roadsideShrubs: FloraInstanceData[];
  understoryPlants: FloraInstanceData[];
  reedClumps: FloraInstanceData[];
  grassTufts: FloraInstanceData[];
  rocks: RockInstanceData[];
  rockOutcrops: RockInstanceData[];
  smallStones: RockInstanceData[];
  signs: SignPlacement[];
  milestones: MilestonePlacement[];
  hectometreStones: HectometreStonePlacement[];
  electricPoles: ElectricPolePlacement[];
  guardrailPosts: GuardrailPost[];
  guardrailTerminals: GuardrailTerminal[];
  roadStuds: RoadStudPlacement[];
  drainGrates: DrainGratePlacement[];
  medianBlocks: MedianBlock[];
  medianNoses: MedianNosePlacement[];
  retainingWalls: RetainingWallBlock[];
  bridgeAbutments: BridgeAbutmentPlacement[];
  edgeMarkers: EdgeMarkerPost[];
  structures: StructurePlacement[];
  parkedVehicles: ParkedVehiclePlacement[];
  roadsideProps: RoadsidePropPlacement[];
  boundaryWalls: BoundaryWallSegment[];
  fences: FenceSegment[];
  woodGates: WoodGatePlacement[];
  footpathSlabs: FootpathSlab[];
  cropRows: CropRowInstance[];
  hedgeRows: HedgeRowInstance[];
  irrigationChannels: IrrigationChannelSegment[];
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
  const broadleafSpreadTrees: FloraInstanceData[] = [];
  const jungleCanopyTrees: FloraInstanceData[] = [];
  const hillTrees: FloraInstanceData[] = [];
  const hillPineTrees: FloraInstanceData[] = [];
  const spruceTrees: FloraInstanceData[] = [];
  const mountainFirTrees: FloraInstanceData[] = [];
  const rhododendronTrees: FloraInstanceData[] = [];
  const fallenLogs: FloraInstanceData[] = [];
  const hillFerns: FloraInstanceData[] = [];
  const roadsideShrubs: FloraInstanceData[] = [];
  const understoryPlants: FloraInstanceData[] = [];
  const reedClumps: FloraInstanceData[] = [];
  const grassTufts: FloraInstanceData[] = [];
  const rocks: RockInstanceData[] = [];
  const rockOutcrops: RockInstanceData[] = [];
  const smallStones: RockInstanceData[] = [];

  const signs: SignPlacement[] = [];
  const milestones: MilestonePlacement[] = [];
  const hectometreStones: HectometreStonePlacement[] = [];
  const electricPoles: ElectricPolePlacement[] = [];
  const guardrailPosts: GuardrailPost[] = [];
  const guardrailTerminals: GuardrailTerminal[] = [];
  const roadStuds: RoadStudPlacement[] = [];
  const drainGrates: DrainGratePlacement[] = [];
  const medianBlocks: MedianBlock[] = [];
  const medianNoses: MedianNosePlacement[] = [];
  const retainingWalls: RetainingWallBlock[] = [];
  const bridgeAbutments: BridgeAbutmentPlacement[] = [];
  const edgeMarkers: EdgeMarkerPost[] = [];
  const structures: StructurePlacement[] = [];
  const parkedVehicles: ParkedVehiclePlacement[] = [];
  const roadsideProps: RoadsidePropPlacement[] = [];
  const boundaryWalls: BoundaryWallSegment[] = [];
  const fences: FenceSegment[] = [];
  const woodGates: WoodGatePlacement[] = [];
  const footpathSlabs: FootpathSlab[] = [];
  const cropRows: CropRowInstance[] = [];
  const hedgeRows: HedgeRowInstance[] = [];
  const irrigationChannels: IrrigationChannelSegment[] = [];
  const riverBoats: RiverBoatPlacement[] = [];
  const lotusPads: LotusPadPlacement[] = [];
  const wildlife: WildlifePlacement[] = [];
  const birdFlocks: BirdFlockPlacement[] = [];
  const spurRoads: SpurRoadSlab[] = [];
  const culverts: CulvertPlacement[] = [];
  const bridgePiers: BridgePierPlacement[] = [];
  const prayerFlagSpans: PrayerFlagSpan[] = [];
  const prayerFlagPoles: PrayerFlagPole[] = [];

  const dirtTrails = getDirtTrailNetwork(getBaseLandscapeHeight);
  const trailScratch = createDirtTrailQueryResult();
  const isNearDirtTrail = (x: number, z: number, extraPad: number): boolean => {
    const tq = dirtTrails.queryXZInto(x, z, trailScratch);
    return tq.distance < tq.halfWidth + extraPad;
  };

  // 1. Guardrail posts, Bridge Piers & Bridge Abutments across ALL roads
  for (const road of roadSpline.roads) {
    const count = road.samples.length;
    const postStep = road.id === 'main' ? 3 : 2;
    for (let i = 0; i < count; i += postStep) {
      const s = road.samples[i];
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);
      const railOffset = s.halfWidth + 0.68;
      const isSharpCurve = Math.abs(s.curvature) > 0.036;

      for (const side of [-1, 1] as const) {
        if (!shouldHaveGuardrailOnRoad(road, i, side)) continue;
        // Left shoulder white, right shoulder / outer curve amber, bridge approaches red-amber
        const isOuterCurve = side * s.curvature < -0.028;
        const delineatorColor = s.isBridge
          ? '#fb7185'
          : isSharpCurve && isOuterCurve
            ? '#f59e0b'
            : side === -1
              ? '#f8fafc'
              : '#fbbf24';
        guardrailPosts.push({
          position: [
            s.point.x + s.right.x * side * railOffset,
            s.point.y,
            s.point.z + s.right.z * side * railOffset,
          ],
          rotationY: yaw,
          delineatorColor,
        });
      }
    }

    // Guardrail End Terminals (anchored fish-tail / bullnose shoes at barrier openings), Road Studs & Drainage Grates
    const segCount = road.closed ? count : count - 1;
    for (const side of [-1, 1] as const) {
      for (let i = 0; i < segCount; i++) {
        if (!shouldHaveGuardrailOnRoad(road, i, side)) continue;
        const prevIdx = road.closed ? (i - 1 + count) % count : Math.max(0, i - 1);
        const nextIdx = road.closed ? (i + 1) % count : Math.min(segCount - 1, i + 1);
        const hasPrev = (road.closed || i > 0) && shouldHaveGuardrailOnRoad(road, prevIdx, side);
        const hasNext =
          (road.closed || i < segCount - 1) && shouldHaveGuardrailOnRoad(road, nextIdx, side);

        if (!hasPrev) {
          const s0 = road.samples[i];
          const flareOff = s0.halfWidth + 1.48;
          const fx = s0.point.x + s0.right.x * side * flareOff - s0.tangent.x * 1.15;
          const fz = s0.point.z + s0.right.z * side * flareOff - s0.tangent.z * 1.15;
          guardrailTerminals.push({
            position: [fx, s0.point.y - 0.04, fz],
            rotationY: Math.atan2(s0.tangent.x, s0.tangent.z),
            isBridgeApproach: s0.isBridge,
          });
        }
        if (!hasNext) {
          const s1 = road.samples[(i + 1) % count];
          const flareOff = s1.halfWidth + 1.48;
          const fx = s1.point.x + s1.right.x * side * flareOff + s1.tangent.x * 1.15;
          const fz = s1.point.z + s1.right.z * side * flareOff + s1.tangent.z * 1.15;
          guardrailTerminals.push({
            position: [fx, s1.point.y - 0.04, fz],
            rotationY: Math.atan2(s1.tangent.x, s1.tangent.z) + Math.PI,
            isBridgeApproach: s1.isBridge,
          });
        }
      }
    }

    // 3D Reflective Cat's-Eye Road Studs & Cast-Iron Roadside Storm Drain Grates
    const studStep = road.id === 'main' ? 3 : 4;
    for (let i = 2; i < count - 2; i += studStep) {
      const s = road.samples[i];
      if (isNearJunction(s.point.x, s.point.z, 19)) continue;
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);

      if (s.roadKind === 'highway-4lane') {
        if (Math.abs(s.t - LANDMARK_T.TOLL_PLAZA) < 0.012) continue;
        for (const laneLat of [-s.halfWidth * 0.48, s.halfWidth * 0.48]) {
          roadStuds.push({
            position: [
              s.point.x + s.right.x * laneLat,
              s.point.y + 0.008,
              s.point.z + s.right.z * laneLat,
            ],
            rotationY: yaw,
            color: '#f8fafc',
          });
        }
        for (const medLat of [-0.66, 0.66]) {
          roadStuds.push({
            position: [
              s.point.x + s.right.x * medLat,
              s.point.y + 0.008,
              s.point.z + s.right.z * medLat,
            ],
            rotationY: yaw,
            color: '#facc15',
          });
        }
      } else if (
        s.isBridge ||
        (s.regionId === 'northeast-mountains' && Math.abs(s.curvature) > 0.028) ||
        (s.regionId === 'indian-town' && i % 6 === 0)
      ) {
        roadStuds.push({
          position: [s.point.x, s.point.y + 0.008, s.point.z],
          rotationY: yaw,
          color: s.regionId === 'indian-town' ? '#f8fafc' : '#facc15',
        });
        if (s.isBridge || Math.abs(s.curvature) > 0.034) {
          for (const side of [-1, 1] as const) {
            const edgeLat = side * (s.halfWidth - 0.42);
            const isOuterBend = side * s.curvature < -0.028;
            roadStuds.push({
              position: [
                s.point.x + s.right.x * edgeLat,
                s.point.y + 0.008,
                s.point.z + s.right.z * edgeLat,
              ],
              rotationY: yaw,
              color: s.isBridge || isOuterBend ? '#fb7185' : '#f8fafc',
            });
          }
        }
      }
    }

    const drainStep = road.id === 'main' ? 9 : 12;
    for (let i = 4; i < count - 4; i += drainStep) {
      const s = road.samples[i];
      if (s.isBridge || isNearJunction(s.point.x, s.point.z, 20)) continue;
      if (
        road.id === 'main' &&
        (Math.abs(s.t - LANDMARK_T.TOWN_INTERSECTION_1) < 0.006 ||
          Math.abs(s.t - LANDMARK_T.TOWN_INTERSECTION_2) < 0.006)
      ) {
        continue;
      }
      const isTown = s.regionId === 'indian-town';
      if (!isTown && s.regionId !== 'northeast-mountains') continue;
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);
      for (const side of [-1, 1] as const) {
        if (!isTown && i % 18 !== 0) continue;
        const gLat = s.halfWidth + 0.52;
        drainGrates.push({
          position: [
            s.point.x + s.right.x * side * gLat,
            s.point.y - 0.145,
            s.point.z + s.right.z * side * gLat,
          ],
          rotationY: yaw,
          isTown,
        });
      }
    }

    // Bridge concrete support piers every ~6 samples inside bridge spans + concrete abutment wingwalls at transitions
    for (let i = 1; i < count - 1; i++) {
      const sPrev = road.samples[i - 1];
      const s = road.samples[i];
      const sNext = road.samples[(i + 1) % count];
      if (!sPrev.isBridge && s.isBridge) {
        bridgeAbutments.push({
          position: [s.point.x, s.point.y, s.point.z],
          rotationY: Math.atan2(s.tangent.x, s.tangent.z),
          halfWidth: s.halfWidth,
          isStart: true,
        });
      } else if (s.isBridge && !sNext.isBridge) {
        bridgeAbutments.push({
          position: [s.point.x, s.point.y, s.point.z],
          rotationY: Math.atan2(s.tangent.x, s.tangent.z),
          halfWidth: s.halfWidth,
          isStart: false,
        });
      }
    }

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

  // 2. Concrete Median Blocks & Tapered Bullnose Ends in Region C (4-lane divided highway)
  for (const [startIdx, endIdx] of getMedianIntervals()) {
    for (let i = startIdx; i <= endIdx; i++) {
      const s = roadSpline.samples[i % ROAD_SAMPLES_COUNT];
      medianBlocks.push({
        position: [s.point.x, s.point.y, s.point.z],
        rotationY: Math.atan2(s.tangent.x, s.tangent.z),
      });
    }
    const sStart = roadSpline.samples[startIdx % ROAD_SAMPLES_COUNT];
    const startYaw = Math.atan2(sStart.tangent.x, sStart.tangent.z);
    medianNoses.push({
      position: [
        sStart.point.x - sStart.tangent.x * 1.85,
        sStart.point.y,
        sStart.point.z - sStart.tangent.z * 1.85,
      ],
      rotationY: startYaw + Math.PI,
    });
    const sEnd = roadSpline.samples[endIdx % ROAD_SAMPLES_COUNT];
    const endYaw = Math.atan2(sEnd.tangent.x, sEnd.tangent.z);
    medianNoses.push({
      position: [
        sEnd.point.x + sEnd.tangent.x * 1.85,
        sEnd.point.y,
        sEnd.point.z + sEnd.tangent.z * 1.85,
      ],
      rotationY: endYaw,
    });
  }

  // 2b. Coursed Stone Masonry Retaining Walls along Steep Mountain Cuts & Outer Embankment Edges
  for (const road of [roadSpline.getRoad('main'), roadSpline.getRoad('hill-valley-connector')]) {
    const count = road.samples.length;
    const step = road.id === 'main' ? 2 : 2;
    for (let i = 4; i < count - 4; i += step) {
      const s = road.samples[i];
      if (s.isBridge || isNearJunction(s.point.x, s.point.z, 24)) continue;
      if (s.regionId !== 'northeast-mountains' && s.regionId !== 'tea-gardens') continue;
      const sNext = road.samples[(i + step) % count];
      const segLen = Math.hypot(sNext.point.x - s.point.x, sNext.point.z - s.point.z);
      if (segLen < 2.0 || segLen > 12.0) continue;
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);

      for (const side of [-1, 1] as const) {
        const checkLat = s.halfWidth + 5.6;
        const cx = s.point.x + s.right.x * side * checkLat;
        const cz = s.point.z + s.right.z * side * checkLat;
        if (isInOrNearWater(cx, cz, 2.0)) continue;
        const cutY = getTerrainHeight(cx, cz);
        const cutRise = cutY - s.point.y;
        // Inner hillside cut retaining wall where rock/soil bank rises >= 1.55m beside the drain
        if (cutRise >= 1.55 && cutRise <= 11.5) {
          const wallLat = s.halfWidth + 2.55;
          const wx = s.point.x + s.right.x * side * wallLat;
          const wz = s.point.z + s.right.z * side * wallLat;
          const wallH = Math.min(3.4, 1.45 + cutRise * 0.42);
          retainingWalls.push({
            position: [wx, s.point.y - 0.55 + wallH * 0.5, wz],
            rotationY: yaw,
            length: segLen + 0.35,
            height: wallH,
            width: 0.72,
          });
        }

        // Un-guardrailed mountain edge stone guide bollards on bends & moderate embankments
        if (i % 6 === 0 && !shouldHaveGuardrailOnRoad(road, i, side)) {
          const outerEdgeY = getTerrainHeight(
            s.point.x + s.right.x * side * (s.halfWidth + 9.0),
            s.point.z + s.right.z * side * (s.halfWidth + 9.0),
          );
          if (outerEdgeY < s.point.y - 1.15 || Math.abs(s.curvature) > 0.032) {
            const mLat = s.halfWidth + 1.25;
            const mx = s.point.x + s.right.x * side * mLat;
            const mz = s.point.z + s.right.z * side * mLat;
            const mY = Math.max(getTerrainHeight(mx, mz), s.point.y - 0.16);
            edgeMarkers.push({
              position: [mx, mY, mz],
              rotationY: yaw,
              isCurveOuter: side * s.curvature < -0.025,
            });
          }
        }
      }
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

  // 3b. 200m Hectometre Boundary Stones placed cleanly between Km Milestones
  for (let i = 20; i < ROAD_SAMPLES_COUNT - 20; i += 24) {
    const s = roadSpline.samples[i];
    if (s.regionId === 'indian-town' || s.isBridge) continue;
    if (isNearJunction(s.point.x, s.point.z, 26)) continue;
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);
    const offset = s.halfWidth + 1.38;
    const x = s.point.x - s.right.x * offset;
    const z = s.point.z - s.right.z * offset;
    if (isInOrNearWater(x, z, 2.2)) continue;
    let nearMilestone = false;
    for (let m = 0; m < milestones.length; m++) {
      const dx = milestones[m].position[0] - x;
      const dz = milestones[m].position[2] - z;
      if (dx * dx + dz * dz < 22 * 22) {
        nearMilestone = true;
        break;
      }
    }
    if (nearMilestone) continue;
    hectometreStones.push({
      position: [x, Math.max(getTerrainHeight(x, z), s.point.y - 0.14), z],
      rotationY: yaw + Math.PI,
      bandColor: s.roadKind === 'highway-4lane' ? '#eab308' : '#15803d',
    });
  }

  // 4. Indian Road Signs (IRC Speed limits, gradient/hairpin/overtaking warnings, route shields, village/estate/junction boards & Gantries)
  const speedSignSpecs: { roadId: RoadId; t: number; kind: IndianSignKind; side?: -1 | 1 }[] = [
    { roadId: 'main', t: 0.016, kind: 'route-sh21' },
    { roadId: 'main', t: 0.024, kind: 'speed-60' },
    { roadId: 'main', t: 0.068, kind: 'village-ahead' },
    { roadId: 'main', t: 0.095, kind: 'tea-estate-sign' },
    { roadId: 'main', t: 0.14, kind: 'speed-60' },
    { roadId: 'main', t: 0.232, kind: 'steep-climb' },
    { roadId: 'main', t: 0.25, kind: 'speed-40' },
    { roadId: 'main', t: 0.275, kind: 'no-overtake' },
    { roadId: 'main', t: 0.292, kind: 'hairpin-right' },
    { roadId: 'main', t: 0.305, kind: 'pass-sikkim' },
    { roadId: 'main', t: 0.334, kind: 'monastery-sign' },
    { roadId: 'main', t: 0.374, kind: 'hairpin-left' },
    { roadId: 'main', t: 0.39, kind: 'speed-40' },
    { roadId: 'main', t: 0.455, kind: 'steep-descent' },
    { roadId: 'main', t: 0.49, kind: 'no-overtake' },
    { roadId: 'main', t: 0.556, kind: 'route-nh37' },
    { roadId: 'main', t: 0.565, kind: 'speed-100' },
    { roadId: 'main', t: 0.625, kind: 'narrow-bridge' },
    { roadId: 'main', t: 0.672, kind: 'speed-40' },
    { roadId: 'main', t: 0.677, kind: 'breaker-warn' },
    { roadId: 'main', t: 0.715, kind: 'route-nh37' },
    { roadId: 'main', t: 0.72, kind: 'speed-80' },
    { roadId: 'main', t: 0.785, kind: 'junction-jorhat' },
    { roadId: 'main', t: 0.805, kind: 'speed-30' },
    { roadId: 'main', t: 0.815, kind: 'breaker-warn' },
    { roadId: 'main', t: 0.838, kind: 'pedestrian-warn' },
    { roadId: 'main', t: 0.87, kind: 'breaker-warn' },
    { roadId: 'main', t: 0.873, kind: 'pedestrian-warn', side: -1 },
    { roadId: 'main', t: 0.92, kind: 'breaker-warn' },
    { roadId: 'main', t: 0.946, kind: 'narrow-bridge' },
    { roadId: 'main', t: 0.978, kind: 'village-ahead' },
    { roadId: 'rural-tea-link', t: 0.12, kind: 'speed-40' },
    { roadId: 'rural-tea-link', t: 0.34, kind: 'tea-estate-sign' },
    { roadId: 'rural-tea-link', t: 0.43, kind: 'breaker-warn' },
    { roadId: 'central-valley-road', t: 0.14, kind: 'speed-80' },
    { roadId: 'central-valley-road', t: 0.36, kind: 'route-sh21' },
    { roadId: 'central-valley-road', t: 0.64, kind: 'junction-tea' },
    { roadId: 'riverside-boulevard', t: 0.18, kind: 'speed-60' },
    { roadId: 'riverside-boulevard', t: 0.45, kind: 'narrow-bridge' },
    { roadId: 'hill-valley-connector', t: 0.21, kind: 'steep-climb' },
    { roadId: 'hill-valley-connector', t: 0.25, kind: 'speed-40' },
    { roadId: 'hill-valley-connector', t: 0.31, kind: 'monastery-sign' },
    { roadId: 'hill-valley-connector', t: 0.56, kind: 'no-overtake' },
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

  // Mountain & sharp curve chevrons across main and foothill connector (outer edge only, preserving inner sightlines)
  for (const road of [roadSpline.getRoad('main'), roadSpline.getRoad('hill-valley-connector')]) {
    const count = road.samples.length;
    let lastChevronIdx = -100;
    for (let i = 16; i < count - 16; i += 8) {
      if (i - lastChevronIdx < 12) continue;
      const s = road.samples[i];
      if (s.isBridge || isNearJunction(s.point.x, s.point.z, 25)) continue;
      if (Math.abs(s.curvature) > 0.042) {
        const turnRight = s.curvature > 0;
        const side = turnRight ? -1 : 1;
        const yaw = Math.atan2(s.tangent.x, s.tangent.z);
        const off = s.halfWidth + 1.52;
        const x = s.point.x + s.right.x * side * off;
        const z = s.point.z + s.right.z * side * off;
        if (isInOrNearWater(x, z, 2.0)) continue;
        // Skip if too close to an existing sign
        let tooClose = false;
        for (let k = 0; k < signs.length; k++) {
          const dx = signs[k].position[0] - x;
          const dz = signs[k].position[2] - z;
          if (dx * dx + dz * dz < 14 * 14) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;
        const shoulderVergeY = s.point.y - 0.14;
        // Angle outer-curve chevron slightly inward toward oncoming driver for crisp readability
        const inwardTurn = side === -1 ? -0.24 : 0.24;
        signs.push({
          position: [x, Math.max(getTerrainHeight(x, z), shoulderVergeY), z],
          rotationY: yaw + Math.PI + inwardTurn,
          kind: turnRight ? 'chevron-right' : 'chevron-left',
        });
        lastChevronIdx = i;
      }
    }
  }

  // 5. Electric Poles, Streetlights, Distribution Transformers & Overhead Wires along Countryside, Villages, Town & Foothill Hamlets
  let poleSerial = 0;
  for (const road of [
    roadSpline.getRoad('main'),
    roadSpline.getRoad('rural-tea-link'),
    roadSpline.getRoad('central-valley-road'),
    roadSpline.getRoad('riverside-boulevard'),
    roadSpline.getRoad('hill-valley-connector'),
  ]) {
    const count = road.samples.length;
    const poleStep = road.id === 'main' ? 14 : road.id === 'hill-valley-connector' ? 15 : 16;
    for (let i = 8; i < count - 8; i += poleStep) {
      const s = road.samples[i];
      const inHillHamletMain =
        road.id === 'main' && s.t >= 0.305 && s.t <= 0.395;
      const inHillHamletConn =
        road.id === 'hill-valley-connector' &&
        ((s.t >= 0.22 && s.t <= 0.38) || (s.t >= 0.50 && s.t <= 0.68));
      const inPowerRegion =
        s.regionId === 'assam-countryside' ||
        s.regionId === 'indian-town' ||
        s.regionId === 'riverside' ||
        inHillHamletMain ||
        inHillHamletConn;

      if (s.isBridge || !inPowerRegion) {
        continue;
      }
      if (isNearJunction(s.point.x, s.point.z, 24)) continue;
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);
      const off = s.halfWidth + 2.6;
      const side = s.regionId === 'indian-town' || inHillHamletConn ? -1 : 1;
      const x = s.point.x + s.right.x * side * off;
      const z = s.point.z + s.right.z * side * off;
      if (isInOrNearWater(x, z, 2.4)) continue;
      const y = Math.max(getTerrainHeight(x, z), s.point.y - 0.22);
      const isTownPole = s.regionId === 'indian-town';
      const isHighway4Lane = road.id === 'main' && s.t >= 0.68;
      const poleType: 'wood' | 'concrete' = isTownPole || isHighway4Lane ? 'concrete' : 'wood';
      const isFoothillHamlet = inHillHamletMain || inHillHamletConn;
      const hasStreetLamp =
        isTownPole ||
        (s.regionId === 'assam-countryside' && poleSerial % 3 === 0) ||
        (isFoothillHamlet && poleSerial % 4 === 0);
      const hasTransformer =
        (isTownPole && poleSerial % 5 === 1) ||
        (!isTownPole && poleSerial % 11 === 3);
      poleSerial++;
      electricPoles.push({
        position: [x, y, z],
        rotationY: yaw + (side === -1 ? Math.PI : 0),
        topPos: [x, y + 6.8, z],
        roadId: road.id,
        poleType,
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

  // 7. Clustered Assamese & Foothill Villages, Mixed Architecture, Courtyards, Infrastructure & Sparse Roadside Structures
  const tinRoofColors = ['#1f5c3a', '#8c3328', '#4e5d6c', '#255a6e', '#5b4b3e'];
  const wallColors = ['#f0ead6', '#e6dcc5', '#d9d2c0', '#ece4d0', '#e3d5c3'];
  const modernWallColors = ['#e8decb', '#d9e0d8', '#e5cfc2', '#d7dce3', '#ede3cc'];
  const modernTrimColors = ['#8a4b2a', '#25506b', '#2e5d40', '#6d3b2b', '#475569'];
  const cabinTimberColors = ['#7c5438', '#68442c', '#8a6242', '#5b3f2b'];
  const cabinRoofColors = ['#374151', '#4d3a2f', '#253b31', '#5a2d28'];

  const canPlaceStructureAt = (
    x: number,
    z: number,
    minRoadPad: number,
    footprintRadius: number,
    maxSlope = 0.32,
  ): boolean => {
    if (isInOrNearWater(x, z, 3.8)) return false;
    if (isNearJunction(x, z, 21)) return false;
    if (isNearDirtTrail(x, z, footprintRadius + 2.8)) return false;
    const rq = roadSpline.queryXZ(x, z);
    if (rq.distance < rq.halfWidth + minRoadPad) return false;
    const sl = getTerrainSlope(x, z);
    if (sl > maxSlope) return false;
    for (let i = 0; i < structures.length; i++) {
      const other = structures[i];
      const dx = other.position[0] - x;
      const dz = other.position[2] - z;
      const req = footprintRadius + (other.kind === 'tea-factory' || other.kind === 'village-hall' ? 9.5 : 5.6);
      if (dx * dx + dz * dz < req * req) return false;
    }
    return true;
  };

  // Helper to lay terrain-hugging stone walls, wood/wire fences, wood gates, footpaths & small kitchen crop beds
  const addFootpathChain = (
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    stepDist = 1.45,
  ) => {
    const dx = toX - fromX;
    const dz = toZ - fromZ;
    const len = Math.hypot(dx, dz);
    if (len < 1.8 || len > 32) return;
    const steps = Math.max(2, Math.floor(len / stepDist));
    const yaw = Math.atan2(dx, dz);
    for (let sIdx = 1; sIdx < steps; sIdx++) {
      const frac = sIdx / steps;
      const jitterLat = (rand() - 0.5) * 0.24;
      const sx = fromX + dx * frac + (-dz / len) * jitterLat;
      const sz = fromZ + dz * frac + (dx / len) * jitterLat;
      if (isInOrNearWater(sx, sz, 1.5)) continue;
      const rq = roadSpline.queryXZ(sx, sz);
      if (rq.distance < rq.halfWidth + 1.8) continue;
      const sl = getTerrainSlope(sx, sz);
      if (sl > 0.36) continue;
      const y = getTerrainHeight(sx, sz);
      const aheadY = getTerrainHeight(sx + (dx / len) * 0.6, sz + (dz / len) * 0.6);
      const behindY = getTerrainHeight(sx - (dx / len) * 0.6, sz - (dz / len) * 0.6);
      const pitchX = -Math.atan2(aheadY - behindY, 1.2);
      const w = 0.72 + rand() * 0.34;
      const d = 0.62 + rand() * 0.30;
      const shade = 0.44 + rand() * 0.16;
      footpathSlabs.push({
        position: [sx, y + 0.035, sz],
        rotationX: pitchX * 0.75,
        rotationY: yaw + (rand() - 0.5) * 0.32,
        rotationZ: (rand() - 0.5) * 0.04,
        scale: [w, 0.11, d],
        tint: [shade * 1.02, shade * 0.99, shade * 0.93],
      });
    }
  };

  const addTerrainSegmentWallOrFence = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    mode: 'stone-wall' | 'concrete-wall' | 'wood-rail' | 'wire-post' | 'wood-picket',
    segLenTarget = 4.2,
  ) => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const totalLen = Math.hypot(dx, dz);
    if (totalLen < 2.0) return;
    const count = Math.max(1, Math.round(totalLen / segLenTarget));
    const segLen = totalLen / count;
    const yaw = Math.atan2(dx, dz);
    for (let k = 0; k < count; k++) {
      const uMid = (k + 0.5) / count;
      const mx = x0 + dx * uMid;
      const mz = z0 + dz * uMid;
      if (
        isInOrNearWater(mx, mz, 2.0) ||
        isNearDirtTrail(mx, mz, 2.8) ||
        isNearJunction(mx, mz, 18)
      ) {
        continue;
      }
      const rq = roadSpline.queryXZ(mx, mz);
      if (rq.distance < rq.halfWidth + 2.9) continue;
      const sl = getTerrainSlope(mx, mz);
      if (sl > 0.36) continue;

      const uA = k / count;
      const uB = (k + 1) / count;
      const yA = getTerrainHeight(x0 + dx * uA, z0 + dz * uA);
      const yB = getTerrainHeight(x0 + dx * uB, z0 + dz * uB);
      const yMid = getTerrainHeight(mx, mz);
      const pitchX = -Math.atan2(yB - yA, segLen);
      const v = 0.56 + rand() * 0.16;

      if (mode === 'stone-wall' || mode === 'concrete-wall') {
        const isConcrete = mode === 'concrete-wall';
        boundaryWalls.push({
          position: [mx, yMid + 0.34, mz],
          rotationY: yaw,
          pitchX,
          length: segLen + 0.14,
          height: isConcrete ? 0.96 + rand() * 0.14 : 0.88 + rand() * 0.2,
          width: isConcrete ? 0.34 : 0.44,
          style: isConcrete ? 'concrete' : 'stone',
          tint: isConcrete
            ? [0.78 + rand() * 0.09, 0.76 + rand() * 0.08, 0.71 + rand() * 0.07]
            : [v * 1.02, v * 0.98, v * 0.91],
        });
      } else {
        const picketShades: [number, number, number][] = [
          [0.86, 0.84, 0.78],
          [0.72, 0.77, 0.70],
          [0.64, 0.48, 0.33],
        ];
        fences.push({
          position: [mx, yMid, mz],
          rotationY: yaw,
          pitchX,
          length: segLen,
          kind: mode,
          tint:
            mode === 'wood-picket'
              ? picketShades[Math.floor(rand() * picketShades.length)]
              : mode === 'wood-rail'
                ? [0.56 + rand() * 0.15, 0.41 + rand() * 0.1, 0.27 + rand() * 0.08]
                : [0.50 + rand() * 0.08, 0.44 + rand() * 0.06, 0.34 + rand() * 0.06],
        });
      }
    }
  };

  const addCompoundBoundary = (
    cx: number,
    cz: number,
    yaw: number,
    halfW: number,
    halfD: number,
    wallMode: 'stone-wall' | 'concrete-wall' | 'wood-rail' | 'wire-post' | 'wood-picket',
    withFrontOpening = true,
    layoutStyle: 'open-front' | 'full' | 'l-shaped' | 'front-open-yard' = withFrontOpening
      ? 'open-front'
      : 'full',
  ) => {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const toW = (lx: number, lz: number): [number, number] => [
      cx + lx * cos + lz * sin,
      cz - lx * sin + lz * cos,
    ];
    const [flX, flZ] = toW(-halfW, halfD);
    const [frX, frZ] = toW(halfW, halfD);
    const [blX, blZ] = toW(-halfW, -halfD);
    const [brX, brZ] = toW(halfW, -halfD);

    if (layoutStyle === 'l-shaped') {
      // Natural irregular two-edge yard enclosure (rear + one side) so clusters don't look boxy
      const leftSide = rand() > 0.5;
      if (leftSide) {
        addTerrainSegmentWallOrFence(flX, flZ, blX, blZ, wallMode, 4.0);
      } else {
        addTerrainSegmentWallOrFence(frX, frZ, brX, brZ, wallMode, 4.0);
      }
      addTerrainSegmentWallOrFence(blX, blZ, brX, brZ, wallMode, 4.4);
      return;
    }

    // Left, right, and rear sides
    addTerrainSegmentWallOrFence(flX, flZ, blX, blZ, wallMode, 4.0);
    addTerrainSegmentWallOrFence(frX, frZ, brX, brZ, wallMode, 4.0);
    addTerrainSegmentWallOrFence(blX, blZ, brX, brZ, wallMode, 4.4);

    if (layoutStyle === 'front-open-yard') {
      // Open front facing shared courtyard or footpath
      return;
    }

    if (layoutStyle === 'open-front' && withFrontOpening) {
      // Leave central gate opening (3.2m wide) on the front edge with optional rustic wood gate
      const gateHalf = 1.65;
      if (halfW > gateHalf + 1.4) {
        const [glX, glZ] = toW(-gateHalf, halfD);
        const [grX, grZ] = toW(gateHalf, halfD);
        addTerrainSegmentWallOrFence(flX, flZ, glX, glZ, wallMode, 3.6);
        addTerrainSegmentWallOrFence(grX, grZ, frX, frZ, wallMode, 3.6);
        const [gMidX, gMidZ] = toW(0, halfD);
        const gq = roadSpline.queryXZ(gMidX, gMidZ);
        if (gq.distance >= gq.halfWidth + 2.9 && !isInOrNearWater(gMidX, gMidZ, 2.0)) {
          woodGates.push({
            position: [gMidX, getTerrainHeight(gMidX, gMidZ), gMidZ],
            rotationY: yaw + (rand() < 0.45 ? 0.55 : 0),
            width: 2.85,
            tint: [0.56 + rand() * 0.14, 0.39 + rand() * 0.08, 0.24 + rand() * 0.06],
          });
        }
      }
    } else {
      addTerrainSegmentWallOrFence(flX, flZ, frX, frZ, wallMode, 4.0);
    }
  };

  const addIrrigationRun = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    width = 0.66,
    style: 'earthen' | 'bamboo-trough' = 'earthen',
    segLenTarget = 4.6,
  ) => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const totalLen = Math.hypot(dx, dz);
    if (totalLen < 2.2) return;
    const count = Math.max(1, Math.round(totalLen / segLenTarget));
    const segLen = totalLen / count;
    const yaw = Math.atan2(dx, dz);
    for (let k = 0; k < count; k++) {
      const uMid = (k + 0.5) / count;
      const mx = x0 + dx * uMid;
      const mz = z0 + dz * uMid;
      if (
        isInOrNearWater(mx, mz, 2.0) ||
        isNearDirtTrail(mx, mz, 2.8) ||
        isNearJunction(mx, mz, 19)
      ) {
        continue;
      }
      const rq = roadSpline.queryXZ(mx, mz);
      if (rq.distance < rq.halfWidth + 4.4) continue;
      const sl = getTerrainSlope(mx, mz);
      if (sl > 0.24) continue;
      const uA = k / count;
      const uB = (k + 1) / count;
      const yA = getTerrainHeight(x0 + dx * uA, z0 + dz * uA);
      const yB = getTerrainHeight(x0 + dx * uB, z0 + dz * uB);
      const yMid = getTerrainHeight(mx, mz);
      const pitchX = -Math.atan2(yB - yA, segLen);
      const shade = 0.42 + rand() * 0.12;
      irrigationChannels.push({
        position: [mx, yMid + (style === 'bamboo-trough' ? 0.22 : 0.03), mz],
        rotationY: yaw,
        pitchX,
        length: segLen + 0.12,
        width,
        style,
        tint:
          style === 'bamboo-trough'
            ? [0.62 + rand() * 0.12, 0.50 + rand() * 0.10, 0.28 + rand() * 0.06]
            : [shade * 1.06, shade * 0.94, shade * 0.78],
      });
    }
  };

  const addCultivatedPlot = (
    cx: number,
    cz: number,
    yaw: number,
    rows: number,
    rowLen: number,
    cropStyle: 'greens' | 'mustard' | 'millet' | 'vegetable',
    withHedge = true,
    withIrrigation = false,
    irrigationStyle: 'earthen' | 'bamboo-trough' = 'earthen',
  ) => {
    if (isInOrNearWater(cx, cz, 3.2) || isNearDirtTrail(cx, cz, 3.6)) return;
    const rq = roadSpline.queryXZ(cx, cz);
    if (rq.distance < rq.halfWidth + 5.2) return;
    const slope = getTerrainSlope(cx, cz);
    if (slope > 0.24) return;

    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const rowSpacing = 1.32;
    const palette: [number, number, number] =
      cropStyle === 'mustard'
        ? [0.68, 0.66, 0.16]
        : cropStyle === 'millet'
          ? [0.56, 0.52, 0.22]
          : cropStyle === 'vegetable'
            ? [0.22, 0.48, 0.18]
            : [0.28, 0.52, 0.20];

    for (let r = 0; r < rows; r++) {
      const lat = (r - (rows - 1) * 0.5) * rowSpacing;
      const rx = cx + lat * cos;
      const rz = cz - lat * sin;
      const rSlope = getTerrainSlope(rx, rz);
      if (rSlope > 0.25) continue;
      const y = getTerrainHeight(rx, rz);
      const yA = getTerrainHeight(rx + sin * (rowLen * 0.45), rz + cos * (rowLen * 0.45));
      const yB = getTerrainHeight(rx - sin * (rowLen * 0.45), rz - cos * (rowLen * 0.45));
      const pitchX = -Math.atan2(yA - yB, rowLen * 0.9);
      cropRows.push({
        position: [rx, y + 0.04, rz],
        rotationY: yaw,
        pitchX,
        scale: [0.62, 0.22 + rand() * 0.08, rowLen],
        cropTint: [
          palette[0] + (rand() - 0.5) * 0.07,
          palette[1] + (rand() - 0.5) * 0.07,
          palette[2] + (rand() - 0.5) * 0.05,
        ],
        hasFoliage: cropStyle !== 'millet' || rand() > 0.2,
      });
    }

    if (withHedge) {
      const halfW = rows * rowSpacing * 0.5 + 0.9;
      const hx = cx + halfW * cos;
      const hz = cz - halfW * sin;
      const hRq = roadSpline.queryXZ(hx, hz);
      if (hRq.distance >= hRq.halfWidth + 4.2 && getTerrainSlope(hx, hz) <= 0.26) {
        const yH = getTerrainHeight(hx, hz);
        hedgeRows.push({
          position: [hx, yH + 0.28, hz],
          rotationY: yaw,
          pitchX: 0,
          scale: [0.75, 0.72 + rand() * 0.24, rowLen + 1.2],
          tint: [0.18 + rand() * 0.06, 0.34 + rand() * 0.08, 0.14 + rand() * 0.04],
        });
      }
    }

    if (withIrrigation) {
      const oppHalfW = -(rows * rowSpacing * 0.5 + 1.05);
      const ix = cx + oppHalfW * cos;
      const iz = cz - oppHalfW * sin;
      const halfLen = rowLen * 0.52;
      addIrrigationRun(
        ix - sin * halfLen,
        iz - cos * halfLen,
        ix + sin * halfLen,
        iz + cos * halfLen,
        irrigationStyle === 'bamboo-trough' ? 0.38 : 0.72,
        irrigationStyle,
        4.2,
      );
    }
  };

  // 7a. Natural Multi-Building Rural Village Compounds (Valley & Tea Plains)
  // Cluster specs blend Assam ikra/stilt homes, modern rural masonry homes, granaries, community halls, courtyards & kitchen plots
  const valleyClusters: {
    roadId: RoadId;
    t: number;
    side: -1 | 1;
    off: number;
    size: number;
    hasHall?: boolean;
    hasTower?: boolean;
    wallMode: 'stone-wall' | 'concrete-wall' | 'wood-rail' | 'wood-picket';
  }[] = [
    { roadId: 'main', t: 0.014, side: 1, off: 11.5, size: 3, wallMode: 'wood-picket' },
    { roadId: 'main', t: 0.032, side: -1, off: 13.5, size: 3, hasHall: true, wallMode: 'stone-wall' },
    { roadId: 'main', t: 0.054, side: 1, off: 13.0, size: 2, hasTower: true, wallMode: 'concrete-wall' },
    { roadId: 'main', t: 0.078, side: -1, off: 14.0, size: 3, wallMode: 'wood-rail' },
    { roadId: 'main', t: 0.982, side: 1, off: 12.5, size: 2, wallMode: 'stone-wall' },
    { roadId: 'main', t: 0.992, side: -1, off: 12.0, size: 2, wallMode: 'wood-picket' },
    // Rural Tea-Valley Settlements
    { roadId: 'rural-tea-link', t: 0.145, side: 1, off: 11.0, size: 3, wallMode: 'wood-rail' },
    { roadId: 'rural-tea-link', t: 0.205, side: -1, off: 12.5, size: 2, wallMode: 'stone-wall' },
    { roadId: 'rural-tea-link', t: 0.305, side: 1, off: 12.2, size: 3, wallMode: 'wood-rail' },
    { roadId: 'rural-tea-link', t: 0.425, side: 1, off: 11.8, size: 3, hasTower: true, wallMode: 'wood-picket' },
    { roadId: 'rural-tea-link', t: 0.495, side: -1, off: 13.0, size: 3, wallMode: 'concrete-wall' },
    { roadId: 'rural-tea-link', t: 0.675, side: -1, off: 13.0, size: 2, wallMode: 'wood-rail' },
    // Central Valley Settlements
    { roadId: 'central-valley-road', t: 0.235, side: 1, off: 12.2, size: 3, wallMode: 'stone-wall' },
    { roadId: 'central-valley-road', t: 0.305, side: -1, off: 13.0, size: 4, hasHall: true, wallMode: 'concrete-wall' },
    { roadId: 'central-valley-road', t: 0.425, side: -1, off: 13.5, size: 3, wallMode: 'stone-wall' },
    { roadId: 'central-valley-road', t: 0.535, side: 1, off: 12.0, size: 2, wallMode: 'wood-picket' },
    { roadId: 'central-valley-road', t: 0.605, side: -1, off: 13.5, size: 3, wallMode: 'stone-wall' },
    { roadId: 'central-valley-road', t: 0.745, side: 1, off: 12.0, size: 2, wallMode: 'wood-rail' },
    // Riverside Settlements
    { roadId: 'riverside-boulevard', t: 0.16, side: -1, off: 12.5, size: 2, wallMode: 'wood-picket' },
    { roadId: 'riverside-boulevard', t: 0.32, side: -1, off: 12.0, size: 3, wallMode: 'stone-wall' },
    { roadId: 'riverside-boulevard', t: 0.70, side: -1, off: 13.0, size: 3, wallMode: 'wood-picket' },
    { roadId: 'main', t: 0.948, side: -1, off: 13.8, size: 2, wallMode: 'wood-rail' },
  ];

  valleyClusters.forEach((cl, clIdx) => {
    const roadS = roadSpline.getSampleAtT(cl.t, cl.roadId);
    const baseYaw = Math.atan2(roadS.tangent.x, roadS.tangent.z);
    const faceRoadYaw = cl.side === 1 ? baseYaw - Math.PI * 0.5 : baseYaw + Math.PI * 0.5;
    const cCenter = placeSidePlot(cl.t, cl.side, cl.off, true, cl.roadId);
    const cx = cCenter.position[0];
    const cz = cCenter.position[2];

    if (!canPlaceStructureAt(cx, cz, 8.2, 6.2, 0.26)) return;

    // Primary cluster home (alternating Assamese traditional & modern rural concrete-brick architecture)
    const leadIsModern = clIdx % 3 === 1;
    const leadKind: StructureKind = leadIsModern ? 'modern-rural-house' : 'assam-house';
    const leadYaw = faceRoadYaw + (rand() - 0.5) * 0.34;
    structures.push({
      kind: leadKind,
      position: [cx, getTerrainHeight(cx, cz), cz],
      rotationY: leadYaw,
      scale: 0.94 + (clIdx % 3) * 0.08,
      variant: clIdx % 4,
      colorHex: leadIsModern
        ? modernWallColors[clIdx % modernWallColors.length]
        : wallColors[clIdx % wallColors.length],
      accentHex: leadIsModern
        ? modernTrimColors[clIdx % modernTrimColors.length]
        : tinRoofColors[clIdx % tinRoofColors.length],
    });

    // Connect lead home stoop toward road shoulder with stepping stone footpath
    const roadEdgeX = roadS.point.x + roadS.right.x * cl.side * (roadS.halfWidth + 2.4);
    const roadEdgeZ = roadS.point.z + roadS.right.z * cl.side * (roadS.halfWidth + 2.4);
    addFootpathChain(cx, cz, roadEdgeX, roadEdgeZ, 1.5);

    // Compound courtyard wall/fence around lead house (masonry homes get concrete/stone walls)
    const leadBoundaryMode =
      leadIsModern && cl.wallMode === 'wood-rail' ? 'concrete-wall' : cl.wallMode;
    addCompoundBoundary(
      cx,
      cz,
      leadYaw,
      6.4,
      5.4,
      leadBoundaryMode,
      true,
      clIdx % 4 === 2 ? 'front-open-yard' : 'open-front',
    );

    // Secondary companion buildings arranged organically around the courtyard or rear second row
    const offsets: [number, number, number][] = [
      [11.2 + rand() * 3.5, 4.2 + rand() * 4.5, faceRoadYaw + (rand() - 0.5) * 0.72],
      [-10.8 - rand() * 3.5, 6.5 + rand() * 5.0, faceRoadYaw + (rand() - 0.5) * 0.85],
      [(clIdx % 2 === 0 ? 4.8 : -5.2) + (rand() - 0.5) * 3.8, 16.2 + rand() * 4.8, faceRoadYaw + (rand() - 0.5) * 1.1],
    ];
    for (let m = 0; m < cl.size - 1 && m < offsets.length; m++) {
      const [alongOff, depthOff, mYaw] = offsets[m];
      const mx = cx + roadS.tangent.x * alongOff + roadS.right.x * cl.side * depthOff;
      const mz = cz + roadS.tangent.z * alongOff + roadS.right.z * cl.side * depthOff;
      if (!canPlaceStructureAt(mx, mz, 8.8, 5.8, 0.28)) continue;

      const useModern = (clIdx + m) % 3 === 2;
      const mKind: StructureKind = useModern ? 'modern-rural-house' : 'assam-house';
      const my = getTerrainHeight(mx, mz);
      structures.push({
        kind: mKind,
        position: [mx, my, mz],
        rotationY: mYaw,
        scale: 0.88 + rand() * 0.16,
        variant: (clIdx + m + 1) % 4,
        colorHex: useModern
          ? modernWallColors[(clIdx + m) % modernWallColors.length]
          : wallColors[(clIdx + m) % wallColors.length],
        accentHex: useModern
          ? modernTrimColors[(clIdx + m) % modernTrimColors.length]
          : tinRoofColors[(clIdx + m) % tinRoofColors.length],
      });
      addFootpathChain(mx, mz, cx, cz, 1.6);
      if (m <= 1) {
        addCompoundBoundary(
          mx,
          mz,
          mYaw,
          5.6,
          4.8,
          useModern ? 'concrete-wall' : (clIdx + m) % 2 === 0 ? 'wood-picket' : 'wood-rail',
          true,
          m === 1 ? 'l-shaped' : (clIdx + m) % 2 === 0 ? 'open-front' : 'front-open-yard',
        );
      }

      // Soft backyard garden hedge bridging residential yards to surrounding foliage
      if (m === 0 && clIdx % 2 === 1) {
        const hgX = mx - Math.sin(mYaw) * 5.2;
        const hgZ = mz - Math.cos(mYaw) * 5.2;
        const hgRq = roadSpline.queryXZ(hgX, hgZ);
        if (hgRq.distance >= hgRq.halfWidth + 5.5 && !isInOrNearWater(hgX, hgZ, 2.2) && getTerrainSlope(hgX, hgZ) < 0.26) {
          hedgeRows.push({
            position: [hgX, getTerrainHeight(hgX, hgZ) + 0.26, hgZ],
            rotationY: mYaw + Math.PI * 0.5,
            pitchX: 0,
            scale: [0.68, 0.66 + rand() * 0.22, 5.2],
            tint: [0.20 + rand() * 0.05, 0.38 + rand() * 0.08, 0.15 + rand() * 0.04],
          });
        }
      }

      // Granary or utility shed tucked beside companion house
      const gx = mx + (rand() - 0.5) * 3.0 + roadS.right.x * cl.side * 6.8;
      const gz = mz + (rand() - 0.5) * 3.0 + roadS.right.z * cl.side * 6.8;
      if (canPlaceStructureAt(gx, gz, 9.5, 3.4, 0.28)) {
        const isShed = (clIdx + m) % 2 === 1;
        structures.push({
          kind: isShed ? 'utility-shed' : 'bhoral',
          position: [gx, getTerrainHeight(gx, gz), gz],
          rotationY: mYaw + (rand() - 0.5) * 0.4,
          scale: 0.92 + rand() * 0.14,
          variant: (clIdx + m) % 3,
          colorHex: isShed ? '#b8b0a0' : '#b48a52',
          accentHex: isShed ? '#4b5563' : '#926736',
        });
      }
    }

    // Optional larger Village Community Hall / Primary School or Elevated Village Water Tower
    if (cl.hasHall) {
      const hx = cx + roadS.tangent.x * -14.5 + roadS.right.x * cl.side * 2.5;
      const hz = cz + roadS.tangent.z * -14.5 + roadS.right.z * cl.side * 2.5;
      if (canPlaceStructureAt(hx, hz, 9.8, 8.6, 0.22)) {
        const hallYaw = faceRoadYaw + (rand() - 0.5) * 0.18;
        structures.push({
          kind: 'village-hall',
          position: [hx, getTerrainHeight(hx, hz), hz],
          rotationY: hallYaw,
          scale: 1.0,
          variant: clIdx % 2,
          colorHex: '#efe6d5',
          accentHex: clIdx % 2 === 0 ? '#7f2d1b' : '#1e4d38',
        });
        addCompoundBoundary(hx, hz, faceRoadYaw, 8.2, 6.2, 'stone-wall', true);
        addFootpathChain(hx, hz, roadS.point.x + roadS.right.x * cl.side * (roadS.halfWidth + 2.4), roadS.point.z + roadS.right.z * cl.side * (roadS.halfWidth + 2.4), 1.4);
        addFootpathChain(hx, hz, cx, cz, 1.5);

        // Shared community gathering pocket: shaded outdoor bench + bicycle rack + stone well
        const gatherX = (hx + cx) * 0.5 + roadS.right.x * cl.side * 1.4;
        const gatherZ = (hz + cz) * 0.5 + roadS.right.z * cl.side * 1.4;
        const gq = roadSpline.queryXZ(gatherX, gatherZ);
        if (gq.distance > gq.halfWidth + 4.4 && !isInOrNearWater(gatherX, gatherZ, 2.5) && getTerrainSlope(gatherX, gatherZ) < 0.26) {
          roadsideProps.push({
            kind: 'outdoor-bench',
            position: [gatherX, getTerrainHeight(gatherX, gatherZ), gatherZ],
            rotationY: hallYaw + 0.35,
            scale: 1.0,
          });
        }
        const bikePos = localOffset([hx, getTerrainHeight(hx, hz), hz], hallYaw, -4.4, 4.0);
        const bq = roadSpline.queryXZ(bikePos[0], bikePos[2]);
        if (bq.distance > bq.halfWidth + 3.6 && !isInOrNearWater(bikePos[0], bikePos[2], 2.0)) {
          roadsideProps.push({
            kind: 'bicycle-rack',
            position: [bikePos[0], getTerrainHeight(bikePos[0], bikePos[2]), bikePos[2]],
            rotationY: hallYaw + Math.PI * 0.12,
            scale: 1.0,
          });
        }
      }
    }

    if (cl.hasTower) {
      const tx = cx + roadS.tangent.x * 13.5 + roadS.right.x * cl.side * 12.0;
      const tz = cz + roadS.tangent.z * 13.5 + roadS.right.z * cl.side * 12.0;
      if (canPlaceStructureAt(tx, tz, 11.0, 4.5, 0.24)) {
        structures.push({
          kind: 'water-tower',
          position: [tx, getTerrainHeight(tx, tz), tz],
          rotationY: rand() * Math.PI * 0.5,
          scale: 1.0,
          variant: clIdx % 2,
          colorHex: '#d6d3cd',
          accentHex: '#1d4ed8',
        });
      }
    }

    // Restrained kitchen-garden / mustard-vegetable plot next to every second village compound
    if (clIdx % 2 === 0) {
      const px = cx - roadS.tangent.x * 9.5 + roadS.right.x * cl.side * 8.5;
      const pz = cz - roadS.tangent.z * 9.5 + roadS.right.z * cl.side * 8.5;
      const cropStyles = ['vegetable', 'mustard', 'greens', 'millet'] as const;
      addCultivatedPlot(px, pz, leadYaw + 0.15, 4, 6.4, cropStyles[clIdx % 4], true, clIdx % 4 === 0, 'earthen');
    }

    // Covered firewood shed + outdoor bench beside compound edge
    const fwX = cx + roadS.tangent.x * 5.6 + roadS.right.x * cl.side * 3.8;
    const fwZ = cz + roadS.tangent.z * 5.6 + roadS.right.z * cl.side * 3.8;
    const fwRq = roadSpline.queryXZ(fwX, fwZ);
    if (fwRq.distance > fwRq.halfWidth + 4.5 && !isInOrNearWater(fwX, fwZ, 2.5) && getTerrainSlope(fwX, fwZ) < 0.30) {
      roadsideProps.push({
        kind: clIdx % 2 === 0 ? 'firewood-shed' : 'outdoor-bench',
        position: [fwX, getTerrainHeight(fwX, fwZ), fwZ],
        rotationY: leadYaw + (rand() - 0.5) * 0.4,
        scale: 1.0,
      });
    }
  });

  // 7b. Restrained Countryside Farmland Plots, Terraced Hillside Crops, Paddy Irrigation & Rural Pasture Fences
  for (const plotSpec of [
    { roadId: 'main' as RoadId, t: 0.024, side: 1 as const, off: 22.0, rows: 6, len: 10.5, style: 'mustard' as const, irr: 'earthen' as const, hasShed: true },
    { roadId: 'main' as RoadId, t: 0.064, side: -1 as const, off: 21.0, rows: 5, len: 9.5, style: 'vegetable' as const, irr: 'earthen' as const, hasShed: false },
    { roadId: 'main' as RoadId, t: 0.044, side: 1 as const, off: 24.5, rows: 6, len: 10.0, style: 'greens' as const, irr: 'earthen' as const, hasShed: false },
    { roadId: 'central-valley-road' as RoadId, t: 0.36, side: 1 as const, off: 19.0, rows: 6, len: 11.0, style: 'mustard' as const, irr: 'earthen' as const, hasShed: true },
    { roadId: 'central-valley-road' as RoadId, t: 0.48, side: 1 as const, off: 20.5, rows: 5, len: 9.6, style: 'vegetable' as const, irr: 'earthen' as const, hasShed: false },
    { roadId: 'central-valley-road' as RoadId, t: 0.65, side: -1 as const, off: 18.5, rows: 5, len: 10.0, style: 'millet' as const, irr: 'earthen' as const, hasShed: true },
    { roadId: 'rural-tea-link' as RoadId, t: 0.175, side: 1 as const, off: 20.5, rows: 5, len: 9.0, style: 'greens' as const, irr: 'earthen' as const, hasShed: false },
    { roadId: 'rural-tea-link' as RoadId, t: 0.37, side: -1 as const, off: 18.5, rows: 4, len: 8.4, style: 'mustard' as const, irr: 'earthen' as const, hasShed: false },
    { roadId: 'hill-valley-connector' as RoadId, t: 0.33, side: -1 as const, off: 15.5, rows: 4, len: 7.2, style: 'millet' as const, irr: 'bamboo-trough' as const, hasShed: false },
    { roadId: 'hill-valley-connector' as RoadId, t: 0.61, side: 1 as const, off: 15.0, rows: 4, len: 6.8, style: 'vegetable' as const, irr: 'bamboo-trough' as const, hasShed: false },
    { roadId: 'hill-valley-connector' as RoadId, t: 0.68, side: -1 as const, off: 14.5, rows: 4, len: 6.4, style: 'greens' as const, irr: 'bamboo-trough' as const, hasShed: false },
  ]) {
    const p = placeSidePlot(plotSpec.t, plotSpec.side, plotSpec.off, false, plotSpec.roadId);
    const plotYaw = p.rotationY + (rand() - 0.5) * 0.25;
    addCultivatedPlot(
      p.position[0],
      p.position[2],
      plotYaw,
      plotSpec.rows,
      plotSpec.len,
      plotSpec.style,
      true,
      true,
      plotSpec.irr,
    );

    const roadS = roadSpline.getSampleAtT(plotSpec.t, plotSpec.roadId);
    // Optional farm access footpath linking roadside to plot edge
    const roadEdgeX = roadS.point.x + roadS.right.x * plotSpec.side * (roadS.halfWidth + 2.6);
    const roadEdgeZ = roadS.point.z + roadS.right.z * plotSpec.side * (roadS.halfWidth + 2.6);
    addFootpathChain(roadEdgeX, roadEdgeZ, p.position[0], p.position[2], 1.75);

    // Terraced stone retaining edge on mountain plots, or rural pasture wire fence on flat plains
    if (plotSpec.irr === 'bamboo-trough') {
      const fx0 = p.position[0] - roadS.tangent.x * (plotSpec.len * 0.55) + roadS.right.x * plotSpec.side * 4.2;
      const fz0 = p.position[2] - roadS.tangent.z * (plotSpec.len * 0.55) + roadS.right.z * plotSpec.side * 4.2;
      const fx1 = p.position[0] + roadS.tangent.x * (plotSpec.len * 0.55) + roadS.right.x * plotSpec.side * 4.2;
      const fz1 = p.position[2] + roadS.tangent.z * (plotSpec.len * 0.55) + roadS.right.z * plotSpec.side * 4.2;
      addTerrainSegmentWallOrFence(fx0, fz0, fx1, fz1, 'stone-wall', 3.4);
    } else {
      const fx0 = roadS.point.x + roadS.right.x * plotSpec.side * (roadS.halfWidth + 7.2) - roadS.tangent.x * 11.0;
      const fz0 = roadS.point.z + roadS.right.z * plotSpec.side * (roadS.halfWidth + 7.2) - roadS.tangent.z * 11.0;
      const fx1 = roadS.point.x + roadS.right.x * plotSpec.side * (roadS.halfWidth + 7.2) + roadS.tangent.x * 11.0;
      const fz1 = roadS.point.z + roadS.right.z * plotSpec.side * (roadS.halfWidth + 7.2) + roadS.tangent.z * 11.0;
      addTerrainSegmentWallOrFence(fx0, fz0, fx1, fz1, 'wire-post', 4.4);
    }

    if (plotSpec.hasShed) {
      const sx = p.position[0] + roadS.tangent.x * (plotSpec.len * 0.65) - roadS.right.x * plotSpec.side * 5.2;
      const sz = p.position[2] + roadS.tangent.z * (plotSpec.len * 0.65) - roadS.right.z * plotSpec.side * 5.2;
      if (canPlaceStructureAt(sx, sz, 7.6, 3.6, 0.24)) {
        structures.push({
          kind: 'bhoral',
          position: [sx, getTerrainHeight(sx, sz), sz],
          rotationY: plotYaw + 0.3,
          scale: 0.96,
          variant: 1,
          colorHex: '#b48a52',
          accentHex: '#8d6334',
        });
      }
    }
  }

  // Valley paddy-margin earthen irrigation channels flanking open Assam countryside paddies
  for (const paddyChannel of [
    { roadId: 'main' as RoadId, tStart: 0.036, tEnd: 0.056, side: 1 as const, off: 10.5 },
    { roadId: 'main' as RoadId, tStart: 0.040, tEnd: 0.062, side: -1 as const, off: 11.0 },
    { roadId: 'central-valley-road' as RoadId, tStart: 0.34, tEnd: 0.44, side: 1 as const, off: 10.0 },
    { roadId: 'central-valley-road' as RoadId, tStart: 0.56, tEnd: 0.68, side: -1 as const, off: 10.5 },
    { roadId: 'rural-tea-link' as RoadId, tStart: 0.22, tEnd: 0.33, side: -1 as const, off: 9.8 },
  ]) {
    const s0 = roadSpline.getSampleAtT(paddyChannel.tStart, paddyChannel.roadId);
    const s1 = roadSpline.getSampleAtT(paddyChannel.tEnd, paddyChannel.roadId);
    if (s0.isBridge || s1.isBridge) continue;
    addIrrigationRun(
      s0.point.x + s0.right.x * paddyChannel.side * (s0.halfWidth + paddyChannel.off),
      s0.point.z + s0.right.z * paddyChannel.side * (s0.halfWidth + paddyChannel.off),
      s1.point.x + s1.right.x * paddyChannel.side * (s1.halfWidth + paddyChannel.off),
      s1.point.z + s1.right.z * paddyChannel.side * (s1.halfWidth + paddyChannel.off),
      0.78,
      'earthen',
      5.2,
    );
  }

  // Upper Assam Tea Estate Heritage Structures (Tea Factory, Burra Bungalow, Plucking Collection Sheds)
  for (const ts of [
    { roadId: 'rural-tea-link' as RoadId, t: 0.56, side: 1 as const, off: 17.5, kind: 'tea-factory' as const },
    { roadId: 'main' as RoadId, t: 0.165, side: -1 as const, off: 16.0, kind: 'tea-bungalow' as const },
    { roadId: 'rural-tea-link' as RoadId, t: 0.78, side: -1 as const, off: 15.0, kind: 'tea-bungalow' as const },
    { roadId: 'rural-tea-link' as RoadId, t: 0.65, side: -1 as const, off: 9.6, kind: 'utility-shed' as const },
    { roadId: 'rural-tea-link' as RoadId, t: 0.88, side: 1 as const, off: 9.6, kind: 'utility-shed' as const },
  ]) {
    const p = placeSidePlot(ts.t, ts.side, ts.off, true, ts.roadId);
    if (
      !isInOrNearWater(p.position[0], p.position[2], 5.5) &&
      !isNearJunction(p.position[0], p.position[2], 24) &&
      canPlaceStructureAt(p.position[0], p.position[2], 7.0, ts.kind === 'utility-shed' ? 3.5 : 8.5, 0.30)
    ) {
      structures.push({
        kind: ts.kind,
        position: [p.position[0], getTerrainHeight(p.position[0], p.position[2]), p.position[2]],
        rotationY: p.rotationY,
        scale: ts.kind === 'utility-shed' ? 0.94 : 1.0,
        variant: ts.kind === 'utility-shed' ? 0 : 0,
        colorHex: ts.kind === 'tea-factory' ? '#9c4221' : ts.kind === 'utility-shed' ? '#c9bfa8' : '#f5f0e4',
        accentHex: ts.kind === 'tea-factory' ? '#1e4d2b' : ts.kind === 'utility-shed' ? '#14532d' : '#7f2d1b',
      });
      if (ts.kind === 'tea-bungalow') {
        addCompoundBoundary(p.position[0], p.position[2], p.rotationY, 7.6, 6.2, 'stone-wall', true);
      } else if (ts.kind === 'utility-shed') {
        const roadS = roadSpline.getSampleAtT(ts.t, ts.roadId);
        addFootpathChain(
          p.position[0],
          p.position[2],
          roadS.point.x + roadS.right.x * ts.side * (roadS.halfWidth + 2.2),
          roadS.point.z + roadS.right.z * ts.side * (roadS.halfWidth + 2.2),
          1.4,
        );
      }
    }
  }

  // Intermittent Roadside Estate, Village & Pasture Boundaries (following road curvature cleanly with natural gaps)
  const roadsideFenceSpans: {
    roadId: RoadId;
    tStart: number;
    tEnd: number;
    side: -1 | 1;
    off: number;
    mode: 'stone-wall' | 'wood-rail' | 'wire-post' | 'wood-picket';
  }[] = [
    { roadId: 'main', tStart: 0.014, tEnd: 0.036, side: 1, off: 4.5, mode: 'wood-picket' },
    { roadId: 'main', tStart: 0.056, tEnd: 0.084, side: -1, off: 4.7, mode: 'wood-rail' },
    { roadId: 'main', tStart: 0.118, tEnd: 0.148, side: -1, off: 4.6, mode: 'stone-wall' },
    { roadId: 'main', tStart: 0.178, tEnd: 0.214, side: 1, off: 4.8, mode: 'wire-post' },
    { roadId: 'main', tStart: 0.308, tEnd: 0.336, side: 1, off: 4.4, mode: 'stone-wall' },
    { roadId: 'main', tStart: 0.372, tEnd: 0.398, side: -1, off: 4.4, mode: 'wood-rail' },
    { roadId: 'main', tStart: 0.728, tEnd: 0.752, side: 1, off: 5.4, mode: 'wire-post' },
    { roadId: 'main', tStart: 0.948, tEnd: 0.986, side: -1, off: 4.6, mode: 'wood-rail' },
    { roadId: 'rural-tea-link', tStart: 0.14, tEnd: 0.24, side: 1, off: 4.3, mode: 'wire-post' },
    { roadId: 'rural-tea-link', tStart: 0.35, tEnd: 0.44, side: -1, off: 4.2, mode: 'stone-wall' },
    { roadId: 'rural-tea-link', tStart: 0.60, tEnd: 0.72, side: 1, off: 4.4, mode: 'wood-rail' },
    { roadId: 'rural-tea-link', tStart: 0.78, tEnd: 0.87, side: -1, off: 4.3, mode: 'wood-picket' },
    { roadId: 'central-valley-road', tStart: 0.22, tEnd: 0.34, side: 1, off: 4.4, mode: 'wire-post' },
    { roadId: 'central-valley-road', tStart: 0.41, tEnd: 0.49, side: 1, off: 4.5, mode: 'wood-picket' },
    { roadId: 'central-valley-road', tStart: 0.56, tEnd: 0.66, side: -1, off: 4.5, mode: 'wood-rail' },
    { roadId: 'central-valley-road', tStart: 0.75, tEnd: 0.83, side: -1, off: 4.6, mode: 'stone-wall' },
    { roadId: 'hill-valley-connector', tStart: 0.26, tEnd: 0.36, side: 1, off: 4.0, mode: 'wood-rail' },
    { roadId: 'hill-valley-connector', tStart: 0.44, tEnd: 0.52, side: 1, off: 4.1, mode: 'stone-wall' },
    { roadId: 'hill-valley-connector', tStart: 0.58, tEnd: 0.67, side: -1, off: 4.0, mode: 'stone-wall' },
    { roadId: 'riverside-boulevard', tStart: 0.18, tEnd: 0.28, side: -1, off: 4.4, mode: 'wood-rail' },
    { roadId: 'riverside-boulevard', tStart: 0.58, tEnd: 0.68, side: -1, off: 4.5, mode: 'wood-picket' },
  ];
  for (const span of roadsideFenceSpans) {
    const steps = 6;
    for (let k = 0; k < steps; k++) {
      const t0 = span.tStart + ((span.tEnd - span.tStart) * k) / steps;
      const t1 = span.tStart + ((span.tEnd - span.tStart) * (k + 1)) / steps;
      const s0 = roadSpline.getSampleAtT(t0, span.roadId);
      const s1 = roadSpline.getSampleAtT(t1, span.roadId);
      if (s0.isBridge || s1.isBridge) continue;
      const x0 = s0.point.x + s0.right.x * span.side * (s0.halfWidth + span.off);
      const z0 = s0.point.z + s0.right.z * span.side * (s0.halfWidth + span.off);
      const x1 = s1.point.x + s1.right.x * span.side * (s1.halfWidth + span.off);
      const z1 = s1.point.z + s1.right.z * span.side * (s1.halfWidth + span.off);
      addTerrainSegmentWallOrFence(x0, z0, x1, z1, span.mode, 4.0);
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
    if (i % 3 === 1) {
      addCompoundBoundary(p.position[0], p.position[2], p.rotationY, 6.6, 4.4, 'concrete-wall', false, 'l-shaped');
    }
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
      if (tp.roadId !== 'main' || tp.t < 0.5) {
        addCompoundBoundary(p.position[0], p.position[2], p.rotationY, 5.2, 4.8, 'stone-wall', true);
      }
    }
  }

  // Existing Restrained Buddhist Landmarks (No extra monasteries, chortens, or prayer flags added)
  for (const mp of [
    { roadId: 'main' as RoadId, t: 0.345, side: 1 as const, off: 23.0, scale: 1.08, variant: 0 },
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
    { roadId: 'main' as RoadId, t: 0.342, side: -1 as const, off: 10.5 },
    { roadId: 'main' as RoadId, t: 0.482, side: 1 as const, off: 11.0 },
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
    { roadId: 'main' as RoadId, t: 0.355, side: -1 as const, off: 8.2 },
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

  // 7c. Mountain & Foothill Hamlets (Stone-Timber Houses, Mountain Cabins, Utility Sheds & Courtyards)
  // Kept genuinely sparse with natural wilderness stretches between pockets
  const himalayanHousePalette = ['#efe8da', '#e6dfd0', '#dce2d9', '#ede4d3'];
  const himalayanRoofPalette = ['#1e3a5f', '#7f1d1d', '#14532d', '#374151'];
  const mountainHamlets: {
    roadId: RoadId;
    t: number;
    side: -1 | 1;
    off: number;
    cabinCount: number;
    leadKind: 'himalayan-house' | 'mountain-cabin';
    hasTower?: boolean;
  }[] = [
    { roadId: 'main', t: 0.295, side: 1, off: 12.0, cabinCount: 2, leadKind: 'mountain-cabin' },
    { roadId: 'main', t: 0.326, side: -1, off: 11.6, cabinCount: 2, leadKind: 'himalayan-house' },
    { roadId: 'main', t: 0.368, side: 1, off: 11.8, cabinCount: 3, leadKind: 'himalayan-house', hasTower: true },
    { roadId: 'main', t: 0.404, side: -1, off: 12.2, cabinCount: 2, leadKind: 'mountain-cabin' },
    { roadId: 'main', t: 0.446, side: 1, off: 12.2, cabinCount: 2, leadKind: 'himalayan-house' },
    { roadId: 'main', t: 0.515, side: -1, off: 12.8, cabinCount: 2, leadKind: 'mountain-cabin' },
    { roadId: 'hill-valley-connector', t: 0.275, side: 1, off: 11.5, cabinCount: 3, leadKind: 'himalayan-house' },
    { roadId: 'hill-valley-connector', t: 0.565, side: -1, off: 12.0, cabinCount: 2, leadKind: 'mountain-cabin' },
    { roadId: 'hill-valley-connector', t: 0.745, side: 1, off: 11.5, cabinCount: 2, leadKind: 'mountain-cabin' },
  ];

  mountainHamlets.forEach((mh, idx) => {
    const roadS = roadSpline.getSampleAtT(mh.t, mh.roadId);
    const baseYaw = Math.atan2(roadS.tangent.x, roadS.tangent.z);
    const faceYaw = mh.side === 1 ? baseYaw - Math.PI * 0.5 : baseYaw + Math.PI * 0.5;
    const leadP = placeSidePlot(mh.t, mh.side, mh.off, true, mh.roadId);
    const lx = leadP.position[0];
    const lz = leadP.position[2];

    if (!canPlaceStructureAt(lx, lz, 8.8, 6.2, 0.35)) return;

    const leadYaw = faceYaw + (rand() - 0.5) * 0.36;
    const isLeadCabin = mh.leadKind === 'mountain-cabin';
    structures.push({
      kind: mh.leadKind,
      position: [lx, getTerrainHeight(lx, lz), lz],
      rotationY: leadYaw,
      scale: 0.94 + (idx % 3) * 0.08,
      variant: idx % 3,
      colorHex: isLeadCabin
        ? cabinTimberColors[idx % cabinTimberColors.length]
        : himalayanHousePalette[idx % himalayanHousePalette.length],
      accentHex: isLeadCabin
        ? cabinRoofColors[idx % cabinRoofColors.length]
        : himalayanRoofPalette[idx % himalayanRoofPalette.length],
    });

    addCompoundBoundary(
      lx,
      lz,
      leadYaw,
      5.8,
      4.8,
      isLeadCabin ? (idx % 2 === 0 ? 'wood-rail' : 'stone-wall') : 'stone-wall',
      true,
    );
    addFootpathChain(
      lx,
      lz,
      roadS.point.x + roadS.right.x * mh.side * (roadS.halfWidth + 2.4),
      roadS.point.z + roadS.right.z * mh.side * (roadS.halfWidth + 2.4),
      1.4,
    );

    // Firewood shed & wood stack near mountain homes
    const fwX = lx + roadS.tangent.x * 5.2 + roadS.right.x * mh.side * 2.4;
    const fwZ = lz + roadS.tangent.z * 5.2 + roadS.right.z * mh.side * 2.4;
    const fwRq = roadSpline.queryXZ(fwX, fwZ);
    if (fwRq.distance > fwRq.halfWidth + 4.8 && !isInOrNearWater(fwX, fwZ, 2.5) && getTerrainSlope(fwX, fwZ) < 0.36) {
      roadsideProps.push({
        kind: idx % 2 === 0 ? 'firewood-shed' : 'wood-stack',
        position: [fwX, getTerrainHeight(fwX, fwZ), fwZ],
        rotationY: leadYaw + 0.3,
        scale: 1.0,
      });
    }

    // Companion cabins / utility sheds clustered organically uphill or down-road
    for (let c = 1; c < mh.cabinCount; c++) {
      const alongOff = (c === 1 ? 10.5 : -10.8) + (rand() - 0.5) * 3.0;
      const depthOff = 4.0 + rand() * 5.5;
      const cx = lx + roadS.tangent.x * alongOff + roadS.right.x * mh.side * depthOff;
      const cz = lz + roadS.tangent.z * alongOff + roadS.right.z * mh.side * depthOff;
      if (!canPlaceStructureAt(cx, cz, 9.2, 5.2, 0.35)) continue;

      const cKind: StructureKind = c === 2 ? 'utility-shed' : 'mountain-cabin';
      const cYaw = faceYaw + (rand() - 0.5) * 0.65;
      structures.push({
        kind: cKind,
        position: [cx, getTerrainHeight(cx, cz), cz],
        rotationY: cYaw,
        scale: 0.88 + rand() * 0.16,
        variant: (idx + c) % 3,
        colorHex:
          cKind === 'utility-shed'
            ? '#8f7d68'
            : cabinTimberColors[(idx + c) % cabinTimberColors.length],
        accentHex:
          cKind === 'utility-shed'
            ? '#374151'
            : cabinRoofColors[(idx + c) % cabinRoofColors.length],
      });
      addFootpathChain(cx, cz, lx, lz, 1.5);
      if (c === 1) {
        addCompoundBoundary(
          cx,
          cz,
          cYaw,
          4.8,
          4.2,
          'stone-wall',
          false,
          'l-shaped',
        );
      }
    }

    if (mh.hasTower) {
      const tx = lx + roadS.tangent.x * -11.5 + roadS.right.x * mh.side * 9.5;
      const tz = lz + roadS.tangent.z * -11.5 + roadS.right.z * mh.side * 9.5;
      if (canPlaceStructureAt(tx, tz, 10.0, 4.4, 0.30)) {
        structures.push({
          kind: 'water-tower',
          position: [tx, getTerrainHeight(tx, tz), tz],
          rotationY: leadYaw,
          scale: 0.96,
          variant: 1,
          colorHex: '#cbd5e1',
          accentHex: '#0f766e',
        });
      }
    }
  });

  // 7d. Sparse Roadside Infrastructure: Bridgeside Huts, Rest Stops, Utility Pump Houses & Info Boards
  // Bridgeside river-gauge / watch huts placed cleanly beside major bridge approaches
  for (const bh of [
    { roadId: 'main' as RoadId, t: 0.608, side: -1 as const, off: 8.6 },
    { roadId: 'main' as RoadId, t: 0.938, side: 1 as const, off: 8.4 },
    { roadId: 'rural-tea-link' as RoadId, t: 0.255, side: -1 as const, off: 8.0 },
    { roadId: 'riverside-boulevard' as RoadId, t: 0.415, side: 1 as const, off: 8.2 },
  ]) {
    const p = placeSidePlot(bh.t, bh.side, bh.off, true, bh.roadId);
    if (canPlaceStructureAt(p.position[0], p.position[2], 6.4, 3.8, 0.30)) {
      structures.push({
        kind: 'bridgeside-hut',
        position: [p.position[0], getTerrainHeight(p.position[0], p.position[2]), p.position[2]],
        rotationY: p.rotationY,
        scale: 1.0,
        variant: 0,
        colorHex: '#dcd3c1',
        accentHex: '#1e3a5f',
      });
    }
  }

  // Timber & stone roadside Rest Stops (sparse, scenic pull-off intervals)
  for (const rs of [
    { roadId: 'main' as RoadId, t: 0.132, side: 1 as const, off: 7.4 },
    { roadId: 'main' as RoadId, t: 0.268, side: 1 as const, off: 7.2 },
    { roadId: 'main' as RoadId, t: 0.568, side: -1 as const, off: 8.2 },
    { roadId: 'hill-valley-connector' as RoadId, t: 0.465, side: 1 as const, off: 7.2 },
  ]) {
    const p = placeSidePlot(rs.t, rs.side, rs.off, true, rs.roadId);
    if (canPlaceStructureAt(p.position[0], p.position[2], 5.6, 4.6, 0.30)) {
      structures.push({
        kind: 'rest-stop',
        position: [p.position[0], getTerrainHeight(p.position[0], p.position[2]), p.position[2]],
        rotationY: p.rotationY,
        scale: 1.0,
        variant: 0,
        colorHex: '#7c4d2b',
        accentHex: '#254a36',
      });
    }
  }

  // Roadside Information Boards at scenic viewpoints, valley rest areas & forest trailheads
  for (const ib of [
    { roadId: 'main' as RoadId, t: 0.960, side: 1 as const, off: 5.4, variant: 0 },
    { roadId: 'main' as RoadId, t: 0.112, side: -1 as const, off: 5.2, variant: 1 },
    { roadId: 'main' as RoadId, t: LANDMARK_T.VIEWPOINT_1 - 0.004, side: 1 as const, off: 5.2, variant: 2 },
    { roadId: 'hill-valley-connector' as RoadId, t: 0.625, side: 1 as const, off: 4.9, variant: 3 },
    { roadId: 'central-valley-road' as RoadId, t: 0.46, side: -1 as const, off: 5.0, variant: 4 },
  ]) {
    const p = placeSidePlot(ib.t, ib.side, ib.off, true, ib.roadId);
    if (!isInOrNearWater(p.position[0], p.position[2], 2.5) && !isNearJunction(p.position[0], p.position[2], 20)) {
      structures.push({
        kind: 'info-board',
        position: [p.position[0], Math.max(getTerrainHeight(p.position[0], p.position[2]), p.position[1]), p.position[2]],
        rotationY: p.rotationY,
        scale: 1.0,
        variant: ib.variant,
        colorHex: '#5c3a21',
        accentHex: '#14532d',
      });
    }
  }

  // Sparse concrete/timber roadside utility pump & forestry sheds
  for (const us of [
    { roadId: 'main' as RoadId, t: 0.465, side: -1 as const, off: 8.8 },
    { roadId: 'rural-tea-link' as RoadId, t: 0.855, side: 1 as const, off: 8.4 },
    { roadId: 'riverside-boulevard' as RoadId, t: 0.56, side: -1 as const, off: 8.6 },
  ]) {
    const p = placeSidePlot(us.t, us.side, us.off, true, us.roadId);
    if (canPlaceStructureAt(p.position[0], p.position[2], 6.4, 3.6, 0.30)) {
      structures.push({
        kind: 'utility-shed',
        position: [p.position[0], getTerrainHeight(p.position[0], p.position[2]), p.position[2]],
        rotationY: p.rotationY,
        scale: 1.0,
        variant: 1,
        colorHex: '#c8c2b4',
        accentHex: '#334155',
      });
    }
  }

  // Indian Bus Shelters (Rural corrugated-tin shelters & Town/Highway concrete bays)
  for (const bs of [
    { roadId: 'main' as RoadId, t: 0.032, side: -1 as const, off: 4.8, variant: 0, wall: '#e2d8c3', acc: '#15803d' },
    { roadId: 'main' as RoadId, t: 0.088, side: -1 as const, off: 4.8, variant: 0, wall: '#d9d0be', acc: '#1d4ed8' },
    { roadId: 'main' as RoadId, t: 0.772, side: -1 as const, off: 5.5, variant: 1, wall: '#cbd5e1', acc: '#0f766e' },
    { roadId: 'main' as RoadId, t: 0.912, side: -1 as const, off: 4.8, variant: 1, wall: '#e2e8f0', acc: '#1e40af' },
    { roadId: 'rural-tea-link' as RoadId, t: 0.48, side: 1 as const, off: 4.6, variant: 0, wall: '#e5dcc8', acc: '#14532d' },
    { roadId: 'central-valley-road' as RoadId, t: 0.56, side: 1 as const, off: 5.0, variant: 0, wall: '#e2d7c2', acc: '#9a3412' },
    { roadId: 'hill-valley-connector' as RoadId, t: 0.288, side: 1 as const, off: 4.8, variant: 0, wall: '#ded7c8', acc: '#1e3a5f' },
    { roadId: 'riverside-boulevard' as RoadId, t: 0.62, side: -1 as const, off: 4.8, variant: 0, wall: '#dfd6c5', acc: '#0f766e' },
  ]) {
    const p = placeSidePlot(bs.t, bs.side, bs.off, true, bs.roadId);
    if (
      !isInOrNearWater(p.position[0], p.position[2], 3.5) &&
      !isNearJunction(p.position[0], p.position[2], 21) &&
      !isNearDirtTrail(p.position[0], p.position[2], 4.0)
    ) {
      structures.push({
        kind: 'bus-stop',
        position: p.position,
        rotationY: p.rotationY,
        scale: 1.0,
        variant: bs.variant,
        colorHex: bs.wall,
        accentHex: bs.acc,
      });
    }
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

  // Buddhist 5-Color Prayer Flags (Lungta Overhead Pass Garlands >= 7.0m clearance + Selected Landmark Clusters)
  for (const spanSpec of [
    { roadId: 'main' as RoadId, t: 0.312, extraSpan: 3.0, clearance: 7.2, flags: 20 },
    { roadId: 'main' as RoadId, t: 0.345, extraSpan: 3.2, clearance: 7.4, flags: 22 },
    { roadId: 'main' as RoadId, t: 0.415, extraSpan: 3.0, clearance: 7.2, flags: 20 },
    { roadId: 'hill-valley-connector' as RoadId, t: 0.352, extraSpan: 3.0, clearance: 7.2, flags: 18 },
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

  for (const cluster of [
    { roadId: 'main' as RoadId, t: 0.340, side: 1 as const, off: 13.5, count: 5 },
    { roadId: 'main' as RoadId, t: 0.420, side: -1 as const, off: 9.2, count: 4 },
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
    { roadId: 'main', t: 0.195, side: 1, off: 4.1, kind: 'pickup', primaryColor: '#14532d', secondaryColor: '#1e293b', yawBias: 0.05 },
    { roadId: 'main', t: 0.342, side: 1, off: 4.6, kind: 'van', primaryColor: '#f8fafc', secondaryColor: '#b91c1c' },
    { roadId: 'main', t: 0.438, side: -1, off: 4.2, kind: 'pickup', primaryColor: '#f1f5f9', secondaryColor: '#334155', yawBias: -0.06 },
    { roadId: 'main', t: 0.816, side: 1, off: 3.3, kind: 'auto', primaryColor: '#15803d', secondaryColor: '#facc15' },
    { roadId: 'main', t: 0.834, side: -1, off: 3.5, kind: 'sedan', primaryColor: '#e2e8f0', secondaryColor: '#334155' },
    { roadId: 'main', t: 0.854, side: 1, off: 3.6, kind: 'hatchback', primaryColor: '#2563eb', secondaryColor: '#1e293b' },
    { roadId: 'main', t: 0.869, side: -1, off: 3.3, kind: 'scooter', primaryColor: '#0f172a', secondaryColor: '#f97316', yawBias: 0.3 },
    { roadId: 'main', t: 0.888, side: 1, off: 3.5, kind: 'suv', primaryColor: '#1e293b', secondaryColor: '#94a3b8' },
    { roadId: 'main', t: 0.905, side: -1, off: 3.4, kind: 'auto', primaryColor: '#15803d', secondaryColor: '#facc15' },
    { roadId: 'rural-tea-link', t: 0.548, side: 1, off: 7.4, kind: 'truck', primaryColor: '#b45309', secondaryColor: '#facc15', yawBias: Math.PI * 0.48 },
    { roadId: 'rural-tea-link', t: 0.585, side: -1, off: 4.4, kind: 'pickup', primaryColor: '#334155', secondaryColor: '#1e293b' },
    { roadId: 'rural-tea-link', t: 0.44, side: -1, off: 3.1, kind: 'scooter', primaryColor: '#dc2626', secondaryColor: '#cbd5e1' },
    { roadId: 'central-valley-road', t: 0.53, side: 1, off: 3.5, kind: 'hatchback', primaryColor: '#f1f5f9', secondaryColor: '#334155' },
    { roadId: 'hill-valley-connector', t: 0.50, side: 1, off: 4.5, kind: 'van', primaryColor: '#e2e8f0', secondaryColor: '#0f766e' },
    // Phase 4: Static vehicles parked cleanly beside rest stops, village halls & mountain cabins
    { roadId: 'main', t: 0.030, side: -1, off: 4.4, kind: 'suv', primaryColor: '#334155', secondaryColor: '#cbd5e1', yawBias: 0.14 },
    { roadId: 'main', t: 0.130, side: 1, off: 3.8, kind: 'hatchback', primaryColor: '#1d4ed8', secondaryColor: '#e2e8f0', yawBias: -0.1 },
    { roadId: 'main', t: 0.266, side: 1, off: 3.8, kind: 'suv', primaryColor: '#f8fafc', secondaryColor: '#1e293b', yawBias: 0.08 },
    { roadId: 'main', t: 0.365, side: 1, off: 4.2, kind: 'van', primaryColor: '#e2e8f0', secondaryColor: '#7f1d1d' },
    { roadId: 'hill-valley-connector', t: 0.462, side: 1, off: 3.9, kind: 'pickup', primaryColor: '#7f1d1d', secondaryColor: '#1e293b' },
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
    const rotY = roadYaw + (pv.yawBias ?? (pv.side === 1 ? 0 : Math.PI));
    const fwdX = Math.sin(rotY);
    const fwdZ = Math.cos(rotY);
    const rightX = Math.cos(rotY);
    const rightZ = -Math.sin(rotY);
    const yf = getTerrainHeight(px + fwdX * 1.4, pz + fwdZ * 1.4);
    const yb = getTerrainHeight(px - fwdX * 1.4, pz - fwdZ * 1.4);
    const yr = getTerrainHeight(px + rightX * 0.85, pz + rightZ * 0.85);
    const yl = getTerrainHeight(px - rightX * 0.85, pz - rightZ * 0.85);
    // Keep vehicle chassis grounded cleanly on gentle shoulder grades
    const pitchX = Math.max(-0.14, Math.min(0.14, Math.atan2(yb - yf, 2.8) * 0.65));
    const rollZ = Math.max(-0.1, Math.min(0.1, Math.atan2(yr - yl, 1.7) * 0.55));
    parkedVehicles.push({
      kind: pv.kind,
      position: [px, py, pz],
      rotationY: rotY,
      pitchX,
      rollZ,
      primaryColor: pv.primaryColor,
      secondaryColor: pv.secondaryColor,
    });
  }

  // Spatial clearance filter so dense vegetation never clips buildings, landmarks, spur roads, poles, yards, or vehicle spawn
  const spawnTransform = roadSpline.getSpawnTransform(0);
  const spawnX = spawnTransform.position[0];
  const spawnZ = spawnTransform.position[2];

  const structureClearances = structures.map((st) => {
    let r = 4.6;
    if (st.kind === 'town-building') r = 8.4;
    else if (st.kind === 'assam-house') r = 7.4;
    else if (st.kind === 'modern-rural-house') r = 7.4;
    else if (st.kind === 'mountain-cabin') r = 6.8;
    else if (st.kind === 'village-hall') r = 10.2;
    else if (st.kind === 'utility-shed') r = 4.2;
    else if (st.kind === 'bridgeside-hut') r = 4.4;
    else if (st.kind === 'water-tower') r = 4.6;
    else if (st.kind === 'rest-stop') r = 5.6;
    else if (st.kind === 'info-board') r = 3.2;
    else if (st.kind === 'tea-factory') r = 13.5;
    else if (st.kind === 'tea-bungalow') r = 9.5;
    else if (st.kind === 'bhoral') r = 3.4;
    else if (st.kind === 'tea-gate') r = 11.0;
    else if (st.kind === 'temple') r = 6.4;
    else if (st.kind === 'monastery') r = 13.5;
    else if (st.kind === 'chorten') r = 4.8;
    else if (st.kind === 'prayer-wheel-shrine') r = 4.2;
    else if (st.kind === 'himalayan-house') r = 7.6;
    else if (st.kind === 'viewpoint') r = 6.6;
    else if (st.kind === 'billboard') r = 4.5;
    return { x: st.position[0], z: st.position[2], r: r * st.scale };
  });

  const ENV_CELL = 24;
  const ENV_MAX_FLORA_R = 6.0;
  type BuiltEnvCircle = { x: number; z: number; minBaseR: number };
  const builtEnvGrid = new Map<number, BuiltEnvCircle[]>();
  const envKey = (gx: number, gz: number) => (gx + 2048) * 4096 + (gz + 2048);
  const insertBuiltEnvCircle = (x: number, z: number, minBaseR: number) => {
    const reach = minBaseR + ENV_MAX_FLORA_R;
    const minGx = Math.floor((x - reach) / ENV_CELL);
    const maxGx = Math.floor((x + reach) / ENV_CELL);
    const minGz = Math.floor((z - reach) / ENV_CELL);
    const maxGz = Math.floor((z + reach) / ENV_CELL);
    const entry: BuiltEnvCircle = { x, z, minBaseR };
    for (let gx = minGx; gx <= maxGx; gx++) {
      for (let gz = minGz; gz <= maxGz; gz++) {
        const k = envKey(gx, gz);
        let bucket = builtEnvGrid.get(k);
        if (!bucket) {
          bucket = [];
          builtEnvGrid.set(k, bucket);
        }
        bucket.push(entry);
      }
    }
  };

  for (let i = 0; i < structureClearances.length; i++) {
    const sc = structureClearances[i];
    insertBuiltEnvCircle(sc.x, sc.z, sc.r);
  }
  for (let i = 0; i < boundaryWalls.length; i++) {
    const bw = boundaryWalls[i];
    insertBuiltEnvCircle(bw.position[0], bw.position[2], bw.length * 0.5 + 0.8);
  }
  for (let i = 0; i < fences.length; i++) {
    const fn = fences[i];
    insertBuiltEnvCircle(fn.position[0], fn.position[2], fn.length * 0.48 + 0.7);
  }
  for (let i = 0; i < cropRows.length; i += 2) {
    const cr = cropRows[i];
    insertBuiltEnvCircle(cr.position[0], cr.position[2], cr.scale[2] * 0.5 + 1.4);
  }
  for (let i = 0; i < footpathSlabs.length; i += 2) {
    const fs = footpathSlabs[i];
    insertBuiltEnvCircle(fs.position[0], fs.position[2], 1.8);
  }
  for (let i = 0; i < irrigationChannels.length; i++) {
    const ic = irrigationChannels[i];
    insertBuiltEnvCircle(ic.position[0], ic.position[2], ic.length * 0.45 + 0.9);
  }
  for (let i = 0; i < parkedVehicles.length; i++) {
    const pv = parkedVehicles[i];
    const baseR =
      pv.kind === 'truck' ? 5.2 : pv.kind === 'pickup' ? 4.2 : pv.kind === 'van' ? 4.0 : 3.2;
    insertBuiltEnvCircle(pv.position[0], pv.position[2], baseR);
  }
  for (let i = 0; i < electricPoles.length; i++) {
    const ep = electricPoles[i];
    insertBuiltEnvCircle(ep.position[0], ep.position[2], 1.6);
  }

  const isBlockedByBuiltEnv = (x: number, z: number, floraRadius: number): boolean => {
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

    // Villages, shops, temples, walls, fences, crops, slabs, parked vehicles & poles via 2D spatial hash
    if (floraRadius <= ENV_MAX_FLORA_R) {
      const gx = Math.floor(x / ENV_CELL);
      const gz = Math.floor(z / ENV_CELL);
      const bucket = builtEnvGrid.get(envKey(gx, gz));
      if (bucket) {
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          const dx = x - item.x;
          const dz = z - item.z;
          const minR = item.minBaseR + floraRadius;
          if (dx * dx + dz * dz < minR * minR) return true;
        }
      }
      return false;
    }

    // Fallback scan if a caller ever passes a floraRadius larger than ENV_MAX_FLORA_R
    for (let i = 0; i < structureClearances.length; i++) {
      const sc = structureClearances[i];
      const dx = x - sc.x;
      const dz = z - sc.z;
      const minR = sc.r + floraRadius;
      if (dx * dx + dz * dz < minR * minR) return true;
    }
    for (let i = 0; i < boundaryWalls.length; i++) {
      const bw = boundaryWalls[i];
      const dx = x - bw.position[0];
      const dz = z - bw.position[2];
      const minR = bw.length * 0.5 + 0.8 + floraRadius;
      if (dx * dx + dz * dz < minR * minR) return true;
    }
    for (let i = 0; i < fences.length; i++) {
      const fn = fences[i];
      const dx = x - fn.position[0];
      const dz = z - fn.position[2];
      const minR = fn.length * 0.48 + 0.7 + floraRadius;
      if (dx * dx + dz * dz < minR * minR) return true;
    }
    for (let i = 0; i < cropRows.length; i += 2) {
      const cr = cropRows[i];
      const dx = x - cr.position[0];
      const dz = z - cr.position[2];
      const minR = cr.scale[2] * 0.5 + 1.4 + floraRadius;
      if (dx * dx + dz * dz < minR * minR) return true;
    }
    for (let i = 0; i < footpathSlabs.length; i += 2) {
      const fs = footpathSlabs[i];
      const dx = x - fs.position[0];
      const dz = z - fs.position[2];
      const minR = 1.8 + floraRadius;
      if (dx * dx + dz * dz < minR * minR) return true;
    }
    for (let i = 0; i < irrigationChannels.length; i++) {
      const ic = irrigationChannels[i];
      const dx = x - ic.position[0];
      const dz = z - ic.position[2];
      const minR = ic.length * 0.45 + 0.9 + floraRadius;
      if (dx * dx + dz * dz < minR * minR) return true;
    }
    for (let i = 0; i < parkedVehicles.length; i++) {
      const pv = parkedVehicles[i];
      const dx = x - pv.position[0];
      const dz = z - pv.position[2];
      const minR =
        (pv.kind === 'truck' ? 5.2 : pv.kind === 'pickup' ? 4.2 : pv.kind === 'van' ? 4.0 : 3.2) +
        floraRadius;
      if (dx * dx + dz * dz < minR * minR) return true;
    }
    for (let i = 0; i < electricPoles.length; i++) {
      const ep = electricPoles[i];
      const dx = x - ep.position[0];
      const dz = z - ep.position[2];
      const minR = 1.6 + floraRadius;
      if (dx * dx + dz * dz < minR * minR) return true;
    }
    return false;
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

  // 9b. Elevation-Stratified Eastern Himalayan & Valley Woodland Groves
  // (Broadleaf/Hollong -> Asymmetrical Spreading Oak/Broadleaf -> Rhododendron/Pine -> Elongated Spruce & Silver Fir)
  const addForestTree = (
    x: number,
    z: number,
    sample: ReturnType<typeof sampleTerrain>,
    slope: number,
    isCompanion = false,
  ) => {
    const isTownCore = sample.regionId === 'indian-town';
    if (isTownCore && sample.roadDist < sample.halfWidth + 26) return;
    const minSpacing = isCompanion ? 3.8 : 4.6;
    if (!canPlaceWithSpacing(x, z, minSpacing)) return;

    const shadeNoise = fbm2D(x * 0.028 + 3.1, z * 0.028 - 1.7, 2) * 0.5 + 0.5;
    const warmShift = (rand() - 0.5) * 0.055 + (shadeNoise - 0.5) * 0.045;
    const groundSink = 0.16 + slope * 0.45;
    const h = sample.height;
    const zoneBias = fbm2D(x * 0.0062 - 4.3, z * 0.0062 + 1.8, 2) * 0.5 + 0.5;

    // Multi-age stand structure: mix tall canopy anchors, mid-canopy trees, and slender younger saplings
    const ageRoll = rand();
    const ageFactor = isCompanion
      ? ageRoll < 0.38
        ? 0.66 + rand() * 0.22
        : ageRoll < 0.84
          ? 0.88 + rand() * 0.28
          : 1.16 + rand() * 0.26
      : ageRoll < 0.24
        ? 0.72 + rand() * 0.22
        : ageRoll < 0.78
          ? 0.94 + rand() * 0.30
          : 1.24 + rand() * 0.28;

    // Subtle organic trunk lean (slightly leaning downhill on steeper slopes)
    const leanMag = 0.018 + rand() * 0.048 + slope * 0.06;
    const tiltX = (rand() - 0.5) * leanMag * 2.0;
    const tiltZ = (rand() - 0.5) * leanMag * 2.0;

    // Sparse krummholz & treeline thinning above 74m
    if (h > 74 && rand() > Math.max(0.18, 1 - (h - 74) / 26)) return;

    // Zone 5: Upper Arunachal / Sikkim Alpine Conifer & Rhododendron Belt (height >= 44m)
    if (h >= 44) {
      if (slope > 0.48) return;
      if (slope > 0.38 && rand() > 0.42) return;
      const roll = rand();
      if (roll < 0.38 && spruceTrees.length < 1050) {
        markOccupied(x, z, 3.2);
        const wScale = (0.82 + rand() * 0.36) * ageFactor;
        const hScale = wScale * (1.06 + rand() * 0.28);
        spruceTrees.push({
          position: [x, h - groundSink, z],
          scale: wScale,
          scaleY: hScale,
          rotationY: rand() * Math.PI * 2,
          tiltX,
          tiltZ,
          tint: [0.68 + rand() * 0.14, 0.76 + rand() * 0.14, 0.72 + rand() * 0.12],
        });
      } else if (roll < 0.68 && mountainFirTrees.length < 950) {
        markOccupied(x, z, 3.4);
        const wScale = (0.86 + rand() * 0.44) * ageFactor;
        const hScale = wScale * (1.02 + rand() * 0.24);
        mountainFirTrees.push({
          position: [x, h - groundSink, z],
          scale: wScale,
          scaleY: hScale,
          rotationY: rand() * Math.PI * 2,
          tiltX,
          tiltZ,
          tint: [0.72 + rand() * 0.14, 0.80 + rand() * 0.12, 0.76 + rand() * 0.12],
        });
      } else if (roll < 0.88 && hillPineTrees.length < 1050) {
        markOccupied(x, z, 3.5);
        const wScale = (0.84 + rand() * 0.46) * ageFactor;
        const hScale = wScale * (1.04 + rand() * 0.22);
        hillPineTrees.push({
          position: [x, h - groundSink, z],
          scale: wScale,
          scaleY: hScale,
          rotationY: rand() * Math.PI * 2,
          tiltX,
          tiltZ,
          tint: [0.16 + rand() * 0.05, 0.28 + rand() * 0.08, 0.14 + rand() * 0.05],
        });
      } else if (rhododendronTrees.length < 720 && slope <= 0.40) {
        markOccupied(x, z, 3.3);
        const wScale = (0.76 + rand() * 0.36) * ageFactor;
        rhododendronTrees.push({
          position: [x, h - groundSink, z],
          scale: wScale,
          scaleY: wScale * (0.9 + rand() * 0.18),
          rotationY: rand() * Math.PI * 2,
          tiltX: tiltX * 1.3,
          tiltZ: tiltZ * 1.3,
          tint: [0.84 + rand() * 0.12, 0.80 + rand() * 0.12, 0.78 + rand() * 0.12],
        });
      }
      return;
    }

    // Zone 4: Mid-Mountain Eastern Himalayan Oak, Rhododendron, Spruce & Khasi Pine Belt (height 23..44m)
    if (sample.regionId === 'northeast-mountains' || h >= 23) {
      if (slope > 0.46) return;
      if (slope > 0.36 && rand() > 0.48) return;
      const roll = rand();
      const rhodoChance = zoneBias > 0.46 ? 0.22 : 0.12;
      const spruceChance = h > 29 ? 0.24 : 0.14;
      const firChance = h > 32 ? 0.16 : 0.07;

      if (roll < rhodoChance && rhododendronTrees.length < 720) {
        if (slope > 0.40) return;
        markOccupied(x, z, 3.4);
        const wScale = (0.80 + rand() * 0.42) * ageFactor;
        rhododendronTrees.push({
          position: [x, h - groundSink, z],
          scale: wScale,
          scaleY: wScale * (0.92 + rand() * 0.16),
          rotationY: rand() * Math.PI * 2,
          tiltX: tiltX * 1.25,
          tiltZ: tiltZ * 1.25,
          tint: [0.84 + rand() * 0.12, 0.80 + rand() * 0.12, 0.78 + rand() * 0.10],
        });
      } else if (roll < rhodoChance + spruceChance && spruceTrees.length < 1050) {
        markOccupied(x, z, 3.3);
        const wScale = (0.84 + rand() * 0.42) * ageFactor;
        const hScale = wScale * (1.08 + rand() * 0.26);
        spruceTrees.push({
          position: [x, h - groundSink, z],
          scale: wScale,
          scaleY: hScale,
          rotationY: rand() * Math.PI * 2,
          tiltX,
          tiltZ,
          tint: [0.70 + rand() * 0.14, 0.78 + rand() * 0.13, 0.72 + rand() * 0.12],
        });
      } else if (roll < rhodoChance + spruceChance + firChance && mountainFirTrees.length < 950) {
        markOccupied(x, z, 3.5);
        const wScale = (0.86 + rand() * 0.44) * ageFactor;
        mountainFirTrees.push({
          position: [x, h - groundSink, z],
          scale: wScale,
          scaleY: wScale * (1.04 + rand() * 0.22),
          rotationY: rand() * Math.PI * 2,
          tiltX,
          tiltZ,
          tint: [0.74 + rand() * 0.14, 0.82 + rand() * 0.12, 0.76 + rand() * 0.12],
        });
      } else if (
        roll < rhodoChance + spruceChance + firChance + 0.24 &&
        hillPineTrees.length < 1050
      ) {
        markOccupied(x, z, 3.5);
        const wScale = (0.84 + rand() * 0.48) * ageFactor;
        hillPineTrees.push({
          position: [x, h - groundSink, z],
          scale: wScale,
          scaleY: wScale * (1.05 + rand() * 0.24),
          rotationY: rand() * Math.PI * 2,
          tiltX,
          tiltZ,
          tint: [
            0.16 + rand() * 0.06,
            0.27 + rand() * 0.09 + warmShift * 0.4,
            0.14 + rand() * 0.05,
          ],
        });
      } else if (roll < 0.88 && hillTrees.length < 1100) {
        if (slope > 0.41) return;
        markOccupied(x, z, 3.9);
        const wScale = (0.82 + rand() * 0.48) * ageFactor;
        hillTrees.push({
          position: [x, h - groundSink, z],
          scale: wScale,
          scaleY: wScale * (0.94 + rand() * 0.22),
          rotationY: rand() * Math.PI * 2,
          tiltX,
          tiltZ,
          tint: [
            0.18 + rand() * 0.08 + warmShift,
            0.30 + rand() * 0.10 + warmShift * 0.7,
            0.13 + rand() * 0.05,
          ],
        });
      } else if (broadleafSpreadTrees.length < 900) {
        if (slope > 0.40) return;
        markOccupied(x, z, 4.1);
        const wScale = (0.84 + rand() * 0.46) * ageFactor;
        broadleafSpreadTrees.push({
          position: [x, h - groundSink, z],
          scale: wScale,
          scaleY: wScale * (0.90 + rand() * 0.22),
          rotationY: rand() * Math.PI * 2,
          tiltX: tiltX * 1.15,
          tiltZ: tiltZ * 1.15,
          tint: [
            0.20 + rand() * 0.09 + warmShift,
            0.31 + rand() * 0.10 + warmShift * 0.6,
            0.14 + rand() * 0.05,
          ],
        });
      }
      return;
    }

    // Zone 1-3: Subtropical Foothills & Brahmaputra Valley Broadleaf / Hollong / Spreading Oak & Fig
    if (slope > 0.40) return;
    if (slope > 0.32 && rand() > 0.52) return;
    const valleyRoll = rand();
    if (valleyRoll < (h > 10 ? 0.36 : 0.26) && jungleCanopyTrees.length < 1050) {
      markOccupied(x, z, 4.3);
      const wScale = (0.86 + rand() * 0.48) * ageFactor;
      jungleCanopyTrees.push({
        position: [x, h - groundSink, z],
        scale: wScale,
        scaleY: wScale * (1.02 + rand() * 0.22),
        rotationY: rand() * Math.PI * 2,
        tiltX,
        tiltZ,
        tint: [
          0.18 + rand() * 0.07 + warmShift,
          0.32 + rand() * 0.10 + warmShift * 0.7,
          0.13 + rand() * 0.05,
        ],
      });
    } else if (valleyRoll < 0.66 && broadleafSpreadTrees.length < 900) {
      markOccupied(x, z, 4.2);
      const wScale = (0.84 + rand() * 0.48) * ageFactor;
      broadleafSpreadTrees.push({
        position: [x, h - groundSink, z],
        scale: wScale,
        scaleY: wScale * (0.88 + rand() * 0.22),
        rotationY: rand() * Math.PI * 2,
        tiltX: tiltX * 1.15,
        tiltZ: tiltZ * 1.15,
        tint: [
          0.21 + rand() * 0.09 + warmShift,
          0.33 + rand() * 0.11 + warmShift * 0.7,
          0.14 + rand() * 0.05,
        ],
      });
    } else if (broadleafTrees.length < 1650) {
      markOccupied(x, z, 3.9);
      const wScale = (0.82 + rand() * 0.48) * ageFactor;
      broadleafTrees.push({
        position: [x, h - groundSink, z],
        scale: wScale,
        scaleY: wScale * (0.92 + rand() * 0.24),
        rotationY: rand() * Math.PI * 2,
        tiltX,
        tiltZ,
        tint: [
          0.19 + rand() * 0.08 + warmShift,
          0.32 + rand() * 0.11 + warmShift * 0.7,
          0.13 + rand() * 0.05,
        ],
      });
    }
  };

  // Pass A: Natural Copses & Open Clearings along Highways & Mountain Passes (preserving sightlines & curves)
  for (const road of roadSpline.roads) {
    const count = road.samples.length;
    const step = road.id === 'main' ? 3 : 2;
    for (let i = 0; i < count; i += step) {
      const s = road.samples[i];
      if (s.isBridge || isNearJunction(s.point.x, s.point.z, 25)) continue;
      const isTown = s.regionId === 'indian-town';
      // Multi-scale corridor clearing wave: alternates dense woodland pockets with wide scenic clearings
      const corridorWave = fbm2D(s.point.x * 0.0028 - 1.3, s.point.z * 0.0028 + 2.1, 3) * 0.5 + 0.5;
      if (corridorWave < 0.39) continue;

      const pocketsHere = isTown ? 1 : corridorWave > 0.70 ? 2 : 1;
      for (let g = 0; g < pocketsHere; g++) {
        const sideSeed = fbm2D(s.point.x * 0.0071 + g * 3.7, s.point.z * 0.0071 - g * 2.1, 2);
        const side = sideSeed >= 0 ? 1 : -1;
        // Extra sightline setback on inside of sharp mountain curves
        const absCurv = Math.abs(s.curvature);
        const innerCurvePad = side * s.curvature > 0.025 ? 6.5 + Math.min(8, absCurv * 65) : 0.0;
        const minLat = s.halfWidth + (isTown ? 26 : 10.6) + innerCurvePad;
        const lat = minLat + Math.pow(rand(), 0.72) * 98;
        const along = (rand() - 0.5) * 22;
        const x = s.point.x + s.right.x * side * lat + s.tangent.x * along;
        const z = s.point.z + s.right.z * side * lat + s.tangent.z * along;
        if (
          isInOrNearWater(x, z, 3.8) ||
          isBlockedByBuiltEnv(x, z, 3.6) ||
          isNearDirtTrail(x, z, 5.8) ||
          isNearJunction(x, z, 24)
        ) {
          continue;
        }

        const sample = sampleTerrain(x, z);
        if (sample.roadDist < sample.halfWidth + 10.0) continue;
        if (sample.isPaddyPlot && rand() > 0.03) continue;
        if (sample.isTeaZone && rand() > 0.05) continue;
        if (sample.height > 92 || sample.height < RIVER_WATER_Y + 0.8) continue;

        const clearingMask = fbm2D(x * 0.0082 + 4.9, z * 0.0082 - 3.6, 2) * 0.5 + 0.5;
        const groveDensity = fbm2D(x * 0.0044 + 1.4, z * 0.0044 - 2.2, 3) * 0.5 + 0.5;
        if (clearingMask < 0.34 || groveDensity < 0.44) continue;

        const slope = getTerrainSlope(x, z);
        if (slope > 0.47) continue;
        addForestTree(x, z, sample, slope, false);

        // Organic multi-age copse (2-5 companions clustered unevenly around anchor tree)
        if (groveDensity > 0.50 && rand() < 0.82) {
          const compCount = groveDensity > 0.70 ? 4 : groveDensity > 0.59 ? 3 : 2;
          const driftAng = rand() * Math.PI * 2;
          for (let c = 0; c < compCount; c++) {
            const ang = driftAng + (rand() - 0.5) * 2.4 + c * 1.1;
            const dist = 4.6 + rand() * 14.0;
            const cx = x + Math.cos(ang) * dist;
            const cz = z + Math.sin(ang) * dist;
            if (
              isInOrNearWater(cx, cz, 3.6) ||
              isBlockedByBuiltEnv(cx, cz, 3.2) ||
              isNearDirtTrail(cx, cz, 5.6) ||
              isNearJunction(cx, cz, 24)
            ) {
              continue;
            }
            const cSample = sampleTerrain(cx, cz);
            if (cSample.roadDist < cSample.halfWidth + 9.8) continue;
            if (cSample.isPaddyPlot || (cSample.isTeaZone && rand() > 0.06)) continue;
            if (cSample.height > 92 || cSample.height < RIVER_WATER_Y + 0.8) continue;
            const cSlope = getTerrainSlope(cx, cz);
            if (cSlope > 0.47) continue;
            addForestTree(cx, cz, cSample, cSlope, true);
          }
        }
      }
    }
  }

  // Pass B: Open-World Mountain Forest Clusters & Natural Meadow Clearings
  for (
    let attempt = 0;
    attempt < 14500 &&
    broadleafTrees.length +
      broadleafSpreadTrees.length +
      jungleCanopyTrees.length +
      hillTrees.length +
      hillPineTrees.length +
      spruceTrees.length +
      mountainFirTrees.length +
      rhododendronTrees.length <
      5800;
    attempt++
  ) {
    const x = -1240 + rand() * 3080;
    const z = -1680 + rand() * 3080;
    if (
      isInOrNearWater(x, z, 3.8) ||
      isBlockedByBuiltEnv(x, z, 3.4) ||
      isNearDirtTrail(x, z, 5.8) ||
      isNearJunction(x, z, 24)
    ) {
      continue;
    }

    const sample = sampleTerrain(x, z);
    if (sample.roadDist < sample.halfWidth + 10.4) continue;
    if (sample.isPaddyPlot && rand() > 0.04) continue;
    if (sample.isTeaZone && rand() > 0.06) continue;
    if (sample.height > 94 || sample.height < RIVER_WATER_Y + 0.85) continue;

    // Two-scale grove & meadow clearing mask creates true open clearings beside dense woods
    const macroGrove = fbm2D(x * 0.0034 - 0.7, z * 0.0034 + 1.9, 3) * 0.5 + 0.5;
    const pocketClearing = fbm2D(x * 0.0095 + 5.2, z * 0.0095 - 4.1, 2) * 0.5 + 0.5;
    if (macroGrove < 0.45 || pocketClearing < 0.36) continue;

    const slope = getTerrainSlope(x, z);
    if (slope > 0.47) continue;
    if (sample.roadDist > 380 && rand() > 0.45) continue;

    addForestTree(x, z, sample, slope, false);

    if (macroGrove > 0.54 && rand() < 0.80) {
      const mates = macroGrove > 0.68 ? 4 : 2;
      for (let m = 0; m < mates; m++) {
        const ang = rand() * Math.PI * 2;
        const dist = 4.8 + rand() * 14.5;
        const cx = x + Math.cos(ang) * dist;
        const cz = z + Math.sin(ang) * dist;
        if (
          !isInOrNearWater(cx, cz, 3.6) &&
          !isBlockedByBuiltEnv(cx, cz, 3.0) &&
          !isNearDirtTrail(cx, cz, 5.6) &&
          !isNearJunction(cx, cz, 24)
        ) {
          const cSample = sampleTerrain(cx, cz);
          const cSlope = getTerrainSlope(cx, cz);
          if (
            cSample.roadDist >= cSample.halfWidth + 10.2 &&
            !cSample.isPaddyPlot &&
            (!cSample.isTeaZone || rand() < 0.06) &&
            cSample.height <= 94 &&
            cSample.height >= RIVER_WATER_Y + 0.85 &&
            cSlope <= 0.47
          ) {
            addForestTree(cx, cz, cSample, cSlope, true);
          }
        }
      }
    }
  }

  // 9c. Natural Fallen Logs along Forest Margins & Woodland Glades (strictly off roads & dirt trails)
  for (let attempt = 0; attempt < 1800 && fallenLogs.length < 220; attempt++) {
    const lx = -1150 + rand() * 2750;
    const lz = -1550 + rand() * 2700;
    if (
      isInOrNearWater(lx, lz, 3.2) ||
      isBlockedByBuiltEnv(lx, lz, 2.8) ||
      isNearDirtTrail(lx, lz, 5.2) ||
      isNearJunction(lx, lz, 22)
    ) {
      continue;
    }
    const lSample = sampleTerrain(lx, lz);
    if (
      lSample.roadDist < lSample.halfWidth + 8.5 ||
      lSample.regionId === 'indian-town' ||
      lSample.isPaddyPlot ||
      lSample.isTeaZone ||
      lSample.height < RIVER_WATER_Y + 1.0 ||
      lSample.height > 72
    ) {
      continue;
    }
    const lSlope = getTerrainSlope(lx, lz);
    if (lSlope > 0.34) continue;
    const groveMask = fbm2D(lx * 0.0034 - 0.7, lz * 0.0034 + 1.9, 3) * 0.5 + 0.5;
    if (groveMask < 0.44) continue;
    if (!canPlaceWithSpacing(lx, lz, 4.2)) continue;

    // Sample slope along the log's orientation so the log lies naturally on the ground
    const yaw = rand() * Math.PI * 2;
    const dx = Math.sin(yaw) * 1.4;
    const dz = Math.cos(yaw) * 1.4;
    const hAhead = getTerrainHeight(lx + dx, lz + dz);
    const hBehind = getTerrainHeight(lx - dx, lz - dz);
    const pitchAlong = Math.atan2(hAhead - hBehind, 2.8);
    if (Math.abs(pitchAlong) > 0.32) continue;

    markOccupied(lx, lz, 2.4);
    const logLenScale = 0.78 + rand() * 0.58;
    const logThickScale = 0.74 + rand() * 0.42;
    fallenLogs.push({
      position: [lx, lSample.height - (0.08 + lSlope * 0.18), lz],
      scale: logLenScale,
      scaleY: logThickScale,
      rotationY: yaw,
      tiltX: -pitchAlong,
      tiltZ: (rand() - 0.5) * 0.14,
      tint: [0.68 + rand() * 0.22, 0.72 + rand() * 0.20, 0.60 + rand() * 0.16],
    });
  }

  // 10. Paddy Rice Shoots & Regional Clustered Meadow Grass Tufts (natural organic patches & palettes)
  const pickGrassTint = (
    regionId: WorldRegionId,
    isPaddy: boolean,
    isAlpine: boolean,
    dryBias: number,
  ): [number, number, number] => {
    if (isPaddy) {
      return [0.34 + rand() * 0.12, 0.50 + rand() * 0.12, 0.16 + rand() * 0.05];
    }
    if (isAlpine || regionId === 'northeast-mountains') {
      return [0.32 + rand() * 0.12 + dryBias, 0.39 + rand() * 0.09, 0.21 + rand() * 0.06];
    }
    if (regionId === 'indian-highway') {
      return [0.35 + rand() * 0.11 + dryBias, 0.39 + rand() * 0.09, 0.16 + rand() * 0.05];
    }
    if (regionId === 'tea-gardens') {
      return [0.22 + rand() * 0.09, 0.38 + rand() * 0.10, 0.14 + rand() * 0.05];
    }
    if (regionId === 'riverside') {
      return [0.24 + rand() * 0.10, 0.44 + rand() * 0.10, 0.16 + rand() * 0.05];
    }
    return [0.26 + rand() * 0.12 + dryBias, 0.40 + rand() * 0.11, 0.15 + rand() * 0.05];
  };

  for (const road of roadSpline.roads) {
    const count = road.samples.length;
    const step = road.id === 'main' ? 2 : 1;
    for (let i = 0; i < count; i += step) {
      if (grassTufts.length >= 4350) break;
      const s = road.samples[i];
      if (s.isBridge || s.regionId === 'indian-town') continue;
      for (const side of [-1, 1] as const) {
        const patchVal =
          fbm2D((s.point.x + side * 12) * 0.022, (s.point.z + side * 12) * 0.022, 2) * 0.5 + 0.5;
        const minPatch =
          s.regionId === 'assam-countryside'
            ? 0.24
            : s.regionId === 'riverside'
              ? 0.32
              : s.regionId === 'indian-highway'
                ? 0.54
                : 0.44;
        if (patchVal < minPatch) continue;

        const tuftsPerSide =
          s.regionId === 'assam-countryside' || s.regionId === 'riverside'
            ? patchVal > 0.65
              ? 3
              : 2
            : patchVal > 0.68
              ? 2
              : 1;
        const isHighway = s.regionId === 'indian-highway';
        const minLat = isHighway ? s.halfWidth + 3.8 : s.halfWidth + 2.4;
        const maxReach =
          s.regionId === 'assam-countryside'
            ? 34
            : isHighway
              ? 14
              : s.regionId === 'riverside'
                ? 24
                : 18;

        for (let g = 0; g < tuftsPerSide; g++) {
          if (grassTufts.length >= 4350) break;
          const lat = minLat + Math.pow(rand(), 1.35) * maxReach;
          const along = (rand() - 0.5) * 8.5;
          const gx = s.point.x + s.right.x * side * lat + s.tangent.x * along;
          const gz = s.point.z + s.right.z * side * lat + s.tangent.z * along;
          if (
            isInOrNearWater(gx, gz, 1.4) ||
            isBlockedByBuiltEnv(gx, gz, 1.0) ||
            isNearDirtTrail(gx, gz, 3.0)
          ) {
            continue;
          }
          const tSample = sampleTerrain(gx, gz);
          if (tSample.roadDist < tSample.halfWidth + (isHighway ? 3.5 : 2.3)) continue;
          if (tSample.isPaddyBund || tSample.height < RIVER_WATER_Y + 0.35) continue;
          const slope = getTerrainSlope(gx, gz);
          if (slope > 0.34) continue;

          const isPaddy = tSample.isPaddyPlot;
          const isAlpine = tSample.height > 42;
          const dryBias = isHighway ? (rand() < 0.5 ? 0.09 : 0.02) : rand() < 0.32 ? 0.08 : 0.0;
          const hMult = isHighway ? 0.68 : s.regionId === 'riverside' ? 1.15 : 1.0;
          const baseScale = isPaddy ? 0.96 + rand() * 0.44 : 0.66 + rand() * 0.62;
          const tint = pickGrassTint(s.regionId, isPaddy, isAlpine, dryBias);
          grassTufts.push({
            position: [gx, tSample.height - (0.05 + slope * 0.14), gz],
            scale: baseScale,
            scaleY: (isPaddy ? 1.0 + rand() * 0.4 : 0.68 + rand() * 0.64) * hMult,
            rotationY: rand() * Math.PI * 2,
            tint,
          });

          // Organic satellite clump blade-tuft nearby for natural irregular patch clusters
          if (patchVal > 0.62 && g === 0 && grassTufts.length < 4350 && rand() < 0.58) {
            const ox = gx + (rand() - 0.5) * 1.6;
            const oz = gz + (rand() - 0.5) * 1.6;
            if (!isInOrNearWater(ox, oz, 1.4) && !isNearDirtTrail(ox, oz, 2.8)) {
              const oSample = sampleTerrain(ox, oz);
              const oSlope = getTerrainSlope(ox, oz);
              if (
                oSample.roadDist >= oSample.halfWidth + (isHighway ? 3.4 : 2.2) &&
                !oSample.isPaddyBund &&
                oSlope <= 0.34
              ) {
                grassTufts.push({
                  position: [ox, oSample.height - (0.05 + oSlope * 0.14), oz],
                  scale: baseScale * (0.62 + rand() * 0.25),
                  scaleY: (0.58 + rand() * 0.42) * hMult,
                  rotationY: rand() * Math.PI * 2,
                  tint,
                });
              }
            }
          }
        }
      }
    }
  }
  // Open-meadow grass patches on gentle mountain benches & alpine glades
  for (let attempt = 0; attempt < 3200 && grassTufts.length < 5400; attempt++) {
    const gx = -1050 + rand() * 2400;
    const gz = -1520 + rand() * 1400;
    if (
      isInOrNearWater(gx, gz, 1.6) ||
      isBlockedByBuiltEnv(gx, gz, 1.2) ||
      isNearDirtTrail(gx, gz, 3.0)
    ) {
      continue;
    }
    const tSample = sampleTerrain(gx, gz);
    if (tSample.roadDist < tSample.halfWidth + 3.4 || tSample.isTeaZone || tSample.isPaddyPlot) continue;
    if (tSample.height < 14 || tSample.height > 82) continue;
    const slope = getTerrainSlope(gx, gz);
    if (slope > 0.30) continue;
    const meadowMask = fbm2D(gx * 0.0085 + 2.1, gz * 0.0085 - 3.4, 2) * 0.5 + 0.5;
    if (meadowMask < 0.50) continue;
    const patchSize = 2 + Math.floor(rand() * 3);
    for (let k = 0; k < patchSize && grassTufts.length < 5400; k++) {
      const px = gx + (rand() - 0.5) * 4.2;
      const pz = gz + (rand() - 0.5) * 4.2;
      if (isNearDirtTrail(px, pz, 2.8)) continue;
      const pSample = sampleTerrain(px, pz);
      const pSlope = getTerrainSlope(px, pz);
      if (pSlope > 0.30 || pSample.roadDist < pSample.halfWidth + 3.0) continue;
      const isAlpine = pSample.height > 42;
      const dryBias = rand() < 0.35 ? 0.08 : 0.0;
      grassTufts.push({
        position: [px, pSample.height - (0.05 + pSlope * 0.14), pz],
        scale: 0.68 + rand() * 0.58,
        scaleY: 0.72 + rand() * 0.62,
        rotationY: rand() * Math.PI * 2,
        tint: isAlpine
          ? [0.34 + rand() * 0.12 + dryBias, 0.39 + rand() * 0.10, 0.21 + rand() * 0.06]
          : [0.27 + rand() * 0.11 + dryBias, 0.39 + rand() * 0.11, 0.16 + rand() * 0.05],
      });
    }
  }

  // 10b. Clustered Woodland-Edge Shrubs, Damp Himalayan Ferns & Low Understory Plants
  for (let attempt = 0; attempt < 4400 && roadsideShrubs.length < 1550; attempt++) {
    const cx = -1120 + rand() * 2700;
    const cz = -1520 + rand() * 2650;
    if (
      isInOrNearWater(cx, cz, 2.0) ||
      isBlockedByBuiltEnv(cx, cz, 1.8) ||
      isNearDirtTrail(cx, cz, 4.4)
    ) {
      continue;
    }

    const cSample = sampleTerrain(cx, cz);
    if (cSample.roadDist < cSample.halfWidth + 4.8) continue;
    if (cSample.regionId === 'indian-town' || cSample.isPaddyPlot || cSample.isPaddyBund || cSample.isTeaZone) {
      continue;
    }
    if (cSample.height < RIVER_WATER_Y + 0.5 || cSample.height > 66) continue;
    const cSlope = getTerrainSlope(cx, cz);
    if (cSlope > 0.33) continue;

    const groveMask = fbm2D(cx * 0.0034 - 0.7, cz * 0.0034 + 1.9, 3) * 0.5 + 0.5;
    const shrubCluster = fbm2D(cx * 0.011 + 5.3, cz * 0.011 - 2.7, 2) * 0.5 + 0.5;
    const inEcotone = groveMask >= 0.36 && groveMask <= 0.62;
    if (!inEcotone && shrubCluster < 0.64) continue;

    const isHill = cSample.regionId === 'northeast-mountains' || cSample.height > 15;
    const pickMode = rand();
    const spawnFernPocket = isHill && pickMode < 0.44 && hillFerns.length < 1100;
    const spawnUnderstoryPocket = !spawnFernPocket && pickMode < 0.74 && understoryPlants.length < 950;

    const clumpCount = 2 + Math.floor(rand() * 3);
    for (let k = 0; k < clumpCount; k++) {
      const sx = cx + (rand() - 0.5) * 5.8;
      const sz = cz + (rand() - 0.5) * 5.8;
      if (
        isInOrNearWater(sx, sz, 1.8) ||
        isBlockedByBuiltEnv(sx, sz, 1.5) ||
        isNearDirtTrail(sx, sz, 4.2)
      ) {
        continue;
      }
      const sSample = sampleTerrain(sx, sz);
      if (
        sSample.roadDist < sSample.halfWidth + 4.2 ||
        sSample.isPaddyPlot ||
        sSample.isPaddyBund ||
        sSample.isTeaZone ||
        sSample.height < RIVER_WATER_Y + 0.45
      ) {
        continue;
      }
      const sSlope = getTerrainSlope(sx, sz);
      if (sSlope > 0.34) continue;
      if (!canPlaceWithSpacing(sx, sz, 1.6)) continue;

      if (spawnFernPocket && hillFerns.length < 1100) {
        const wScale = 0.74 + rand() * 0.52;
        hillFerns.push({
          position: [sx, sSample.height - (0.07 + sSlope * 0.22), sz],
          scale: wScale,
          scaleY: wScale * (0.86 + rand() * 0.28),
          rotationY: rand() * Math.PI * 2,
          tint: [0.74 + rand() * 0.16, 0.78 + rand() * 0.14, 0.66 + rand() * 0.14],
        });
      } else if (spawnUnderstoryPocket && understoryPlants.length < 950) {
        const wScale = 0.72 + rand() * 0.56;
        understoryPlants.push({
          position: [sx, sSample.height - (0.07 + sSlope * 0.22), sz],
          scale: wScale,
          scaleY: wScale * (0.82 + rand() * 0.32),
          rotationY: rand() * Math.PI * 2,
          tint: [0.76 + rand() * 0.18, 0.78 + rand() * 0.15, 0.68 + rand() * 0.14],
        });
      } else if (roadsideShrubs.length < 1550) {
        const wScale = 0.68 + rand() * 0.66;
        roadsideShrubs.push({
          position: [sx, sSample.height - (0.09 + sSlope * 0.26), sz],
          scale: wScale,
          scaleY: wScale * (0.82 + rand() * 0.32),
          rotationY: rand() * Math.PI * 2,
          tint: [0.22 + rand() * 0.10, 0.34 + rand() * 0.11, 0.14 + rand() * 0.05],
        });
      }
    }
  }

  // Understory ferns & brambles clustered near fallen logs
  for (let i = 0; i < fallenLogs.length && understoryPlants.length < 1150; i += 2) {
    const lg = fallenLogs[i];
    const countNearLog = 1 + Math.floor(rand() * 2);
    for (let k = 0; k < countNearLog; k++) {
      const ux = lg.position[0] + (rand() - 0.5) * 3.2;
      const uz = lg.position[2] + (rand() - 0.5) * 3.2;
      const uSample = sampleTerrain(ux, uz);
      if (uSample.roadDist < uSample.halfWidth + 6.5 || isNearDirtTrail(ux, uz, 4.2)) continue;
      const uSlope = getTerrainSlope(ux, uz);
      if (uSlope > 0.36) continue;
      if (rand() < 0.48 && hillFerns.length < 1200) {
        hillFerns.push({
          position: [ux, uSample.height - (0.06 + uSlope * 0.2), uz],
          scale: 0.76 + rand() * 0.42,
          rotationY: rand() * Math.PI * 2,
          tint: [0.74 + rand() * 0.15, 0.80 + rand() * 0.12, 0.66 + rand() * 0.14],
        });
      } else {
        understoryPlants.push({
          position: [ux, uSample.height - (0.06 + uSlope * 0.2), uz],
          scale: 0.72 + rand() * 0.44,
          rotationY: rand() * Math.PI * 2,
          tint: [0.76 + rand() * 0.16, 0.78 + rand() * 0.14, 0.66 + rand() * 0.14],
        });
      }
    }
  }

  // 10c. Riverbank & Pond-Edge Tall Reeds / Kashful Plumes
  for (let x = -1180; x <= 1820; x += 6.5) {
    if (reedClumps.length >= 1350) break;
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
        scale: 0.88 + rand() * 0.62,
        rotationY: rand() * Math.PI * 2,
        tint: [0.38 + rand() * 0.14, 0.46 + rand() * 0.12, 0.22 + rand() * 0.07],
      });
    }
  }
  for (let z = -395; z <= 325; z += 5.5) {
    if (reedClumps.length >= 1350) break;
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
        scale: 0.82 + rand() * 0.52,
        rotationY: rand() * Math.PI * 2,
        tint: [0.36 + rand() * 0.14, 0.44 + rand() * 0.12, 0.21 + rand() * 0.07],
      });
    }
  }
  for (const pond of ASSAM_PONDS) {
    for (let k = 0; k < 20 && reedClumps.length < 1350; k++) {
      const ang = (k / 20) * Math.PI * 2 + (rand() - 0.5) * 0.35;
      const r = pond.radius + 0.8 + rand() * 2.2;
      const rx = pond.x + Math.cos(ang) * r;
      const rz = pond.z + Math.sin(ang) * r;
      const rSample = sampleTerrain(rx, rz);
      if (rSample.roadDist < rSample.halfWidth + 3.5 || isBlockedByBuiltEnv(rx, rz, 1.0)) continue;
      reedClumps.push({
        position: [rx, Math.max(pond.waterY - 0.05, rSample.height - 0.06), rz],
        scale: 0.82 + rand() * 0.48,
        rotationY: rand() * Math.PI * 2,
        tint: [0.38 + rand() * 0.13, 0.46 + rand() * 0.12, 0.22 + rand() * 0.07],
      });
    }
  }

  // 11. Varied Natural Boulders, Exposed Mountain Rock Outcrops & Smaller Scree/River Stones
  const pickRockTint = (isRiver: boolean, height: number): [number, number, number] => {
    const paletteRoll = rand();
    if (isRiver) {
      // Smooth wet slate & river cobble grays
      const g = 0.56 + rand() * 0.2;
      return [g * 0.94, g * 0.96, g * 1.02];
    }
    if (paletteRoll < 0.45) {
      // Cool weathered Himalayan granite / gneiss
      const v = 0.62 + rand() * 0.22;
      return [v * 0.98, v * 0.99, v * 1.03];
    }
    if (paletteRoll < 0.78) {
      // Warm iron-stained sandstone / Khasi quartzite
      return [0.72 + rand() * 0.18, 0.65 + rand() * 0.15, 0.56 + rand() * 0.13];
    }
    // Moss-tinted shaded forest boulder
    return height < 40
      ? [0.56 + rand() * 0.16, 0.64 + rand() * 0.16, 0.52 + rand() * 0.12]
      : [0.58 + rand() * 0.18, 0.60 + rand() * 0.16, 0.62 + rand() * 0.16];
  };

  // 11a. Clustered Natural Boulders (deeply embedded on hillside slopes & riverbanks)
  for (let attempt = 0; attempt < 2500 && rocks.length < 340; attempt++) {
    const cx = -1140 + rand() * 2780;
    const cz = -1560 + rand() * 2650;
    if (isBlockedByBuiltEnv(cx, cz, 3.0) || isNearDirtTrail(cx, cz, 5.0)) continue;
    const sample = sampleTerrain(cx, cz);
    if (sample.roadDist < sample.halfWidth + 8.2) continue;
    const slope = getTerrainSlope(cx, cz);
    if (!sample.isRiverBank && slope < 0.22 && sample.height < 24) continue;

    const rockClusterMask = fbm2D(cx * 0.0085 - 4.1, cz * 0.0085 + 2.6, 3) * 0.5 + 0.5;
    if (!sample.isRiverBank && rockClusterMask < 0.48) continue;

    const clusterCount = sample.isRiverBank ? 2 : 1 + Math.floor(rand() * 3);
    for (let k = 0; k < clusterCount && rocks.length < 340; k++) {
      const rx = k === 0 ? cx : cx + (rand() - 0.5) * 7.8;
      const rz = k === 0 ? cz : cz + (rand() - 0.5) * 7.8;
      if (isBlockedByBuiltEnv(rx, rz, 2.5) || isNearDirtTrail(rx, rz, 5.0)) continue;
      const rSample = k === 0 ? sample : sampleTerrain(rx, rz);
      if (rSample.roadDist < rSample.halfWidth + 7.8) continue;
      const rSlope = k === 0 ? slope : getTerrainSlope(rx, rz);
      const baseScale = 0.8 + rand() * 1.95;
      if (!canPlaceWithSpacing(rx, rz, baseScale * 1.38)) continue;

      markOccupied(rx, rz, baseScale * 1.25);
      const seatSink = 0.34 + baseScale * (0.28 + rSlope * 0.56);
      rocks.push({
        position: [rx, rSample.height - seatSink, rz],
        scale: [
          baseScale * (0.85 + rand() * 0.52),
          baseScale * (0.55 + rand() * 0.42),
          baseScale * (0.85 + rand() * 0.52),
        ],
        rotation: [(rand() - 0.5) * 0.42, rand() * Math.PI * 2, (rand() - 0.5) * 0.42],
        tint: pickRockTint(rSample.isRiverBank, rSample.height),
        variant: k % 2,
      });
    }
  }

  // 11b. Exposed Stratified Mountain Rock Outcrops / Crags along Steep Slopes & Upper Ridges
  for (let attempt = 0; attempt < 2200 && rockOutcrops.length < 230; attempt++) {
    const ox = -1140 + rand() * 2780;
    const oz = -1580 + rand() * 2200;
    if (isBlockedByBuiltEnv(ox, oz, 3.8) || isNearDirtTrail(ox, oz, 5.6)) continue;
    const oSample = sampleTerrain(ox, oz);
    if (oSample.roadDist < oSample.halfWidth + 9.2 || oSample.height < 16) continue;
    const oSlope = getTerrainSlope(ox, oz);
    if (oSlope < 0.30) continue;
    const outcropMask = fbm2D(ox * 0.0072 + 2.4, oz * 0.0072 - 3.8, 3) * 0.5 + 0.5;
    if (outcropMask < 0.46) continue;
    if (!canPlaceWithSpacing(ox, oz, 3.6)) continue;

    markOccupied(ox, oz, 3.0);
    const sx = 2.0 + rand() * 2.6;
    const sy = 1.4 + rand() * 2.2;
    const sz = 1.6 + rand() * 2.1;
    const seatSink = sy * (0.36 + oSlope * 0.38);
    rockOutcrops.push({
      position: [ox, oSample.height - seatSink, oz],
      scale: [sx, sy, sz],
      rotation: [(rand() - 0.5) * 0.32, rand() * Math.PI * 2, (rand() - 0.5) * 0.38],
      tint: pickRockTint(false, oSample.height),
      variant: 1,
    });
  }

  // 11c. Smaller Stones, Talus Pebbles & Riverbank Cobbles (clustered along shoulders, slopes & banks)
  for (let attempt = 0; attempt < 2400 && smallStones.length < 780; attempt++) {
    const sxCenter = -1140 + rand() * 2780;
    const szCenter = -1560 + rand() * 2650;
    if (
      isBlockedByBuiltEnv(sxCenter, szCenter, 1.8) ||
      isNearDirtTrail(sxCenter, szCenter, 3.6) ||
      isInOrNearWater(sxCenter, szCenter, 0.4)
    ) {
      continue;
    }
    const sSample = sampleTerrain(sxCenter, szCenter);
    if (sSample.roadDist < sSample.halfWidth + 3.2 || sSample.regionId === 'indian-town') continue;
    if (sSample.isPaddyPlot || sSample.isTeaZone) continue;
    const sSlope = getTerrainSlope(sxCenter, szCenter);
    const nearShoulder = sSample.roadDist < sSample.halfWidth + 7.5 && sSample.height > 12;
    if (!sSample.isRiverBank && !nearShoulder && sSlope < 0.24) continue;

    const stoneCluster = 2 + Math.floor(rand() * 4);
    for (let k = 0; k < stoneCluster && smallStones.length < 780; k++) {
      const px = sxCenter + (rand() - 0.5) * 3.8;
      const pz = szCenter + (rand() - 0.5) * 3.8;
      if (isBlockedByBuiltEnv(px, pz, 1.2) || isNearDirtTrail(px, pz, 3.2)) continue;
      const pSample = k === 0 ? sSample : sampleTerrain(px, pz);
      if (pSample.roadDist < pSample.halfWidth + 3.0) continue;
      const pSlope = k === 0 ? sSlope : getTerrainSlope(px, pz);
      const rSize = 0.16 + rand() * 0.36;
      const seatSink = rSize * (0.34 + pSlope * 0.45);
      smallStones.push({
        position: [px, pSample.height - seatSink, pz],
        scale: [
          rSize * (0.9 + rand() * 0.65),
          rSize * (0.48 + rand() * 0.38),
          rSize * (0.85 + rand() * 0.55),
        ],
        rotation: [(rand() - 0.5) * 0.4, rand() * Math.PI * 2, (rand() - 0.5) * 0.4],
        tint: pickRockTint(pSample.isRiverBank, pSample.height),
        variant: 2,
      });
    }
  }

  // 11d. Roadside Verge Pebbles, Creeping Shoulder Grass & Steep Cut-Bank Rock Outcrops
  for (const road of roadSpline.roads) {
    const count = road.samples.length;
    const step = road.id === 'main' ? 3 : 2;
    for (let i = 4; i < count - 4; i += step) {
      const s = road.samples[i];
      if (s.isBridge || s.regionId === 'indian-town' || isNearJunction(s.point.x, s.point.z, 22)) {
        continue;
      }

      for (const side of [-1, 1] as const) {
        const edgeMask = fbm2D(s.point.x * 0.025 + side * 4.1, s.point.z * 0.025 - side * 2.7, 2) * 0.5 + 0.5;
        // 1) Scattered shoulder gravel pebbles & verge grass tufts along outer road shoulder (halfWidth + 1.95..3.5m)
        if (edgeMask > 0.38 && smallStones.length < 1380 && rand() < 0.72) {
          const stonesHere = 1 + Math.floor(rand() * 3);
          for (let k = 0; k < stonesHere && smallStones.length < 1380; k++) {
            const lat = s.halfWidth + 1.95 + rand() * 1.65;
            const along = (rand() - 0.5) * 5.2;
            const sx = s.point.x + s.right.x * side * lat + s.tangent.x * along;
            const sz = s.point.z + s.right.z * side * lat + s.tangent.z * along;
            if (isInOrNearWater(sx, sz, 1.4) || isBlockedByBuiltEnv(sx, sz, 1.0) || isNearDirtTrail(sx, sz, 2.8)) {
              continue;
            }
            const tSample = sampleTerrain(sx, sz);
            if (tSample.roadDist < tSample.halfWidth + 1.85) continue;
            const tSlope = getTerrainSlope(sx, sz);
            const rSize = 0.11 + rand() * 0.22;
            smallStones.push({
              position: [sx, tSample.height - rSize * (0.36 + tSlope * 0.45), sz],
              scale: [rSize * (0.95 + rand() * 0.55), rSize * (0.42 + rand() * 0.34), rSize * (0.85 + rand() * 0.5)],
              rotation: [(rand() - 0.5) * 0.35, rand() * Math.PI * 2, (rand() - 0.5) * 0.35],
              tint: pickRockTint(false, tSample.height),
              variant: 2,
            });
          }
        }

        // Occasional verge grass tufts & regional roadside shrub/fern/wildflower pockets softening the transition
        if (edgeMask > 0.44 && grassTufts.length < 6050 && rand() < 0.46) {
          const isHighway = s.regionId === 'indian-highway';
          const lat = s.halfWidth + (isHighway ? 3.2 : 1.9) + rand() * 1.4;
          const along = (rand() - 0.5) * 4.8;
          const gx = s.point.x + s.right.x * side * lat + s.tangent.x * along;
          const gz = s.point.z + s.right.z * side * lat + s.tangent.z * along;
          if (!isInOrNearWater(gx, gz, 1.4) && !isBlockedByBuiltEnv(gx, gz, 0.9) && !isNearDirtTrail(gx, gz, 2.8)) {
            const gSample = sampleTerrain(gx, gz);
            const gSlope = getTerrainSlope(gx, gz);
            if (gSample.roadDist >= gSample.halfWidth + (isHighway ? 3.1 : 1.8) && gSlope <= 0.38) {
              const dryBias = isHighway ? 0.10 : rand() < 0.4 ? 0.09 : 0.0;
              grassTufts.push({
                position: [gx, gSample.height - (0.05 + gSlope * 0.16), gz],
                scale: 0.58 + rand() * 0.48,
                scaleY: (0.56 + rand() * 0.48) * (isHighway ? 0.72 : 1.0),
                rotationY: rand() * Math.PI * 2,
                tint: pickGrassTint(s.regionId, false, gSample.height > 42, dryBias),
              });
            }
          }
        }
        if (
          edgeMask > 0.54 &&
          i % 4 === 2 &&
          roadsideShrubs.length < 1940 &&
          rand() < 0.44 &&
          s.regionId !== 'tea-gardens'
        ) {
          const isHighway = s.regionId === 'indian-highway';
          const lat = s.halfWidth + (isHighway ? 5.2 : 2.8) + rand() * 1.9;
          const along = (rand() - 0.5) * 3.6;
          const vx = s.point.x + s.right.x * side * lat + s.tangent.x * along;
          const vz = s.point.z + s.right.z * side * lat + s.tangent.z * along;
          if (
            !isInOrNearWater(vx, vz, 1.8) &&
            !isBlockedByBuiltEnv(vx, vz, 1.4) &&
            !isNearDirtTrail(vx, vz, 3.4)
          ) {
            const vSample = sampleTerrain(vx, vz);
            const vSlope = getTerrainSlope(vx, vz);
            if (
              vSample.roadDist >= vSample.halfWidth + (isHighway ? 4.8 : 2.6) &&
              !vSample.isPaddyPlot &&
              !vSample.isTeaZone &&
              vSlope <= 0.34
            ) {
              const wScale = (isHighway ? 0.54 : 0.64) + rand() * 0.48;
              const shrubTint: [number, number, number] =
                s.regionId === 'northeast-mountains'
                  ? [0.24 + rand() * 0.09, 0.32 + rand() * 0.08, 0.19 + rand() * 0.05]
                  : [0.22 + rand() * 0.09, 0.34 + rand() * 0.10, 0.14 + rand() * 0.05];
              roadsideShrubs.push({
                position: [vx, vSample.height - (0.08 + vSlope * 0.24), vz],
                scale: wScale,
                scaleY: wScale * (0.80 + rand() * 0.34),
                rotationY: rand() * Math.PI * 2,
                tint: shrubTint,
              });
              // Paired companion herb/fern clump beside shrub for multi-layered roadside foliage
              if (
                (s.regionId === 'northeast-mountains' || s.regionId === 'riverside') &&
                hillFerns.length < 1280 &&
                rand() < 0.55
              ) {
                const fx = vx + (rand() - 0.5) * 1.9;
                const fz = vz + (rand() - 0.5) * 1.9;
                const fSample = sampleTerrain(fx, fz);
                if (fSample.roadDist >= fSample.halfWidth + 2.4 && !isNearDirtTrail(fx, fz, 3.0)) {
                  const fScale = 0.68 + rand() * 0.38;
                  hillFerns.push({
                    position: [fx, fSample.height - 0.08, fz],
                    scale: fScale,
                    scaleY: fScale * 0.92,
                    rotationY: rand() * Math.PI * 2,
                    tint: [0.74 + rand() * 0.15, 0.80 + rand() * 0.12, 0.66 + rand() * 0.12],
                  });
                }
              } else if (understoryPlants.length < 1260 && rand() < 0.58) {
                const ux = vx + (rand() - 0.5) * 1.8;
                const uz = vz + (rand() - 0.5) * 1.8;
                const uSample = sampleTerrain(ux, uz);
                if (uSample.roadDist >= uSample.halfWidth + 2.4 && !isNearDirtTrail(ux, uz, 3.0)) {
                  const uScale = 0.64 + rand() * 0.42;
                  understoryPlants.push({
                    position: [ux, uSample.height - 0.07, uz],
                    scale: uScale,
                    scaleY: uScale * 0.9,
                    rotationY: rand() * Math.PI * 2,
                    tint: [0.78 + rand() * 0.16, 0.80 + rand() * 0.14, 0.70 + rand() * 0.12],
                  });
                }
              }
              if (smallStones.length < 1460) {
                const stSize = 0.18 + rand() * 0.24;
                const sx = vx + (rand() - 0.5) * 1.1;
                const sz = vz + (rand() - 0.5) * 1.1;
                const stSample = sampleTerrain(sx, sz);
                if (stSample.roadDist >= stSample.halfWidth + 2.2) {
                  smallStones.push({
                    position: [sx, stSample.height - stSize * 0.42, sz],
                    scale: [stSize * 1.35, stSize * 0.58, stSize * 1.05],
                    rotation: [(rand() - 0.5) * 0.3, rand() * Math.PI * 2, (rand() - 0.5) * 0.3],
                    tint: pickRockTint(false, stSample.height),
                    variant: 2,
                  });
                }
              }
            }
          }
        }

        // Regional wildflower herb & tea-edge fern pockets along rural, tea, & mountain shoulders
        if (
          edgeMask > 0.50 &&
          i % 5 === 1 &&
          s.regionId !== 'indian-highway' &&
          understoryPlants.length < 1290 &&
          rand() < 0.40
        ) {
          const lat = s.halfWidth + 2.5 + rand() * 2.2;
          const along = (rand() - 0.5) * 3.8;
          const hx = s.point.x + s.right.x * side * lat + s.tangent.x * along;
          const hz = s.point.z + s.right.z * side * lat + s.tangent.z * along;
          if (
            !isInOrNearWater(hx, hz, 1.6) &&
            !isBlockedByBuiltEnv(hx, hz, 1.2) &&
            !isNearDirtTrail(hx, hz, 3.2)
          ) {
            const hSample = sampleTerrain(hx, hz);
            const hSlope = getTerrainSlope(hx, hz);
            if (hSample.roadDist >= hSample.halfWidth + 2.4 && !hSample.isPaddyPlot && hSlope <= 0.36) {
              if (
                (s.regionId === 'tea-gardens' || s.regionId === 'northeast-mountains') &&
                hillFerns.length < 1300 &&
                rand() < 0.52
              ) {
                const fScale = 0.72 + rand() * 0.40;
                hillFerns.push({
                  position: [hx, hSample.height - (0.06 + hSlope * 0.18), hz],
                  scale: fScale,
                  scaleY: fScale * 0.92,
                  rotationY: rand() * Math.PI * 2,
                  tint: [0.74 + rand() * 0.16, 0.80 + rand() * 0.12, 0.66 + rand() * 0.12],
                });
              } else {
                const uScale = 0.68 + rand() * 0.44;
                understoryPlants.push({
                  position: [hx, hSample.height - (0.06 + hSlope * 0.18), hz],
                  scale: uScale,
                  scaleY: uScale * 0.90,
                  rotationY: rand() * Math.PI * 2,
                  tint: [0.78 + rand() * 0.16, 0.80 + rand() * 0.14, 0.70 + rand() * 0.12],
                });
              }
            }
          }
        }

        // 2) Stratified road-cut rock outcrops embedded into steep uphill cut-banks along mountain roads
        if (
          (s.regionId === 'northeast-mountains' || s.regionId === 'tea-gardens') &&
          rockOutcrops.length < 360 &&
          i % 4 === 0 &&
          rand() < 0.62
        ) {
          const cutLat = s.halfWidth + 6.2 + rand() * 3.8;
          const ox = s.point.x + s.right.x * side * cutLat + (rand() - 0.5) * 3.2;
          const oz = s.point.z + s.right.z * side * cutLat + (rand() - 0.5) * 3.2;
          if (isInOrNearWater(ox, oz, 2.4) || isBlockedByBuiltEnv(ox, oz, 2.6) || isNearDirtTrail(ox, oz, 4.2)) {
            continue;
          }
          const oSample = sampleTerrain(ox, oz);
          if (oSample.roadDist < oSample.halfWidth + 5.6 || oSample.height - s.point.y < 1.8) continue;
          const oSlope = getTerrainSlope(ox, oz);
          if (oSlope < 0.28 || !canPlaceWithSpacing(ox, oz, 3.2)) continue;
          markOccupied(ox, oz, 2.8);
          const roadYaw = Math.atan2(s.tangent.x, s.tangent.z);
          const sx = 1.8 + rand() * 1.9;
          const sy = 1.4 + rand() * 1.7;
          const sz = 1.4 + rand() * 1.6;
          rockOutcrops.push({
            position: [ox, oSample.height - sy * (0.40 + oSlope * 0.34), oz],
            scale: [sx, sy, sz],
            rotation: [(rand() - 0.5) * 0.24, roadYaw + (rand() - 0.5) * 0.55, (rand() - 0.5) * 0.24],
            tint: pickRockTint(false, oSample.height),
            variant: 1,
          });
        }
      }
    }
  }

  // 11e. Structure-Hugging Ground Cover along Fences, Boundary Walls & Drainage Culverts
  for (let i = 0; i < fences.length && grassTufts.length < 6150; i += 3) {
    const fn = fences[i];
    const sideOff = (i % 2 === 0 ? 1 : -1) * 0.45;
    const fx = fn.position[0] + Math.cos(fn.rotationY) * sideOff;
    const fz = fn.position[2] - Math.sin(fn.rotationY) * sideOff;
    if (isInOrNearWater(fx, fz, 1.4) || isNearDirtTrail(fx, fz, 2.5)) continue;
    const fSample = sampleTerrain(fx, fz);
    const fSlope = getTerrainSlope(fx, fz);
    if (fSample.roadDist < fSample.halfWidth + 2.5 || fSlope > 0.36) continue;
    grassTufts.push({
      position: [fx, fSample.height - (0.05 + fSlope * 0.14), fz],
      scale: 0.62 + rand() * 0.38,
      scaleY: 0.62 + rand() * 0.42,
      rotationY: rand() * Math.PI * 2,
      tint: pickGrassTint(fSample.regionId, false, fSample.height > 42, 0.04),
    });
    if (i % 6 === 0 && understoryPlants.length < 1320) {
      understoryPlants.push({
        position: [fx + (rand() - 0.5) * 0.7, fSample.height - 0.06, fz + (rand() - 0.5) * 0.7],
        scale: 0.64 + rand() * 0.34,
        scaleY: 0.66 + rand() * 0.32,
        rotationY: rand() * Math.PI * 2,
        tint: [0.76 + rand() * 0.16, 0.80 + rand() * 0.14, 0.68 + rand() * 0.14],
      });
    }
  }
  for (let i = 0; i < culverts.length; i++) {
    const cv = culverts[i];
    const cosY = Math.cos(cv.rotationY);
    const sinY = Math.sin(cv.rotationY);
    for (const side of [-1, 1] as const) {
      const lat = side * (cv.halfWidth + 2.35);
      const along = (side === 1 ? 1.55 : -1.55);
      const cx = cv.position[0] + cosY * lat + sinY * along;
      const cz = cv.position[2] - sinY * lat + cosY * along;
      if (isInOrNearWater(cx, cz, 0.8) || isNearDirtTrail(cx, cz, 2.2)) continue;
      const cSample = sampleTerrain(cx, cz);
      if (cSample.roadDist < cSample.halfWidth + 1.9) continue;
      if (smallStones.length < 1520) {
        const st = 0.20 + rand() * 0.22;
        smallStones.push({
          position: [cx, cSample.height - st * 0.42, cz],
          scale: [st * 1.4, st * 0.65, st * 1.15],
          rotation: [(rand() - 0.5) * 0.25, rand() * Math.PI * 2, (rand() - 0.5) * 0.25],
          tint: pickRockTint(true, cSample.height),
          variant: 2,
        });
      }
      if (hillFerns.length < 1320) {
        const fx = cx + sinY * (side * 0.9);
        const fz = cz + cosY * (side * 0.9);
        const fSample = sampleTerrain(fx, fz);
        if (fSample.roadDist >= fSample.halfWidth + 2.0) {
          hillFerns.push({
            position: [fx, fSample.height - 0.08, fz],
            scale: 0.72 + rand() * 0.34,
            scaleY: 0.74 + rand() * 0.32,
            rotationY: rand() * Math.PI * 2,
            tint: [0.74 + rand() * 0.14, 0.80 + rand() * 0.12, 0.66 + rand() * 0.12],
          });
        }
      }
    }
  }

  // 12. Roadside Living Props (Bamboo Fences, Haystacks, Timber Stacks, Firewood Sheds, Benches, Notice Boards, Village Wells, Signposts, Stone Markers, Tea Baskets, Temple Bunting, Handcarts, Bicycle Racks, Water Drums, Household Laundry Lines & Shopfront Crates)
  for (let i = 0; i < structures.length; i++) {
    const st = structures[i];
    if (st.kind === 'assam-house' || st.kind === 'modern-rural-house') {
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
      // Clustered household water storage drums / matka pots beside plinth
      if (i % 2 === 0) {
        const dPos = localOffset(st.position, st.rotationY, st.variant % 2 === 0 ? -4.2 : 4.2, 2.3);
        const dq = roadSpline.queryXZ(dPos[0], dPos[2]);
        if (dq.distance > dq.halfWidth + 4.4 && !isInOrNearWater(dPos[0], dPos[2], 2.2) && getTerrainSlope(dPos[0], dPos[2]) < 0.28) {
          roadsideProps.push({
            kind: 'water-drums',
            position: [dPos[0], getTerrainHeight(dPos[0], dPos[2]), dPos[2]],
            rotationY: st.rotationY + 0.2,
            scale: 0.95,
          });
        }
      }
      // Quiet household clothesline tucked cleanly inside rear/side compound yard
      if (i % 4 === 0) {
        const lPos = localOffset(st.position, st.rotationY, st.variant % 2 === 0 ? -4.6 : 4.6, -2.8);
        const lq = roadSpline.queryXZ(lPos[0], lPos[2]);
        if (lq.distance > lq.halfWidth + 6.0 && !isInOrNearWater(lPos[0], lPos[2], 2.5) && getTerrainSlope(lPos[0], lPos[2]) < 0.24) {
          roadsideProps.push({
            kind: 'laundry-line',
            position: [lPos[0], getTerrainHeight(lPos[0], lPos[2]), lPos[2]],
            rotationY: st.rotationY + (i % 2 === 0 ? 0.3 : -0.3),
            scale: 0.95,
          });
        }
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
    } else if (st.kind === 'himalayan-house' || st.kind === 'mountain-cabin') {
      if (i % 3 === 0) {
        const dPos = localOffset(st.position, st.rotationY, 3.8, 1.6);
        const dq = roadSpline.queryXZ(dPos[0], dPos[2]);
        if (dq.distance > dq.halfWidth + 4.5 && !isInOrNearWater(dPos[0], dPos[2], 2.2) && getTerrainSlope(dPos[0], dPos[2]) < 0.34) {
          roadsideProps.push({
            kind: 'water-drums',
            position: [dPos[0], getTerrainHeight(dPos[0], dPos[2]), dPos[2]],
            rotationY: st.rotationY,
            scale: 0.92,
          });
        }
      }
      if (i % 4 === 2) {
        const lPos = localOffset(st.position, st.rotationY, -4.0, -2.2);
        const lq = roadSpline.queryXZ(lPos[0], lPos[2]);
        if (lq.distance > lq.halfWidth + 6.0 && !isInOrNearWater(lPos[0], lPos[2], 2.4) && getTerrainSlope(lPos[0], lPos[2]) < 0.28) {
          roadsideProps.push({
            kind: 'laundry-line',
            position: [lPos[0], getTerrainHeight(lPos[0], lPos[2]), lPos[2]],
            rotationY: st.rotationY + 0.25,
            scale: 0.9,
          });
        }
      }
    } else if (st.kind === 'village-hall') {
      const nPos = localOffset(st.position, st.rotationY, 3.8, 3.8);
      const nq = roadSpline.queryXZ(nPos[0], nPos[2]);
      if (nq.distance > nq.halfWidth + 3.8 && !isInOrNearWater(nPos[0], nPos[2], 2.0)) {
        roadsideProps.push({
          kind: 'village-notice',
          position: [nPos[0], getTerrainHeight(nPos[0], nPos[2]), nPos[2]],
          rotationY: st.rotationY,
          scale: 1.0,
        });
      }
    } else if (st.kind === 'bus-stop') {
      const bPos = localOffset(st.position, st.rotationY, 2.9, 0.2);
      const bq = roadSpline.queryXZ(bPos[0], bPos[2]);
      if (bq.distance > bq.halfWidth + 3.0 && !isInOrNearWater(bPos[0], bPos[2], 2.0) && i % 2 === 0) {
        roadsideProps.push({
          kind: 'bicycle-rack',
          position: [bPos[0], getTerrainHeight(bPos[0], bPos[2]), bPos[2]],
          rotationY: st.rotationY,
          scale: 0.92,
        });
      }
    } else if (st.kind === 'kirana-shop' || st.kind === 'fruit-vendor' || st.kind === 'tea-stall') {
      // Crates, rice sacks & shopfront counter details on the stall apron (kept off road)
      const cPos = localOffset(st.position, st.rotationY, -2.4, 1.4);
      const cq = roadSpline.queryXZ(cPos[0], cPos[2]);
      if (cq.distance > cq.halfWidth + 2.8 && !isInOrNearWater(cPos[0], cPos[2], 2.0)) {
        roadsideProps.push({
          kind: 'shop-crates',
          position: [cPos[0], getTerrainHeight(cPos[0], cPos[2]), cPos[2]],
          rotationY: st.rotationY + 0.15,
          scale: 0.96,
        });
      }
      if (st.kind === 'tea-stall' && i % 2 === 0) {
        const bPos = localOffset(st.position, st.rotationY, 2.5, 1.3);
        const bq = roadSpline.queryXZ(bPos[0], bPos[2]);
        if (bq.distance > bq.halfWidth + 2.8 && !isInOrNearWater(bPos[0], bPos[2], 2.0)) {
          roadsideProps.push({
            kind: 'outdoor-bench',
            position: [bPos[0], getTerrainHeight(bPos[0], bPos[2]), bPos[2]],
            rotationY: st.rotationY - 0.12,
            scale: 0.92,
          });
        }
      } else if ((st.kind === 'kirana-shop' || st.kind === 'fruit-vendor') && i % 2 === 1) {
        const kPos = localOffset(st.position, st.rotationY, 3.0, 0.8);
        const kq = roadSpline.queryXZ(kPos[0], kPos[2]);
        if (kq.distance > kq.halfWidth + 3.2 && !isInOrNearWater(kPos[0], kPos[2], 2.0)) {
          roadsideProps.push({
            kind: 'wooden-cart',
            position: [kPos[0], getTerrainHeight(kPos[0], kPos[2]), kPos[2]],
            rotationY: st.rotationY + Math.PI * 0.45,
            scale: 0.95,
          });
        }
      }
    } else if (st.kind === 'town-building') {
      if (i % 4 === 0) {
        const bPos = localOffset(st.position, st.rotationY, 4.4, 3.6);
        const bq = roadSpline.queryXZ(bPos[0], bPos[2]);
        if (bq.distance > bq.halfWidth + 3.2 && !isInOrNearWater(bPos[0], bPos[2], 2.0)) {
          roadsideProps.push({
            kind: i % 8 === 0 ? 'bicycle-rack' : 'wooden-cart',
            position: [bPos[0], getTerrainHeight(bPos[0], bPos[2]), bPos[2]],
            rotationY: st.rotationY + 0.25,
            scale: 0.96,
          });
        }
      } else if (i % 5 === 2) {
        const dPos = localOffset(st.position, st.rotationY, -4.6, 2.8);
        const dq = roadSpline.queryXZ(dPos[0], dPos[2]);
        if (dq.distance > dq.halfWidth + 3.2 && !isInOrNearWater(dPos[0], dPos[2], 2.0)) {
          roadsideProps.push({
            kind: 'water-drums',
            position: [dPos[0], getTerrainHeight(dPos[0], dPos[2]), dPos[2]],
            rotationY: st.rotationY,
            scale: 0.95,
          });
        }
      }
    } else if (st.kind === 'market-stall') {
      if (i % 3 === 0) {
        const cPos = localOffset(st.position, st.rotationY, 1.9, 1.0);
        const cq = roadSpline.queryXZ(cPos[0], cPos[2]);
        if (cq.distance > cq.halfWidth + 2.6 && !isInOrNearWater(cPos[0], cPos[2], 2.0)) {
          roadsideProps.push({
            kind: i % 6 === 0 ? 'wooden-cart' : 'shop-crates',
            position: [cPos[0], getTerrainHeight(cPos[0], cPos[2]), cPos[2]],
            rotationY: st.rotationY + 0.2,
            scale: 0.92,
          });
        }
      }
    } else if (st.kind === 'rest-stop') {
      const bPos = localOffset(st.position, st.rotationY, -3.2, 1.4);
      const bq = roadSpline.queryXZ(bPos[0], bPos[2]);
      if (bq.distance > bq.halfWidth + 3.2 && !isInOrNearWater(bPos[0], bPos[2], 2.0)) {
        roadsideProps.push({
          kind: 'outdoor-bench',
          position: [bPos[0], getTerrainHeight(bPos[0], bPos[2]), bPos[2]],
          rotationY: st.rotationY,
          scale: 1.0,
        });
      }
    } else if (st.kind === 'temple') {
      roadsideProps.push({
        kind: 'bunting',
        position: [st.position[0], st.position[1] + 2.8, st.position[2]],
        rotationY: st.rotationY,
        scale: 1.1,
      });
    } else if (st.kind === 'tea-factory' || st.kind === 'tea-bungalow' || (st.kind === 'utility-shed' && st.accentHex === '#14532d')) {
      const bPos = localOffset(st.position, st.rotationY, st.kind === 'utility-shed' ? 2.6 : 5.2, st.kind === 'utility-shed' ? 1.8 : 4.6);
      const bq = roadSpline.queryXZ(bPos[0], bPos[2]);
      if (bq.distance > bq.halfWidth + 4.2 && !isInOrNearWater(bPos[0], bPos[2], 2.0)) {
        roadsideProps.push({
          kind: 'tea-baskets',
          position: [bPos[0], getTerrainHeight(bPos[0], bPos[2]), bPos[2]],
          rotationY: st.rotationY + 0.3,
          scale: 1.05,
        });
      }
      if (st.kind === 'tea-factory' || st.kind === 'utility-shed') {
        const cPos = localOffset(st.position, st.rotationY, -3.4, 2.4);
        const cq = roadSpline.queryXZ(cPos[0], cPos[2]);
        if (cq.distance > cq.halfWidth + 4.2 && !isInOrNearWater(cPos[0], cPos[2], 2.0)) {
          roadsideProps.push({
            kind: 'wooden-cart',
            position: [cPos[0], getTerrainHeight(cPos[0], cPos[2]), cPos[2]],
            rotationY: st.rotationY + 0.5,
            scale: 1.02,
          });
        }
      }
    } else if (st.kind === 'bhoral' && i % 2 === 0) {
      const dPos = localOffset(st.position, st.rotationY, 2.5, 1.4);
      const dq = roadSpline.queryXZ(dPos[0], dPos[2]);
      if (dq.distance > dq.halfWidth + 4.8 && !isInOrNearWater(dPos[0], dPos[2], 2.0)) {
        roadsideProps.push({
          kind: 'water-drums',
          position: [dPos[0], getTerrainHeight(dPos[0], dPos[2]), dPos[2]],
          rotationY: st.rotationY,
          scale: 0.94,
        });
      }
    }
  }

  // Restrained Highway Dhaba service yard props (water drums & supply cart tucked well inside forecourt)
  {
    const dhDrums = localOffset(highwayDhaba.position, highwayDhaba.rotationY, -4.8, 3.6);
    roadsideProps.push({
      kind: 'water-drums',
      position: [dhDrums[0], highwayDhaba.position[1], dhDrums[2]],
      rotationY: highwayDhaba.rotationY,
      scale: 1.0,
    });
    const dhCart = localOffset(highwayDhaba.position, highwayDhaba.rotationY, 5.4, 3.8);
    roadsideProps.push({
      kind: 'wooden-cart',
      position: [dhCart[0], highwayDhaba.position[1], dhCart[2]],
      rotationY: highwayDhaba.rotationY + 0.4,
      scale: 1.0,
    });
  }

  // Rustic wooden trail signposts, carved stone route markers & scenic pull-off benches
  for (const rsProp of [
    { roadId: 'main' as RoadId, t: 0.025, side: 1 as const, off: 3.4, kind: 'stone-marker' as const },
    { roadId: 'main' as RoadId, t: 0.140, side: -1 as const, off: 3.6, kind: 'roadside-signpost' as const },
    { roadId: 'main' as RoadId, t: 0.318, side: 1 as const, off: 3.5, kind: 'roadside-signpost' as const },
    { roadId: 'main' as RoadId, t: 0.395, side: -1 as const, off: 3.5, kind: 'stone-marker' as const },
    { roadId: 'main' as RoadId, t: 0.542, side: 1 as const, off: 3.8, kind: 'outdoor-bench' as const },
    { roadId: 'rural-tea-link' as RoadId, t: 0.34, side: -1 as const, off: 3.4, kind: 'roadside-signpost' as const },
    { roadId: 'rural-tea-link' as RoadId, t: 0.68, side: 1 as const, off: 3.4, kind: 'stone-marker' as const },
    { roadId: 'rural-tea-link' as RoadId, t: 0.82, side: -1 as const, off: 3.4, kind: 'stone-marker' as const },
    { roadId: 'hill-valley-connector' as RoadId, t: 0.36, side: 1 as const, off: 3.4, kind: 'stone-marker' as const },
    { roadId: 'hill-valley-connector' as RoadId, t: 0.528, side: 1 as const, off: 3.8, kind: 'outdoor-bench' as const },
    { roadId: 'central-valley-road' as RoadId, t: 0.40, side: 1 as const, off: 3.4, kind: 'roadside-signpost' as const },
    { roadId: 'riverside-boulevard' as RoadId, t: 0.28, side: 1 as const, off: 3.6, kind: 'outdoor-bench' as const },
    { roadId: 'riverside-boulevard' as RoadId, t: 0.68, side: 1 as const, off: 3.6, kind: 'outdoor-bench' as const },
  ]) {
    const p = placeSidePlot(rsProp.t, rsProp.side, rsProp.off, false, rsProp.roadId);
    if (
      !isInOrNearWater(p.position[0], p.position[2], 2.0) &&
      !isNearJunction(p.position[0], p.position[2], 18) &&
      getTerrainSlope(p.position[0], p.position[2]) < 0.34
    ) {
      roadsideProps.push({
        kind: rsProp.kind,
        position: [p.position[0], getTerrainHeight(p.position[0], p.position[2]), p.position[2]],
        rotationY: p.rotationY,
        scale: 1.0,
      });
    }
  }
  // Extra Assam bamboo haystacks (Kheror Puj) on paddy margins
  for (const hSpec of [
    { roadId: 'main' as RoadId, t: 0.036, side: 1 as const, off: 16.5 },
    { roadId: 'main' as RoadId, t: 0.058, side: -1 as const, off: 18.0 },
    { roadId: 'central-valley-road' as RoadId, t: 0.36, side: 1 as const, off: 15.5 },
    { roadId: 'central-valley-road' as RoadId, t: 0.49, side: 1 as const, off: 15.8 },
    { roadId: 'central-valley-road' as RoadId, t: 0.64, side: -1 as const, off: 16.5 },
    { roadId: 'rural-tea-link' as RoadId, t: 0.28, side: -1 as const, off: 15.0 },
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

  // 13b. Partially Submerged River Edge Boulders, Stream Stones & Cobble Bars (strictly away from bridges & moored boats)
  const isNearBoat = (x: number, z: number, pad = 9.0): boolean => {
    for (let i = 0; i < riverBoats.length; i++) {
      const b = riverBoats[i];
      const dx = x - b.position[0];
      const dz = z - b.position[2];
      if (dx * dx + dz * dz < pad * pad) return true;
    }
    return false;
  };

  for (let x = -1040; x <= 1680; x += 48) {
    if (rand() > 0.68) continue;
    const rz = getMainRiverCenterZ(x);
    const rhw = getMainRiverHalfWidth(x);
    const side = rand() > 0.5 ? 1 : -1;
    const rx = x + (rand() - 0.5) * 20;
    const rzPos = rz + side * rhw * (0.64 + rand() * 0.32);
    const rq = roadSpline.queryXZ(rx, rzPos);
    if (rq.distance < rq.halfWidth + 16 || isNearBoat(rx, rzPos, 9.5)) continue;
    const rSample = sampleTerrain(rx, rzPos);
    const baseScale = 0.72 + rand() * 0.95;
    if (!canPlaceWithSpacing(rx, rzPos, baseScale * 1.4)) continue;
    markOccupied(rx, rzPos, baseScale * 1.2);

    const boulderY = Math.max(rSample.height - 0.12, RIVER_WATER_Y - baseScale * 0.34);
    rocks.push({
      position: [rx, boulderY, rzPos],
      scale: [
        baseScale * (1.0 + rand() * 0.45),
        baseScale * (0.58 + rand() * 0.28),
        baseScale * (0.95 + rand() * 0.4),
      ],
      rotation: [(rand() - 0.5) * 0.26, rand() * Math.PI * 2, (rand() - 0.5) * 0.26],
      tint: pickRockTint(true, rSample.height),
      variant: Math.floor(rand() * 2),
    });

    // Cluster 2-3 smooth river cobbles around the boulder edge
    const cobbleCount = 1 + Math.floor(rand() * 3);
    for (let k = 0; k < cobbleCount; k++) {
      const cx = rx + (rand() - 0.5) * 3.4;
      const cz = rzPos + (rand() - 0.5) * 3.4;
      const cq = roadSpline.queryXZ(cx, cz);
      if (cq.distance < cq.halfWidth + 14) continue;
      const cSample = sampleTerrain(cx, cz);
      const rSize = 0.22 + rand() * 0.28;
      smallStones.push({
        position: [cx, Math.max(cSample.height - rSize * 0.2, RIVER_WATER_Y - rSize * 0.35), cz],
        scale: [rSize * (1.05 + rand() * 0.4), rSize * 0.48, rSize * (0.9 + rand() * 0.4)],
        rotation: [(rand() - 0.5) * 0.25, rand() * Math.PI * 2, (rand() - 0.5) * 0.25],
        tint: pickRockTint(true, cSample.height),
        variant: 2,
      });
    }
  }

  // Partially submerged stream boulders & stepping stones along the narrow tributary stream
  for (let z = -375; z <= 270; z += 32) {
    if (rand() > 0.72) continue;
    const sx = getStreamCenterX(z);
    const shw = getStreamHalfWidth(z);
    const side = rand() > 0.5 ? 1 : -1;
    const rx = sx + side * shw * (0.35 + rand() * 0.52);
    const rzPos = z + (rand() - 0.5) * 12;
    const rq = roadSpline.queryXZ(rx, rzPos);
    if (rq.distance < rq.halfWidth + 12) continue;
    const rSample = sampleTerrain(rx, rzPos);
    const baseScale = 0.45 + rand() * 0.62;
    if (!canPlaceWithSpacing(rx, rzPos, baseScale * 1.4)) continue;
    markOccupied(rx, rzPos, baseScale * 1.15);

    rocks.push({
      position: [rx, Math.max(rSample.height - 0.08, RIVER_WATER_Y - baseScale * 0.28), rzPos],
      scale: [
        baseScale * (1.0 + rand() * 0.4),
        baseScale * (0.55 + rand() * 0.25),
        baseScale * (0.9 + rand() * 0.4),
      ],
      rotation: [(rand() - 0.5) * 0.22, rand() * Math.PI * 2, (rand() - 0.5) * 0.22],
      tint: pickRockTint(true, rSample.height),
      variant: Math.floor(rand() * 2),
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
    broadleafSpreadTrees,
    jungleCanopyTrees,
    hillTrees,
    hillPineTrees,
    spruceTrees,
    mountainFirTrees,
    rhododendronTrees,
    fallenLogs,
    hillFerns,
    roadsideShrubs,
    understoryPlants,
    reedClumps,
    grassTufts,
    rocks,
    rockOutcrops,
    smallStones,
    signs,
    milestones,
    hectometreStones,
    electricPoles,
    guardrailPosts,
    guardrailTerminals,
    roadStuds,
    drainGrates,
    medianBlocks,
    medianNoses,
    retainingWalls,
    bridgeAbutments,
    edgeMarkers,
    structures,
    parkedVehicles,
    roadsideProps,
    boundaryWalls,
    fences,
    woodGates,
    footpathSlabs,
    cropRows,
    hedgeRows,
    irrigationChannels,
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

let cachedRoadPhysicsBuffers: {
  physicsVertices: Float32Array;
  physicsIndices: Uint32Array;
} | null = null;

function buildApronGeometryData(): {
  apronVerts: number[];
  apronUvs: number[];
  apronIndices: number[];
} {
  const apronVerts: number[] = [];
  const apronUvs: number[] = [];
  const apronIndices: number[] = [];
  const mainSamples = roadSpline.roads[0].samples;
  const mainCount = mainSamples.length;

  for (const junc of roadSpline.junctions) {
    const branch = roadSpline.getRoad(junc.branchId);
    const isStart =
      junc.mainIndex ===
      findNearestMainSample(branch.samples[0].point.x, branch.samples[0].point.z).indexInRoad;
    const exitIdx = isStart
      ? Math.min(branch.samples.length - 1, 7)
      : Math.max(0, branch.samples.length - 8);
    const exitS = branch.samples[exitIdx];
    const mCenter = mainSamples[junc.mainIndex];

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

  return { apronVerts, apronUvs, apronIndices };
}

function appendApronAndSpurRoadPhysics(
  physicsVerts: number[],
  physicsIndices: number[],
  apronVerts: number[],
  apronIndices: number[],
) {
  const apronPhysBase = physicsVerts.length / 3;
  for (let i = 0; i < apronVerts.length; i++) {
    physicsVerts.push(apronVerts[i]);
  }
  for (let i = 0; i < apronIndices.length; i++) {
    physicsIndices.push(apronPhysBase + apronIndices[i]);
  }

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
}

export function getRoadPhysicsBuffers(): {
  physicsVertices: Float32Array;
  physicsIndices: Uint32Array;
} {
  if (cachedRoadPhysicsBuffers) return cachedRoadPhysicsBuffers;

  const physicsVerts: number[] = [];
  const physicsIndices: number[] = [];

  for (const road of roadSpline.roads) {
    const count = road.samples.length;
    const vertSteps = road.closed ? count + 1 : count;
    const segCount = road.closed ? count : count - 1;
    const physBase = physicsVerts.length / 3;

    for (let i = 0; i < vertSteps; i++) {
      const idx = i % count;
      const s = road.samples[idx];
      const hw = s.halfWidth;
      const lx = s.point.x - s.right.x * hw;
      const lz = s.point.z - s.right.z * hw;
      const rx = s.point.x + s.right.x * hw;
      const rz = s.point.z + s.right.z * hw;
      const y = s.point.y;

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
    }

    for (let i = 0; i < segCount; i++) {
      const s = road.samples[i];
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
          continue;
        }
      }
      const pa = physBase + i * 2;
      const pb = physBase + i * 2 + 1;
      const pc = physBase + (i + 1) * 2;
      const pd = physBase + (i + 1) * 2 + 1;
      physicsIndices.push(pa, pb, pc, pb, pd, pc);
    }
  }

  const { apronVerts, apronIndices } = buildApronGeometryData();
  appendApronAndSpurRoadPhysics(physicsVerts, physicsIndices, apronVerts, apronIndices);

  cachedRoadPhysicsBuffers = {
    physicsVertices: new Float32Array(physicsVerts),
    physicsIndices: new Uint32Array(physicsIndices),
  };
  return cachedRoadPhysicsBuffers;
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

      if (!cachedRoadPhysicsBuffers) {
        physicsVerts.push(vlx, vly, vlz);
        physicsVerts.push(vrx, vry, vrz);
      }

      visVerts.push(vlx, vly, vlz);
      visVerts.push(vrx, vry, vrz);

      const vCoord = accumDist / 12.0;
      visUvs.push(0, vCoord);
      visUvs.push(1, vCoord);
      accumDist += segLen;
    }

    for (let i = 0; i < segCount; i++) {
      const s = road.samples[i];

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
        if (!cachedRoadPhysicsBuffers) {
          const pa = physBase + i * 2;
          const pb = physBase + i * 2 + 1;
          const pc = physBase + (i + 1) * 2;
          const pd = physBase + (i + 1) * 2 + 1;
          physicsIndices.push(pa, pb, pc, pb, pd, pc);
        }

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
        bridgeIndices.push(
          bBase + 0, bBase + 1, bBase + 4, bBase + 1, bBase + 5, bBase + 4,
          bBase + 2, bBase + 6, bBase + 3, bBase + 3, bBase + 6, bBase + 7,
          bBase + 0, bBase + 4, bBase + 2, bBase + 2, bBase + 4, bBase + 6,
          bBase + 1, bBase + 3, bBase + 5, bBase + 3, bBase + 7, bBase + 5,
        );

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
              cBase + 1, cBase + 2, cBase + 5, cBase + 2, cBase + 6, cBase + 5,
              cBase + 0, cBase + 1, cBase + 4, cBase + 1, cBase + 5, cBase + 4,
              cBase + 2, cBase + 3, cBase + 6, cBase + 3, cBase + 7, cBase + 6,
            );
          } else {
            curbIndices.push(
              cBase + 1, cBase + 5, cBase + 2, cBase + 2, cBase + 5, cBase + 6,
              cBase + 0, cBase + 4, cBase + 1, cBase + 1, cBase + 4, cBase + 5,
              cBase + 2, cBase + 6, cBase + 3, cBase + 3, cBase + 6, cBase + 7,
            );
          }
        }
      }
    }
  }

  const { apronVerts, apronUvs, apronIndices } = buildApronGeometryData();
  if (!cachedRoadPhysicsBuffers) {
    appendApronAndSpurRoadPhysics(physicsVerts, physicsIndices, apronVerts, apronIndices);
    cachedRoadPhysicsBuffers = {
      physicsVertices: new Float32Array(physicsVerts),
      physicsIndices: new Uint32Array(physicsIndices),
    };
  }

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
    physicsVertices: cachedRoadPhysicsBuffers.physicsVertices,
    physicsIndices: cachedRoadPhysicsBuffers.physicsIndices,
  };
}

let cachedVergePhysicsBuffers: {
  vertices: Float32Array;
  indices: Uint32Array;
} | null = null;

function computeRoadVergeRaw(includeUvs: boolean): {
  vertices: Float32Array;
  indices: Uint32Array;
  uvs: Float32Array | null;
} {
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

        if (includeUvs) {
          const vCoord = accum / 10.0;
          uvs.push(0, vCoord);
          uvs.push(1, vCoord);
          accum += segLen;
        }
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

          if (side === 1 && Math.abs(s.t - LANDMARK_T.PETROL_PUMP) < 0.011) continue;
          if (side === -1 && Math.abs(s.t - LANDMARK_T.HIGHWAY_DHABA) < 0.011) continue;
          if (
            Math.abs(s.t - LANDMARK_T.TOWN_INTERSECTION_1) < 0.003 ||
            Math.abs(s.t - LANDMARK_T.TOWN_INTERSECTION_2) < 0.003
          ) {
            continue;
          }
        } else {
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
        if (side === 1) {
          indices.push(a, b, c, b, d, c);
        } else {
          indices.push(a, c, b, b, c, d);
        }
      }
    }
  }

  return {
    vertices: new Float32Array(vertices),
    indices: new Uint32Array(indices),
    uvs: includeUvs ? new Float32Array(uvs) : null,
  };
}

export function getRoadVergePhysicsBuffers(): {
  vertices: Float32Array;
  indices: Uint32Array;
} {
  if (cachedVergePhysicsBuffers) return cachedVergePhysicsBuffers;
  const raw = computeRoadVergeRaw(false);
  cachedVergePhysicsBuffers = {
    vertices: raw.vertices,
    indices: raw.indices,
  };
  return cachedVergePhysicsBuffers;
}

export function buildRoadVergeGeometry(): THREE.BufferGeometry {
  const raw = computeRoadVergeRaw(true);
  if (!cachedVergePhysicsBuffers) {
    cachedVergePhysicsBuffers = {
      vertices: raw.vertices,
      indices: raw.indices,
    };
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(raw.vertices, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(raw.uvs!, 2));
  geo.setIndex(new THREE.BufferAttribute(raw.indices, 1));
  geo.computeVertexNormals();
  return geo;
}
