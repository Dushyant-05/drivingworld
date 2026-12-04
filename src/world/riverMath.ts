export const RIVER_WATER_Y = 7.4;

export interface RiverQuery {
  inWater: boolean;
  isMainRiver: boolean;
  isStream: boolean;
  distToCenter: number;
  halfWidth: number;
  bankFactor: number; // 0..1 sandy riverbank blend
  bedTargetY: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function getMainRiverCenterZ(x: number): number {
  return (
    360 +
    Math.sin(x * 0.0021) * 140 +
    Math.cos(x * 0.00105 + 0.35) * 45
  );
}

export function getMainRiverHalfWidth(x: number): number {
  return 28 + Math.sin(x * 0.0042 + 0.7) * 5.5;
}

export function getStreamCenterX(z: number): number {
  return -275 + Math.sin(z * 0.0046 + 0.6) * 62;
}

export function getStreamHalfWidth(z: number): number {
  return 8.5 + Math.sin(z * 0.008) * 1.8;
}

export function queryRiver(x: number, z: number): RiverQuery {
  const riverZ = getMainRiverCenterZ(x);
  const riverHw = getMainRiverHalfWidth(x);
  // Estimate orthogonal distance to river centerline using slope dz/dx
  const dzdx =
    0.0021 * Math.cos(x * 0.0021) * 140 -
    0.00105 * Math.sin(x * 0.00105 + 0.35) * 45;
  const invSlope = 1 / Math.sqrt(1 + dzdx * dzdx);
  const riverDist = Math.abs(z - riverZ) * invSlope;

  let streamDist = Infinity;
  let streamHw = 8.5;
  if (z >= -430 && z <= riverZ + 12) {
    const sx = getStreamCenterX(z);
    streamHw = getStreamHalfWidth(z);
    const dxdz = 0.0046 * Math.cos(z * 0.0046 + 0.6) * 62;
    const invStreamSlope = 1 / Math.sqrt(1 + dxdz * dxdz);
    streamDist = Math.abs(x - sx) * invStreamSlope;
    // Fade stream width smoothly near foothill spring source (-430..-380)
    if (z < -380) {
      const fade = smoothstep(-430, -380, z);
      streamHw *= fade;
      if (fade < 0.15) streamDist = Infinity;
    }
  }

  const useMain = riverDist / riverHw <= streamDist / streamHw;
  const distToCenter = useMain ? riverDist : streamDist;
  const halfWidth = useMain ? riverHw : streamHw;

  const bankSpan = useMain ? 24 : 9;
  const bankFactor =
    1 - smoothstep(halfWidth * 0.85, halfWidth + bankSpan, distToCenter);
  const channelBowl =
    1 - smoothstep(halfWidth * 0.52, halfWidth + (useMain ? 12 : 5), distToCenter);
  const bedDepth = useMain ? 2.85 : 1.75;

  return {
    inWater: distToCenter < halfWidth,
    isMainRiver: useMain && distToCenter < riverHw + 24,
    isStream: !useMain && distToCenter < streamHw + 9,
    distToCenter,
    halfWidth,
    bankFactor,
    bedTargetY: RIVER_WATER_Y - bedDepth * channelBowl + (1 - channelBowl) * 0.6,
  };
}
