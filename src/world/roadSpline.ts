import * as THREE from 'three';
import {
  RIVER_WATER_Y,
  getMainRiverCenterZ,
  getMainRiverHalfWidth,
  getStreamCenterX,
  getStreamHalfWidth,
  queryRiver,
} from './riverMath';

export type WorldRegionId =
  | 'assam-countryside'
  | 'tea-gardens'
  | 'riverside'
  | 'northeast-mountains'
  | 'indian-highway'
  | 'indian-town';

export type RoadId =
  | 'main'
  | 'rural-tea-link'
  | 'hill-valley-connector'
  | 'central-valley-road'
  | 'riverside-boulevard';

export type RoadKind =
  | 'highway-2lane'
  | 'highway-4lane'
  | 'town'
  | 'rural';

export interface RegionInfo {
  id: WorldRegionId;
  name: string;
}

export interface RoadSample {
  roadId: RoadId;
  roadKind: RoadKind;
  indexInRoad: number;
  t: number;
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  curvature: number;
  halfWidth: number;
  regionId: WorldRegionId;
  regionName: string;
  isBridge: boolean;
}

export interface RoadBranch {
  id: RoadId;
  name: string;
  closed: boolean;
  kind: RoadKind;
  totalLength: number;
  samples: RoadSample[];
}

export interface RoadJunction {
  x: number;
  z: number;
  y: number;
  mainIndex: number;
  mainT: number;
  side: -1 | 1;
  radius: number;
  branchId: RoadId;
}

export interface RoadQueryResult {
  distance: number;
  signedLateral: number; // +right, -left
  roadY: number;
  halfWidth: number;
  sampleIndex: number;
  t: number;
  roadId: RoadId;
  roadKind: RoadKind;
  isBridge: boolean;
  regionId: WorldRegionId;
  regionName: string;
  tangent: THREE.Vector3;
  point: THREE.Vector3;
}

export interface MapRoadPolyline {
  id: RoadId;
  kind: RoadKind;
  closed: boolean;
  halfWidth: number;
  points: [number, number][];
}

export interface MapPoiMarker {
  label: string;
  x: number;
  z: number;
  kind: 'town' | 'tea' | 'highway' | 'hills' | 'bridge' | 'countryside';
}

export interface WorldMapData {
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  roads: MapRoadPolyline[];
  riverPoints: { x: number; z: number; halfWidth: number }[];
  streamPoints: { x: number; z: number; halfWidth: number }[];
  pois: MapPoiMarker[];
}

export const ROAD_WIDTH = 10.8; // Base 2-lane highway width
export const ROAD_HALF_WIDTH = ROAD_WIDTH * 0.5; // 5.4m
export const HIGHWAY_4LANE_HALF_WIDTH = 9.8; // 19.6m 4-lane divided NH
export const TOWN_HALF_WIDTH = 6.4; // 12.8m town main street
export const RURAL_HALF_WIDTH = 4.0; // 8.0m narrow rural Assam road
export const ROAD_SHOULDER_WIDTH = 2.0;
export const ROAD_SAMPLES_COUNT = 1800;

// Landmark spline t positions on main loop (0..1)
export const LANDMARK_T = {
  TOLL_PLAZA: 0.695,
  PETROL_PUMP: 0.568,
  HIGHWAY_DHABA: 0.742,
  TOWN_INTERSECTION_1: 0.845,
  TOWN_INTERSECTION_2: 0.878,
  VIEWPOINT_1: 0.345,
  VIEWPOINT_2: 0.415,
} as const;

export const SPEED_BREAKER_T_LIST = [0.680, 0.818, 0.875, 0.925] as const;

// Expanded ~7.2 km Grand Loop traversing Assam Countryside, Tea Gardens, Hills, 4-Lane NH-37, Town & Bridges
const MAIN_CONTROL_POINTS: [number, number, number][] = [
  [0, 10.2, 0],         // 0.00 Assam Countryside Start Overlook
  [0, 10.0, -210],      // Paddy Plains straight (Central Valley link)
  [-90, 10.4, -390],    // Village & Pond curve (Rural Tea Link start)
  [-340, 12.6, -540],   // Rolling Assam Tea Gardens
  [-640, 18.2, -740],   // Upper Tea Estate Hills (Rural Tea Link end)
  [-580, 27.5, -990],   // Foothill Transition
  [-310, 38.0, -1140],  // Ghat Climb 1 (Hill Valley Connector start)
  [30, 50.0, -1200],    // High Ridge Sweep + Viewpoint 1
  [410, 54.0, -1080],   // Summit Overlook + Viewpoint 2
  [740, 42.0, -860],    // Northeast Hill Descent
  [980, 26.0, -560],    // Foothill Gorge (Hill Valley Connector end)
  [1130, 13.5, -260],   // National Highway NH-37 Entry (Central Valley link)
  [1160, 11.4, 20],     // NH-37 Fast Straight (Petrol Pump)
  [1135, 13.6, 290],    // NH-37 Bridge Approach
  [1120, 14.8, 461],    // NH-37 Major 4-Lane River Bridge
  [1050, 11.5, 680],    // NH-37 Plaza Stretch (Toll Plaza)
  [800, 10.8, 880],     // NH-37 Dhaba Straight
  [440, 10.4, 940],     // NH Exit -> Town Approach (Riverside Blvd end)
  [100, 10.0, 920],     // Jorhat Town East
  [-240, 10.0, 840],    // Jorhat Town Bazaar & Temple
  [-450, 10.4, 650],    // Town West Market & Bus Stop
  [-430, 13.6, 405],    // West River Bridge Approach
  [-420, 14.8, 297],    // West Assam River Bridge
  [-340, 11.2, 160],    // Kopili Riverside (Riverside Blvd start)
  [-130, 10.3, 95],     // Countryside Village Outskirts
  [-18, 10.2, 55],      // Smooth lead-in back to Start
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function getRegionInfoAtT(t: number): RegionInfo {
  const nt = ((t % 1) + 1) % 1;
  if (nt < 0.095) {
    return { id: 'assam-countryside', name: 'Assam Countryside' };
  }
  if (nt < 0.225) {
    return { id: 'tea-gardens', name: 'Upper Assam Tea Estate' };
  }
  if (nt < 0.545) {
    return { id: 'northeast-mountains', name: 'Northeast Hill Road' };
  }
  if (nt < 0.785) {
    return { id: 'indian-highway', name: 'NH-37 Expressway' };
  }
  if (nt < 0.925) {
    return { id: 'indian-town', name: 'Jorhat Town Bazaar' };
  }
  if (nt < 0.968) {
    return { id: 'riverside', name: 'Kopili Riverside' };
  }
  return { id: 'assam-countryside', name: 'Assam Countryside' };
}

export function getRoadHalfWidthAtT(t: number): number {
  const nt = ((t % 1) + 1) % 1;
  // 4-lane divided National Highway (0.545 -> 0.785)
  const nhIn = smoothstep(0.525, 0.565, nt);
  const nhOut = 1.0 - smoothstep(0.77, 0.80, nt);
  const nhWeight = Math.min(nhIn, nhOut);

  // Widened Toll Plaza apron around LANDMARK_T.TOLL_PLAZA
  const tollDist = Math.abs(nt - LANDMARK_T.TOLL_PLAZA);
  const tollFlare = (1.0 - smoothstep(0.008, 0.024, tollDist)) * 2.2;

  // Town main street (0.79 -> 0.925)
  const townIn = smoothstep(0.785, 0.815, nt);
  const townOut = 1.0 - smoothstep(0.91, 0.94, nt);
  const townWeight = Math.min(townIn, townOut);

  let hw = ROAD_HALF_WIDTH;
  hw = THREE.MathUtils.lerp(hw, HIGHWAY_4LANE_HALF_WIDTH, nhWeight) + tollFlare;
  hw = THREE.MathUtils.lerp(hw, TOWN_HALF_WIDTH, townWeight * (1 - nhWeight));
  return hw;
}

const GRID_CELL_SIZE = 44;
const GRID_MIN_X = -1450;
const GRID_MIN_Z = -1900;
const GRID_COLS = 84;
const GRID_ROWS = 84;

function gridCellKey(gx: number, gz: number): number {
  return (gx + 2048) * 4096 + (gz + 2048);
}

interface SpatialEntry {
  roadIdx: number;
  sampleIdx: number;
  x: number;
  z: number;
}

export function createRoadQueryResult(): RoadQueryResult {
  return {
    distance: 0,
    signedLateral: 0,
    roadY: 0,
    halfWidth: ROAD_HALF_WIDTH,
    sampleIndex: 0,
    t: 0,
    roadId: 'main',
    roadKind: 'highway-2lane',
    isBridge: false,
    regionId: 'assam-countryside',
    regionName: 'Assam Countryside',
    tangent: new THREE.Vector3(0, 0, -1),
    point: new THREE.Vector3(),
  };
}

function buildBranchSamples(
  roadId: RoadId,
  roadKind: RoadKind,
  curve: THREE.CatmullRomCurve3,
  sampleCount: number,
  closed: boolean,
  getHalfWidth: (t: number) => number,
  getRegion: (t: number, point: THREE.Vector3) => RegionInfo,
): { samples: RoadSample[]; totalLength: number } {
  const totalLength = curve.getLength();
  const up = new THREE.Vector3(0, 1, 0);
  const samples: RoadSample[] = [];

  for (let i = 0; i < sampleCount; i++) {
    const t = closed ? i / sampleCount : i / (sampleCount - 1);
    const point = curve.getPointAt(t);
    const rq = queryRiver(point.x, point.z);
    const isBridge = rq.distToCenter < rq.halfWidth + 5.5;
    const isNarrowStream = rq.halfWidth < 15;
    const rampSpan = isNarrowStream ? 28 : 42;
    if (rq.distToCenter < rq.halfWidth + rampSpan) {
      const bridgeLift =
        1 - smoothstep(rq.halfWidth + 4, rq.halfWidth + rampSpan, rq.distToCenter);
      const minBridgeY = isNarrowStream ? RIVER_WATER_Y + 3.45 : RIVER_WATER_Y + 4.35;
      point.y = Math.max(point.y, THREE.MathUtils.lerp(point.y, minBridgeY, bridgeLift));
    }

    const region = getRegion(t, point);
    const regionName = isBridge ? 'Assam River Bridge' : region.name;

    samples.push({
      roadId,
      roadKind,
      indexInRoad: i,
      t,
      point,
      tangent: new THREE.Vector3(0, 0, -1),
      right: new THREE.Vector3(1, 0, 0),
      curvature: 0,
      halfWidth: getHalfWidth(t),
      regionId: region.id,
      regionName,
      isBridge,
    });
  }

  // Recompute smooth tangents & right vectors after bridge elevation enforcement
  for (let i = 0; i < sampleCount; i++) {
    const prevIdx = closed ? (i - 1 + sampleCount) % sampleCount : Math.max(0, i - 1);
    const nextIdx = closed ? (i + 1) % sampleCount : Math.min(sampleCount - 1, i + 1);
    const tan = new THREE.Vector3()
      .subVectors(samples[nextIdx].point, samples[prevIdx].point)
      .normalize();
    const horizTan = new THREE.Vector3(tan.x, 0, tan.z).normalize();
    const right = new THREE.Vector3().crossVectors(horizTan, up).normalize();
    samples[i].tangent.copy(tan);
    samples[i].right.copy(right);
  }

  for (let i = 0; i < sampleCount; i++) {
    const prevIdx = closed ? (i - 2 + sampleCount) % sampleCount : Math.max(0, i - 2);
    const nextIdx = closed ? (i + 2) % sampleCount : Math.min(sampleCount - 1, i + 2);
    const prev = samples[prevIdx];
    const next = samples[nextIdx];
    samples[i].curvature =
      prev.tangent.x * next.tangent.z - prev.tangent.z * next.tangent.x;
  }

  return { samples, totalLength };
}

const COARSE_CELL_SIZE = 80;
const COARSE_MIN_X = -1400;
const COARSE_MIN_Z = -1850;
const COARSE_COLS = 44; // covers [-1400..2120]
const COARSE_ROWS = 44; // covers [-1850..1670]

class IndianRoadNetwork {
  public readonly curve: THREE.CatmullRomCurve3;
  public readonly samples: RoadSample[];
  public readonly totalLength: number;
  public readonly roads: RoadBranch[] = [];
  public readonly junctions: RoadJunction[] = [];

  private readonly roadById = new Map<RoadId, RoadBranch>();
  private readonly flatSpatialGrid: (SpatialEntry[] | null)[] = new Array(
    GRID_COLS * GRID_ROWS,
  ).fill(null);
  private readonly overflowSpatialGrid = new Map<number, SpatialEntry[]>();
  private readonly coarseEntries: SpatialEntry[] = [];
  private readonly coarseNearestRoad = new Int16Array(COARSE_COLS * COARSE_ROWS);
  private readonly coarseNearestSample = new Int16Array(COARSE_COLS * COARSE_ROWS);
  private cachedMapData: WorldMapData | null = null;

  constructor() {
    const mainVectors = MAIN_CONTROL_POINTS.map(
      ([x, y, z]) => new THREE.Vector3(x, y, z),
    );
    this.curve = new THREE.CatmullRomCurve3(mainVectors, true, 'catmullrom', 0.45);

    const mainBuilt = buildBranchSamples(
      'main',
      'highway-2lane',
      this.curve,
      ROAD_SAMPLES_COUNT,
      true,
      getRoadHalfWidthAtT,
      (t) => getRegionInfoAtT(t),
    );

    // Tag roadKind per sample on main loop
    for (const s of mainBuilt.samples) {
      if (s.regionId === 'indian-highway') s.roadKind = 'highway-4lane';
      else if (s.regionId === 'indian-town') s.roadKind = 'town';
      else s.roadKind = 'highway-2lane';
    }

    this.samples = mainBuilt.samples;
    this.totalLength = mainBuilt.totalLength;

    const mainBranch: RoadBranch = {
      id: 'main',
      name: 'Grand Assam Loop',
      closed: true,
      kind: 'highway-2lane',
      totalLength: mainBuilt.totalLength,
      samples: mainBuilt.samples,
    };
    this.roads.push(mainBranch);
    this.roadById.set('main', mainBranch);

    // Helper to snap secondary road start/end cleanly onto the main loop
    const findClosestMainIdx = (x: number, z: number): number => {
      let bestIdx = 0;
      let bestDistSq = Infinity;
      for (let i = 0; i < this.samples.length; i++) {
        const p = this.samples[i].point;
        const dSq = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
      return bestIdx;
    };

    const addConnectedBranch = (config: {
      id: RoadId;
      name: string;
      kind: RoadKind;
      halfWidth: number;
      sampleCount: number;
      startAnchorXZ: [number, number];
      endAnchorXZ: [number, number];
      midPoints: [number, number, number][];
      getRegion: (t: number, p: THREE.Vector3) => RegionInfo;
    }) => {
      const startIdx = findClosestMainIdx(
        config.startAnchorXZ[0],
        config.startAnchorXZ[1],
      );
      const endIdx = findClosestMainIdx(config.endAnchorXZ[0], config.endAnchorXZ[1]);
      const sStart = this.samples[startIdx];
      const sEnd = this.samples[endIdx];

      const firstMid = new THREE.Vector3(...config.midPoints[0]);
      const lastMid = new THREE.Vector3(
        ...config.midPoints[config.midPoints.length - 1],
      );

      // Record both junctions so guardrails open cleanly on the correct side
      const dirStart = new THREE.Vector3().subVectors(firstMid, sStart.point);
      const sideStart: -1 | 1 =
        dirStart.x * sStart.right.x + dirStart.z * sStart.right.z >= 0 ? 1 : -1;
      this.junctions.push({
        x: sStart.point.x,
        z: sStart.point.z,
        y: sStart.point.y,
        mainIndex: startIdx,
        mainT: sStart.t,
        side: sideStart,
        radius: 19,
        branchId: config.id,
      });

      const dirEnd = new THREE.Vector3().subVectors(lastMid, sEnd.point);
      const sideEnd: -1 | 1 =
        dirEnd.x * sEnd.right.x + dirEnd.z * sEnd.right.z >= 0 ? 1 : -1;
      this.junctions.push({
        x: sEnd.point.x,
        z: sEnd.point.z,
        y: sEnd.point.y,
        mainIndex: endIdx,
        mainT: sEnd.t,
        side: sideEnd,
        radius: 19,
        branchId: config.id,
      });

      // Build smooth dual-stage lead-ins so branch tangents exit main cleanly without spline overshoot
      const outStart = new THREE.Vector3(
        dirStart.x,
        0,
        dirStart.z,
      ).normalize();
      const leadInStart1 = sStart.point.clone().addScaledVector(outStart, 11);
      leadInStart1.y = sStart.point.y;
      const leadInStart2 = sStart.point.clone().addScaledVector(outStart, 26);
      leadInStart2.y = THREE.MathUtils.lerp(sStart.point.y, firstMid.y, 0.08);

      const outEnd = new THREE.Vector3(dirEnd.x, 0, dirEnd.z).normalize();
      const leadInEnd1 = sEnd.point.clone().addScaledVector(outEnd, 11);
      leadInEnd1.y = sEnd.point.y;
      const leadInEnd2 = sEnd.point.clone().addScaledVector(outEnd, 26);
      leadInEnd2.y = THREE.MathUtils.lerp(sEnd.point.y, lastMid.y, 0.08);

      const pts = [
        sStart.point.clone(),
        leadInStart1,
        leadInStart2,
        ...config.midPoints.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
        leadInEnd2,
        leadInEnd1,
        sEnd.point.clone(),
      ];
      const branchCurve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');

      const built = buildBranchSamples(
        config.id,
        config.kind,
        branchCurve,
        config.sampleCount,
        false,
        (t) => {
          // Taper smoothly up to match junction width right at both ends
          const endBlend = Math.max(
            1 - smoothstep(0, 0.06, t),
            smoothstep(0.94, 1.0, t),
          );
          return THREE.MathUtils.lerp(config.halfWidth, ROAD_HALF_WIDTH, endBlend * 0.5);
        },
        config.getRegion,
      );

      const branch: RoadBranch = {
        id: config.id,
        name: config.name,
        closed: false,
        kind: config.kind,
        totalLength: built.totalLength,
        samples: built.samples,
      };
      this.roads.push(branch);
      this.roadById.set(config.id, branch);
    };

    // 1. Rural Assam Village & Tea Estate Road (West valley + Tributary stream bridge)
    addConnectedBranch({
      id: 'rural-tea-link',
      name: 'Tea Valley Rural Road',
      kind: 'rural',
      halfWidth: RURAL_HALF_WIDTH,
      sampleCount: 240,
      startAnchorXZ: [-90, -390],
      endAnchorXZ: [-640, -740],
      midPoints: [
        [-195, 11.0, -305],
        [-278, 12.6, -245], // Small culvert bridge across Tea-Valley stream
        [-450, 11.4, -270], // Rural Assam Village & Pond
        [-610, 13.8, -450], // Inner Tea Estate Bungalow & Terraces
        [-665, 16.5, -610], // Tea Garden winding climb
      ],
      getRegion: (t) =>
        t < 0.52
          ? { id: 'assam-countryside', name: 'Tea Valley Village' }
          : { id: 'tea-gardens', name: 'Upper Assam Tea Estate' },
    });

    // 2. Winding Foothill & Forest Connector (Northern Mountain Pass)
    addConnectedBranch({
      id: 'hill-valley-connector',
      name: 'Foothill Valley Pass',
      kind: 'highway-2lane',
      halfWidth: 4.7,
      sampleCount: 250,
      startAnchorXZ: [-310, -1140],
      endAnchorXZ: [980, -560],
      midPoints: [
        [-145, 31.0, -940],
        [115, 25.0, -810],
        [415, 21.5, -700],
        [710, 21.0, -610],
      ],
      getRegion: () => ({ id: 'northeast-mountains', name: 'Foothill Valley Pass' }),
    });

    // 3. Central Assam Valley Highway (Countryside <-> NH-37 Express Shortcut)
    addConnectedBranch({
      id: 'central-valley-road',
      name: 'Assam Valley Link',
      kind: 'highway-2lane',
      halfWidth: 4.9,
      sampleCount: 220,
      startAnchorXZ: [0, -210],
      endAnchorXZ: [1130, -260],
      midPoints: [
        [270, 10.4, -205],
        [565, 10.6, -175],
        [865, 11.4, -205],
      ],
      getRegion: (t) =>
        t > 0.85
          ? { id: 'indian-highway', name: 'NH-37 Link Road' }
          : { id: 'assam-countryside', name: 'Assam Countryside' },
    });

    // 4. Scenic Riverside Boulevard + Central Assam River Bridge
    addConnectedBranch({
      id: 'riverside-boulevard',
      name: 'Kopili Riverside Road',
      kind: 'highway-2lane',
      halfWidth: 4.5,
      sampleCount: 270,
      startAnchorXZ: [-340, 160],
      endAnchorXZ: [440, 940],
      midPoints: [
        [-140, 10.2, 235],
        [160, 10.2, 285],
        [410, 12.2, 345],
        [458, 14.8, 505], // Central River Bridge crossing main river
        [475, 11.4, 710],
      ],
      getRegion: (t) =>
        t > 0.88
          ? { id: 'indian-town', name: 'Jorhat Town East' }
          : { id: 'riverside', name: 'Kopili Riverside' },
    });

    // Build fast flat 2D spatial grid & coarse fallback list over ALL roads
    for (let rIdx = 0; rIdx < this.roads.length; rIdx++) {
      const road = this.roads[rIdx];
      const samples = road.samples;
      for (let sIdx = 0; sIdx < samples.length; sIdx++) {
        const p = samples[sIdx].point;
        const entry: SpatialEntry = { roadIdx: rIdx, sampleIdx: sIdx, x: p.x, z: p.z };
        const fgx = Math.floor((p.x - GRID_MIN_X) / GRID_CELL_SIZE);
        const fgz = Math.floor((p.z - GRID_MIN_Z) / GRID_CELL_SIZE);
        if (fgx >= 0 && fgx < GRID_COLS && fgz >= 0 && fgz < GRID_ROWS) {
          const flatIdx = fgz * GRID_COLS + fgx;
          let list = this.flatSpatialGrid[flatIdx];
          if (!list) {
            list = [];
            this.flatSpatialGrid[flatIdx] = list;
          }
          list.push(entry);
        } else {
          const gx = Math.floor(p.x / GRID_CELL_SIZE);
          const gz = Math.floor(p.z / GRID_CELL_SIZE);
          const key = gridCellKey(gx, gz);
          let list = this.overflowSpatialGrid.get(key);
          if (!list) {
            list = [];
            this.overflowSpatialGrid.set(key, list);
          }
          list.push(entry);
        }

        if (sIdx % 10 === 0) {
          this.coarseEntries.push(entry);
        }
      }
    }

    // Precompute nearest road & sample index at every 80m coarse cell center for O(1) off-road lookup
    for (let gz = 0; gz < COARSE_ROWS; gz++) {
      const cz = COARSE_MIN_Z + (gz + 0.5) * COARSE_CELL_SIZE;
      for (let gx = 0; gx < COARSE_COLS; gx++) {
        const cx = COARSE_MIN_X + (gx + 0.5) * COARSE_CELL_SIZE;
        let cBestDistSq = Infinity;
        let cBestRoad = 0;
        let cBestSample = 0;
        for (let i = 0; i < this.coarseEntries.length; i++) {
          const entry = this.coarseEntries[i];
          const dx = cx - entry.x;
          const dz = cz - entry.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < cBestDistSq) {
            cBestDistSq = dSq;
            cBestRoad = entry.roadIdx;
            cBestSample = entry.sampleIdx;
          }
        }
        const cellIdx = gz * COARSE_COLS + gx;
        this.coarseNearestRoad[cellIdx] = cBestRoad;
        this.coarseNearestSample[cellIdx] = cBestSample;
      }
    }
  }

  public getRoad(roadId: RoadId): RoadBranch {
    return this.roadById.get(roadId) ?? this.roads[0];
  }

  public getSampleAtT(t: number, roadId: RoadId = 'main'): RoadSample {
    const road = this.getRoad(roadId);
    const count = road.samples.length;
    if (road.closed) {
      const nt = ((t % 1) + 1) % 1;
      const idx = Math.floor(nt * count) % count;
      return road.samples[idx];
    }
    const ct = Math.max(0, Math.min(1, t));
    const idx = Math.min(count - 1, Math.round(ct * (count - 1)));
    return road.samples[idx];
  }

  public queryXZInto(x: number, z: number, out: RoadQueryResult): RoadQueryResult {
    const fgx = Math.floor((x - GRID_MIN_X) / GRID_CELL_SIZE);
    const fgz = Math.floor((z - GRID_MIN_Z) / GRID_CELL_SIZE);

    let bestRoadIdx = 0;
    let bestSampleIdx = 0;
    let bestDistSq = Infinity;

    let mainBestIdx = -1;
    let mainBestDistSq = Infinity;

    if (fgx >= 1 && fgx < GRID_COLS - 1 && fgz >= 1 && fgz < GRID_ROWS - 1) {
      for (let oz = -1; oz <= 1; oz++) {
        const rowBase = (fgz + oz) * GRID_COLS + fgx;
        for (let ox = -1; ox <= 1; ox++) {
          const bucket = this.flatSpatialGrid[rowBase + ox];
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            const entry = bucket[i];
            const dx = x - entry.x;
            const dz = z - entry.z;
            const dSq = dx * dx + dz * dz;
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              bestRoadIdx = entry.roadIdx;
              bestSampleIdx = entry.sampleIdx;
            }
            if (entry.roadIdx === 0 && dSq < mainBestDistSq) {
              mainBestDistSq = dSq;
              mainBestIdx = entry.sampleIdx;
            }
          }
        }
      }
    } else {
      const gx = Math.floor(x / GRID_CELL_SIZE);
      const gz = Math.floor(z / GRID_CELL_SIZE);
      for (let ox = -1; ox <= 1; ox++) {
        const cx = gx + ox;
        for (let oz = -1; oz <= 1; oz++) {
          const fcx = Math.floor((cx * GRID_CELL_SIZE + 1 - GRID_MIN_X) / GRID_CELL_SIZE);
          const fcz = Math.floor(((gz + oz) * GRID_CELL_SIZE + 1 - GRID_MIN_Z) / GRID_CELL_SIZE);
          const bucket =
            fcx >= 0 && fcx < GRID_COLS && fcz >= 0 && fcz < GRID_ROWS
              ? this.flatSpatialGrid[fcz * GRID_COLS + fcx]
              : this.overflowSpatialGrid.get(gridCellKey(cx, gz + oz));
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            const entry = bucket[i];
            const dx = x - entry.x;
            const dz = z - entry.z;
            const dSq = dx * dx + dz * dz;
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              bestRoadIdx = entry.roadIdx;
              bestSampleIdx = entry.sampleIdx;
            }
            if (entry.roadIdx === 0 && dSq < mainBestDistSq) {
              mainBestDistSq = dSq;
              mainBestIdx = entry.sampleIdx;
            }
          }
        }
      }
    }

    // At T-junctions, preserve main road width & elevation cleanly across the entire main corridor
    if (bestRoadIdx !== 0 && mainBestIdx >= 0) {
      const mSample = this.roads[0].samples[mainBestIdx];
      const mAbsLat = Math.abs(
        (x - mSample.point.x) * mSample.right.x +
          (z - mSample.point.z) * mSample.right.z,
      );
      if (mAbsLat <= mSample.halfWidth + 2.4 && mainBestDistSq < (mSample.halfWidth + 4.5) ** 2) {
        bestRoadIdx = 0;
        bestSampleIdx = mainBestIdx;
        bestDistSq = mainBestDistSq;
      }
    }

    // If not found within immediate 3x3 cells (deep off-road), use O(1) 2x2 coarse grid cells + refine (deduped)
    if (bestDistSq > 44 * 44) {
      const fx = (x - COARSE_MIN_X) / COARSE_CELL_SIZE - 0.5;
      const fz = (z - COARSE_MIN_Z) / COARSE_CELL_SIZE - 0.5;
      if (fx >= -0.5 && fx <= COARSE_COLS - 0.5 && fz >= -0.5 && fz <= COARSE_ROWS - 0.5) {
        const gx0 = Math.max(0, Math.min(COARSE_COLS - 1, Math.floor(fx)));
        const gz0 = Math.max(0, Math.min(COARSE_ROWS - 1, Math.floor(fz)));
        const gx1 = Math.min(COARSE_COLS - 1, gx0 + 1);
        const gz1 = Math.min(COARSE_ROWS - 1, gz0 + 1);

        const cIdx0 = gz0 * COARSE_COLS + gx0;
        const cIdx1 = gz0 * COARSE_COLS + gx1;
        const cIdx2 = gz1 * COARSE_COLS + gx0;
        const cIdx3 = gz1 * COARSE_COLS + gx1;

        let seenR0 = -1;
        let seenS0 = -1;
        let seenR1 = -1;
        let seenS1 = -1;
        let seenR2 = -1;
        let seenS2 = -1;

        for (let k = 0; k < 4; k++) {
          const cellIdx = k === 0 ? cIdx0 : k === 1 ? cIdx1 : k === 2 ? cIdx2 : cIdx3;
          const rIdx = this.coarseNearestRoad[cellIdx];
          const centerSample = this.coarseNearestSample[cellIdx];
          if (
            (rIdx === seenR0 && centerSample === seenS0) ||
            (rIdx === seenR1 && centerSample === seenS1) ||
            (rIdx === seenR2 && centerSample === seenS2)
          ) {
            continue;
          }
          if (k === 0) {
            seenR0 = rIdx;
            seenS0 = centerSample;
          } else if (k === 1) {
            seenR1 = rIdx;
            seenS1 = centerSample;
          } else if (k === 2) {
            seenR2 = rIdx;
            seenS2 = centerSample;
          }

          const road = this.roads[rIdx];
          const samples = road.samples;
          const count = samples.length;
          for (let offset = -14; offset <= 14; offset++) {
            const idx = road.closed
              ? (centerSample + offset + count) % count
              : Math.max(0, Math.min(count - 1, centerSample + offset));
            const p = samples[idx].point;
            const dx = x - p.x;
            const dz = z - p.z;
            const dSq = dx * dx + dz * dz;
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              bestRoadIdx = rIdx;
              bestSampleIdx = idx;
            }
          }
        }
      } else {
        for (let i = 0; i < this.coarseEntries.length; i++) {
          const entry = this.coarseEntries[i];
          const dx = x - entry.x;
          const dz = z - entry.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestRoadIdx = entry.roadIdx;
            bestSampleIdx = entry.sampleIdx;
          }
        }

        const road = this.roads[bestRoadIdx];
        const count = road.samples.length;
        const centerIdx = bestSampleIdx;
        for (let offset = -12; offset <= 12; offset++) {
          const idx = road.closed
            ? (centerIdx + offset + count) % count
            : Math.max(0, Math.min(count - 1, centerIdx + offset));
          const p = road.samples[idx].point;
          const dx = x - p.x;
          const dz = z - p.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestSampleIdx = idx;
          }
        }
      }
    }

    const road = this.roads[bestRoadIdx];
    const count = road.samples.length;
    const sample = road.samples[bestSampleIdx];
    const nextIdx = road.closed
      ? (bestSampleIdx + 1) % count
      : Math.min(count - 1, bestSampleIdx + 1);
    const prevIdx = road.closed
      ? (bestSampleIdx - 1 + count) % count
      : Math.max(0, bestSampleIdx - 1);
    const nextSample = road.samples[nextIdx];
    const prevSample = road.samples[prevIdx];

    const dx = x - sample.point.x;
    const dz = z - sample.point.z;
    const along = dx * sample.tangent.x + dz * sample.tangent.z;
    const segLen = road.totalLength / count;
    const frac = Math.max(-1, Math.min(1, along / Math.max(0.5, segLen)));

    let roadY = sample.point.y;
    if (frac > 0) {
      roadY = THREE.MathUtils.lerp(sample.point.y, nextSample.point.y, frac);
    } else {
      roadY = THREE.MathUtils.lerp(sample.point.y, prevSample.point.y, -frac);
    }

    const signedLateral = dx * sample.right.x + dz * sample.right.z;

    out.distance = Math.sqrt(bestDistSq);
    out.signedLateral = signedLateral;
    out.roadY = roadY;
    out.halfWidth = sample.halfWidth;
    out.sampleIndex = bestSampleIdx;
    out.t = sample.t;
    out.roadId = road.id;
    out.roadKind = sample.roadKind;
    out.isBridge = sample.isBridge;
    out.regionId = sample.regionId;
    out.regionName = sample.regionName;
    out.tangent = sample.tangent;
    out.point = sample.point;
    return out;
  }

  public queryXZ(x: number, z: number): RoadQueryResult {
    return this.queryXZInto(x, z, createRoadQueryResult());
  }

  public getSpawnTransform(
    sampleIndex = 0,
    roadId: RoadId = 'main',
  ): {
    position: [number, number, number];
    quaternion: [number, number, number, number];
  } {
    const road = this.getRoad(roadId);
    const count = road.samples.length;
    const safeIdx = road.closed
      ? ((sampleIndex % count) + count) % count
      : Math.max(0, Math.min(count - 1, sampleIndex));
    const sample = road.samples[safeIdx];

    // India drives on the LEFT side of the road (-right offset)
    const laneOffset =
      sample.halfWidth > 8.0
        ? -3.4
        : sample.halfWidth < 4.5
          ? -1.9
          : -2.6;
    const x = sample.point.x + sample.right.x * laneOffset;
    const y = sample.point.y + 0.65;
    const z = sample.point.z + sample.right.z * laneOffset;

    const forward = sample.tangent.clone().normalize();
    const m = new THREE.Matrix4();
    const up = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(forward, up).normalize();
    const orthoUp = new THREE.Vector3().crossVectors(right, forward).normalize();
    m.makeBasis(right, orthoUp, forward.clone().negate());
    const q = new THREE.Quaternion().setFromRotationMatrix(m);

    return {
      position: [x, y, z],
      quaternion: [q.x, q.y, q.z, q.w],
    };
  }

  public getMapData(): WorldMapData {
    if (this.cachedMapData) return this.cachedMapData;

    const roads: MapRoadPolyline[] = this.roads.map((road) => {
      const step = road.id === 'main' ? 6 : 4;
      const points: [number, number][] = [];
      for (let i = 0; i < road.samples.length; i += step) {
        const p = road.samples[i].point;
        points.push([p.x, p.z]);
      }
      if (!road.closed && road.samples.length > 0) {
        const last = road.samples[road.samples.length - 1].point;
        points.push([last.x, last.z]);
      }
      return {
        id: road.id,
        kind: road.kind,
        closed: road.closed,
        halfWidth: road.samples[Math.floor(road.samples.length / 2)].halfWidth,
        points,
      };
    });

    const riverPoints: { x: number; z: number; halfWidth: number }[] = [];
    for (let x = -1300; x <= 1900; x += 45) {
      riverPoints.push({
        x,
        z: getMainRiverCenterZ(x),
        halfWidth: getMainRiverHalfWidth(x),
      });
    }

    const streamPoints: { x: number; z: number; halfWidth: number }[] = [];
    for (let z = -410; z <= 350; z += 28) {
      streamPoints.push({
        x: getStreamCenterX(z),
        z,
        halfWidth: getStreamHalfWidth(z),
      });
    }

    const pois: MapPoiMarker[] = [
      { label: 'Countryside', x: 0, z: -80, kind: 'countryside' },
      { label: 'Tea Estate', x: -580, z: -610, kind: 'tea' },
      { label: 'Hill Summit', x: 220, z: -1150, kind: 'hills' },
      { label: 'NH-37 Toll', x: 1050, z: 680, kind: 'highway' },
      { label: 'NH Bridge', x: 1120, z: 461, kind: 'bridge' },
      { label: 'Kopili Bridge', x: -420, z: 297, kind: 'bridge' },
      { label: 'Scenic Bridge', x: 458, z: 505, kind: 'bridge' },
      { label: 'Jorhat Town', x: -120, z: 870, kind: 'town' },
    ];

    this.cachedMapData = {
      bounds: { minX: -1300, maxX: 1900, minZ: -1750, maxZ: 1450 },
      roads,
      riverPoints,
      streamPoints,
      pois,
    };
    return this.cachedMapData;
  }
}

export const roadSpline = new IndianRoadNetwork();
