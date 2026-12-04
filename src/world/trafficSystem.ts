import * as THREE from 'three';
import { type RoadId, roadSpline } from './roadSpline';

export type TrafficVehicleKind =
  | 'bus'
  | 'truck'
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

export interface TrafficUnitState {
  spec: TrafficUnitSpec;
  roadId: RoadId;
  dir: 1 | -1;
  t: number;
  currentSpeedMs: number;
  smoothedLateral: number;
  wheelSpin: number;
  yieldTimer: number;
  junctionBlendTimer: number;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
}

const VEHICLE_EXTENTS: Record<TrafficVehicleKind, [number, number, number]> = {
  bus: [1.18, 1.42, 4.6],
  truck: [1.15, 1.35, 3.85],
  suv: [0.94, 0.82, 2.22],
  sedan: [0.88, 0.68, 2.15],
  hatchback: [0.82, 0.68, 1.78],
  auto: [0.68, 0.82, 1.28],
  motorcycle: [0.35, 0.65, 0.96],
  scooter: [0.34, 0.62, 0.88],
};

// 34 balanced Indian vehicles distributed across Main Grand Loop AND interconnected secondary roads
const TRAFFIC_ROSTER: Omit<TrafficUnitSpec, 'id' | 'halfExtents'>[] = [
  // Main Loop Forward (LEFT lane, same direction as player spawn)
  { kind: 'auto', roadId: 'main', initialT: 0.028, dir: 1, lanePreference: 'slow', baseSpeedMs: 11.2, primaryColor: '#15803d', secondaryColor: '#facc15' },
  { kind: 'scooter', roadId: 'main', initialT: 0.075, dir: 1, lanePreference: 'slow', baseSpeedMs: 10.5, primaryColor: '#e2e8f0', secondaryColor: '#334155' },
  { kind: 'truck', roadId: 'main', initialT: 0.145, dir: 1, lanePreference: 'slow', baseSpeedMs: 14.2, primaryColor: '#ea580c', secondaryColor: '#facc15' },
  { kind: 'hatchback', roadId: 'main', initialT: 0.225, dir: 1, lanePreference: 'fast', baseSpeedMs: 16.5, primaryColor: '#cbd5e1', secondaryColor: '#1e293b' },
  { kind: 'bus', roadId: 'main', initialT: 0.325, dir: 1, lanePreference: 'slow', baseSpeedMs: 13.8, primaryColor: '#dc2626', secondaryColor: '#fef3c7' },
  { kind: 'motorcycle', roadId: 'main', initialT: 0.435, dir: 1, lanePreference: 'slow', baseSpeedMs: 13.2, primaryColor: '#1e293b', secondaryColor: '#b91c1c' },
  { kind: 'suv', roadId: 'main', initialT: 0.565, dir: 1, lanePreference: 'fast', baseSpeedMs: 22.0, primaryColor: '#f8fafc', secondaryColor: '#1f2937' },
  { kind: 'truck', roadId: 'main', initialT: 0.625, dir: 1, lanePreference: 'slow', baseSpeedMs: 15.6, primaryColor: '#d97706', secondaryColor: '#0284c7' },
  { kind: 'sedan', roadId: 'main', initialT: 0.715, dir: 1, lanePreference: 'fast', baseSpeedMs: 20.5, primaryColor: '#64748b', secondaryColor: '#0f172a' },
  { kind: 'suv', roadId: 'main', initialT: 0.768, dir: 1, lanePreference: 'fast', baseSpeedMs: 18.0, primaryColor: '#334155', secondaryColor: '#e2e8f0' },
  { kind: 'auto', roadId: 'main', initialT: 0.835, dir: 1, lanePreference: 'slow', baseSpeedMs: 9.8, primaryColor: '#eab308', secondaryColor: '#111827' },
  { kind: 'scooter', roadId: 'main', initialT: 0.895, dir: 1, lanePreference: 'slow', baseSpeedMs: 9.2, primaryColor: '#2563eb', secondaryColor: '#f8fafc' },
  { kind: 'hatchback', roadId: 'main', initialT: 0.955, dir: 1, lanePreference: 'fast', baseSpeedMs: 14.5, primaryColor: '#f8fafc', secondaryColor: '#334155' },

  // Main Loop Oncoming (RIGHT lane in spline tangent frame)
  { kind: 'bus', roadId: 'main', initialT: 0.055, dir: -1, lanePreference: 'slow', baseSpeedMs: 15.0, primaryColor: '#1d4ed8', secondaryColor: '#f8fafc' },
  { kind: 'sedan', roadId: 'main', initialT: 0.125, dir: -1, lanePreference: 'fast', baseSpeedMs: 17.5, primaryColor: '#e2e8f0', secondaryColor: '#1e293b' },
  { kind: 'motorcycle', roadId: 'main', initialT: 0.205, dir: -1, lanePreference: 'slow', baseSpeedMs: 13.8, primaryColor: '#0f172a', secondaryColor: '#dc2626' },
  { kind: 'truck', roadId: 'main', initialT: 0.295, dir: -1, lanePreference: 'slow', baseSpeedMs: 13.6, primaryColor: '#ca8a04', secondaryColor: '#b91c1c' },
  { kind: 'suv', roadId: 'main', initialT: 0.395, dir: -1, lanePreference: 'fast', baseSpeedMs: 16.4, primaryColor: '#334155', secondaryColor: '#e2e8f0' },
  { kind: 'hatchback', roadId: 'main', initialT: 0.495, dir: -1, lanePreference: 'fast', baseSpeedMs: 15.0, primaryColor: '#b91c1c', secondaryColor: '#1e293b' },
  { kind: 'truck', roadId: 'main', initialT: 0.595, dir: -1, lanePreference: 'slow', baseSpeedMs: 16.0, primaryColor: '#ea580c', secondaryColor: '#15803d' },
  { kind: 'bus', roadId: 'main', initialT: 0.675, dir: -1, lanePreference: 'slow', baseSpeedMs: 17.8, primaryColor: '#dc2626', secondaryColor: '#f8fafc' },
  { kind: 'suv', roadId: 'main', initialT: 0.745, dir: -1, lanePreference: 'fast', baseSpeedMs: 21.0, primaryColor: '#cbd5e1', secondaryColor: '#0f172a' },
  { kind: 'auto', roadId: 'main', initialT: 0.855, dir: -1, lanePreference: 'slow', baseSpeedMs: 9.8, primaryColor: '#15803d', secondaryColor: '#facc15' },
  { kind: 'motorcycle', roadId: 'main', initialT: 0.910, dir: -1, lanePreference: 'slow', baseSpeedMs: 10.4, primaryColor: '#1e293b', secondaryColor: '#2563eb' },
  { kind: 'scooter', roadId: 'main', initialT: 0.975, dir: -1, lanePreference: 'slow', baseSpeedMs: 10.0, primaryColor: '#dc2626', secondaryColor: '#f8fafc' },

  // Secondary Interconnected Roads (Rural Tea Link, Hill Valley Pass, Central Valley Road, Riverside Blvd)
  { kind: 'auto', roadId: 'rural-tea-link', initialT: 0.28, dir: 1, lanePreference: 'slow', baseSpeedMs: 10.2, primaryColor: '#15803d', secondaryColor: '#facc15' },
  { kind: 'hatchback', roadId: 'rural-tea-link', initialT: 0.72, dir: -1, lanePreference: 'fast', baseSpeedMs: 12.6, primaryColor: '#e2e8f0', secondaryColor: '#1e293b' },
  { kind: 'truck', roadId: 'hill-valley-connector', initialT: 0.35, dir: 1, lanePreference: 'slow', baseSpeedMs: 13.5, primaryColor: '#ea580c', secondaryColor: '#facc15' },
  { kind: 'suv', roadId: 'hill-valley-connector', initialT: 0.68, dir: -1, lanePreference: 'fast', baseSpeedMs: 15.8, primaryColor: '#1e293b', secondaryColor: '#cbd5e1' },
  { kind: 'sedan', roadId: 'central-valley-road', initialT: 0.32, dir: 1, lanePreference: 'fast', baseSpeedMs: 17.2, primaryColor: '#cbd5e1', secondaryColor: '#1e293b' },
  { kind: 'bus', roadId: 'central-valley-road', initialT: 0.74, dir: -1, lanePreference: 'slow', baseSpeedMs: 14.8, primaryColor: '#dc2626', secondaryColor: '#fef3c7' },
  { kind: 'scooter', roadId: 'riverside-boulevard', initialT: 0.25, dir: 1, lanePreference: 'slow', baseSpeedMs: 11.4, primaryColor: '#0284c7', secondaryColor: '#f8fafc' },
  { kind: 'suv', roadId: 'riverside-boulevard', initialT: 0.56, dir: -1, lanePreference: 'fast', baseSpeedMs: 15.6, primaryColor: '#f8fafc', secondaryColor: '#0f172a' },
  { kind: 'auto', roadId: 'riverside-boulevard', initialT: 0.82, dir: 1, lanePreference: 'slow', baseSpeedMs: 10.8, primaryColor: '#eab308', secondaryColor: '#111827' },
];

// Reusable math objects (zero GC)
const _p0 = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _orthoUp = new THREE.Vector3();
const _negFwd = new THREE.Vector3();
const _mat = new THREE.Matrix4();
const _targetQuat = new THREE.Quaternion();

export class IndianTrafficManager {
  public readonly units: TrafficUnitState[];

  constructor() {
    this.units = TRAFFIC_ROSTER.map((entry, idx) => {
      const spec: TrafficUnitSpec = {
        ...entry,
        id: idx,
        halfExtents: VEHICLE_EXTENTS[entry.kind],
      };
      const unit: TrafficUnitState = {
        spec,
        roadId: entry.roadId,
        dir: entry.dir,
        t: entry.initialT,
        currentSpeedMs: entry.baseSpeedMs,
        smoothedLateral: this.computeTargetLateral(
          entry.roadId,
          entry.initialT,
          entry.dir,
          entry.lanePreference,
        ),
        wheelSpin: 0,
        yieldTimer: 0,
        junctionBlendTimer: 0,
        position: new THREE.Vector3(),
        quaternion: new THREE.Quaternion(),
      };
      this.computeTransform(unit, 1.0);
      return unit;
    });
  }

  private computeTargetLateral(
    roadId: RoadId,
    t: number,
    dir: 1 | -1,
    lanePreference: 'slow' | 'fast',
  ): number {
    const s = roadSpline.getSampleAtT(t, roadId);
    const sign = dir === 1 ? -1 : 1; // LHT: forward on -right (LEFT), oncoming on +right (RIGHT)
    if (s.halfWidth > 8.0) {
      const mag = lanePreference === 'fast' ? 3.05 : 6.35;
      return sign * mag;
    }
    if (s.halfWidth > 6.0) {
      return sign * (lanePreference === 'slow' ? 3.2 : 2.5);
    }
    if (s.halfWidth < 4.4) {
      return sign * 1.9;
    }
    return sign * 2.5;
  }

  private computeTransform(unit: TrafficUnitState, slerpAlpha = 1.0) {
    const road = roadSpline.getRoad(unit.roadId);
    const samples = road.samples;
    const total = samples.length;

    let i0: number;
    let i1: number;
    let frac: number;
    if (road.closed) {
      const fIdx = (((unit.t % 1) + 1) % 1) * total;
      i0 = Math.floor(fIdx) % total;
      i1 = (i0 + 1) % total;
      frac = fIdx - Math.floor(fIdx);
    } else {
      const fIdx = Math.max(0, Math.min(total - 1, unit.t * (total - 1)));
      i0 = Math.min(total - 2, Math.floor(fIdx));
      i1 = i0 + 1;
      frac = fIdx - i0;
    }

    const s0 = samples[i0];
    const s1 = samples[i1];

    _p0.lerpVectors(s0.point, s1.point, frac);
    _fwd.lerpVectors(s0.tangent, s1.tangent, frac).normalize();
    _right.lerpVectors(s0.right, s1.right, frac).normalize();

    const dirSign = unit.dir;
    if (dirSign === -1) {
      _fwd.negate();
      _right.negate();
    }

    const latSign = unit.smoothedLateral;
    const baseRightX = dirSign === -1 ? -_right.x : _right.x;
    const baseRightZ = dirSign === -1 ? -_right.z : _right.z;

    unit.position.set(
      _p0.x + baseRightX * latSign,
      _p0.y,
      _p0.z + baseRightZ * latSign,
    );

    _orthoUp.crossVectors(_right, _fwd).normalize();
    _negFwd.copy(_fwd).negate();
    _mat.makeBasis(_right, _orthoUp, _negFwd);
    _targetQuat.setFromRotationMatrix(_mat);

    if (slerpAlpha >= 0.999) {
      unit.quaternion.copy(_targetQuat);
    } else {
      unit.quaternion.slerp(_targetQuat, slerpAlpha);
    }
  }

  public step(dt: number, playerPos: [number, number, number]) {
    const clampedDt = Math.min(dt, 0.05);

    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      u.yieldTimer = Math.max(0, u.yieldTimer - clampedDt);
      u.junctionBlendTimer = Math.max(0, u.junctionBlendTimer - clampedDt);

      const road = roadSpline.getRoad(u.roadId);
      const totalLen = road.totalLength;
      const s = roadSpline.getSampleAtT(u.t, u.roadId);

      let regionSpeedLimit = u.spec.baseSpeedMs;
      if (s.regionId === 'indian-town') {
        regionSpeedLimit = Math.min(regionSpeedLimit, 10.0);
      } else if (s.regionId === 'northeast-mountains' && Math.abs(s.curvature) > 0.055) {
        regionSpeedLimit = Math.min(regionSpeedLimit, 11.5);
      }

      // Yield cleanly when approaching or touching the player vehicle
      let desiredSpeed = regionSpeedLimit;
      let isContactBlocked = false;
      const dxP = playerPos[0] - u.position.x;
      const dyP = playerPos[1] - u.position.y;
      const dzP = playerPos[2] - u.position.z;
      const distPSq = dxP * dxP + dzP * dzP;
      if (distPSq < 484 && Math.abs(dyP) < 3.5) {
        const distP = Math.sqrt(distPSq);
        const fwdX = -2 * (u.quaternion.x * u.quaternion.z + u.quaternion.w * u.quaternion.y);
        const fwdZ = -(1 - 2 * (u.quaternion.x * u.quaternion.x + u.quaternion.y * u.quaternion.y));
        const forwardProj = dxP * fwdX + dzP * fwdZ;
        const sideProj = Math.abs(-dxP * fwdZ + dzP * fwdX);

        const contactForwardLim = u.spec.halfExtents[2] + 2.55;
        const contactSideLim = u.spec.halfExtents[0] + 1.45;
        if (Math.abs(forwardProj) < contactForwardLim && sideProj < contactSideLim) {
          u.yieldTimer = 1.4;
          u.currentSpeedMs = 0;
          desiredSpeed = 0;
          isContactBlocked = true;
        } else if (
          forwardProj > 0 &&
          forwardProj < u.spec.halfExtents[2] + 16 &&
          sideProj < u.spec.halfExtents[0] + 2.0
        ) {
          const stopDist = u.spec.halfExtents[2] + 5.0;
          desiredSpeed =
            distP < stopDist
              ? 0
              : regionSpeedLimit * Math.min(1, (distP - stopDist) / 11);
        }
      }

      if (u.yieldTimer > 0) {
        desiredSpeed = 0;
      }

      // Check proximity to traffic vehicle ahead on the same road & direction
      for (let j = 0; j < this.units.length; j++) {
        if (i === j) continue;
        const other = this.units[j];
        if (other.roadId !== u.roadId || other.dir !== u.dir) continue;
        let tDiff = (other.t - u.t) * u.dir;
        if (road.closed && tDiff < 0) tDiff += 1;
        const arcDist = tDiff * totalLen;
        const minGap = u.spec.halfExtents[2] + other.spec.halfExtents[2] + 5.5;
        if (
          arcDist > 0 &&
          arcDist < minGap + 12 &&
          Math.abs(other.smoothedLateral - u.smoothedLateral) < 1.8
        ) {
          desiredSpeed = Math.min(
            desiredSpeed,
            arcDist < minGap ? 0 : other.currentSpeedMs * 0.9,
          );
        }
      }

      if (isContactBlocked) {
        u.currentSpeedMs = 0;
      } else {
        const accelRate = desiredSpeed < u.currentSpeedMs ? 9.5 : 3.2;
        u.currentSpeedMs = THREE.MathUtils.damp(
          u.currentSpeedMs,
          desiredSpeed,
          accelRate,
          clampedDt,
        );
      }

      const dtArc = (u.currentSpeedMs * clampedDt) / totalLen;
      const nextT = u.t + dtArc * u.dir;

      if (road.closed) {
        u.t = ((nextT % 1) + 1) % 1;
        // Branch vehicles that merged onto main can hop back onto their home branch when passing its junction
        if (u.spec.roadId !== 'main' && u.junctionBlendTimer <= 0) {
          for (let jIdx = 0; jIdx < roadSpline.junctions.length; jIdx++) {
            const junc = roadSpline.junctions[jIdx];
            if (junc.branchId === u.spec.roadId && Math.abs(junc.mainT - u.t) < 0.005) {
              const branchStartPt = roadSpline.getSampleAtT(0, u.spec.roadId).point;
              const dxJ = branchStartPt.x - junc.x;
              const dzJ = branchStartPt.z - junc.z;
              const atStart = dxJ * dxJ + dzJ * dzJ < 4;
              u.roadId = u.spec.roadId;
              u.t = atStart ? 0.01 : 0.99;
              u.dir = atStart ? 1 : -1;
              u.junctionBlendTimer = 0.6;
              break;
            }
          }
        }
      } else if (nextT >= 1.0 || nextT <= 0.0) {
        // Reached junction endpoint of a secondary road -> transition smoothly onto main loop!
        const endPt = s.point;
        let bestMainT = 0;
        let bestD = Infinity;
        for (let jIdx = 0; jIdx < roadSpline.junctions.length; jIdx++) {
          const junc = roadSpline.junctions[jIdx];
          if (junc.branchId !== u.roadId) continue;
          const d = (junc.x - endPt.x) * (junc.x - endPt.x) + (junc.z - endPt.z) * (junc.z - endPt.z);
          if (d < bestD) {
            bestD = d;
            bestMainT = junc.mainT;
          }
        }
        u.roadId = 'main';
        u.t = bestMainT;
        u.junctionBlendTimer = 0.6;
      } else {
        u.t = nextT;
      }

      const targetLat = this.computeTargetLateral(
        u.roadId,
        u.t,
        u.dir,
        u.spec.lanePreference,
      );
      u.smoothedLateral = THREE.MathUtils.damp(
        u.smoothedLateral,
        targetLat,
        3.2,
        clampedDt,
      );
      u.wheelSpin -= (u.currentSpeedMs / 0.34) * clampedDt;

      const slerpAlpha =
        u.junctionBlendTimer > 0 ? 1 - Math.exp(-7.5 * clampedDt) : 1.0;
      this.computeTransform(u, slerpAlpha);
    }
  }
}
