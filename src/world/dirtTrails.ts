import * as THREE from 'three';

export interface DirtTrailSample {
  trailId: string;
  x: number;
  y: number;
  z: number;
  tangentX: number;
  tangentZ: number;
  rightX: number;
  rightZ: number;
  halfWidth: number;
  shoulderWidth: number;
  t: number;
}

export interface DirtTrailQueryResult {
  distance: number;
  signedLateral: number;
  trailY: number;
  halfWidth: number;
  shoulderWidth: number;
  isOnTrail: boolean;
  isInShoulder: boolean;
  blendWeight: number;
}

export function createDirtTrailQueryResult(): DirtTrailQueryResult {
  return {
    distance: Infinity,
    signedLateral: 0,
    trailY: 0,
    halfWidth: 2.7,
    shoulderWidth: 11.0,
    isOnTrail: false,
    isInShoulder: false,
    blendWeight: 0,
  };
}

interface TrailControlSpec {
  id: string;
  halfWidth: number;
  shoulderWidth: number;
  points: [number, number, number][];
}

// Three scenic, physically driveable mountain & foothill dirt tracks branching cleanly off paved roads:
// 1. Meghalaya Ridge Trail: climbs from Foothill Transition across a grassy ridge plateau & reconnects near Summit Overlook
// 2. Karbi Foothill Loop: winds from Foothill Valley Pass across rolling forested hillocks & gentle meadows
// 3. Khasi Tea-Ridge Track: ascends smoothly from Upper Tea Estate terraces up to the Western Foothill Curve
const DIRT_TRAIL_SPECS: TrailControlSpec[] = [
  {
    id: 'meghalaya-ridge-trail',
    halfWidth: 3.0,
    shoulderWidth: 26.0,
    points: [
      [-180.5, 43.1, -1177.7],
      [-145.0, 56.0, -1210.0],
      [-85.0, 68.0, -1270.0],
      [0.0, 76.0, -1340.0],
      [110.0, 82.0, -1365.0],
      [220.0, 81.0, -1315.0],
      [310.0, 67.0, -1205.0],
      [372.0, 54.2, -1096.0],
    ],
  },
  {
    id: 'karbi-foothill-track',
    halfWidth: 2.9,
    shoulderWidth: 24.0,
    points: [
      [115, 25.0, -810],
      [175, 28.0, -720],
      [255, 32.0, -605],
      [410, 38.0, -545],
      [565, 44.0, -560],
      [660, 38.0, -592],
      [710, 21.0, -610],
    ],
  },
  {
    id: 'khasi-tea-ridge-track',
    halfWidth: 2.85,
    shoulderWidth: 22.0,
    points: [
      [-652, 17.3, -660],
      [-745, 24.0, -735],
      [-805, 30.0, -845],
      [-760, 36.0, -960],
      [-665, 34.0, -996],
      [-580, 27.5, -990],
    ],
  },
];

const TRAIL_GRID_CELL = 45;

function gridKey(gx: number, gz: number): number {
  return (gx + 2048) * 4096 + (gz + 2048);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

class DirtTrailNetwork {
  public readonly trails: DirtTrailSample[][] = [];
  private readonly allSamples: DirtTrailSample[] = [];
  private readonly spatialGrid = new Map<number, number[]>();
  private minX = Infinity;
  private maxX = -Infinity;
  private minZ = Infinity;
  private maxZ = -Infinity;

  constructor(getBaseHeightXZ?: (x: number, z: number) => number) {
    for (const spec of DIRT_TRAIL_SPECS) {
      const curve = new THREE.CatmullRomCurve3(
        spec.points.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
        false,
        'centripetal',
        0.5,
      );
      const len = curve.getLength();
      const count = Math.max(90, Math.ceil(len / 3.5));
      const rawPts: THREE.Vector3[] = [];
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const p = curve.getPointAt(t);
        if (getBaseHeightXZ) {
          // Anchor endpoints smoothly to paved road junction elevations, follow true natural ridges mid-trail
          const endBlend = Math.min(smoothstep(0.02, 0.24, t), 1 - smoothstep(0.76, 0.98, t));
          const natY = getBaseHeightXZ(p.x, p.z);
          p.y = THREE.MathUtils.lerp(p.y, natY, endBlend);
        }
        rawPts.push(p);
      }

      // Enforce driveable longitudinal grade <= ~11.8 deg (0.21) via bidirectional slope limiter + multi-pass smoothing
      const smoothedY = rawPts.map((p) => p.y);
      const maxGrade = 0.21;
      for (let lim = 0; lim < 3; lim++) {
        for (let i = 1; i < count - 1; i++) {
          const ds = Math.hypot(rawPts[i].x - rawPts[i - 1].x, rawPts[i].z - rawPts[i - 1].z);
          const maxStep = ds * maxGrade;
          smoothedY[i] = Math.max(smoothedY[i - 1] - maxStep, Math.min(smoothedY[i - 1] + maxStep, smoothedY[i]));
        }
        for (let i = count - 2; i >= 1; i--) {
          const ds = Math.hypot(rawPts[i + 1].x - rawPts[i].x, rawPts[i + 1].z - rawPts[i].z);
          const maxStep = ds * maxGrade;
          smoothedY[i] = Math.max(smoothedY[i + 1] - maxStep, Math.min(smoothedY[i + 1] + maxStep, smoothedY[i]));
        }
      }
      for (let pass = 0; pass < 10; pass++) {
        const nextY = [...smoothedY];
        for (let i = 2; i < count - 2; i++) {
          nextY[i] =
            smoothedY[i - 2] * 0.15 +
            smoothedY[i - 1] * 0.22 +
            smoothedY[i] * 0.26 +
            smoothedY[i + 1] * 0.22 +
            smoothedY[i + 2] * 0.15;
        }
        for (let i = 1; i < count - 1; i++) {
          smoothedY[i] = nextY[i];
        }
      }
      for (let i = 0; i < count; i++) {
        rawPts[i].y = smoothedY[i];
      }

      const trailSamples: DirtTrailSample[] = [];
      for (let i = 0; i < count; i++) {
        const prev = rawPts[Math.max(0, i - 1)];
        const next = rawPts[Math.min(count - 1, i + 1)];
        const dx = next.x - prev.x;
        const dz = next.z - prev.z;
        const horizLen = Math.hypot(dx, dz) || 1;
        const tx = dx / horizLen;
        const tz = dz / horizLen;
        const rx = -tz;
        const rz = tx;

        const sample: DirtTrailSample = {
          trailId: spec.id,
          x: rawPts[i].x,
          y: rawPts[i].y,
          z: rawPts[i].z,
          tangentX: tx,
          tangentZ: tz,
          rightX: rx,
          rightZ: rz,
          halfWidth: spec.halfWidth,
          shoulderWidth: spec.shoulderWidth,
          t: i / (count - 1),
        };
        trailSamples.push(sample);
        const pad = spec.halfWidth + spec.shoulderWidth + 2;
        if (sample.x - pad < this.minX) this.minX = sample.x - pad;
        if (sample.x + pad > this.maxX) this.maxX = sample.x + pad;
        if (sample.z - pad < this.minZ) this.minZ = sample.z - pad;
        if (sample.z + pad > this.maxZ) this.maxZ = sample.z + pad;

        const globalIdx = this.allSamples.length;
        this.allSamples.push(sample);

        const gx = Math.floor(sample.x / TRAIL_GRID_CELL);
        const gz = Math.floor(sample.z / TRAIL_GRID_CELL);
        const key = gridKey(gx, gz);
        let bucket = this.spatialGrid.get(key);
        if (!bucket) {
          bucket = [];
          this.spatialGrid.set(key, bucket);
        }
        bucket.push(globalIdx);
      }
      this.trails.push(trailSamples);
    }
  }

  public queryXZInto(x: number, z: number, out: DirtTrailQueryResult): DirtTrailQueryResult {
    if (x < this.minX || x > this.maxX || z < this.minZ || z > this.maxZ) {
      out.distance = Infinity;
      out.signedLateral = 0;
      out.trailY = 0;
      out.isOnTrail = false;
      out.isInShoulder = false;
      out.blendWeight = 0;
      return out;
    }

    const gx = Math.floor(x / TRAIL_GRID_CELL);
    const gz = Math.floor(z / TRAIL_GRID_CELL);

    let bestIdx = -1;
    let bestDistSq = Infinity;

    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const bucket = this.spatialGrid.get(gridKey(gx + ox, gz + oz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const idx = bucket[i];
          const s = this.allSamples[idx];
          const dx = x - s.x;
          const dz = z - s.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestIdx = idx;
          }
        }
      }
    }

    if (bestIdx < 0) {
      out.distance = Infinity;
      out.signedLateral = 0;
      out.trailY = 0;
      out.isOnTrail = false;
      out.isInShoulder = false;
      out.blendWeight = 0;
      return out;
    }

    const s = this.allSamples[bestIdx];
    const dist = Math.sqrt(bestDistSq);
    const dx = x - s.x;
    const dz = z - s.z;
    const signedLateral = dx * s.rightX + dz * s.rightZ;
    const totalRange = s.halfWidth + s.shoulderWidth;

    if (dist >= totalRange) {
      out.distance = dist;
      out.signedLateral = signedLateral;
      out.trailY = s.y;
      out.halfWidth = s.halfWidth;
      out.shoulderWidth = s.shoulderWidth;
      out.isOnTrail = false;
      out.isInShoulder = false;
      out.blendWeight = 0;
      return out;
    }

    // Refine height smoothly between neighbor samples along trail tangent
    const along = dx * s.tangentX + dz * s.tangentZ;
    const segLen = 3.5;
    let trailY = s.y;
    if (along > 0 && bestIdx + 1 < this.allSamples.length && this.allSamples[bestIdx + 1].trailId === s.trailId) {
      trailY = THREE.MathUtils.lerp(s.y, this.allSamples[bestIdx + 1].y, Math.min(1, along / segLen));
    } else if (along < 0 && bestIdx - 1 >= 0 && this.allSamples[bestIdx - 1].trailId === s.trailId) {
      trailY = THREE.MathUtils.lerp(s.y, this.allSamples[bestIdx - 1].y, Math.min(1, -along / segLen));
    }

    // Slight natural drainage crown/camber on dirt track (-0.04m edges, +0.02m center hump)
    const rutFactor = Math.max(0, 1 - Math.abs(Math.abs(signedLateral) - 0.88) / 0.55);
    const trailCamperY = trailY - rutFactor * 0.045;

    const blendWeight = 1 - smoothstep(s.halfWidth, totalRange, dist);
    out.distance = dist;
    out.signedLateral = signedLateral;
    out.trailY = trailCamperY;
    out.halfWidth = s.halfWidth;
    out.shoulderWidth = s.shoulderWidth;
    out.isOnTrail = dist <= s.halfWidth + 0.35;
    out.isInShoulder = dist <= s.halfWidth + 2.8;
    out.blendWeight = blendWeight;
    return out;
  }
}

let cachedDirtTrails: DirtTrailNetwork | null = null;

export function getDirtTrailNetwork(
  getBaseHeightXZ?: (x: number, z: number) => number,
): DirtTrailNetwork {
  if (!cachedDirtTrails) {
    cachedDirtTrails = new DirtTrailNetwork(getBaseHeightXZ);
  }
  return cachedDirtTrails;
}
