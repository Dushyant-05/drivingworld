import * as THREE from 'three';
import {
  LANDMARK_T,
  SPEED_BREAKER_T_LIST,
  createRoadQueryResult,
  type RoadBranch,
  type RoadId,
  type RoadJunction,
  type RoadKind,
  roadSpline,
} from './roadSpline';

export type TrafficVehicleKind =
  | 'bus'
  | 'truck'
  | 'pickup'
  | 'van'
  | 'auto'
  | 'motorcycle'
  | 'scooter'
  | 'hatchback'
  | 'sedan'
  | 'suv';

export interface TrafficUnitSpec {
  id: number;
  kind: TrafficVehicleKind;
  roadId: RoadId;
  initialT: number;
  dir: 1 | -1; // +1 follows spline (LEFT side < 0), -1 oncoming (RIGHT side > 0)
  lanePreference: 'slow' | 'fast';
  baseSpeedMs: number;
  primaryColor: string;
  secondaryColor: string;
  halfExtents: [number, number, number];
}

export interface TrafficPlayerInput {
  position: [number, number, number];
  velocity?: [number, number, number];
  quaternion?: [number, number, number, number];
  speedKmh?: number;
}

export type OvertakeStage =
  | 'none'
  | 'pulling_out'
  | 'passing'
  | 'returning'
  | 'aborting';

export interface OvertakeState {
  stage: OvertakeStage;
  targetUnitId: number;
  timer: number;
  targetSpeedBoost: number;
  startLateral: number;
  opposingLateral: number;
}

export type TrafficImpactMode = 'none' | 'shunt' | 'dynamic' | 'recovering';

export interface TrafficImpactState {
  active: boolean;
  mode: TrafficImpactMode;
  timer: number;
  severity: number;
  impactVel: THREE.Vector3;
  angularVel: THREE.Vector3;
  recoveryRoadId: RoadId;
  recoveryT: number;
  recoveryDir: 1 | -1;
  recoveryProgress: number;
  recoveryStartPos: THREE.Vector3;
  recoveryStartQuat: THREE.Quaternion;
}

interface JunctionTransition {
  active: boolean;
  progress: number; // 0..1
  arcLength: number;
  p0: THREE.Vector3;
  t0: THREE.Vector3;
  p1: THREE.Vector3;
  t1: THREE.Vector3;
  targetRoadId: RoadId;
  targetT: number;
  targetDir: 1 | -1;
  targetLateral: number;
  turnSteerSign: number;
}

export interface TrafficUnitState {
  spec: TrafficUnitSpec;
  roadId: RoadId;
  dir: 1 | -1;
  t: number;
  currentSpeedMs: number;
  targetSpeedMs: number;
  smoothedLateral: number;
  effectiveLanePref: 'slow' | 'fast';
  avoidLateralOffset: number;
  wheelSpin: number;
  steerAngle: number;
  visualPitch: number;
  visualRoll: number;
  roadPitch: number;
  roadRoll: number;
  isBraking: boolean;
  brakeIntensity: number;
  yieldTimer: number;
  stuckTimer: number;
  junctionCooldown: number;
  overtakeCooldown: number;
  overtakeState: OvertakeState;
  impactState: TrafficImpactState;
  decisionSeq: number;
  junctionTransition: JunctionTransition;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  forwardXZ: THREE.Vector2;
}

interface MainJunctionNode {
  junction: RoadJunction;
  branchAtStart: boolean; // true if branch t=0 connects here, false if t=1 connects here
}

interface BranchEndpoints {
  startJunction: RoadJunction;
  endJunction: RoadJunction;
}

export const TRAFFIC_VEHICLE_MASS: Record<TrafficVehicleKind, number> = {
  scooter: 110,
  motorcycle: 155,
  auto: 380,
  hatchback: 960,
  sedan: 1280,
  suv: 1980,
  pickup: 1850,
  van: 1680,
  truck: 7600,
  bus: 9800,
};

export const TRAFFIC_UNIT_COUNT = 44;

const VEHICLE_EXTENTS: Record<TrafficVehicleKind, [number, number, number]> = {
  bus: [1.18, 1.42, 4.6],
  truck: [1.15, 1.35, 3.85],
  pickup: [0.95, 0.88, 2.52],
  van: [0.92, 1.02, 2.38],
  suv: [0.94, 0.84, 2.22],
  sedan: [0.88, 0.68, 2.15],
  hatchback: [0.82, 0.68, 1.78],
  auto: [0.68, 0.82, 1.28],
  motorcycle: [0.35, 0.65, 0.96],
  scooter: [0.34, 0.62, 0.88],
};

const _curvInfoScratch = { value: 0, isBridge: false };
const _junctionRoadScratch = createRoadQueryResult();
const LOOKAHEAD_METERS = [8, 22, 42, 60] as const;

// Balanced 44-vehicle Indian open-world roster rich in cars, SUVs, buses & trucks
// plus authentic local autos and two-wheelers across the Grand Loop and branch roads
const TRAFFIC_ROSTER: Omit<TrafficUnitSpec, 'id' | 'halfExtents'>[] = [
  // Main Loop Forward (LEFT lane, same direction as player spawn)
  { kind: 'hatchback', roadId: 'main', initialT: 0.018, dir: 1, lanePreference: 'fast', baseSpeedMs: 16.0, primaryColor: '#e2e8f0', secondaryColor: '#1e293b' },
  { kind: 'auto', roadId: 'main', initialT: 0.045, dir: 1, lanePreference: 'slow', baseSpeedMs: 11.2, primaryColor: '#15803d', secondaryColor: '#facc15' },
  { kind: 'suv', roadId: 'main', initialT: 0.078, dir: 1, lanePreference: 'fast', baseSpeedMs: 17.5, primaryColor: '#1e293b', secondaryColor: '#475569' },
  { kind: 'truck', roadId: 'main', initialT: 0.128, dir: 1, lanePreference: 'slow', baseSpeedMs: 13.8, primaryColor: '#ea580c', secondaryColor: '#15803d' },
  { kind: 'sedan', roadId: 'main', initialT: 0.175, dir: 1, lanePreference: 'fast', baseSpeedMs: 17.0, primaryColor: '#cbd5e1', secondaryColor: '#1e293b' },
  { kind: 'hatchback', roadId: 'main', initialT: 0.228, dir: 1, lanePreference: 'fast', baseSpeedMs: 15.8, primaryColor: '#b91c1c', secondaryColor: '#1e293b' },
  { kind: 'bus', roadId: 'main', initialT: 0.285, dir: 1, lanePreference: 'slow', baseSpeedMs: 13.6, primaryColor: '#dc2626', secondaryColor: '#fef3c7' },
  { kind: 'suv', roadId: 'main', initialT: 0.355, dir: 1, lanePreference: 'fast', baseSpeedMs: 15.2, primaryColor: '#f8fafc', secondaryColor: '#334155' },
  { kind: 'pickup', roadId: 'main', initialT: 0.318, dir: 1, lanePreference: 'slow', baseSpeedMs: 14.4, primaryColor: '#f1f5f9', secondaryColor: '#1e293b' },
  { kind: 'motorcycle', roadId: 'main', initialT: 0.425, dir: 1, lanePreference: 'slow', baseSpeedMs: 12.6, primaryColor: '#1e293b', secondaryColor: '#b91c1c' },
  { kind: 'truck', roadId: 'main', initialT: 0.485, dir: 1, lanePreference: 'slow', baseSpeedMs: 12.4, primaryColor: '#d97706', secondaryColor: '#1d4ed8' },
  { kind: 'sedan', roadId: 'main', initialT: 0.548, dir: 1, lanePreference: 'fast', baseSpeedMs: 21.0, primaryColor: '#1d4ed8', secondaryColor: '#0f172a' },
  { kind: 'suv', roadId: 'main', initialT: 0.585, dir: 1, lanePreference: 'fast', baseSpeedMs: 22.4, primaryColor: '#f8fafc', secondaryColor: '#1f2937' },
  { kind: 'truck', roadId: 'main', initialT: 0.625, dir: 1, lanePreference: 'slow', baseSpeedMs: 15.0, primaryColor: '#ea580c', secondaryColor: '#0284c7' },
  { kind: 'bus', roadId: 'main', initialT: 0.668, dir: 1, lanePreference: 'slow', baseSpeedMs: 16.0, primaryColor: '#0369a1', secondaryColor: '#f8fafc' },
  { kind: 'pickup', roadId: 'main', initialT: 0.695, dir: 1, lanePreference: 'slow', baseSpeedMs: 16.2, primaryColor: '#334155', secondaryColor: '#0f172a' },
  { kind: 'sedan', roadId: 'main', initialT: 0.720, dir: 1, lanePreference: 'fast', baseSpeedMs: 20.5, primaryColor: '#64748b', secondaryColor: '#0f172a' },
  { kind: 'suv', roadId: 'main', initialT: 0.768, dir: 1, lanePreference: 'fast', baseSpeedMs: 19.5, primaryColor: '#334155', secondaryColor: '#e2e8f0' },
  { kind: 'auto', roadId: 'main', initialT: 0.822, dir: 1, lanePreference: 'slow', baseSpeedMs: 9.6, primaryColor: '#eab308', secondaryColor: '#111827' },
  { kind: 'hatchback', roadId: 'main', initialT: 0.868, dir: 1, lanePreference: 'fast', baseSpeedMs: 12.8, primaryColor: '#0284c7', secondaryColor: '#1e293b' },
  { kind: 'scooter', roadId: 'main', initialT: 0.908, dir: 1, lanePreference: 'slow', baseSpeedMs: 9.5, primaryColor: '#2563eb', secondaryColor: '#f8fafc' },
  { kind: 'sedan', roadId: 'main', initialT: 0.958, dir: 1, lanePreference: 'fast', baseSpeedMs: 15.4, primaryColor: '#f8fafc', secondaryColor: '#334155' },

  // Main Loop Oncoming (RIGHT lane in spline tangent frame -> LEFT in -tangent)
  { kind: 'bus', roadId: 'main', initialT: 0.052, dir: -1, lanePreference: 'slow', baseSpeedMs: 14.5, primaryColor: '#1d4ed8', secondaryColor: '#f8fafc' },
  { kind: 'sedan', roadId: 'main', initialT: 0.105, dir: -1, lanePreference: 'fast', baseSpeedMs: 17.4, primaryColor: '#e2e8f0', secondaryColor: '#1e293b' },
  { kind: 'pickup', roadId: 'main', initialT: 0.165, dir: -1, lanePreference: 'fast', baseSpeedMs: 16.4, primaryColor: '#7f1d1d', secondaryColor: '#1e293b' },
  { kind: 'motorcycle', roadId: 'main', initialT: 0.215, dir: -1, lanePreference: 'slow', baseSpeedMs: 13.0, primaryColor: '#0f172a', secondaryColor: '#dc2626' },
  { kind: 'truck', roadId: 'main', initialT: 0.288, dir: -1, lanePreference: 'slow', baseSpeedMs: 13.4, primaryColor: '#ca8a04', secondaryColor: '#b91c1c' },
  { kind: 'van', roadId: 'main', initialT: 0.340, dir: -1, lanePreference: 'slow', baseSpeedMs: 13.8, primaryColor: '#e2e8f0', secondaryColor: '#b91c1c' },
  { kind: 'suv', roadId: 'main', initialT: 0.382, dir: -1, lanePreference: 'fast', baseSpeedMs: 15.6, primaryColor: '#334155', secondaryColor: '#e2e8f0' },
  { kind: 'hatchback', roadId: 'main', initialT: 0.465, dir: -1, lanePreference: 'fast', baseSpeedMs: 14.6, primaryColor: '#b91c1c', secondaryColor: '#1e293b' },
  { kind: 'sedan', roadId: 'main', initialT: 0.535, dir: -1, lanePreference: 'fast', baseSpeedMs: 19.2, primaryColor: '#f1f5f9', secondaryColor: '#1f2937' },
  { kind: 'truck', roadId: 'main', initialT: 0.595, dir: -1, lanePreference: 'slow', baseSpeedMs: 15.5, primaryColor: '#ea580c', secondaryColor: '#15803d' },
  { kind: 'bus', roadId: 'main', initialT: 0.652, dir: -1, lanePreference: 'slow', baseSpeedMs: 16.6, primaryColor: '#dc2626', secondaryColor: '#f8fafc' },
  { kind: 'suv', roadId: 'main', initialT: 0.742, dir: -1, lanePreference: 'fast', baseSpeedMs: 21.2, primaryColor: '#cbd5e1', secondaryColor: '#0f172a' },
  { kind: 'hatchback', roadId: 'main', initialT: 0.798, dir: -1, lanePreference: 'fast', baseSpeedMs: 14.8, primaryColor: '#d97706', secondaryColor: '#111827' },
  { kind: 'auto', roadId: 'main', initialT: 0.855, dir: -1, lanePreference: 'slow', baseSpeedMs: 9.8, primaryColor: '#15803d', secondaryColor: '#facc15' },
  { kind: 'sedan', roadId: 'main', initialT: 0.912, dir: -1, lanePreference: 'fast', baseSpeedMs: 14.5, primaryColor: '#475569', secondaryColor: '#0f172a' },
  { kind: 'scooter', roadId: 'main', initialT: 0.972, dir: -1, lanePreference: 'slow', baseSpeedMs: 10.2, primaryColor: '#dc2626', secondaryColor: '#f8fafc' },

  // Secondary Interconnected Roads (Rural Tea Link, Hill Valley Pass, Central Valley Road, Riverside Blvd)
  { kind: 'auto', roadId: 'rural-tea-link', initialT: 0.26, dir: 1, lanePreference: 'slow', baseSpeedMs: 9.8, primaryColor: '#15803d', secondaryColor: '#facc15' },
  { kind: 'pickup', roadId: 'rural-tea-link', initialT: 0.68, dir: -1, lanePreference: 'fast', baseSpeedMs: 12.2, primaryColor: '#14532d', secondaryColor: '#1e293b' },
  { kind: 'truck', roadId: 'hill-valley-connector', initialT: 0.34, dir: 1, lanePreference: 'slow', baseSpeedMs: 13.0, primaryColor: '#ea580c', secondaryColor: '#facc15' },
  { kind: 'van', roadId: 'hill-valley-connector', initialT: 0.50, dir: 1, lanePreference: 'slow', baseSpeedMs: 13.6, primaryColor: '#f8fafc', secondaryColor: '#0369a1' },
  { kind: 'pickup', roadId: 'hill-valley-connector', initialT: 0.66, dir: -1, lanePreference: 'fast', baseSpeedMs: 14.8, primaryColor: '#cbd5e1', secondaryColor: '#1e293b' },
  { kind: 'sedan', roadId: 'central-valley-road', initialT: 0.28, dir: 1, lanePreference: 'fast', baseSpeedMs: 17.0, primaryColor: '#cbd5e1', secondaryColor: '#1e293b' },
  { kind: 'bus', roadId: 'central-valley-road', initialT: 0.72, dir: -1, lanePreference: 'slow', baseSpeedMs: 14.4, primaryColor: '#dc2626', secondaryColor: '#fef3c7' },
  { kind: 'truck', roadId: 'central-valley-road', initialT: 0.51, dir: 1, lanePreference: 'slow', baseSpeedMs: 13.8, primaryColor: '#b45309', secondaryColor: '#15803d' },
  { kind: 'suv', roadId: 'riverside-boulevard', initialT: 0.32, dir: -1, lanePreference: 'fast', baseSpeedMs: 15.6, primaryColor: '#f8fafc', secondaryColor: '#0f172a' },
  { kind: 'van', roadId: 'riverside-boulevard', initialT: 0.54, dir: 1, lanePreference: 'slow', baseSpeedMs: 13.8, primaryColor: '#0f766e', secondaryColor: '#f8fafc' },
  { kind: 'hatchback', roadId: 'riverside-boulevard', initialT: 0.76, dir: 1, lanePreference: 'fast', baseSpeedMs: 14.6, primaryColor: '#0f766e', secondaryColor: '#1e293b' },
];

// Reusable math objects (zero GC in per-frame simulation)
const _p0 = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _roadRight = new THREE.Vector3();
const _travelRight = new THREE.Vector3();
const _orthoUp = new THREE.Vector3();
const _negFwd = new THREE.Vector3();
const _mat = new THREE.Matrix4();
const _targetQuat = new THREE.Quaternion();
const _tmpQuat = new THREE.Quaternion();
const _playerFwd = new THREE.Vector3();
const _tmpTan = new THREE.Vector3();
const _hermitePos = new THREE.Vector3();
const _hermiteTan = new THREE.Vector3();
const _laneHeading = new THREE.Vector3();
const _frontScratch = createRoadQueryResult();
const _rearScratch = createRoadQueryResult();
const _leftScratch = createRoadQueryResult();
const _rightScratch = createRoadQueryResult();
const _wheelPosFront = new THREE.Vector3();
const _wheelPosRear = new THREE.Vector3();
const _wheelPosLeft = new THREE.Vector3();
const _wheelPosRight = new THREE.Vector3();
const _recTargetPos = new THREE.Vector3();
const _recTargetFwd = new THREE.Vector3();
const _recTargetRight = new THREE.Vector3();
const _recTargetQuat = new THREE.Quaternion();

function wrapT(t: number): number {
  return ((t % 1) + 1) % 1;
}

function signedWrappedDiff(targetT: number, fromT: number): number {
  let d = wrapT(targetT) - wrapT(fromT);
  if (d > 0.5) d -= 1;
  if (d < -0.5) d += 1;
  return d;
}

function deterministicHash(seed: number): number {
  let x = (seed * 374761393 + 668265263) | 0;
  x = ((x ^ (x >>> 13)) * 1274126177) | 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function isHeavyVehicle(kind: TrafficVehicleKind): boolean {
  return kind === 'bus' || kind === 'truck';
}

function canVehicleEnterBranch(kind: TrafficVehicleKind, branchId: RoadId): boolean {
  if (branchId === 'rural-tea-link') {
    // Tea Valley Rural Road is narrow (8m total width) -> keep full-size coaches off it
    return kind !== 'bus';
  }
  return true;
}

const ROAD_BUCKET_INDEX: Record<RoadId, number> = {
  main: 0,
  'rural-tea-link': 1,
  'hill-valley-connector': 2,
  'central-valley-road': 3,
  'riverside-boulevard': 4,
};

function makeSpatialKey(roadId: RoadId, cx: number, cz: number): number {
  return (ROAD_BUCKET_INDEX[roadId] * 4096 + (cx + 1024)) * 4096 + (cz + 1024);
}

export class IndianTrafficManager {
  public readonly units: TrafficUnitState[];
  private readonly mainJunctions: MainJunctionNode[] = [];
  private readonly branchEndpoints = new Map<RoadId, BranchEndpoints>();
  private readonly spatialBuckets = new Map<number, number[]>();
  private readonly bucketPool: number[][] = [];
  private densityTimer = 0;

  constructor() {
    this.buildRoadGraph();

    this.units = TRAFFIC_ROSTER.map((entry, idx) => {
      const spec: TrafficUnitSpec = {
        ...entry,
        id: idx,
        halfExtents: VEHICLE_EXTENTS[entry.kind],
      };

      const initialLat = this.computeTargetLateral(
        entry.roadId,
        entry.initialT,
        entry.dir,
        entry.lanePreference,
        spec.halfExtents[0],
        0,
      );

      const unit: TrafficUnitState = {
        spec,
        roadId: entry.roadId,
        dir: entry.dir,
        t: entry.initialT,
        currentSpeedMs: entry.baseSpeedMs * 0.72,
        targetSpeedMs: entry.baseSpeedMs,
        smoothedLateral: initialLat,
        effectiveLanePref: entry.lanePreference,
        avoidLateralOffset: 0,
        wheelSpin: 0,
        steerAngle: 0,
        visualPitch: 0,
        visualRoll: 0,
        roadPitch: 0,
        roadRoll: 0,
        isBraking: false,
        brakeIntensity: 0,
        yieldTimer: 0,
        stuckTimer: 0,
        junctionCooldown: 0,
        overtakeCooldown: 0,
        overtakeState: {
          stage: 'none',
          targetUnitId: -1,
          timer: 0,
          targetSpeedBoost: 0,
          startLateral: initialLat,
          opposingLateral: 0,
        },
        impactState: {
          active: false,
          mode: 'none',
          timer: 0,
          severity: 0,
          impactVel: new THREE.Vector3(),
          angularVel: new THREE.Vector3(),
          recoveryRoadId: entry.roadId,
          recoveryT: entry.initialT,
          recoveryDir: entry.dir,
          recoveryProgress: 0,
          recoveryStartPos: new THREE.Vector3(),
          recoveryStartQuat: new THREE.Quaternion(),
        },
        decisionSeq: idx * 13 + 7,
        junctionTransition: {
          active: false,
          progress: 0,
          arcLength: 20,
          p0: new THREE.Vector3(),
          t0: new THREE.Vector3(),
          p1: new THREE.Vector3(),
          t1: new THREE.Vector3(),
          targetRoadId: 'main',
          targetT: 0,
          targetDir: 1,
          targetLateral: 0,
          turnSteerSign: 0,
        },
        position: new THREE.Vector3(),
        quaternion: new THREE.Quaternion(),
        forwardXZ: new THREE.Vector2(0, -1),
      };

      this.computeSplineTransform(unit, 0, 1.0);
      return unit;
    });
  }

  private buildRoadGraph() {
    for (const road of roadSpline.roads) {
      if (road.closed) continue;
      const firstPt = road.samples[0].point;
      const lastPt = road.samples[road.samples.length - 1].point;

      let startJunction: RoadJunction | null = null;
      let endJunction: RoadJunction | null = null;
      let bestStartD = Infinity;
      let bestEndD = Infinity;

      for (const junc of roadSpline.junctions) {
        if (junc.branchId !== road.id) continue;
        const ds = (junc.x - firstPt.x) ** 2 + (junc.z - firstPt.z) ** 2;
        if (ds < bestStartD) {
          bestStartD = ds;
          startJunction = junc;
        }
        const de = (junc.x - lastPt.x) ** 2 + (junc.z - lastPt.z) ** 2;
        if (de < bestEndD) {
          bestEndD = de;
          endJunction = junc;
        }
      }

      if (startJunction && endJunction) {
        this.branchEndpoints.set(road.id, { startJunction, endJunction });
        this.mainJunctions.push({
          junction: startJunction,
          branchAtStart: true,
        });
        this.mainJunctions.push({
          junction: endJunction,
          branchAtStart: false,
        });
      }
    }

    this.mainJunctions.sort((a, b) => a.junction.mainT - b.junction.mainT);
  }

  private isTollZone(roadId: RoadId, t: number): boolean {
    return roadId === 'main' && Math.abs(signedWrappedDiff(t, LANDMARK_T.TOLL_PLAZA)) < 0.024;
  }

  private computeTargetLateral(
    roadId: RoadId,
    t: number,
    dir: 1 | -1,
    lanePreference: 'slow' | 'fast',
    halfWidthX: number,
    avoidOffset = 0,
  ): number {
    const s = roadSpline.getSampleAtT(t, roadId);
    // LHT: dir = 1 moves along +tangent => left side is -right (< 0)
    //      dir = -1 moves along -tangent => left side is +right (> 0)
    const sign = dir === 1 ? -1 : 1;

    let mag: number;
    if (this.isTollZone(roadId, t)) {
      // NH-37 Toll Plaza islands sit at [-9.6, -4.8, 0, +4.8, +9.6] (width 1.12m).
      // Clear lanes are centered strictly at ±2.4m (fast ETC) and ±7.2m (slow heavy/cash).
      mag = lanePreference === 'fast' ? 2.4 : 7.2;
    } else if (s.roadKind === 'highway-4lane' || s.halfWidth > 8.0) {
      // Concrete median sits at [-0.42..+0.42] on highway-4lane; stay well clear inside lane markings
      mag = lanePreference === 'fast' ? 3.05 : 6.35;
    } else if (s.roadKind === 'town' || s.halfWidth > 5.8) {
      mag = lanePreference === 'slow' ? 3.15 : 2.65;
    } else if (s.roadKind === 'rural' || s.halfWidth < 4.4) {
      mag = Math.min(1.85, Math.max(1.25, s.halfWidth - halfWidthX - 0.55));
    } else {
      mag = Math.min(2.55, Math.max(1.5, s.halfWidth - halfWidthX - 0.55));
    }

    // Apply avoidance offset toward outer shoulder (or away from danger), strictly clamped inside curbs/guardrails
    let signedLat = sign * mag + avoidOffset;
    const minInner =
      s.roadKind === 'highway-4lane'
        ? 1.15 + halfWidthX // clear of center concrete median
        : 0.45 + halfWidthX * 0.5;
    const maxOuterMargin = s.isBridge ? 0.62 : 0.42;
    const maxOuter = Math.max(minInner + 0.25, s.halfWidth - halfWidthX - maxOuterMargin);

    if (this.isTollZone(roadId, t)) {
      // Keep strict toll booth alignment inside the selected toll lane
      const center = sign * (lanePreference === 'fast' ? 2.4 : 7.2);
      signedLat = THREE.MathUtils.clamp(signedLat, center - 0.45, center + 0.45);
    } else if (sign < 0) {
      signedLat = THREE.MathUtils.clamp(signedLat, -maxOuter, -minInner);
    } else {
      signedLat = THREE.MathUtils.clamp(signedLat, minInner, maxOuter);
    }

    return signedLat;
  }

  private sampleRoadPose(
    roadId: RoadId,
    t: number,
    dir: 1 | -1,
    lateral: number,
    outPos: THREE.Vector3,
    outFwd: THREE.Vector3,
    outRoadRight: THREE.Vector3,
    outCurvature?: { value: number; isBridge: boolean },
  ) {
    const road = roadSpline.getRoad(roadId);
    const samples = road.samples;
    const total = samples.length;

    let i0: number;
    let i1: number;
    let frac: number;
    if (road.closed) {
      const fIdx = wrapT(t) * total;
      i0 = Math.floor(fIdx) % total;
      i1 = (i0 + 1) % total;
      frac = fIdx - Math.floor(fIdx);
    } else {
      const fIdx = Math.max(0, Math.min(total - 1, t * (total - 1)));
      i0 = Math.min(total - 2, Math.floor(fIdx));
      i1 = i0 + 1;
      frac = fIdx - i0;
    }

    const s0 = samples[i0];
    const s1 = samples[i1];

    outPos.lerpVectors(s0.point, s1.point, frac);
    outFwd.lerpVectors(s0.tangent, s1.tangent, frac).normalize();
    outRoadRight.lerpVectors(s0.right, s1.right, frac).normalize();

    outPos.x += outRoadRight.x * lateral;
    outPos.z += outRoadRight.z * lateral;

    // Snap Y height directly onto local road/bridge/apron surface
    const rq = roadSpline.queryXZInto(outPos.x, outPos.z, _junctionRoadScratch);
    if (rq.distance < rq.halfWidth + 3.0) {
      outPos.y = rq.roadY;
    }

    if (dir === -1) {
      outFwd.negate();
    }

    if (outCurvature) {
      const segLen = road.totalLength / total;
      const rawCurv = THREE.MathUtils.lerp(s0.curvature, s1.curvature, frac);
      // Convert 4-sample delta-theta to physical 1/m curvature radius inverse
      outCurvature.value = rawCurv / Math.max(8, 4 * segLen);
      outCurvature.isBridge = s0.isBridge || s1.isBridge;
    }
  }

  private computeSplineTransform(
    unit: TrafficUnitState,
    lateralVel: number,
    slerpAlpha: number,
  ) {
    _curvInfoScratch.value = 0;
    _curvInfoScratch.isBridge = false;
    this.sampleRoadPose(
      unit.roadId,
      unit.t,
      unit.dir,
      unit.smoothedLateral,
      _p0,
      _fwd,
      _roadRight,
      _curvInfoScratch,
    );

    // Realistic wheel and road-surface alignment:
    // Sample road elevation at individual front/rear wheel axle positions and left/right tire tracks
    const halfL = Math.max(0.65, unit.spec.halfExtents[2] * 0.72);
    const halfW = Math.max(0.35, unit.spec.halfExtents[0] * 0.82);

    _wheelPosFront.copy(_p0).addScaledVector(_fwd, halfL);
    _wheelPosRear.copy(_p0).addScaledVector(_fwd, -halfL);

    const rqFront = roadSpline.queryXZInto(_wheelPosFront.x, _wheelPosFront.z, _frontScratch);
    const rqRear = roadSpline.queryXZInto(_wheelPosRear.x, _wheelPosRear.z, _rearScratch);

    let yFront = rqFront.distance < rqFront.halfWidth + 3.5 ? rqFront.roadY : _p0.y;
    let yRear = rqRear.distance < rqRear.halfWidth + 3.5 ? rqRear.roadY : _p0.y;

    // Check speed breakers micro-elevations on front and rear tires
    if (unit.roadId === 'main') {
      const totalLen = roadSpline.getRoad('main').totalLength;
      for (let sbIdx = 0; sbIdx < SPEED_BREAKER_T_LIST.length; sbIdx++) {
        const sbT = SPEED_BREAKER_T_LIST[sbIdx];
        const dtFront = Math.abs(signedWrappedDiff(sbT, unit.t + (halfL / totalLen) * unit.dir)) * totalLen;
        if (dtFront < 0.65) {
          yFront += 0.055 * Math.cos((dtFront / 0.65) * (Math.PI * 0.5));
        }
        const dtRear = Math.abs(signedWrappedDiff(sbT, unit.t - (halfL / totalLen) * unit.dir)) * totalLen;
        if (dtRear < 0.65) {
          yRear += 0.055 * Math.cos((dtRear / 0.65) * (Math.PI * 0.5));
        }
      }
    }

    // Set chassis origin elevation at average tire road height
    _p0.y = (yFront + yRear) * 0.5;
    unit.position.copy(_p0);

    // Compute longitudinal slope pitch
    const roadPitchRad = Math.atan2(yFront - yRear, Math.max(0.8, halfL * 2.0));
    unit.roadPitch = THREE.MathUtils.clamp(roadPitchRad, -0.32, 0.32);

    // Sample lateral crossfall for roll
    const travelSign = unit.dir;
    _wheelPosLeft.copy(_p0).addScaledVector(_roadRight, -halfW * travelSign);
    _wheelPosRight.copy(_p0).addScaledVector(_roadRight, halfW * travelSign);
    const rqLeft = roadSpline.queryXZInto(_wheelPosLeft.x, _wheelPosLeft.z, _leftScratch);
    const rqRight = roadSpline.queryXZInto(_wheelPosRight.x, _wheelPosRight.z, _rightScratch);
    const yLeft = rqLeft.distance < rqLeft.halfWidth + 3.5 ? rqLeft.roadY : _p0.y;
    const yRight = rqRight.distance < rqRight.halfWidth + 3.5 ? rqRight.roadY : _p0.y;
    const roadRollRad = Math.atan2(yRight - yLeft, Math.max(0.6, halfW * 2.0));
    unit.roadRoll = THREE.MathUtils.clamp(roadRollRad, -0.16, 0.16);

    // Blend subtle lane-change yaw angle into vehicle forward direction
    const speedRef = Math.max(5.5, unit.currentSpeedMs);
    const clampedLatVel = THREE.MathUtils.clamp(lateralVel, -2.2, 2.2);
    const latAngle = THREE.MathUtils.clamp(
      Math.atan2(clampedLatVel, speedRef),
      -0.24,
      0.24,
    );
    _laneHeading.copy(_fwd);
    _laneHeading.y = Math.sin(unit.roadPitch);
    if (Math.abs(latAngle) > 0.002) {
      _laneHeading.addScaledVector(_roadRight, Math.tan(latAngle));
    }
    _laneHeading.normalize();

    _travelRight.copy(_roadRight);
    if (travelSign === -1) {
      _travelRight.negate();
    }
    _orthoUp.crossVectors(_travelRight, _laneHeading).normalize();
    _travelRight.crossVectors(_laneHeading, _orthoUp).normalize();
    _negFwd.copy(_laneHeading).negate();

    _mat.makeBasis(_travelRight, _orthoUp, _negFwd);
    _targetQuat.setFromRotationMatrix(_mat);

    if (slerpAlpha >= 0.999) {
      unit.quaternion.copy(_targetQuat);
    } else {
      unit.quaternion.slerp(_targetQuat, slerpAlpha);
    }

    // Derive forwardXZ directly from the smoothly slerped vehicle quaternion
    _tmpTan.set(0, 0, -1).applyQuaternion(unit.quaternion);
    unit.forwardXZ.set(_tmpTan.x, _tmpTan.z);
    if (unit.forwardXZ.lengthSq() > 1e-6) {
      unit.forwardXZ.normalize();
    }

    const signedKappa = _curvInfoScratch.value * travelSign;
    const rawSteer =
      Math.atan(2.8 * signedKappa) - latAngle * 0.85 * travelSign;
    return THREE.MathUtils.clamp(rawSteer, -0.48, 0.48);
  }

  private beginJunctionTransition(
    unit: TrafficUnitState,
    targetRoadId: RoadId,
    targetT: number,
    targetDir: 1 | -1,
  ) {
    const targetSpec = roadSpline.getRoad(targetRoadId);
    const clampedTargetT = targetSpec.closed
      ? wrapT(targetT)
      : THREE.MathUtils.clamp(targetT, 0.015, 0.985);

    const targetLat = this.computeTargetLateral(
      targetRoadId,
      clampedTargetT,
      targetDir,
      unit.effectiveLanePref,
      unit.spec.halfExtents[0],
      0,
    );

    const tr = unit.junctionTransition;
    tr.p0.copy(unit.position);
    tr.t0.set(unit.forwardXZ.x, 0, unit.forwardXZ.y);
    if (tr.t0.lengthSq() < 1e-4) tr.t0.set(0, 0, -1);
    tr.t0.normalize();

    this.sampleRoadPose(
      targetRoadId,
      clampedTargetT,
      targetDir,
      targetLat,
      tr.p1,
      tr.t1,
      _roadRight,
    );
    tr.t1.normalize();

    const chord = tr.p0.distanceTo(tr.p1);
    tr.arcLength = Math.max(15, chord * 1.18);
    tr.progress = 0;
    tr.targetRoadId = targetRoadId;
    tr.targetT = clampedTargetT;
    tr.targetDir = targetDir;
    tr.targetLateral = targetLat;

    // Cross product of t0 x t1 in XZ gives turning direction for wheel steering
    const crossY = tr.t0.x * tr.t1.z - tr.t0.z * tr.t1.x;
    tr.turnSteerSign = crossY;
    tr.active = true;
    unit.junctionCooldown = 3.8;
  }

  private stepJunctionTransition(unit: TrafficUnitState, dt: number) {
    const tr = unit.junctionTransition;
    const ds = unit.currentSpeedMs * dt;
    tr.progress += ds / tr.arcLength;

    if (tr.progress >= 1.0) {
      tr.active = false;
      unit.roadId = tr.targetRoadId;
      unit.t = tr.targetT;
      unit.dir = tr.targetDir;
      unit.smoothedLateral = tr.targetLateral;
      unit.avoidLateralOffset = 0;
      const steer = this.computeSplineTransform(unit, 0, 1 - Math.exp(-9 * dt));
      unit.steerAngle = THREE.MathUtils.damp(unit.steerAngle, steer, 10, dt);
      return;
    }

    const u = Math.max(0, Math.min(1, tr.progress));
    const u2 = u * u;
    const u3 = u2 * u;

    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;

    const k = tr.arcLength * 0.78;
    _hermitePos.set(
      h00 * tr.p0.x + h10 * k * tr.t0.x + h01 * tr.p1.x + h11 * k * tr.t1.x,
      h00 * tr.p0.y + h10 * k * tr.t0.y + h01 * tr.p1.y + h11 * k * tr.t1.y,
      h00 * tr.p0.z + h10 * k * tr.t0.z + h01 * tr.p1.z + h11 * k * tr.t1.z,
    );

    // Snap elevation seamlessly onto road/junction apron surface so tires never float or sink
    const rq = roadSpline.queryXZInto(
      _hermitePos.x,
      _hermitePos.z,
      _junctionRoadScratch,
    );
    if (rq.distance < rq.halfWidth + 5.0) {
      _hermitePos.y = rq.roadY;
    }

    const dh00 = 6 * u2 - 6 * u;
    const dh10 = 3 * u2 - 4 * u + 1;
    const dh01 = -6 * u2 + 6 * u;
    const dh11 = 3 * u2 - 2 * u;

    _hermiteTan.set(
      dh00 * tr.p0.x + dh10 * k * tr.t0.x + dh01 * tr.p1.x + dh11 * k * tr.t1.x,
      dh00 * tr.p0.y + dh10 * k * tr.t0.y + dh01 * tr.p1.y + dh11 * k * tr.t1.y,
      dh00 * tr.p0.z + dh10 * k * tr.t0.z + dh01 * tr.p1.z + dh11 * k * tr.t1.z,
    );
    if (_hermiteTan.lengthSq() < 1e-6) {
      _hermiteTan.copy(tr.t1);
    } else {
      _hermiteTan.normalize();
    }

    unit.position.copy(_hermitePos);
    _orthoUp.set(0, 1, 0);
    _travelRight.crossVectors(_hermiteTan, _orthoUp).normalize();
    _orthoUp.crossVectors(_travelRight, _hermiteTan).normalize();
    _negFwd.copy(_hermiteTan).negate();
    _mat.makeBasis(_travelRight, _orthoUp, _negFwd);
    _targetQuat.setFromRotationMatrix(_mat);
    unit.quaternion.slerp(_targetQuat, 1 - Math.exp(-12 * dt));

    _tmpTan.set(0, 0, -1).applyQuaternion(unit.quaternion);
    unit.forwardXZ.set(_tmpTan.x, _tmpTan.z);
    if (unit.forwardXZ.lengthSq() > 1e-6) {
      unit.forwardXZ.normalize();
    }

    const peakSin = Math.sin(u * Math.PI);
    const targetSteer = THREE.MathUtils.clamp(-tr.turnSteerSign * 0.44 * peakSin, -0.48, 0.48);
    unit.steerAngle = THREE.MathUtils.damp(unit.steerAngle, targetSteer, 8.5, dt);
  }

  private computeRoadEnvironmentSpeedCap(
    unit: TrafficUnitState,
    road: RoadBranch,
  ): number {
    const sNow = roadSpline.getSampleAtT(unit.t, unit.roadId);
    const totalLen = road.totalLength;
    const segLen = totalLen / road.samples.length;

    // 1. Road-kind and region base limits
    let cap = unit.spec.baseSpeedMs;
    if (sNow.roadKind === 'town' || sNow.regionId === 'indian-town') {
      cap = Math.min(cap, isHeavyVehicle(unit.spec.kind) ? 8.8 : 10.6);
    } else if (sNow.roadKind === 'rural' || unit.roadId === 'rural-tea-link') {
      cap = Math.min(cap, isHeavyVehicle(unit.spec.kind) ? 8.6 : 10.8);
    } else if (sNow.roadKind === 'highway-2lane') {
      cap = Math.min(cap, isHeavyVehicle(unit.spec.kind) ? 14.5 : 18.2);
    }

    // 2. Lookahead curvature braking (look 14m, 32m, 52m ahead so vehicles slow BEFORE entering hairpins)
    let maxKappa = 0;
    for (let li = 0; li < LOOKAHEAD_METERS.length; li++) {
      const lookMeters = LOOKAHEAD_METERS[li];
      const lookT = unit.t + (lookMeters / totalLen) * unit.dir;
      if (!road.closed && (lookT < 0 || lookT > 1)) continue;
      const sample = roadSpline.getSampleAtT(road.closed ? wrapT(lookT) : lookT, unit.roadId);
      const kappa = Math.abs(sample.curvature) / Math.max(8, 4 * segLen);
      if (kappa > maxKappa) maxKappa = kappa;
    }

    if (maxKappa > 0.0022) {
      const lateralG = isHeavyVehicle(unit.spec.kind) ? 2.65 : 3.55;
      const curveSafeSpeed = Math.max(6.8, Math.sqrt(lateralG / maxKappa));
      cap = Math.min(cap, curveSafeSpeed);
    }

    // 3. Toll Plaza approach & lane passing speed
    if (unit.roadId === 'main') {
      const tollDt = Math.abs(signedWrappedDiff(unit.t, LANDMARK_T.TOLL_PLAZA));
      const tollDistM = tollDt * totalLen;
      if (tollDistM < 95) {
        const tollTarget =
          unit.effectiveLanePref === 'fast'
            ? isHeavyVehicle(unit.spec.kind)
              ? 8.0
              : 10.2
            : 7.2;
        const blend = THREE.MathUtils.clamp((tollDistM - 24) / 71, 0, 1);
        cap = Math.min(cap, THREE.MathUtils.lerp(tollTarget, cap, blend));
      }

      // 4. Speed breakers on main loop
      for (let k = 0; k < SPEED_BREAKER_T_LIST.length; k++) {
        const sbT = SPEED_BREAKER_T_LIST[k];
        const aheadDt = signedWrappedDiff(sbT, unit.t) * unit.dir;
        const aheadM = aheadDt * totalLen;
        if (aheadM > -4 && aheadM < 28) {
          const bumpSpeed = isHeavyVehicle(unit.spec.kind) ? 5.2 : 6.4;
          const blend = THREE.MathUtils.clamp((aheadM - 8) / 20, 0, 1);
          cap = Math.min(cap, THREE.MathUtils.lerp(bumpSpeed, cap, blend));
        }
      }
    } else if (unit.roadId === 'rural-tea-link') {
      const aheadM = (0.45 - unit.t) * unit.dir * totalLen;
      if (aheadM > -4 && aheadM < 26) {
        const bumpSpeed = 5.6;
        const blend = THREE.MathUtils.clamp((aheadM - 7) / 19, 0, 1);
        cap = Math.min(cap, THREE.MathUtils.lerp(bumpSpeed, cap, blend));
      }
    }

    // 5. Upcoming junction slow-down on secondary roads
    if (!road.closed) {
      const remArc = (unit.dir === 1 ? 1 - unit.t : unit.t) * totalLen;
      if (remArc < 36) {
        const juncSpeed = isHeavyVehicle(unit.spec.kind) ? 7.2 : 8.8;
        const blend = THREE.MathUtils.clamp((remArc - 12) / 24, 0, 1);
        cap = Math.min(cap, THREE.MathUtils.lerp(juncSpeed, cap, blend));
      }
    }

    // 6. Mild bridge prudence on narrow bridges
    if (sNow.isBridge && sNow.roadKind !== 'highway-4lane') {
      cap = Math.min(cap, isHeavyVehicle(unit.spec.kind) ? 12.2 : 15.2);
    }

    return cap;
  }

  private isRoadStraightAhead(
    roadId: RoadId,
    startT: number,
    dir: 1 | -1,
    checkDistanceM: number,
  ): boolean {
    const road = roadSpline.getRoad(roadId);
    const totalLen = road.totalLength;
    const segLen = totalLen / road.samples.length;
    const steps = 4;
    for (let s = 1; s <= steps; s++) {
      const dist = (checkDistanceM * s) / steps;
      const checkT = road.closed
        ? wrapT(startT + (dist / totalLen) * dir)
        : startT + (dist / totalLen) * dir;
      if (!road.closed && (checkT < 0.02 || checkT > 0.98)) return false;
      const sample = roadSpline.getSampleAtT(checkT, roadId);
      if (sample.isBridge) return false;
      const kappa = Math.abs(sample.curvature) / Math.max(8, 4 * segLen);
      // Stricter curvature check: reject blind mountain corners and sharp bends
      if (kappa > 0.0016) return false;
    }
    return true;
  }

  private hasOncomingConflict(
    unitIndex: number,
    roadId: RoadId,
    startT: number,
    dir: 1 | -1,
    clearanceM: number,
    playerPos?: [number, number, number],
  ): boolean {
    const road = roadSpline.getRoad(roadId);
    const totalLen = road.totalLength;

    for (let j = 0; j < this.units.length; j++) {
      if (j === unitIndex) continue;
      const other = this.units[j];
      if (other.roadId !== roadId || other.dir === dir) continue;
      const dtAhead = signedWrappedDiff(other.t, startT) * dir;
      const distM = dtAhead * totalLen;
      if (distM > -12 && distM < clearanceM) {
        return true;
      }
    }

    if (playerPos) {
      const pQ = roadSpline.queryXZ(playerPos[0], playerPos[2]);
      if (pQ.roadId === roadId) {
        const dtPlayer = signedWrappedDiff(pQ.t, startT) * dir;
        const distM = dtPlayer * totalLen;
        if (distM > -15 && distM < clearanceM + 15) {
          return true;
        }
      }
    }

    return false;
  }

  private evaluateRightOfWay(
    uA: TrafficUnitState,
    uB: TrafficUnitState,
  ): boolean {
    // Returns true if uA has right-of-way over uB (uA proceeds, uB yields)
    // 1. Vehicle already in an active junction transition has absolute priority
    if (uA.junctionTransition.active && !uB.junctionTransition.active) return true;
    if (!uA.junctionTransition.active && uB.junctionTransition.active) return false;
    if (uA.junctionTransition.active && uB.junctionTransition.active) {
      return uA.junctionTransition.progress >= uB.junctionTransition.progress;
    }

    // 2. Road classification hierarchy: 'main' loop has priority over branch roads
    if (uA.roadId === 'main' && uB.roadId !== 'main') return true;
    if (uA.roadId !== 'main' && uB.roadId === 'main') return false;

    // 3. Narrow single-lane bridge directional priority
    const sampleA = roadSpline.getSampleAtT(uA.t, uA.roadId);
    const sampleB = roadSpline.getSampleAtT(uB.t, uB.roadId);
    const isNarrowA = sampleA.isBridge && sampleA.halfWidth < 6.8;
    const isNarrowB = sampleB.isBridge && sampleB.halfWidth < 6.8;
    if (isNarrowA && isNarrowB && uA.dir !== uB.dir) {
      if (sampleA.isBridge && !sampleB.isBridge) return true;
      if (!sampleA.isBridge && sampleB.isBridge) return false;
      if (uA.dir === 1 && uB.dir === -1) return true;
      if (uA.dir === -1 && uB.dir === 1) return false;
    }

    // 4. Anti-starvation fair waiting rule:
    const waitA = uA.yieldTimer + uA.stuckTimer;
    const waitB = uB.yieldTimer + uB.stuckTimer;
    if (waitA > 3.0 && waitA > waitB + 1.8) return true;
    if (waitB > 3.0 && waitB > waitA + 1.8) return false;

    // 5. Momentum tie breaker
    if (uA.currentSpeedMs > uB.currentSpeedMs + 1.5) return true;
    if (uB.currentSpeedMs > uA.currentSpeedMs + 1.5) return false;

    // 6. Deterministic tie-breaker
    return uA.spec.id < uB.spec.id;
  }

  private evaluateOvertake(
    unitIndex: number,
    unit: TrafficUnitState,
    road: RoadBranch,
    sNowRoadKind: RoadKind,
    clampedDt: number,
    playerPos?: [number, number, number],
  ) {
    // 1. Four-lane highway overtaking (lanePreference toggle between slow and fast lanes)
    if (sNowRoadKind === 'highway-4lane') {
      if (
        isHeavyVehicle(unit.spec.kind) ||
        unit.spec.kind === 'auto' ||
        unit.spec.kind === 'scooter' ||
        this.isTollZone(unit.roadId, unit.t)
      ) {
        unit.effectiveLanePref = unit.spec.lanePreference;
        return;
      }

      if (unit.overtakeCooldown > 0) return;

      let blockedSlowInLane = false;
      let fastLaneOccupied = false;

      const myFastLat = this.computeTargetLateral(
        unit.roadId,
        unit.t,
        unit.dir,
        'fast',
        unit.spec.halfExtents[0],
        0,
      );

      for (let j = 0; j < this.units.length; j++) {
        if (j === unitIndex) continue;
        const other = this.units[j];
        if (other.roadId !== unit.roadId || other.dir !== unit.dir) continue;

        const dt = signedWrappedDiff(other.t, unit.t) * unit.dir;
        const arc = dt * road.totalLength;

        if (
          arc > 0 &&
          arc < 32 &&
          Math.abs(other.smoothedLateral - unit.smoothedLateral) < 1.8 &&
          other.currentSpeedMs < unit.spec.baseSpeedMs - 2.2
        ) {
          blockedSlowInLane = true;
        }
        if (
          arc > -22 &&
          arc < 42 &&
          Math.abs(other.smoothedLateral - myFastLat) < 2.2
        ) {
          fastLaneOccupied = true;
        }
      }

      if (
        unit.effectiveLanePref === 'slow' &&
        blockedSlowInLane &&
        !fastLaneOccupied
      ) {
        unit.effectiveLanePref = 'fast';
        unit.overtakeCooldown = 4.5;
      } else if (
        unit.effectiveLanePref === 'fast' &&
        unit.spec.lanePreference === 'slow' &&
        !blockedSlowInLane
      ) {
        unit.effectiveLanePref = 'slow';
        unit.overtakeCooldown = 4.0;
      }
      return;
    }

    // 2. Intelligent Two-Lane Road Overtaking (Indian Left-Hand Traffic)
    const ot = unit.overtakeState;
    const isEligibleOvertaker =
      unit.spec.kind === 'sedan' ||
      unit.spec.kind === 'suv' ||
      unit.spec.kind === 'hatchback' ||
      unit.spec.kind === 'pickup';

    const sNow = roadSpline.getSampleAtT(unit.t, unit.roadId);
    const isSuitableRoad =
      !sNow.isBridge &&
      !this.isTollZone(unit.roadId, unit.t) &&
      sNow.halfWidth >= 4.2 &&
      unit.roadId !== 'rural-tea-link';

    if (!isEligibleOvertaker || !isSuitableRoad) {
      if (ot.stage !== 'none') {
        ot.stage = 'none';
        ot.targetUnitId = -1;
        unit.avoidLateralOffset = 0;
      }
      return;
    }

    // State Machine: none -> pulling_out -> passing -> returning -> none (or aborting)
    if (ot.stage === 'none') {
      if (unit.overtakeCooldown > 0) return;

      // Find slow lead vehicle in our lane ahead
      let slowLead: TrafficUnitState | null = null;
      let minAheadGap = Infinity;

      for (let j = 0; j < this.units.length; j++) {
        if (j === unitIndex) continue;
        const other = this.units[j];
        if (other.roadId !== unit.roadId || other.dir !== unit.dir) continue;

        const dt = signedWrappedDiff(other.t, unit.t) * unit.dir;
        const arcM = dt * road.totalLength;
        const sumHalfZ = unit.spec.halfExtents[2] + other.spec.halfExtents[2];
        const gap = arcM - sumHalfZ;

        if (
          gap > 4.5 &&
          gap < 26 &&
          Math.abs(other.smoothedLateral - unit.smoothedLateral) < 1.7 &&
          other.currentSpeedMs < unit.spec.baseSpeedMs - 2.5 &&
          gap < minAheadGap
        ) {
          minAheadGap = gap;
          slowLead = other;
        }
      }

      if (slowLead) {
        // Evaluate sightline, curvature, oncoming clearance, and return gap
        const sightlineOk = this.isRoadStraightAhead(unit.roadId, unit.t, unit.dir, 115);
        const oncomingClear = !this.hasOncomingConflict(
          unitIndex,
          unit.roadId,
          unit.t,
          unit.dir,
          125,
          playerPos,
        );

        if (sightlineOk && oncomingClear) {
          // LHT: dir = 1 has left lane < 0, opposing lane > 0
          //      dir = -1 has left lane > 0, opposing lane < 0
          const oppLat = unit.dir === 1 ? 1.95 : -1.95;
          ot.stage = 'pulling_out';
          ot.targetUnitId = slowLead.spec.id;
          ot.timer = 0;
          ot.targetSpeedBoost = THREE.MathUtils.clamp(unit.spec.baseSpeedMs * 0.22, 2.8, 5.0);
          ot.startLateral = unit.smoothedLateral;
          ot.opposingLateral = oppLat;
        }
      }
    } else if (ot.stage === 'pulling_out') {
      ot.timer += clampedDt;
      const targetOffset = ot.opposingLateral - this.computeTargetLateral(
        unit.roadId,
        unit.t,
        unit.dir,
        unit.spec.lanePreference,
        unit.spec.halfExtents[0],
        0,
      );
      unit.avoidLateralOffset = THREE.MathUtils.damp(
        unit.avoidLateralOffset,
        targetOffset,
        3.2,
        clampedDt,
      );

      // Check oncoming conflict during pull-out -> abort if unsafe
      if (this.hasOncomingConflict(unitIndex, unit.roadId, unit.t, unit.dir, 65, playerPos)) {
        ot.stage = 'aborting';
        return;
      }

      const currentTargetLat = this.computeTargetLateral(
        unit.roadId,
        unit.t,
        unit.dir,
        unit.spec.lanePreference,
        unit.spec.halfExtents[0],
        unit.avoidLateralOffset,
      );
      if (Math.abs(unit.smoothedLateral - currentTargetLat) < 0.55 || ot.timer > 3.0) {
        ot.stage = 'passing';
        ot.timer = 0;
      }
    } else if (ot.stage === 'passing') {
      ot.timer += clampedDt;

      // Abort if oncoming traffic or player suddenly enters passing corridor within 65m
      if (this.hasOncomingConflict(unitIndex, unit.roadId, unit.t, unit.dir, 65, playerPos)) {
        ot.stage = 'aborting';
        return;
      }

      // Check progress against overtaken vehicle
      const leadUnit = this.units[ot.targetUnitId];
      if (!leadUnit || leadUnit.roadId !== unit.roadId) {
        ot.stage = 'returning';
        ot.timer = 0;
        return;
      }

      const dt = signedWrappedDiff(unit.t, leadUnit.t) * unit.dir;
      const arcM = dt * road.totalLength;
      const sumHalfZ = unit.spec.halfExtents[2] + leadUnit.spec.halfExtents[2];

      // Front of overtaking vehicle is cleanly past the front bumper of overtaken vehicle
      if (arcM > sumHalfZ + 7.5 || ot.timer > 7.5) {
        ot.stage = 'returning';
        ot.timer = 0;
      }
    } else if (ot.stage === 'returning') {
      ot.timer += clampedDt;
      unit.avoidLateralOffset = THREE.MathUtils.damp(
        unit.avoidLateralOffset,
        0,
        3.2,
        clampedDt,
      );
      if (Math.abs(unit.avoidLateralOffset) < 0.28 || ot.timer > 3.5) {
        ot.stage = 'none';
        ot.targetUnitId = -1;
        ot.targetSpeedBoost = 0;
        unit.avoidLateralOffset = 0;
        unit.overtakeCooldown = 5.5;
      }
    } else if (ot.stage === 'aborting') {
      // Aborting: smoothly steer back behind lead vehicle, drop speed boost
      ot.targetSpeedBoost = 0;
      unit.avoidLateralOffset = THREE.MathUtils.damp(
        unit.avoidLateralOffset,
        0,
        4.0,
        clampedDt,
      );
      if (Math.abs(unit.avoidLateralOffset) < 0.35) {
        ot.stage = 'none';
        ot.targetUnitId = -1;
        unit.avoidLateralOffset = 0;
        unit.overtakeCooldown = 6.5;
      }
    }
  }

  private relocateUnitSafely(
    unitIndex: number,
    unit: TrafficUnitState,
    playerPos: [number, number, number],
    playerVelX: number,
    playerVelZ: number,
    playerFwdX: number,
    playerFwdZ: number,
  ): boolean {
    const mainRoad = roadSpline.getRoad('main');
    const pQuery = roadSpline.queryXZ(playerPos[0], playerPos[2]);
    const baseT = pQuery.roadId === 'main' ? pQuery.t : wrapT(unit.t + 0.17);

    // Player velocity magnitude and heading
    const pSpeed = Math.hypot(playerVelX, playerVelZ);
    const pMovingFast = pSpeed > 2.5;
    const pHeadingX = pMovingFast ? playerVelX / pSpeed : playerFwdX;
    const pHeadingZ = pMovingFast ? playerVelZ / pSpeed : playerFwdZ;

    // Check if player is reversing
    const isReversing = (playerVelX * playerFwdX + playerVelZ * playerFwdZ) < -1.8;

    // Try candidate locations safely behind player or far away
    const candidateOffsetsM = [-230, -295, -195, -360, 480, -440];
    for (let c = 0; c < candidateOffsetsM.length; c++) {
      const offM = candidateOffsetsM[c];
      const candDir: 1 | -1 = c % 2 === 0 ? 1 : -1;
      const candT = wrapT(baseT + offM / mainRoad.totalLength);
      if (this.isTollZone('main', candT)) continue;

      const candSample = roadSpline.getSampleAtT(candT, 'main');
      const dx = candSample.point.x - playerPos[0];
      const dz = candSample.point.z - playerPos[2];
      const dist = Math.hypot(dx, dz);

      // Strictly never spawn inside 185m
      if (dist < 185) continue;
      if (dist > 1e-3) {
        const dotView = (dx * playerFwdX + dz * playerFwdZ) / dist;
        const dotHeading = (dx * pHeadingX + dz * pHeadingZ) / dist;
        // Never spawn inside player's forward view cone (within 350m) or travel heading
        if ((dotView > 0.15 || dotHeading > 0.15) && dist < 350) continue;
        // If player is reversing, don't spawn in reverse path either
        if (isReversing && dotView < -0.35 && dist < 260) continue;
      }

      const candLat = this.computeTargetLateral(
        'main',
        candT,
        candDir,
        unit.spec.lanePreference,
        unit.spec.halfExtents[0],
        0,
      );

      // Ensure generous clearance from all existing vehicles (>= 42m)
      let clear = true;
      for (let j = 0; j < this.units.length; j++) {
        if (j === unitIndex) continue;
        const other = this.units[j];
        const odx = other.position.x - candSample.point.x;
        const odz = other.position.z - candSample.point.z;
        if (odx * odx + odz * odz < 42 * 42) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;

      unit.junctionTransition.active = false;
      unit.impactState.active = false;
      unit.impactState.mode = 'none';
      unit.overtakeState.stage = 'none';
      unit.roadId = 'main';
      unit.t = candT;
      unit.dir = candDir;
      unit.effectiveLanePref = unit.spec.lanePreference;
      unit.smoothedLateral = candLat;
      unit.avoidLateralOffset = 0;
      unit.currentSpeedMs = Math.min(unit.spec.baseSpeedMs * 0.85, 15.5);
      unit.yieldTimer = 0;
      unit.stuckTimer = 0;
      unit.junctionCooldown = 2.5;
      this.computeSplineTransform(unit, 0, 1.0);
      return true;
    }

    return false;
  }

  public step(
    dt: number,
    playerInput: [number, number, number] | TrafficPlayerInput | null,
  ) {
    const clampedDt = Math.min(Math.max(dt, 0.001), 0.05);

    let playerPos: [number, number, number] = [0, 10, 0];
    let playerVelX = 0;
    let playerVelZ = 0;
    let playerFwdX = 0;
    let playerFwdZ = -1;
    let hasPlayer = false;

    if (playerInput) {
      hasPlayer = true;
      if (Array.isArray(playerInput)) {
        playerPos = playerInput;
      } else {
        playerPos = playerInput.position;
        if (playerInput.velocity) {
          playerVelX = playerInput.velocity[0];
          playerVelZ = playerInput.velocity[2];
        }
        if (playerInput.quaternion) {
          _tmpQuat.set(
            playerInput.quaternion[0],
            playerInput.quaternion[1],
            playerInput.quaternion[2],
            playerInput.quaternion[3],
          );
          _playerFwd.set(0, 0, -1).applyQuaternion(_tmpQuat);
          const lenXZ = Math.hypot(_playerFwd.x, _playerFwd.z);
          if (lenXZ > 1e-4) {
            playerFwdX = _playerFwd.x / lenXZ;
            playerFwdZ = _playerFwd.z / lenXZ;
          }
        }
      }
    }

    this.densityTimer += clampedDt;
    let nearbyCount = 0;
    let farthestIdx = -1;
    let farthestDistSq = -1;

    // Lightweight Spatial Bucketing Grid (Cell size = 60m) with zero per-frame allocations
    // Avoids O(N^2) pairwise checks across all 44 vehicles.
    const CELL_SIZE = 60.0;
    const bucketMap = this.spatialBuckets;
    const pool = this.bucketPool;
    for (const arr of bucketMap.values()) {
      arr.length = 0;
      pool.push(arr);
    }
    bucketMap.clear();

    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      const cx = Math.floor(u.position.x / CELL_SIZE);
      const cz = Math.floor(u.position.z / CELL_SIZE);
      const key = makeSpatialKey(u.roadId, cx, cz);
      let bucket = bucketMap.get(key);
      if (!bucket) {
        bucket = pool.pop() ?? [];
        bucketMap.set(key, bucket);
      }
      bucket.push(i);
    }

    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];

      // Handle post-impact dynamic recovery state
      if (u.impactState.active) {
        if (u.impactState.mode === 'recovering') {
          u.impactState.recoveryProgress += clampedDt * 0.45;
          const progress = Math.min(1.0, u.impactState.recoveryProgress);
          const smoothP = progress * progress * (3 - 2 * progress);

          this.sampleRoadPose(
            u.impactState.recoveryRoadId,
            u.impactState.recoveryT,
            u.impactState.recoveryDir,
            u.smoothedLateral,
            _recTargetPos,
            _recTargetFwd,
            _recTargetRight,
          );

          _orthoUp.set(0, 1, 0);
          _travelRight.crossVectors(_recTargetFwd, _orthoUp).normalize();
          _orthoUp.crossVectors(_travelRight, _recTargetFwd).normalize();
          _negFwd.copy(_recTargetFwd).negate();
          _mat.makeBasis(_travelRight, _orthoUp, _negFwd);
          _recTargetQuat.setFromRotationMatrix(_mat);

          u.position.lerpVectors(u.impactState.recoveryStartPos, _recTargetPos, smoothP);
          u.quaternion.slerpQuaternions(u.impactState.recoveryStartQuat, _recTargetQuat, smoothP);
          _tmpTan.set(0, 0, -1).applyQuaternion(u.quaternion);
          u.forwardXZ.set(_tmpTan.x, _tmpTan.z).normalize();
          u.currentSpeedMs = THREE.MathUtils.lerp(0, Math.min(u.spec.baseSpeedMs * 0.65, 8.0), smoothP);

          if (progress >= 1.0) {
            u.impactState.active = false;
            u.impactState.mode = 'none';
            u.roadId = u.impactState.recoveryRoadId;
            u.t = u.impactState.recoveryT;
            u.dir = u.impactState.recoveryDir;
            u.yieldTimer = 0;
            u.stuckTimer = 0;
            u.overtakeCooldown = 3.5;
          }
          continue;
        } else if (u.impactState.mode === 'dynamic') {
          // Dynamic Rapier physics in IndianTraffic controls position & rotation during flight/slide
          u.isBraking = true;
          u.brakeIntensity = 1.0;
          continue;
        }
      }

      u.yieldTimer = Math.max(0, u.yieldTimer - clampedDt);
      u.junctionCooldown = Math.max(0, u.junctionCooldown - clampedDt);
      u.overtakeCooldown = Math.max(0, u.overtakeCooldown - clampedDt);

      const road = roadSpline.getRoad(u.roadId);
      const totalLen = road.totalLength;
      const sNow = roadSpline.getSampleAtT(u.t, u.roadId);

      // 1. Road/curve/toll/speed-breaker/junction speed limit
      let desiredSpeed = u.junctionTransition.active
        ? Math.min(u.spec.baseSpeedMs, isHeavyVehicle(u.spec.kind) ? 8.2 : 10.2)
        : this.computeRoadEnvironmentSpeedCap(u, road);

      if (!u.junctionTransition.active) {
        this.evaluateOvertake(i, u, road, sNow.roadKind, clampedDt, playerPos);
        if (u.overtakeState.stage === 'pulling_out' || u.overtakeState.stage === 'passing') {
          desiredSpeed += u.overtakeState.targetSpeedBoost;
        }
      }

      const fwdX = u.forwardXZ.x;
      const fwdZ = u.forwardXZ.y;
      const rightX = -fwdZ;
      const rightZ = fwdX;

      let targetAvoidOffset = u.avoidLateralOffset;
      let isContactBlocked = false;
      let stoppedBehindNormalTraffic = false;

      // 2. Spatial Bucketed Neighbor Interaction Check (O(1) bucket query instead of O(N))
      const uCx = Math.floor(u.position.x / CELL_SIZE);
      const uCz = Math.floor(u.position.z / CELL_SIZE);

      for (let dcx = -1; dcx <= 1; dcx++) {
        for (let dcz = -1; dcz <= 1; dcz++) {
          const neighborKey = makeSpatialKey(u.roadId, uCx + dcx, uCz + dcz);
          const bucket = bucketMap.get(neighborKey);
          if (!bucket) continue;

          for (let b = 0; b < bucket.length; b++) {
            const j = bucket[b];
            if (i === j) continue;
            const other = this.units[j];
            if (other.impactState.active && other.impactState.mode === 'dynamic') continue;

            const dx = other.position.x - u.position.x;
            const dz = other.position.z - u.position.z;
            const distSq = dx * dx + dz * dz;
            if (distSq > 54 * 54) continue;
            if (Math.abs(other.position.y - u.position.y) > 4.2) continue;

            const longDist = dx * fwdX + dz * fwdZ;
            const latSigned = dx * rightX + dz * rightZ;
            const latAbs = Math.abs(latSigned);
            const sumHalfZ = u.spec.halfExtents[2] + other.spec.halfExtents[2];
            const sumHalfX = u.spec.halfExtents[0] + other.spec.halfExtents[0];
            const dotFwd = fwdX * other.forwardXZ.x + fwdZ * other.forwardXZ.y;

            // Overlap safety guard: never clip through another vehicle
            if (
              Math.abs(longDist) < sumHalfZ + 0.65 &&
              latAbs < sumHalfX + 0.42 &&
              longDist > -0.6
            ) {
              isContactBlocked = true;
              desiredSpeed = 0;
              stoppedBehindNormalTraffic = true;
              continue;
            }

            // Same-direction following
            if (longDist > 0 && dotFwd > 0.35 && latAbs < sumHalfX + 0.9) {
              const bumperGap = longDist - sumHalfZ;
              const timeHeadway = isHeavyVehicle(u.spec.kind) ? 1.45 : 1.15;
              const stopGap = 3.6;
              const safeGap = stopGap + u.currentSpeedMs * timeHeadway;

              if (bumperGap <= stopGap) {
                desiredSpeed = 0;
                stoppedBehindNormalTraffic = true;
              } else if (bumperGap < safeGap + 24) {
                const comfortDecel = isHeavyVehicle(u.spec.kind) ? 2.2 : 2.9;
                const approachCap = Math.sqrt(Math.max(0, 2 * comfortDecel * (bumperGap - stopGap)));
                const followCap = Math.max(0, other.currentSpeedMs) + approachCap;
                desiredSpeed = Math.min(desiredSpeed, followCap);
                if (other.currentSpeedMs < 1.0 && bumperGap < stopGap + 7) {
                  stoppedBehindNormalTraffic = true;
                }
              }
            } else if (
              // Cross-traffic at junction or opposing incursion onto narrow bridge/road
              longDist > 0 &&
              longDist < sumHalfZ + 25 &&
              dotFwd <= 0.35 &&
              latAbs < sumHalfX + 1.2
            ) {
              const clearGap = longDist - sumHalfZ;
              const iHavePriority = this.evaluateRightOfWay(u, other);

              if (dotFwd < -0.55 && clearGap > 2.5) {
                // Oncoming on 2-lane road -> nudge toward outer shoulder
                const nudgeDir = u.dir === 1 ? -1 : 1;
                targetAvoidOffset += nudgeDir * 0.38;
              }

              if (latAbs < sumHalfX + 0.58) {
                if (!iHavePriority) {
                  // Yield cleanly to the vehicle with higher right-of-way
                  const yieldFactor = THREE.MathUtils.clamp((clearGap - 3.4) / 13, 0, 1);
                  desiredSpeed = Math.min(desiredSpeed, desiredSpeed * yieldFactor);
                  if (clearGap < 3.4) {
                    stoppedBehindNormalTraffic = true;
                  }
                } else {
                  // We have priority! Proceed smoothly without deadlocking
                  desiredSpeed = Math.max(desiredSpeed * 0.85, 4.5);
                }
              }
            }
          }
        }
      }

      // 3. Realistic Collision Detection & Impact Reaction with Player Vehicle
      if (hasPlayer) {
        const dxP = playerPos[0] - u.position.x;
        const dyP = playerPos[1] - u.position.y;
        const dzP = playerPos[2] - u.position.z;
        const distPSq = dxP * dxP + dzP * dzP;

        if (distPSq < 420 * 420) nearbyCount++;
        if (distPSq > farthestDistSq) {
          farthestDistSq = distPSq;
          farthestIdx = i;
        }

        if (distPSq < 74 * 74 && Math.abs(dyP) < 3.8) {
          const longP = dxP * fwdX + dzP * fwdZ;
          const latSignedP = dxP * rightX + dzP * rightZ;
          const latAbsP = Math.abs(latSignedP);
          const sumHalfZP = u.spec.halfExtents[2] + 2.25;
          const sumHalfXP = u.spec.halfExtents[0] + 0.98;

          const playerSpeedAlongAI = playerVelX * fwdX + playerVelZ * fwdZ;

          // Collision contact detection
          const isContact =
            Math.abs(longP) < sumHalfZP + 0.38 &&
            latAbsP < sumHalfXP + 0.38 &&
            Math.abs(dyP) < 2.5;

          if (isContact && (!u.impactState.active || u.impactState.mode === 'none')) {
            const relVx = playerVelX - u.forwardXZ.x * u.currentSpeedMs;
            const relVz = playerVelZ - u.forwardXZ.y * u.currentSpeedMs;
            const relSpeed = Math.hypot(relVx, relVz);

            let normX = u.position.x - playerPos[0];
            let normZ = u.position.z - playerPos[2];
            const normLen = Math.hypot(normX, normZ);
            if (normLen > 1e-4) {
              normX /= normLen;
              normZ /= normLen;
            } else {
              normX = fwdX;
              normZ = fwdZ;
            }

            const playerMass = 1720;
            const trafficMass = TRAFFIC_VEHICLE_MASS[u.spec.kind] || 1200;
            const mu = (playerMass * trafficMass) / (playerMass + trafficMass);
            const isTwoWheeler = u.spec.kind === 'scooter' || u.spec.kind === 'motorcycle';
            const isAuto = u.spec.kind === 'auto';
            const isHeavy = isHeavyVehicle(u.spec.kind);

            const e = isTwoWheeler || isAuto ? 0.22 : isHeavy ? 0.05 : 0.15;
            const J = mu * Math.max(relSpeed, 1.5) * (1 + e);
            const severity = Math.min(1.0, relSpeed / 16.0);

            if (relSpeed >= 3.2) {
              // Meaningful impact -> temporary dynamic physics body (grounded, weight-dependent)
              const massScale = Math.pow(trafficMass / 1200, 0.65);
              const impulseMag = (J / trafficMass) / massScale;
              const vOutX = normX * Math.min(impulseMag * 0.72, 14.0);
              const vOutZ = normZ * Math.min(impulseMag * 0.72, 14.0);
              // Strictly zero vertical velocity for cars/trucks, tiny lift only for scooters
              const vOutY = isTwoWheeler ? Math.min(0.08, impulseMag * 0.08) : 0.0;

              const leverArm = -latSignedP * 0.45;
              const spinY = THREE.MathUtils.clamp(
                (leverArm * impulseMag) / Math.max(1.2, u.spec.halfExtents[2]),
                -1.8,
                1.8,
              );

              u.impactState.active = true;
              u.impactState.mode = 'dynamic';
              u.impactState.timer = 1.5 + severity * 1.0;
              u.impactState.severity = severity;
              u.impactState.impactVel.set(vOutX, vOutY, vOutZ);
              u.impactState.angularVel.set(0, spinY, 0);
              u.currentSpeedMs = 0;
              u.yieldTimer = 2.2;

              if (isTwoWheeler) {
                u.visualRoll = THREE.MathUtils.clamp(-latSignedP * 0.35, -0.45, 0.45);
              } else if (isAuto) {
                u.visualRoll = THREE.MathUtils.clamp(-latSignedP * 0.25, -0.3, 0.3);
              }
            } else {
              // Low speed shunt: push vehicle aside gently, brake, yield
              u.impactState.active = true;
              u.impactState.mode = 'shunt';
              u.impactState.timer = 1.6;
              u.impactState.severity = 0.15;
              u.yieldTimer = 1.8;
              u.currentSpeedMs = 0;
              desiredSpeed = 0;
              isContactBlocked = true;
              const nudgeSign = latSignedP > 0 ? -1 : 1;
              u.avoidLateralOffset += nudgeSign * u.dir * (isTwoWheeler ? 0.95 : 0.55);
            }
          } else if (isContact) {
            u.currentSpeedMs = 0;
            desiredSpeed = 0;
            isContactBlocked = true;
            u.yieldTimer = 1.2;
          } else if (longP > 0 && longP < sumHalfZP + 58 && latAbsP < sumHalfXP + 1.35) {
            const bumperGapP = longP - sumHalfZP;

            if (playerSpeedAlongAI < -1.8) {
              const avoidSign = u.dir === 1 ? -1 : 1;
              targetAvoidOffset += avoidSign * 1.15;
              if (latAbsP < sumHalfXP + 0.65) {
                const stopGap = 4.0;
                const brakeDist = 14 + u.currentSpeedMs * 1.35;
                if (bumperGapP <= stopGap) {
                  desiredSpeed = 0;
                } else {
                  desiredSpeed = Math.min(
                    desiredSpeed,
                    desiredSpeed * THREE.MathUtils.clamp((bumperGapP - stopGap) / brakeDist, 0, 1),
                  );
                }
              }
            } else if (latAbsP < sumHalfXP + 0.72) {
              const stopGap = 4.2;
              const safeGap = stopGap + Math.max(0, u.currentSpeedMs - Math.max(0, playerSpeedAlongAI)) * 1.4 + u.currentSpeedMs * 1.05;
              if (bumperGapP <= stopGap) {
                desiredSpeed = 0;
              } else if (bumperGapP < safeGap + 20) {
                const comfortDecel = isHeavyVehicle(u.spec.kind) ? 2.1 : 2.8;
                const approachCap = Math.sqrt(Math.max(0, 2 * comfortDecel * (bumperGapP - stopGap)));
                const followCap = Math.max(0, playerSpeedAlongAI) + approachCap;
                desiredSpeed = Math.min(desiredSpeed, followCap);
              }
            }
          } else if (
            Math.abs(longP) <= sumHalfZP + 3.2 &&
            latAbsP < sumHalfXP + 2.2
          ) {
            const pushAway = latSignedP > 0 ? -1 : 1;
            targetAvoidOffset += pushAway * u.dir * 0.55;
          }
        }
      }

      if (u.yieldTimer > 0) {
        desiredSpeed = 0;
      }

      // 4. Longitudinal Speed Control & Brake Light Logic
      u.targetSpeedMs = desiredSpeed;
      const prevSpeed = u.currentSpeedMs;

      if (isContactBlocked) {
        u.currentSpeedMs = 0;
      } else {
        const isSlowing = desiredSpeed < u.currentSpeedMs - 0.15;
        const rate = isSlowing
          ? desiredSpeed < 1.0
            ? 5.8
            : isHeavyVehicle(u.spec.kind)
              ? 3.4
              : 4.4
          : isHeavyVehicle(u.spec.kind)
            ? 1.55
            : 2.35;
        u.currentSpeedMs = THREE.MathUtils.damp(
          u.currentSpeedMs,
          desiredSpeed,
          rate,
          clampedDt,
        );
      }

      const accelMps2 = (u.currentSpeedMs - prevSpeed) / clampedDt;
      const brakingNow =
        isContactBlocked ||
        u.yieldTimer > 0 ||
        accelMps2 < -0.55 ||
        (desiredSpeed < u.currentSpeedMs - 0.35 && u.currentSpeedMs > 0.4) ||
        (u.currentSpeedMs < 1.2 && desiredSpeed < 1.2);
      u.isBraking = brakingNow;
      u.brakeIntensity = THREE.MathUtils.damp(
        u.brakeIntensity,
        brakingNow ? 1.0 : 0.0,
        10,
        clampedDt,
      );

      const targetPitch = THREE.MathUtils.clamp(accelMps2 * 0.0055, -0.028, 0.024);
      u.visualPitch = THREE.MathUtils.damp(u.visualPitch, targetPitch, 7.5, clampedDt);

      // 5. Stuck Detection & Fair Recovery
      if (u.currentSpeedMs < 0.45 && !stoppedBehindNormalTraffic) {
        u.stuckTimer += clampedDt;
        if (u.stuckTimer > 7.0 && hasPlayer) {
          const dxP = u.position.x - playerPos[0];
          const dzP = u.position.z - playerPos[2];
          const distP = Math.hypot(dxP, dzP);
          const inFrontView =
            distP > 1e-3 && (dxP * playerFwdX + dzP * playerFwdZ) / distP > 0.25;
          if (distP > 34 && (!inFrontView || u.stuckTimer > 13.0)) {
            this.relocateUnitSafely(i, u, playerPos, playerVelX, playerVelZ, playerFwdX, playerFwdZ);
            continue;
          } else if (distP <= 34 && u.stuckTimer > 12.0) {
            u.yieldTimer = 0;
            u.stuckTimer = 0;
          }
        }
      } else {
        u.stuckTimer = Math.max(0, u.stuckTimer - clampedDt * 2);
      }

      // 6. Advance Along Junction Transition OR Road Spline
      u.wheelSpin -= (u.currentSpeedMs / 0.35) * clampedDt;

      if (u.junctionTransition.active) {
        this.stepJunctionTransition(u, clampedDt);
        const cornerRoll = THREE.MathUtils.clamp(
          u.steerAngle * u.currentSpeedMs * 0.006,
          -0.035,
          0.035,
        );
        u.visualRoll = THREE.MathUtils.damp(u.visualRoll, cornerRoll, 7.0, clampedDt);
        continue;
      }

      const prevT = u.t;
      const dtArc = (u.currentSpeedMs * clampedDt) / totalLen;
      const nextT = prevT + dtArc * u.dir;

      if (road.closed) {
        u.t = wrapT(nextT);

        if (u.junctionCooldown <= 0) {
          for (let jIdx = 0; jIdx < this.mainJunctions.length; jIdx++) {
            const node = this.mainJunctions[jIdx];
            const junc = node.junction;
            if (!canVehicleEnterBranch(u.spec.kind, junc.branchId)) continue;

            const dAheadM = signedWrappedDiff(junc.mainT, u.t) * u.dir * totalLen;
            if (dAheadM >= -4.0 && dAheadM <= 11.0) {
              u.decisionSeq++;
              const r = deterministicHash(u.spec.id * 997 + u.decisionSeq * 313);
              if (r < 0.24) {
                const branchRoad = roadSpline.getRoad(junc.branchId);
                const leadT = Math.min(0.14, 15 / branchRoad.totalLength);
                const targetDir: 1 | -1 = node.branchAtStart ? 1 : -1;
                const targetT = node.branchAtStart ? leadT : 1 - leadT;
                this.beginJunctionTransition(u, junc.branchId, targetT, targetDir);
                break;
              } else {
                u.junctionCooldown = 2.5;
                break;
              }
            }
          }
        }
      } else {
        const remainingM = (u.dir === 1 ? 1 - nextT : nextT) * totalLen;
        if (remainingM <= 13.5 && u.junctionCooldown <= 0) {
          const endpoints = this.branchEndpoints.get(u.roadId);
          if (endpoints) {
            const junc = u.dir === 1 ? endpoints.endJunction : endpoints.startJunction;
            const mainRoad = roadSpline.getRoad('main');
            const mainSample = roadSpline.getSampleAtT(junc.mainT, 'main');

            const dotMain =
              u.forwardXZ.x * mainSample.tangent.x +
              u.forwardXZ.y * mainSample.tangent.z;
            u.decisionSeq++;
            const r = deterministicHash(u.spec.id * 619 + u.decisionSeq * 173);
            const preferredDir: 1 | -1 = dotMain >= 0 ? 1 : -1;
            const targetDir: 1 | -1 = r < 0.62 ? preferredDir : (preferredDir === 1 ? -1 : 1);
            const leadMainT = wrapT(
              junc.mainT + targetDir * (16 / mainRoad.totalLength),
            );
            this.beginJunctionTransition(u, 'main', leadMainT, targetDir);
            continue;
          }
        }
        u.t = THREE.MathUtils.clamp(nextT, 0.002, 0.998);
      }

      if (u.junctionTransition.active) {
        this.stepJunctionTransition(u, clampedDt);
        continue;
      }

      // 7. Smooth Lateral Lane Tracking + Transform Update
      u.avoidLateralOffset = THREE.MathUtils.damp(
        u.avoidLateralOffset,
        targetAvoidOffset,
        4.2,
        clampedDt,
      );

      const targetLat = this.computeTargetLateral(
        u.roadId,
        u.t,
        u.dir,
        u.effectiveLanePref,
        u.spec.halfExtents[0],
        u.avoidLateralOffset,
      );
      const prevLat = u.smoothedLateral;
      u.smoothedLateral = THREE.MathUtils.damp(
        u.smoothedLateral,
        targetLat,
        3.6,
        clampedDt,
      );
      const latVel = (u.smoothedLateral - prevLat) / clampedDt;

      const rawSteer = this.computeSplineTransform(
        u,
        latVel,
        1 - Math.exp(-11 * clampedDt),
      );
      u.steerAngle = THREE.MathUtils.damp(u.steerAngle, rawSteer, 9.5, clampedDt);

      const cornerRoll = THREE.MathUtils.clamp(
        u.steerAngle * u.currentSpeedMs * 0.0045,
        -0.028,
        0.028,
      );
      u.visualRoll = THREE.MathUtils.damp(u.visualRoll, cornerRoll, 7.0, clampedDt);
    }

    // 8. Natural Population Re-balancing
    if (hasPlayer && this.densityTimer >= 2.8) {
      this.densityTimer = 0;
      if (nearbyCount < 8 && farthestIdx >= 0 && farthestDistSq > 680 * 680) {
        const farUnit = this.units[farthestIdx];
        const dx = farUnit.position.x - playerPos[0];
        const dz = farUnit.position.z - playerPos[2];
        const dist = Math.hypot(dx, dz);
        const dotP = dist > 1e-3 ? (dx * playerFwdX + dz * playerFwdZ) / dist : -1;
        if (dotP < 0.2) {
          this.relocateUnitSafely(
            farthestIdx,
            farUnit,
            playerPos,
            playerVelX,
            playerVelZ,
            playerFwdX,
            playerFwdZ,
          );
        }
      }
    }
  }

  public syncDynamicPose(
    unitIndex: number,
    posX: number,
    posY: number,
    posZ: number,
    rotX: number,
    rotY: number,
    rotZ: number,
    rotW: number,
    speed: number,
    dt: number,
  ): boolean {
    const u = this.units[unitIndex];
    if (!u || !u.impactState.active || u.impactState.mode !== 'dynamic') return false;

    u.position.set(posX, posY, posZ);
    u.quaternion.set(rotX, rotY, rotZ, rotW);
    _tmpTan.set(0, 0, -1).applyQuaternion(u.quaternion);
    u.forwardXZ.set(_tmpTan.x, _tmpTan.z);
    if (u.forwardXZ.lengthSq() > 1e-4) u.forwardXZ.normalize();

    u.impactState.timer -= dt;

    if (u.impactState.timer <= 0 && speed < 0.65) {
      const rq = roadSpline.queryXZ(u.position.x, u.position.z);
      u.impactState.recoveryRoadId = rq.roadId;
      u.impactState.recoveryT = rq.t;
      const dotT = u.forwardXZ.x * rq.tangent.x + u.forwardXZ.y * rq.tangent.z;
      u.impactState.recoveryDir = dotT >= 0 ? 1 : -1;
      u.impactState.recoveryStartPos.copy(u.position);
      u.impactState.recoveryStartQuat.copy(u.quaternion);
      u.impactState.recoveryProgress = 0;
      u.impactState.mode = 'recovering';
      return true;
    }
    return false;
  }
}
