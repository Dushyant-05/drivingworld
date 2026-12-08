'use client';

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { createFoliageTextureSet } from '@/src/systems/proceduralTextures';
import type { GraphicsQuality, VehicleTelemetry } from '@/src/types/game';
import {
  getWorldPropsData,
  type FloraInstanceData,
  type RockInstanceData,
} from '@/src/world/worldData';
import { WORLD_BOUNDS } from '@/src/world/terrainGeometry';
import { ATMOS_HAZE_GLSL_PARS } from '@/src/world/atmosphere';

interface FoliageInstancedProps {
  telemetryRef: React.MutableRefObject<VehicleTelemetry | null>;
  graphicsQuality: GraphicsQuality;
  isMobile?: boolean;
}

const CELL_SIZE = 200;
const GRID_COLS = Math.ceil(WORLD_BOUNDS.size / CELL_SIZE);
const GRID_ROWS = Math.ceil(WORLD_BOUNDS.size / CELL_SIZE);

interface SpatialFloraIndex {
  count: number;
  matrices: Float32Array;
  colors: Float32Array;
  posX: Float32Array;
  posZ: Float32Array;
  cells: Map<number, number[]>;
}

function getGridCell(x: number, z: number): [number, number] {
  const cx = Math.max(0, Math.min(GRID_COLS - 1, Math.floor((x - WORLD_BOUNDS.minX) / CELL_SIZE)));
  const cz = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor((z - WORLD_BOUNDS.minZ) / CELL_SIZE)));
  return [cx, cz];
}

function buildSpatialFloraIndex(items: FloraInstanceData[]): SpatialFloraIndex {
  const count = items.length;
  const matrices = new Float32Array(count * 16);
  const colors = new Float32Array(count * 3);
  const posX = new Float32Array(count);
  const posZ = new Float32Array(count);
  const cells = new Map<number, number[]>();

  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';
  for (let i = 0; i < count; i++) {
    const it = items[i];
    dummy.position.set(it.position[0], it.position[1], it.position[2]);
    dummy.rotation.set(it.tiltX ?? 0, it.rotationY, it.tiltZ ?? 0);
    dummy.scale.set(it.scale, it.scaleY ?? it.scale, it.scale);
    dummy.updateMatrix();
    matrices.set(dummy.matrix.elements, i * 16);

    colors[i * 3] = it.tint[0];
    colors[i * 3 + 1] = it.tint[1];
    colors[i * 3 + 2] = it.tint[2];

    posX[i] = it.position[0];
    posZ[i] = it.position[2];

    const [cx, cz] = getGridCell(it.position[0], it.position[2]);
    const key = cz * GRID_COLS + cx;
    let list = cells.get(key);
    if (!list) {
      list = [];
      cells.set(key, list);
    }
    list.push(i);
  }

  return { count, matrices, colors, posX, posZ, cells };
}

function ensureInstanceColor(mesh: THREE.InstancedMesh, capacity: number) {
  if (!mesh.instanceColor || mesh.instanceColor.count < capacity) {
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  }
}

function updateInstancedRange(
  index: SpatialFloraIndex,
  px: number,
  pz: number,
  minDist: number,
  maxDist: number,
  densityMod: number,
  primaryMesh: THREE.InstancedMesh | null,
  secondaryMesh: THREE.InstancedMesh | null,
  tintSecondary = true,
) {
  if (!primaryMesh && !secondaryMesh) return;
  if (index.count === 0) {
    if (primaryMesh) primaryMesh.count = 0;
    if (secondaryMesh) secondaryMesh.count = 0;
    return;
  }

  if (primaryMesh) ensureInstanceColor(primaryMesh, index.count);
  if (secondaryMesh) ensureInstanceColor(secondaryMesh, index.count);

  const minSq = minDist * minDist;
  const maxSq = maxDist * maxDist;

  const minCx = Math.max(0, Math.floor((px - maxDist - WORLD_BOUNDS.minX) / CELL_SIZE));
  const maxCx = Math.min(GRID_COLS - 1, Math.floor((px + maxDist - WORLD_BOUNDS.minX) / CELL_SIZE));
  const minCz = Math.max(0, Math.floor((pz - maxDist - WORLD_BOUNDS.minZ) / CELL_SIZE));
  const maxCz = Math.min(GRID_ROWS - 1, Math.floor((pz + maxDist - WORLD_BOUNDS.minZ) / CELL_SIZE));

  const pMat = primaryMesh ? (primaryMesh.instanceMatrix.array as Float32Array) : null;
  const pCol =
    primaryMesh && !secondaryMesh && tintSecondary && primaryMesh.instanceColor
      ? (primaryMesh.instanceColor.array as Float32Array)
      : null;
  const sMat = secondaryMesh ? (secondaryMesh.instanceMatrix.array as Float32Array) : null;
  const sCol =
    secondaryMesh && tintSecondary && secondaryMesh.instanceColor
      ? (secondaryMesh.instanceColor.array as Float32Array)
      : null;

  let outCount = 0;
  const stepStride = densityMod >= 0.99 ? 1 : densityMod >= 0.65 ? 3 : 2;
  const keepMod = densityMod >= 0.99 ? 1 : densityMod >= 0.65 ? 2 : 1;

  for (let cz = minCz; cz <= maxCz; cz++) {
    for (let cx = minCx; cx <= maxCx; cx++) {
      const list = index.cells.get(cz * GRID_COLS + cx);
      if (!list) continue;
      for (let k = 0; k < list.length; k++) {
        const idx = list[k];
        if (stepStride > 1 && idx % stepStride >= keepMod) continue;

        const dx = index.posX[idx] - px;
        const dz = index.posZ[idx] - pz;
        const dSq = dx * dx + dz * dz;
        if (dSq < minSq || dSq > maxSq) continue;

        const srcMatOff = idx * 16;
        const dstMatOff = outCount * 16;
        if (pMat) {
          for (let m = 0; m < 16; m++) pMat[dstMatOff + m] = index.matrices[srcMatOff + m];
        }
        if (sMat) {
          for (let m = 0; m < 16; m++) sMat[dstMatOff + m] = index.matrices[srcMatOff + m];
        }

        const srcColOff = idx * 3;
        const dstColOff = outCount * 3;
        if (pCol) {
          pCol[dstColOff] = index.colors[srcColOff];
          pCol[dstColOff + 1] = index.colors[srcColOff + 1];
          pCol[dstColOff + 2] = index.colors[srcColOff + 2];
        }
        if (sCol) {
          sCol[dstColOff] = index.colors[srcColOff];
          sCol[dstColOff + 1] = index.colors[srcColOff + 1];
          sCol[dstColOff + 2] = index.colors[srcColOff + 2];
        }

        outCount++;
      }
    }
  }

  if (primaryMesh) {
    primaryMesh.count = outCount;
    primaryMesh.instanceMatrix.needsUpdate = true;
    if (pCol && primaryMesh.instanceColor) primaryMesh.instanceColor.needsUpdate = true;
  }
  if (secondaryMesh) {
    secondaryMesh.count = outCount;
    secondaryMesh.instanceMatrix.needsUpdate = true;
    if (sCol && secondaryMesh.instanceColor) secondaryMesh.instanceColor.needsUpdate = true;
  }
}

function mergeGeometriesWithUV(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map((g) => {
    const nonIdx = g.index ? g.toNonIndexed() : g.clone();
    if (!nonIdx.attributes.normal) {
      nonIdx.computeVertexNormals();
    }
    if (!nonIdx.attributes.uv) {
      const cnt = nonIdx.attributes.position.count;
      nonIdx.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(cnt * 2), 2));
    }
    return nonIdx;
  });

  let totalVerts = 0;
  for (const g of normalized) {
    totalVerts += g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  let offset = 0;
  for (const g of normalized) {
    const pos = g.attributes.position.array as Float32Array;
    const norm = g.attributes.normal.array as Float32Array;
    const uv = g.attributes.uv.array as Float32Array;
    positions.set(pos, offset * 3);
    normals.set(norm, offset * 3);
    uvs.set(uv, offset * 2);
    offset += g.attributes.position.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return merged;
}

function applySphericalNormals(
  geo: THREE.BufferGeometry,
  centerX: number,
  centerY: number,
  centerZ: number,
) {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.set(
      pos.getX(i) - centerX,
      (pos.getY(i) - centerY) * 0.82 + 0.42,
      pos.getZ(i) - centerZ,
    ).normalize();
    norm.setXYZ(i, v.x, v.y, v.z);
  }
  norm.needsUpdate = true;
}

function createLeafCardCluster(
  clusters: { x: number; y: number; z: number; size: number }[],
  canopyCenter: [number, number, number] = [0, 4.6, 0],
): THREE.BufferGeometry {
  const cards: THREE.BufferGeometry[] = [];
  for (let cIdx = 0; cIdx < clusters.length; cIdx++) {
    const c = clusters[cIdx];
    const yawOffset = (cIdx * 1.37) % (Math.PI * 2);
    const angles = [0, Math.PI * 0.28, Math.PI * 0.62, Math.PI * 0.88];
    for (let i = 0; i < angles.length; i++) {
      const sizeScale = 0.86 + (((cIdx * 7 + i * 5) % 9) / 8) * 0.28;
      const w = c.size * sizeScale;
      const h = c.size * (0.82 + (((cIdx * 3 + i * 7) % 7) / 6) * 0.24);
      const p = new THREE.PlaneGeometry(w, h, 2, 2);
      const pos = p.attributes.position;
      const halfW = w * 0.5;
      const halfH = h * 0.5;
      for (let v = 0; v < pos.count; v++) {
        const vx = pos.getX(v) / halfW;
        const vy = pos.getY(v) / halfH;
        const r2 = vx * vx + vy * vy;
        pos.setZ(v, -r2 * c.size * 0.13 + (vy > 0 ? -vy * c.size * 0.04 : 0));
      }
      p.computeVertexNormals();
      p.rotateX((i - 1.5) * 0.36 + ((cIdx % 3) - 1) * 0.11);
      p.rotateZ(((i + cIdx) % 2 === 0 ? 1 : -1) * 0.17);
      p.rotateY(angles[i] + yawOffset);
      p.translate(c.x, c.y + ((i % 2) - 0.5) * c.size * 0.08, c.z);
      cards.push(p);
    }
    const top = new THREE.PlaneGeometry(c.size * 0.98, c.size * 0.94, 2, 2);
    const topPos = top.attributes.position;
    const tHalf = c.size * 0.49;
    for (let v = 0; v < topPos.count; v++) {
      const vx = topPos.getX(v) / tHalf;
      const vy = topPos.getY(v) / tHalf;
      topPos.setZ(v, (1 - (vx * vx + vy * vy) * 0.52) * c.size * 0.19);
    }
    top.computeVertexNormals();
    top.rotateX(-Math.PI * 0.42 + ((cIdx % 3) - 1) * 0.08);
    top.rotateY(yawOffset * 0.65);
    top.translate(c.x, c.y + c.size * 0.19, c.z);
    cards.push(top);
  }
  const merged = mergeGeometriesWithUV(cards);
  applySphericalNormals(merged, canopyCenter[0], canopyCenter[1], canopyCenter[2]);
  return merged;
}

function createConiferBoughCluster(
  tiers: { y: number; r: number; size: number; count: number; droop: number }[],
  canopyCenterY: number,
): THREE.BufferGeometry {
  const cards: THREE.BufferGeometry[] = [];
  for (let t = 0; t < tiers.length; t++) {
    const tier = tiers[t];
    // Asymmetric core crown card tilted gently so vertical crown reads natural & unbroken
    const core = new THREE.PlaneGeometry(tier.size * 0.92, tier.size * 0.9, 2, 2);
    core.rotateX(-Math.PI * 0.3 + ((t % 3) - 1) * 0.06);
    core.rotateY(t * 1.28);
    core.translate(((t % 2) - 0.5) * 0.18, tier.y + 0.34, (((t + 1) % 2) - 0.5) * 0.16);
    cards.push(core);

    for (let k = 0; k < tier.count; k++) {
      // Deterministic irregular gaps so lower/mid conifer whorls aren't uniform geometric rings
      const hash = (t * 17 + k * 29) % 19;
      if (tier.count >= 4 && t > 0 && t < tiers.length - 1 && hash === 0) continue;

      const jitterAng = ((t * 7 + k * 13) % 11) * 0.068 - 0.32;
      const jitterY = ((t * 5 + k * 3) % 7) * 0.075 - 0.22;
      const sizeVar = 0.84 + (((t * 11 + k * 7) % 9) / 8) * 0.34;
      const ang = (k / tier.count) * Math.PI * 2 + t * 0.98 + jitterAng;
      const boughLen = tier.size * 0.94 * sizeVar;
      const bough = new THREE.PlaneGeometry(tier.size * 0.88 * sizeVar, boughLen, 2, 3);
      const pos = bough.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        const ly = pos.getY(v) + boughLen * 0.5;
        const frac = ly / boughLen;
        const lx = pos.getX(v);
        // Arch bough outward from trunk, lift mid-span slightly, and droop naturally at tips
        const archZ = frac * boughLen * 0.94;
        const archY =
          Math.sin(frac * Math.PI * 0.68) * 0.22 - frac * frac * tier.droop * (0.85 + (hash % 3) * 0.15);
        const cupY = -Math.abs(lx) * 0.16;
        pos.setY(v, archY + cupY);
        pos.setZ(v, archZ);
      }
      bough.computeVertexNormals();
      bough.rotateZ(((k + t) % 2 === 0 ? 1 : -1) * 0.09);
      bough.rotateY(ang);
      bough.translate(
        Math.cos(ang) * tier.r * 0.28,
        tier.y + jitterY,
        Math.sin(ang) * tier.r * 0.28,
      );
      cards.push(bough);
    }
  }
  const merged = mergeGeometriesWithUV(cards);
  applySphericalNormals(merged, 0, canopyCenterY, 0);
  return merged;
}

function createFarCanopyLODGeo(
  centerY: number,
  width: number,
  height: number,
): THREE.BufferGeometry {
  const p1 = new THREE.PlaneGeometry(width, height);
  p1.translate(0, centerY, 0);
  const p2 = new THREE.PlaneGeometry(width, height);
  p2.rotateY(Math.PI * 0.5);
  p2.translate(0, centerY, 0);
  const cap = new THREE.PlaneGeometry(width * 0.92, width * 0.92);
  cap.rotateX(-Math.PI * 0.5);
  cap.translate(0, centerY + height * 0.14, 0);
  const merged = mergeGeometriesWithUV([p1, p2, cap]);
  applySphericalNormals(merged, 0, centerY - height * 0.15, 0);
  return merged;
}

function createTaperedBranch(
  points: THREE.Vector3[],
  rBottom: number,
  rTop: number,
  tubularSegs = 7,
  radialSegs = 6,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, tubularSegs, 1, radialSegs, false);
  const pos = geo.attributes.position;
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const ringVerts = radialSegs + 1;
  const pt = new THREE.Vector3();
  const center = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const flare = t < 0.22 ? Math.pow(1 - t / 0.22, 1.35) * rBottom * 0.52 : 0;
    const baseRadius = rBottom * (1 - t) + rTop * t + flare;
    curve.getPointAt(t, center);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    for (let j = 0; j < ringVerts; j++) {
      const idx = i * ringVerts + j;
      const theta = (j / radialSegs) * Math.PI * 2;
      const buttress =
        t < 0.24 && rBottom > 0.2
          ? 1 + 0.34 * (1 - t / 0.24) * Math.cos(theta * 4 + rBottom * 11.0 + t * 2.0)
          : 1.0;
      const barkRib = 1 + 0.055 * Math.sin(theta * 5 + t * 14.0);
      const radius = baseRadius * buttress * barkRib;
      const sin = Math.sin(theta);
      const cos = -Math.cos(theta);
      pt.copy(center)
        .addScaledVector(N, cos * radius)
        .addScaledVector(B, sin * radius);
      pos.setXYZ(idx, pt.x, pt.y, pt.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function buildBroadleafTreeGeos() {
  const trunkParts: THREE.BufferGeometry[] = [
    createTaperedBranch(
      [
        new THREE.Vector3(0, -0.18, 0),
        new THREE.Vector3(0.11, 1.15, 0.06),
        new THREE.Vector3(-0.08, 2.38, -0.05),
        new THREE.Vector3(0.08, 3.7, 0.04),
      ],
      0.46,
      0.19,
      8,
      7,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.0, 2.45, 0.0),
        new THREE.Vector3(-0.92, 3.45, 0.52),
        new THREE.Vector3(-1.92, 4.35, 0.96),
      ],
      0.17,
      0.045,
      5,
      5,
    ),
    // Secondary fork off left primary limb
    createTaperedBranch(
      [
        new THREE.Vector3(-0.92, 3.45, 0.52),
        new THREE.Vector3(-1.18, 4.42, -0.12),
        new THREE.Vector3(-1.38, 5.18, -0.58),
      ],
      0.09,
      0.03,
      4,
      4,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.02, 2.75, 0.0),
        new THREE.Vector3(0.95, 3.62, -0.46),
        new THREE.Vector3(1.85, 4.45, -0.78),
      ],
      0.16,
      0.045,
      5,
      5,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.95, 3.62, -0.46),
        new THREE.Vector3(1.38, 4.65, 0.24),
        new THREE.Vector3(1.65, 5.38, 0.72),
      ],
      0.085,
      0.03,
      4,
      4,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.0, 2.95, 0.02),
        new THREE.Vector3(0.3, 3.85, 0.96),
        new THREE.Vector3(0.58, 4.5, 1.72),
      ],
      0.15,
      0.045,
      5,
      5,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.04, 3.25, -0.02),
        new THREE.Vector3(-0.34, 4.35, -0.98),
        new THREE.Vector3(-0.72, 5.18, -1.65),
      ],
      0.14,
      0.04,
      5,
      5,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.05, 3.45, 0.02),
        new THREE.Vector3(0.24, 4.82, 0.16),
        new THREE.Vector3(0.42, 5.82, 0.25),
      ],
      0.13,
      0.038,
      4,
      5,
    ),
  ];

  // Asymmetrical multi-lobed crown silhouette with natural gaps
  const leaves = createLeafCardCluster(
    [
      { x: 0.12, y: 5.25, z: 0.06, size: 4.15 },
      { x: -1.92, y: 4.42, z: 0.96, size: 3.35 },
      { x: -1.35, y: 5.22, z: -0.58, size: 2.75 },
      { x: 1.85, y: 4.55, z: -0.78, size: 3.25 },
      { x: 1.62, y: 5.42, z: 0.72, size: 2.65 },
      { x: 0.58, y: 4.45, z: 1.72, size: 3.05 },
      { x: -0.74, y: 5.12, z: -1.62, size: 3.1 },
      { x: 0.42, y: 6.28, z: 0.28, size: 2.95 },
      { x: -0.82, y: 5.78, z: 0.58, size: 2.55 },
    ],
    [0.05, 5.0, 0.05],
  );

  return {
    trunk: mergeGeometriesWithUV(trunkParts),
    leaves,
    farCanopy: createFarCanopyLODGeo(5.0, 6.6, 5.3),
  };
}

function buildBroadleafSpreadGeos() {
  // Wide gnarled mountain oak / fig with heavy asymmetrical primary & secondary forks
  const trunkParts: THREE.BufferGeometry[] = [
    createTaperedBranch(
      [
        new THREE.Vector3(0, -0.18, 0),
        new THREE.Vector3(-0.16, 1.0, 0.09),
        new THREE.Vector3(0.12, 2.15, -0.07),
        new THREE.Vector3(0.02, 3.25, 0.04),
      ],
      0.54,
      0.26,
      8,
      7,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.04, 2.2, 0.02),
        new THREE.Vector3(-1.22, 3.22, 0.68),
        new THREE.Vector3(-2.45, 3.92, 1.18),
        new THREE.Vector3(-3.12, 4.48, 1.42),
      ],
      0.21,
      0.05,
      6,
      5,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.04, 2.45, -0.02),
        new THREE.Vector3(1.25, 3.45, -0.62),
        new THREE.Vector3(2.42, 4.28, -1.12),
      ],
      0.19,
      0.05,
      5,
      5,
    ),
    // Secondary forks off spreading east limb
    createTaperedBranch(
      [
        new THREE.Vector3(1.25, 3.45, -0.62),
        new THREE.Vector3(1.58, 4.65, 0.22),
        new THREE.Vector3(1.85, 5.45, 0.85),
      ],
      0.10,
      0.032,
      4,
      4,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.0, 2.75, 0.04),
        new THREE.Vector3(0.36, 3.82, 1.22),
        new THREE.Vector3(0.72, 4.68, 2.15),
      ],
      0.17,
      0.045,
      5,
      5,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(-0.02, 2.95, -0.04),
        new THREE.Vector3(-0.52, 4.18, -1.08),
        new THREE.Vector3(-0.88, 5.15, -1.85),
      ],
      0.16,
      0.045,
      5,
      5,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(-1.22, 3.22, 0.68),
        new THREE.Vector3(-1.65, 4.62, 0.1),
        new THREE.Vector3(-1.95, 5.48, -0.32),
      ],
      0.12,
      0.035,
      4,
      5,
    ),
  ];

  const leaves = createLeafCardCluster(
    [
      { x: -2.98, y: 4.58, z: 1.38, size: 3.55 },
      { x: 2.38, y: 4.38, z: -1.08, size: 3.45 },
      { x: 1.82, y: 5.45, z: 0.85, size: 2.95 },
      { x: 0.74, y: 4.78, z: 2.12, size: 3.2 },
      { x: -0.9, y: 5.24, z: -1.82, size: 3.3 },
      { x: -1.82, y: 5.52, z: -0.22, size: 3.1 },
      { x: 0.42, y: 5.95, z: 0.25, size: 3.8 },
      { x: 1.25, y: 5.25, z: -0.25, size: 2.65 },
    ],
    [-0.1, 5.0, 0.05],
  );

  return {
    trunk: mergeGeometriesWithUV(trunkParts),
    leaves,
    farCanopy: createFarCanopyLODGeo(5.0, 7.5, 4.9),
  };
}

function buildJungleCanopyGeos() {
  const trunkParts: THREE.BufferGeometry[] = [
    createTaperedBranch(
      [
        new THREE.Vector3(0, -0.18, 0),
        new THREE.Vector3(0.09, 2.4, -0.06),
        new THREE.Vector3(-0.08, 5.2, 0.09),
        new THREE.Vector3(0.05, 8.0, -0.02),
      ],
      0.58,
      0.22,
      9,
      7,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.0, 5.65, 0.0),
        new THREE.Vector3(-1.45, 6.85, 0.82),
        new THREE.Vector3(-2.65, 7.72, 1.32),
      ],
      0.19,
      0.055,
      5,
      5,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(-1.45, 6.85, 0.82),
        new THREE.Vector3(-1.85, 8.15, 0.15),
        new THREE.Vector3(-2.1, 8.95, -0.35),
      ],
      0.10,
      0.035,
      4,
      4,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.0, 5.95, 0.0),
        new THREE.Vector3(1.48, 7.08, -0.72),
        new THREE.Vector3(2.6, 7.92, -1.22),
      ],
      0.19,
      0.055,
      5,
      5,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.0, 6.25, 0.0),
        new THREE.Vector3(0.52, 7.38, 1.55),
        new THREE.Vector3(0.92, 8.15, 2.38),
      ],
      0.17,
      0.05,
      5,
      5,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.02, 6.45, 0.0),
        new THREE.Vector3(-0.58, 7.78, -1.45),
        new THREE.Vector3(-1.02, 8.65, -2.15),
      ],
      0.16,
      0.05,
      5,
      5,
    ),
  ];

  const leaves = createLeafCardCluster(
    [
      { x: 0.12, y: 8.8, z: 0, size: 5.15 },
      { x: -2.65, y: 7.8, z: 1.3, size: 4.1 },
      { x: -2.05, y: 8.95, z: -0.32, size: 3.4 },
      { x: 2.58, y: 8.0, z: -1.18, size: 4.0 },
      { x: 0.92, y: 8.1, z: 2.35, size: 3.8 },
      { x: -1.04, y: 8.55, z: -2.12, size: 3.85 },
      { x: 0.2, y: 10.1, z: 0.18, size: 3.6 },
      { x: -0.45, y: 6.45, z: 0.45, size: 3.25 },
    ],
    [0, 8.4, 0],
  );

  return {
    trunk: mergeGeometriesWithUV(trunkParts),
    leaves,
    farCanopy: createFarCanopyLODGeo(8.3, 8.9, 6.4),
  };
}

function buildAlbiziaShadeGeos() {
  const trunkParts: THREE.BufferGeometry[] = [
    createTaperedBranch(
      [
        new THREE.Vector3(0, -0.14, 0),
        new THREE.Vector3(0.11, 2.1, 0.06),
        new THREE.Vector3(-0.06, 4.3, -0.07),
        new THREE.Vector3(0.04, 6.1, 0.02),
      ],
      0.34,
      0.14,
      8,
      6,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.0, 4.9, 0.0),
        new THREE.Vector3(-1.45, 5.95, 0.85),
        new THREE.Vector3(-2.85, 6.55, 1.35),
      ],
      0.13,
      0.045,
      5,
      5,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.0, 5.0, 0.0),
        new THREE.Vector3(1.55, 6.0, -0.75),
        new THREE.Vector3(2.95, 6.65, -1.25),
      ],
      0.13,
      0.045,
      5,
      5,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.0, 5.1, 0.0),
        new THREE.Vector3(0.45, 6.15, -1.6),
        new THREE.Vector3(0.85, 6.7, -2.65),
      ],
      0.12,
      0.045,
      5,
      5,
    ),
  ];

  // Wide parasol/umbrella shade canopy characteristic of Assam tea estates
  const leaves = createLeafCardCluster(
    [
      { x: 0, y: 7.25, z: 0, size: 4.8 },
      { x: -2.75, y: 6.7, z: 1.25, size: 3.9 },
      { x: 2.85, y: 6.75, z: -1.2, size: 3.9 },
      { x: 0.9, y: 6.8, z: -2.6, size: 3.7 },
      { x: -0.8, y: 6.75, z: 2.55, size: 3.7 },
    ],
    [0, 6.85, 0],
  );

  return {
    trunk: mergeGeometriesWithUV(trunkParts),
    leaves,
    farCanopy: createFarCanopyLODGeo(6.95, 8.8, 3.6),
  };
}

function buildHillTreeGeos() {
  const trunkParts: THREE.BufferGeometry[] = [
    createTaperedBranch(
      [
        new THREE.Vector3(0, -0.14, 0),
        new THREE.Vector3(-0.11, 1.45, 0.06),
        new THREE.Vector3(0.09, 3.05, -0.05),
        new THREE.Vector3(-0.02, 4.75, 0.03),
      ],
      0.34,
      0.11,
      8,
      7,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.02, 3.1, -0.02),
        new THREE.Vector3(-0.68, 4.05, 0.44),
        new THREE.Vector3(-1.22, 4.88, 0.78),
      ],
      0.12,
      0.04,
      5,
      5,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.02, 3.35, -0.02),
        new THREE.Vector3(0.68, 4.25, -0.34),
        new THREE.Vector3(1.18, 5.1, -0.58),
      ],
      0.12,
      0.04,
      5,
      5,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(-0.02, 3.65, 0.02),
        new THREE.Vector3(0.24, 4.65, 0.78),
        new THREE.Vector3(0.45, 5.55, 1.25),
      ],
      0.10,
      0.035,
      4,
      5,
    ),
  ];

  const leaves = createLeafCardCluster(
    [
      { x: 0, y: 4.5, z: 0, size: 3.35 },
      { x: -1.18, y: 5.05, z: 0.78, size: 2.85 },
      { x: 1.15, y: 5.2, z: -0.55, size: 2.8 },
      { x: 0.45, y: 5.65, z: 1.2, size: 2.55 },
      { x: -0.25, y: 6.4, z: -0.35, size: 2.75 },
      { x: 0.12, y: 7.35, z: 0.1, size: 2.1 },
    ],
    [0, 5.45, 0],
  );

  return {
    trunk: mergeGeometriesWithUV(trunkParts),
    leaves,
    farCanopy: createFarCanopyLODGeo(5.45, 5.6, 5.2),
  };
}

function buildHillPineGeos() {
  // Rugged bare lower trunk curving organically, topped by asymmetrical gnarled limbs & wind-swept pine tufts
  const trunkParts: THREE.BufferGeometry[] = [
    createTaperedBranch(
      [
        new THREE.Vector3(0, -0.18, 0),
        new THREE.Vector3(0.14, 3.0, -0.07),
        new THREE.Vector3(-0.11, 6.2, 0.09),
        new THREE.Vector3(0.06, 9.9, -0.04),
      ],
      0.38,
      0.048,
      9,
      6,
    ),
  ];

  // Occasional dead lower branch stubs for authentic mountain pine character
  const branchAngles = [0.25, 2.25, 4.15, 1.05, 3.35, 5.2, 1.75, 4.05, 0.55];
  for (let i = 0; i < branchAngles.length; i++) {
    const by = 3.8 + i * 0.64;
    const ang = branchAngles[i];
    const len = i === 0 ? 0.85 : 1.78 - (i / branchAngles.length) * 0.92;
    trunkParts.push(
      createTaperedBranch(
        [
          new THREE.Vector3(0, by, 0),
          new THREE.Vector3(Math.cos(ang) * len * 0.54, by + (i === 0 ? -0.14 : 0.16), Math.sin(ang) * len * 0.54),
          new THREE.Vector3(Math.cos(ang) * len, by + (i === 0 ? -0.24 : 0.04), Math.sin(ang) * len),
        ],
        0.085,
        0.025,
        3,
        4,
      ),
    );
  }

  const leaves = createConiferBoughCluster(
    [
      { y: 4.5, r: 1.52, size: 2.7, count: 4, droop: 0.28 },
      { y: 5.75, r: 1.38, size: 2.52, count: 4, droop: 0.22 },
      { y: 6.95, r: 1.12, size: 2.3, count: 4, droop: 0.18 },
      { y: 8.1, r: 0.82, size: 1.98, count: 3, droop: 0.14 },
      { y: 9.2, r: 0.45, size: 1.62, count: 3, droop: 0.08 },
    ],
    6.6,
  );

  return {
    trunk: mergeGeometriesWithUV(trunkParts),
    leaves,
    farCanopy: createFarCanopyLODGeo(6.6, 4.8, 7.0),
  };
}

function buildSpruceTreeGeos() {
  // Tall elongated Himalayan spruce (~13.8m tall) with slender irregular spire silhouette & drooping feathery boughs
  const trunkParts: THREE.BufferGeometry[] = [
    createTaperedBranch(
      [
        new THREE.Vector3(0, -0.20, 0),
        new THREE.Vector3(-0.06, 4.2, 0.04),
        new THREE.Vector3(0.07, 8.9, -0.04),
        new THREE.Vector3(0.0, 13.8, 0.0),
      ],
      0.38,
      0.032,
      10,
      6,
    ),
  ];

  // Visible drooping woody limbs in staggered whorls from 2.3m up to 10.9m
  for (let w = 0; w < 10; w++) {
    const wy = 2.3 + w * 0.92;
    const frac = w / 10;
    const limbLen = 1.74 * (1 - frac * 0.68);
    const limbsHere = w < 6 ? 3 : 2;
    for (let k = 0; k < limbsHere; k++) {
      const ang = (k / limbsHere) * Math.PI * 2 + w * 1.18 + ((w * 3 + k) % 3) * 0.12;
      trunkParts.push(
        createTaperedBranch(
          [
            new THREE.Vector3(0, wy, 0),
            new THREE.Vector3(
              Math.cos(ang) * limbLen * 0.52,
              wy - 0.18,
              Math.sin(ang) * limbLen * 0.52,
            ),
            new THREE.Vector3(
              Math.cos(ang) * limbLen,
              wy - 0.44 + frac * 0.25,
              Math.sin(ang) * limbLen,
            ),
          ],
          0.07 * (1 - frac * 0.5),
          0.02,
          3,
          4,
        ),
      );
    }
  }

  const leaves = createConiferBoughCluster(
    [
      { y: 2.5, r: 1.6, size: 2.7, count: 5, droop: 0.64 },
      { y: 3.85, r: 1.46, size: 2.52, count: 5, droop: 0.58 },
      { y: 5.2, r: 1.28, size: 2.32, count: 4, droop: 0.5 },
      { y: 6.65, r: 1.06, size: 2.08, count: 4, droop: 0.42 },
      { y: 8.1, r: 0.86, size: 1.82, count: 4, droop: 0.34 },
      { y: 9.55, r: 0.64, size: 1.54, count: 3, droop: 0.26 },
      { y: 10.95, r: 0.42, size: 1.24, count: 3, droop: 0.18 },
      { y: 12.35, r: 0.22, size: 0.98, count: 3, droop: 0.10 },
    ],
    7.5,
  );

  return {
    trunk: mergeGeometriesWithUV(trunkParts),
    leaves,
    farCanopy: createFarCanopyLODGeo(7.7, 4.0, 11.0),
  };
}

function buildMountainFirGeos() {
  const trunkParts: THREE.BufferGeometry[] = [
    createTaperedBranch(
      [
        new THREE.Vector3(0, -0.18, 0),
        new THREE.Vector3(0.04, 3.8, -0.03),
        new THREE.Vector3(-0.04, 8.0, 0.03),
        new THREE.Vector3(0.0, 12.2, 0.0),
      ],
      0.36,
      0.038,
      10,
      6,
    ),
  ];

  for (let w = 0; w < 7; w++) {
    const wy = 2.9 + w * 1.08;
    const frac = w / 7;
    const limbLen = 1.72 * (1 - frac * 0.66);
    for (let k = 0; k < 3; k++) {
      const ang = (k / 3) * Math.PI * 2 + w * 0.85;
      trunkParts.push(
        createTaperedBranch(
          [
            new THREE.Vector3(0, wy, 0),
            new THREE.Vector3(
              Math.cos(ang) * limbLen * 0.55,
              wy - 0.08,
              Math.sin(ang) * limbLen * 0.55,
            ),
            new THREE.Vector3(Math.cos(ang) * limbLen, wy - 0.16, Math.sin(ang) * limbLen),
          ],
          0.07 * (1 - frac * 0.5),
          0.02,
          3,
          4,
        ),
      );
    }
  }

  // Tall slender Sikkim/Arunachal Silver Fir & Deodar tiered boughs with natural gaps
  const leaves = createConiferBoughCluster(
    [
      { y: 2.9, r: 1.68, size: 2.85, count: 4, droop: 0.42 },
      { y: 4.45, r: 1.48, size: 2.6, count: 4, droop: 0.36 },
      { y: 5.95, r: 1.24, size: 2.35, count: 4, droop: 0.30 },
      { y: 7.45, r: 0.96, size: 2.05, count: 3, droop: 0.24 },
      { y: 8.95, r: 0.68, size: 1.72, count: 3, droop: 0.18 },
      { y: 10.45, r: 0.38, size: 1.35, count: 3, droop: 0.12 },
    ],
    7.0,
  );

  return {
    trunk: mergeGeometriesWithUV(trunkParts),
    leaves,
    farCanopy: createFarCanopyLODGeo(7.1, 4.4, 9.2),
  };
}

function buildRhododendronGeos() {
  // Gnarled multi-stemmed Himalayan hill rhododendron trunk & twisting limbs
  const trunkParts: THREE.BufferGeometry[] = [
    createTaperedBranch(
      [
        new THREE.Vector3(0, -0.14, 0),
        new THREE.Vector3(0.14, 0.95, 0.07),
        new THREE.Vector3(-0.10, 2.0, -0.06),
        new THREE.Vector3(0.06, 3.05, 0.02),
      ],
      0.30,
      0.12,
      7,
      6,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.04, 1.8, 0.02),
        new THREE.Vector3(-0.88, 2.65, 0.48),
        new THREE.Vector3(-1.48, 3.45, 0.74),
      ],
      0.13,
      0.042,
      5,
      5,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.04, 1.95, 0.0),
        new THREE.Vector3(0.94, 2.75, -0.44),
        new THREE.Vector3(1.54, 3.55, -0.7),
      ],
      0.13,
      0.042,
      5,
      5,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(-0.02, 2.2, -0.02),
        new THREE.Vector3(0.26, 3.05, 0.9),
        new THREE.Vector3(0.48, 3.7, 1.42),
      ],
      0.11,
      0.04,
      5,
      5,
    ),
  ];

  const leaves = createLeafCardCluster(
    [
      { x: 0, y: 3.95, z: 0, size: 3.55 },
      { x: -1.48, y: 3.55, z: 0.74, size: 2.9 },
      { x: 1.52, y: 3.65, z: -0.68, size: 2.9 },
      { x: 0.48, y: 3.75, z: 1.38, size: 2.7 },
      { x: -0.52, y: 3.85, z: -1.28, size: 2.7 },
      { x: 0.08, y: 4.95, z: 0.05, size: 2.55 },
    ],
    [0, 3.9, 0],
  );

  return {
    trunk: mergeGeometriesWithUV(trunkParts),
    leaves,
    farCanopy: createFarCanopyLODGeo(3.95, 5.4, 4.1),
  };
}

function buildFallenLogGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    createTaperedBranch(
      [
        new THREE.Vector3(-0.06, 0.16, -1.75),
        new THREE.Vector3(0.05, 0.19, -0.55),
        new THREE.Vector3(-0.04, 0.18, 0.65),
        new THREE.Vector3(0.06, 0.14, 1.75),
      ],
      0.28,
      0.16,
      8,
      7,
    ),
    // Broken deadwood branch stubs
    createTaperedBranch(
      [
        new THREE.Vector3(0.02, 0.19, -0.25),
        new THREE.Vector3(0.32, 0.46, -0.05),
        new THREE.Vector3(0.52, 0.64, 0.12),
      ],
      0.075,
      0.03,
      3,
      5,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(-0.02, 0.17, 0.72),
        new THREE.Vector3(-0.28, 0.40, 0.92),
      ],
      0.065,
      0.028,
      3,
      5,
    ),
  ];
  return mergeGeometriesWithUV(parts);
}

function buildBambooGeos() {
  const stalkParts: THREE.BufferGeometry[] = [];
  const leafParts: THREE.BufferGeometry[] = [];

  const culms = [
    { x: -0.28, z: -0.2, h: 7.6, lx: -0.38, lz: -0.22 },
    { x: 0.24, z: -0.24, h: 8.5, lx: 0.32, lz: -0.18 },
    { x: -0.16, z: 0.3, h: 6.9, lx: -0.26, lz: 0.36 },
    { x: 0.3, z: 0.24, h: 8.1, lx: 0.36, lz: 0.28 },
    { x: 0.0, z: 0.04, h: 8.8, lx: 0.12, lz: -0.26 },
  ];

  for (const c of culms) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(c.x, 0, c.z),
      new THREE.Vector3(c.x + c.lx * 0.25, c.h * 0.45, c.z + c.lz * 0.25),
      new THREE.Vector3(c.x + c.lx * 0.85, c.h * 0.82, c.z + c.lz * 0.85),
      new THREE.Vector3(c.x + c.lx * 1.45, c.h, c.z + c.lz * 1.45),
    ]);
    stalkParts.push(new THREE.TubeGeometry(curve, 8, 0.055, 6, false));

    for (let l = 0; l < 2; l++) {
      const tipPos = curve.getPoint(0.7 + l * 0.23);
      const p1 = new THREE.PlaneGeometry(2.35, 2.35);
      p1.rotateY(l * 1.1);
      p1.translate(tipPos.x, tipPos.y, tipPos.z);
      const p2 = new THREE.PlaneGeometry(2.35, 2.35);
      p2.rotateY(l * 1.1 + Math.PI * 0.5);
      p2.translate(tipPos.x, tipPos.y, tipPos.z);
      leafParts.push(p1, p2);
    }
  }

  return {
    stalks: mergeGeometriesWithUV(stalkParts),
    leaves: mergeGeometriesWithUV(leafParts),
  };
}

function createArchedPalmCrown(
  frondCount: number,
  frondLength: number,
  crownY: number,
  tipX = 0,
  tipZ = 0,
) {
  const fronds: THREE.BufferGeometry[] = [];
  for (let i = 0; i < frondCount; i++) {
    const angle = (i / frondCount) * Math.PI * 2 + (i % 2) * 0.15;
    const f = new THREE.PlaneGeometry(1.5, frondLength, 1, 4);
    const pos = f.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const ly = pos.getY(v) + frondLength * 0.5;
      const t = ly / frondLength;
      const forwardZ = t * frondLength * 0.92;
      const droopY = Math.sin(t * Math.PI * 0.78) * 0.55 - t * t * 1.18;
      pos.setY(v, droopY);
      pos.setZ(v, forwardZ);
    }
    f.computeVertexNormals();
    f.rotateY(angle);
    f.translate(tipX, crownY, tipZ);
    fronds.push(f);
  }
  return mergeGeometriesWithUV(fronds);
}

function buildBetelPalmGeos() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.08, 3.1, 0.05),
    new THREE.Vector3(0.14, 6.2, -0.04),
    new THREE.Vector3(0.06, 8.9, 0),
  ]);
  const trunk = new THREE.TubeGeometry(curve, 10, 0.115, 7, false);
  const crown = createArchedPalmCrown(8, 2.35, 8.85, 0.06, 0);
  return { trunk, crown };
}

function buildCoconutPalmGeos() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.28, 2.8, 0.45),
    new THREE.Vector3(0.55, 5.8, 1.15),
    new THREE.Vector3(0.7, 8.4, 1.85),
  ]);
  const trunk = new THREE.TubeGeometry(curve, 12, 0.18, 8, false);
  const crown = createArchedPalmCrown(10, 3.25, 8.35, 0.7, 1.85);
  return { trunk, crown };
}

function buildBananaGeos() {
  const stem = new THREE.CylinderGeometry(0.11, 0.22, 2.45, 8);
  stem.translate(0, 1.22, 0);

  const leafParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const ang = (i / 7) * Math.PI * 2;
    const paddle = new THREE.PlaneGeometry(0.7, 2.1, 1, 4);
    const pos = paddle.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const ly = pos.getY(v) + 1.05;
      const t = ly / 2.1;
      const droop = Math.sin(t * Math.PI * 0.65) * 0.38 - t * t * 0.92;
      pos.setY(v, droop);
      pos.setZ(v, t * 1.98);
    }
    paddle.computeVertexNormals();
    paddle.rotateX(-0.22 + (i % 2) * 0.15);
    paddle.rotateY(ang);
    paddle.translate(0, 2.38, 0);
    leafParts.push(paddle);
  }

  return {
    stem,
    leaves: mergeGeometriesWithUV(leafParts),
  };
}

function buildTeaBushGeo(): THREE.BufferGeometry {
  return createLeafCardCluster(
    [
      { x: 0, y: 0.5, z: 0, size: 1.82 },
      { x: -0.52, y: 0.42, z: 0.26, size: 1.48 },
      { x: 0.52, y: 0.44, z: -0.26, size: 1.48 },
    ],
    [0, 0.34, 0],
  );
}

function buildRoadsideShrubGeo(): THREE.BufferGeometry {
  return createLeafCardCluster(
    [
      { x: 0.08, y: 0.64, z: -0.04, size: 1.88 },
      { x: -0.68, y: 0.44, z: 0.44, size: 1.54 },
      { x: 0.66, y: 0.48, z: -0.42, size: 1.48 },
      { x: -0.26, y: 1.06, z: -0.18, size: 1.36 },
      { x: 0.42, y: 0.36, z: 0.58, size: 1.32 },
      { x: -0.42, y: 0.78, z: -0.52, size: 1.18 },
    ],
    [0, 0.52, 0],
  );
}

function buildUnderstoryPlantGeo(): THREE.BufferGeometry {
  return createLeafCardCluster(
    [
      { x: 0.04, y: 0.48, z: -0.02, size: 1.34 },
      { x: -0.42, y: 0.30, z: 0.28, size: 1.08 },
      { x: 0.38, y: 0.34, z: -0.26, size: 1.02 },
      { x: -0.14, y: 0.56, z: -0.24, size: 0.88 },
    ],
    [0, 0.30, 0],
  );
}

function buildHillFernGeo(): THREE.BufferGeometry {
  // Arching rosette of 6 curved fern fronds instead of rigid vertical flat planes
  const fronds: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + (i % 2) * 0.22;
    const frondLen = 1.28 + (i % 2) * 0.22;
    const f = new THREE.PlaneGeometry(0.86, frondLen, 1, 4);
    const pos = f.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const ly = pos.getY(v) + frondLen * 0.5;
      const t = ly / frondLen;
      const outZ = t * frondLen * 0.86;
      const archY = Math.sin(t * Math.PI * 0.75) * 0.52 - t * t * 0.26;
      pos.setY(v, archY);
      pos.setZ(v, outZ);
    }
    f.computeVertexNormals();
    f.rotateX(-0.14 + (i % 2) * 0.08);
    f.rotateY(ang);
    f.translate(0, 0.14, 0);
    fronds.push(f);
  }
  const merged = mergeGeometriesWithUV(fronds);
  applySphericalNormals(merged, 0, 0.28, 0);
  return merged;
}

function buildReedClumpGeo(): THREE.BufferGeometry {
  const p1 = new THREE.PlaneGeometry(1.35, 1.75, 1, 3);
  const pos1 = p1.attributes.position;
  for (let v = 0; v < pos1.count; v++) {
    const t = (pos1.getY(v) + 0.875) / 1.75;
    pos1.setZ(v, t * t * 0.22);
  }
  p1.computeVertexNormals();
  p1.translate(0, 0.84, 0);
  const p2 = p1.clone();
  p2.rotateY(Math.PI * 0.36);
  const p3 = p1.clone();
  p3.rotateY(Math.PI * 0.72);
  const merged = mergeGeometriesWithUV([p1, p2, p3]);
  applySphericalNormals(merged, 0, 0.45, 0);
  p1.dispose();
  p2.dispose();
  p3.dispose();
  return merged;
}

function buildGraniteBoulderGeo(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1.0, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ridge =
      0.84 +
      0.24 * Math.sin(x * 3.1 + y * 2.4) * Math.cos(z * 2.9) +
      0.11 * Math.sin(z * 5.4 - x * 4.2);
    // Slightly angular fracture faces and broad seated base
    const fracture = Math.abs(Math.sin(x * 2.1 - z * 1.9)) * 0.1;
    const flatBase = y < -0.3 ? 0.58 : 1.0;
    pos.setXYZ(i, x * (ridge + fracture), y * ridge * flatBase, z * ridge);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildStratifiedOutcropGeo(): THREE.BufferGeometry {
  // Craggy tilted mountain outcrop with stepped rock strata and jagged crest
  const geo = new THREE.IcosahedronGeometry(1.0, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const strata = Math.sin((y * 4.5 + x * 1.8) * 1.4) * 0.12;
    const crag = 0.8 + 0.28 * Math.cos(x * 2.6 + z * 2.1) + strata;
    const shelf = y > 0.25 ? 0.85 : 1.15;
    const flatBase = y < -0.28 ? 0.52 : 1.0;
    pos.setXYZ(i, x * crag * shelf, y * (0.95 + 0.25 * Math.sin(x * 2.2)) * flatBase, z * crag);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildRiverStoneGeo(): THREE.BufferGeometry {
  // Sub-rounded river cobble & scree stone
  const geo = new THREE.IcosahedronGeometry(1.0, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const roundNoise = 0.9 + 0.12 * Math.sin(x * 3.7 + z * 2.9) * Math.cos(y * 3.1);
    const flatBase = y < -0.25 ? 0.65 : 1.0;
    pos.setXYZ(i, x * roundNoise, y * roundNoise * flatBase, z * roundNoise);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildGrassTuftGeo(): THREE.BufferGeometry {
  const specs = [
    { w: 0.98, h: 0.74, rotY: 0.12, tiltX: 0.08, ox: 0.0, oz: 0.0, bend: 0.15 },
    { w: 0.86, h: 0.60, rotY: Math.PI * 0.52, tiltX: -0.10, ox: 0.07, oz: -0.05, bend: 0.14 },
    { w: 0.78, h: 0.82, rotY: Math.PI * 0.27, tiltX: 0.11, ox: -0.06, oz: 0.06, bend: 0.18 },
    { w: 0.90, h: 0.54, rotY: -Math.PI * 0.22, tiltX: -0.07, ox: -0.04, oz: -0.06, bend: 0.12 },
  ];
  const planes: THREE.BufferGeometry[] = [];
  for (const sp of specs) {
    const p = new THREE.PlaneGeometry(sp.w, sp.h, 1, 2);
    const pos = p.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const t = (pos.getY(v) + sp.h * 0.5) / sp.h;
      pos.setZ(v, t * t * sp.bend);
    }
    p.computeVertexNormals();
    p.rotateX(sp.tiltX);
    p.rotateY(sp.rotY);
    p.translate(sp.ox, sp.h * 0.45, sp.oz);
    planes.push(p);
  }
  const merged = mergeGeometriesWithUV(planes);
  applySphericalNormals(merged, 0, 0.16, 0);
  for (const p of planes) p.dispose();
  return merged;
}

function applyFoliageShader(
  mat: THREE.MeshStandardMaterial,
  windUniform: { value: number },
  swayScale = 0.24,
  heightScale = 0.16,
  canopyTop = 6.5,
  translucency = 0.28,
) {
  const foliageParams = {
    value: new THREE.Vector4(swayScale, heightScale, canopyTop, translucency),
  };
  mat.customProgramCacheKey = () => 'foliage_v3';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniform;
    shader.uniforms.uFoliageParams = foliageParams;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWindTime;
         uniform vec4 uFoliageParams;
         varying float vCanopyHeight;
         varying vec3 vFoliageWorldPos;
         varying vec3 vFoliageWorldNorm;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vCanopyHeight = clamp(position.y / max(0.001, uFoliageParams.z), 0.0, 1.0);
         #ifdef USE_INSTANCING
           vec4 instOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
           float instanceSeed = fract(sin(instOrigin.x * 12.9898 + instOrigin.z * 78.233) * 43758.5453);
           float windCoord = dot(instOrigin.xz, vec2(0.84, 0.54));
           float gustFront = sin(windCoord * 0.022 - uWindTime * 0.62) * 0.56
                           + sin(windCoord * 0.009 + instOrigin.z * 0.007 - uWindTime * 0.34) * 0.44;
           float gustWave = 0.74 + 0.34 * gustFront;
           float ridgeBoost = mix(1.0, 1.22, smoothstep(22.0, 48.0, instOrigin.y));
           float townCalm = mix(1.0, 0.78, smoothstep(580.0, 760.0, instOrigin.z) * (1.0 - smoothstep(420.0, 580.0, abs(instOrigin.x))));
           float regionalWind = ridgeBoost * townCalm;
           float swayPhase = windCoord * 0.068 + position.x * 0.36 + uWindTime * (0.96 + instanceSeed * 0.28) + instanceSeed * 1.9;
           float microVortex = sin(uWindTime * 1.45 + instOrigin.x * 0.14) * cos(uWindTime * 1.15 + instOrigin.z * 0.14) * 0.12;
         #else
           float gustWave = 0.86 + 0.22 * sin(uWindTime * 0.52);
           float regionalWind = 1.0;
           float swayPhase = position.x * 0.45 + position.z * 0.45 + uWindTime * 1.15;
           float microVortex = 0.0;
         #endif
         float hPin = smoothstep(0.03, 0.14, position.y);
         float heightWeight = clamp(position.y * uFoliageParams.y, 0.0, 1.0);
         float swayAmt = hPin * heightWeight * heightWeight * uFoliageParams.x * (gustWave + microVortex) * regionalWind;
         float leafFlutter = sin(swayPhase * 2.25 + position.x * 1.35 + position.y * 1.75) * 0.20 * swayAmt;
         float dx = sin(swayPhase) * swayAmt * 0.84 + cos(swayPhase * 0.62) * swayAmt * 0.18 + leafFlutter;
         float dz = sin(swayPhase * 0.88 + 0.45) * swayAmt * 0.58 + leafFlutter * 0.55;
         transformed.x += dx;
         transformed.z += dz;
         transformed.y -= (dx * dx + dz * dz) * 0.075;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         #ifdef USE_INSTANCING
           vFoliageWorldPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
           vFoliageWorldNorm = normalize((modelMatrix * instanceMatrix * vec4(objectNormal, 0.0)).xyz);
         #else
           vFoliageWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
           vFoliageWorldNorm = normalize((modelMatrix * vec4(objectNormal, 0.0)).xyz);
         #endif`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWindTime;
         uniform vec4 uFoliageParams;
         varying float vCanopyHeight;
         varying vec3 vFoliageWorldPos;
         varying vec3 vFoliageWorldNorm;
         ${ATMOS_HAZE_GLSL_PARS}
         float fHash(vec2 p) {
           p = fract(p * vec2(127.1, 311.7));
           p += dot(p, p + 34.5);
           return fract(p.x * p.y);
         }
         float fNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           vec2 u = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(fHash(i), fHash(i + vec2(1.0, 0.0)), u.x),
             mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), u.x),
             u.y
           );
         }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float canopyAo = mix(0.52, 1.12, smoothstep(0.04, 0.92, vCanopyHeight));
         float fSunFace = clamp(dot(normalize(vFoliageWorldNorm), ATMOS_SUN_DIR) * 0.5 + 0.5, 0.0, 1.0);
         vec2 fCloudShift = vec2(uWindTime * 1.4, uWindTime * 0.6);
         float fCloud = fNoise((vFoliageWorldPos.xz + fCloudShift) * 0.0055);
         float fGroveVar = fNoise(vFoliageWorldPos.xz * 0.048);
         float fSpeciesShift = fNoise(vFoliageWorldPos.xz * 0.16);
         float fLightMod = mix(0.84, 1.05, smoothstep(0.24, 0.76, fCloud * 0.68 + fGroveVar * 0.32));
         vec3 fHueShift = mix(vec3(0.92, 0.99, 0.95), vec3(1.07, 1.00, 0.86), fSpeciesShift);
         vec3 fWarmCoolTint = mix(vec3(0.84, 0.90, 1.02), vec3(1.06, 1.01, 0.90), fSunFace * smoothstep(0.15, 0.85, vCanopyHeight));
         diffuseColor.rgb *= canopyAo * fLightMod * fHueShift * fWarmCoolTint;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         vec3 fViewDir = normalize(cameraPosition - vFoliageWorldPos);
         float fBackLight = pow(max(0.0, dot(-fViewDir, ATMOS_SUN_DIR)), 2.6);
         float fCrownRim = smoothstep(0.12, 0.85, vCanopyHeight);
         totalEmissiveRadiance += diffuseColor.rgb * fBackLight * fCrownRim * vec3(0.46, 0.54, 0.20) * uFoliageParams.w;`,
      )
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
           #ifdef FOG_EXP2
             gl_FragColor.rgb = applyAtmosphericHaze(gl_FragColor.rgb, vFoliageWorldPos, fogDensity, 0.0);
           #else
             float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
             gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
           #endif
         #endif`,
      );
  };
  mat.needsUpdate = true;
}

function applyTrunkShader(
  mat: THREE.MeshStandardMaterial,
  windUniform: { value: number },
  trunkTop = 8.0,
  isFallenLog = false,
) {
  const trunkTopUniform = { value: trunkTop };
  mat.customProgramCacheKey = () => (isFallenLog ? 'trunk_log_v2' : 'trunk_tree_v2');
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniform;
    shader.uniforms.uTrunkTop = trunkTopUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTrunkTop;
         varying float vTrunkHeight;
         varying vec3 vTrunkWorldPos;
         varying vec3 vTrunkWorldNorm;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vTrunkHeight = clamp(position.y / max(0.001, uTrunkTop), 0.0, 1.0);`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         #ifdef USE_INSTANCING
           vTrunkWorldPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
           vTrunkWorldNorm = normalize((modelMatrix * instanceMatrix * vec4(objectNormal, 0.0)).xyz);
         #else
           vTrunkWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
           vTrunkWorldNorm = normalize((modelMatrix * vec4(objectNormal, 0.0)).xyz);
         #endif`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWindTime;
         varying float vTrunkHeight;
         varying vec3 vTrunkWorldPos;
         varying vec3 vTrunkWorldNorm;
         ${ATMOS_HAZE_GLSL_PARS}
         float bHash(vec2 p) {
           p = fract(p * vec2(127.1, 311.7));
           p += dot(p, p + 34.5);
           return fract(p.x * p.y);
         }
         float bNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           vec2 u = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(bHash(i), bHash(i + vec2(1.0, 0.0)), u.x),
             mix(bHash(i + vec2(0.0, 1.0)), bHash(i + vec2(1.0, 1.0)), u.x),
             u.y
           );
         }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float rootAo = mix(0.64, 1.0, smoothstep(0.0, 0.16, vTrunkHeight));
         float underCrownAo = ${isFallenLog ? '1.0' : 'mix(1.0, 0.62, smoothstep(0.38, 0.94, vTrunkHeight))'};
         float bSunFace = clamp(dot(normalize(vTrunkWorldNorm), ATMOS_SUN_DIR) * 0.5 + 0.5, 0.0, 1.0);
         vec2 bCloudShift = vec2(uWindTime * 1.4, uWindTime * 0.6);
         float bCloud = bNoise((vTrunkWorldPos.xz + bCloudShift) * 0.0055);
         float bDapple = bNoise(vTrunkWorldPos.xz * 0.11 + vTrunkWorldPos.y * 0.05);
         float bMottle = mix(0.76, 1.06, smoothstep(0.22, 0.78, bCloud * 0.62 + bDapple * 0.38));
         float bMossMask = (1.0 - smoothstep(0.02, 0.24, vTrunkHeight)) * smoothstep(0.35, 0.78, bDapple);
         vec3 barkTint = mix(vec3(0.84, 0.90, 1.02), vec3(1.06, 0.99, 0.89), bSunFace);
         diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 0.88, 0.56), bMossMask * 0.36);
         diffuseColor.rgb *= rootAo * underCrownAo * bMottle * barkTint;`,
      )
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
           #ifdef FOG_EXP2
             gl_FragColor.rgb = applyAtmosphericHaze(gl_FragColor.rgb, vTrunkWorldPos, fogDensity, 0.0);
           #else
             float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
             gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
           #endif
         #endif`,
      );
  };
  mat.needsUpdate = true;
}

function applyFarOrRockShader(
  mat: THREE.MeshStandardMaterial,
  canopyTop = 7.5,
  isRock = false,
) {
  const simpleTopUniform = { value: canopyTop };
  mat.customProgramCacheKey = () => (isRock ? 'rock_v2' : 'far_v2');
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSimpleTop = simpleTopUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uSimpleTop;
         varying float vSimpleHeight;
         varying vec3 vSimpleWorldPos;
         varying vec3 vSimpleWorldNorm;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vSimpleHeight = clamp(position.y / max(0.001, uSimpleTop), 0.0, 1.0);`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         #ifdef USE_INSTANCING
           vSimpleWorldPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
           vSimpleWorldNorm = normalize((modelMatrix * instanceMatrix * vec4(objectNormal, 0.0)).xyz);
         #else
           vSimpleWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
           vSimpleWorldNorm = normalize((modelMatrix * vec4(objectNormal, 0.0)).xyz);
         #endif`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying float vSimpleHeight;
         varying vec3 vSimpleWorldPos;
         varying vec3 vSimpleWorldNorm;
         ${ATMOS_HAZE_GLSL_PARS}`,
      )
      .replace(
        '#include <color_fragment>',
        isRock
          ? `#include <color_fragment>
             float rUp = clamp(vSimpleWorldNorm.y, 0.0, 1.0);
             float rSun = clamp(dot(normalize(vSimpleWorldNorm), ATMOS_SUN_DIR) * 0.5 + 0.5, 0.0, 1.0);
             float rBaseAo = mix(0.74, 1.02, smoothstep(0.0, 0.45, vSimpleHeight + 0.25));
             // Subtle mossy weathering on shaded upward rock shelves above waterline
             float rAboveWater = smoothstep(7.45, 7.95, vSimpleWorldPos.y);
             float mossTop = smoothstep(0.45, 0.88, rUp) * (1.0 - rSun * 0.55) * rAboveWater;
             diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.68, 0.78, 0.52), mossTop * 0.28);
             // Wet darkened mineral collar & damp waterline transition near RIVER_WATER_Y (7.4m)
             float rWetBand = 1.0 - smoothstep(7.32, 7.92, vSimpleWorldPos.y);
             diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.48, 0.50, 0.47), rWetBand * 0.72);
             diffuseColor.rgb *= rBaseAo * mix(vec3(0.86, 0.91, 1.00), vec3(1.04, 0.99, 0.91), rSun);`
          : `#include <color_fragment>
             float farAo = mix(0.58, 1.06, smoothstep(0.05, 0.92, vSimpleHeight));
             float farSun = clamp(dot(normalize(vSimpleWorldNorm), ATMOS_SUN_DIR) * 0.5 + 0.5, 0.0, 1.0);
             vec3 farTint = mix(vec3(0.84, 0.90, 1.02), vec3(1.05, 1.00, 0.90), farSun);
             diffuseColor.rgb *= farAo * farTint;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        isRock
          ? `#include <roughnessmap_fragment>
             float rWetRough = 1.0 - smoothstep(7.34, 7.88, vSimpleWorldPos.y);
             roughnessFactor = mix(roughnessFactor, 0.26, rWetRough * 0.86);`
          : `#include <roughnessmap_fragment>`,
      )
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
           #ifdef FOG_EXP2
             gl_FragColor.rgb = applyAtmosphericHaze(gl_FragColor.rgb, vSimpleWorldPos, fogDensity, ${isRock ? '0.0' : '0.10'});
           #else
             float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
             gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
           #endif
         #endif`,
      );
  };
  mat.needsUpdate = true;
}

function populateStaticRocks(rocks: RockInstanceData[], mesh: THREE.InstancedMesh | null) {
  if (!mesh || rocks.length === 0) return;
  ensureInstanceColor(mesh, rocks.length);
  const colArr = mesh.instanceColor?.array as Float32Array | undefined;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < rocks.length; i++) {
    const r = rocks[i];
    dummy.position.set(r.position[0], r.position[1], r.position[2]);
    dummy.rotation.set(r.rotation[0], r.rotation[1], r.rotation[2]);
    dummy.scale.set(r.scale[0], r.scale[1], r.scale[2]);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (colArr) {
      const tint = r.tint ?? [0.68, 0.70, 0.72];
      colArr[i * 3] = tint[0];
      colArr[i * 3 + 1] = tint[1];
      colArr[i * 3 + 2] = tint[2];
    }
  }
  mesh.count = rocks.length;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
}

export default function FoliageInstanced({
  telemetryRef,
  graphicsQuality,
  isMobile = false,
}: FoliageInstancedProps) {
  const { gl } = useThree();

  const bambooStalkRef = useRef<THREE.InstancedMesh>(null);
  const bambooLeafRef = useRef<THREE.InstancedMesh>(null);
  const betelTrunkRef = useRef<THREE.InstancedMesh>(null);
  const betelCrownRef = useRef<THREE.InstancedMesh>(null);
  const coconutTrunkRef = useRef<THREE.InstancedMesh>(null);
  const coconutCrownRef = useRef<THREE.InstancedMesh>(null);
  const bananaStemRef = useRef<THREE.InstancedMesh>(null);
  const bananaLeafRef = useRef<THREE.InstancedMesh>(null);
  const teaBushRef = useRef<THREE.InstancedMesh>(null);
  const albiziaTrunkRef = useRef<THREE.InstancedMesh>(null);
  const albiziaCanopyRef = useRef<THREE.InstancedMesh>(null);
  const albiziaFarRef = useRef<THREE.InstancedMesh>(null);
  const broadleafTrunkRef = useRef<THREE.InstancedMesh>(null);
  const broadleafCanopyRef = useRef<THREE.InstancedMesh>(null);
  const broadleafFarRef = useRef<THREE.InstancedMesh>(null);
  const broadleafSpreadTrunkRef = useRef<THREE.InstancedMesh>(null);
  const broadleafSpreadCanopyRef = useRef<THREE.InstancedMesh>(null);
  const broadleafSpreadFarRef = useRef<THREE.InstancedMesh>(null);
  const jungleTrunkRef = useRef<THREE.InstancedMesh>(null);
  const jungleCanopyRef = useRef<THREE.InstancedMesh>(null);
  const jungleFarRef = useRef<THREE.InstancedMesh>(null);
  const hillTrunkRef = useRef<THREE.InstancedMesh>(null);
  const hillCanopyRef = useRef<THREE.InstancedMesh>(null);
  const hillFarRef = useRef<THREE.InstancedMesh>(null);
  const pineTrunkRef = useRef<THREE.InstancedMesh>(null);
  const pineCanopyRef = useRef<THREE.InstancedMesh>(null);
  const pineFarRef = useRef<THREE.InstancedMesh>(null);
  const spruceTrunkRef = useRef<THREE.InstancedMesh>(null);
  const spruceCanopyRef = useRef<THREE.InstancedMesh>(null);
  const spruceFarRef = useRef<THREE.InstancedMesh>(null);
  const firTrunkRef = useRef<THREE.InstancedMesh>(null);
  const firCanopyRef = useRef<THREE.InstancedMesh>(null);
  const firFarRef = useRef<THREE.InstancedMesh>(null);
  const rhodoTrunkRef = useRef<THREE.InstancedMesh>(null);
  const rhodoCanopyRef = useRef<THREE.InstancedMesh>(null);
  const rhodoFarRef = useRef<THREE.InstancedMesh>(null);
  const fallenLogRef = useRef<THREE.InstancedMesh>(null);
  const fernRef = useRef<THREE.InstancedMesh>(null);
  const shrubRef = useRef<THREE.InstancedMesh>(null);
  const understoryRef = useRef<THREE.InstancedMesh>(null);
  const reedRef = useRef<THREE.InstancedMesh>(null);
  const grassRef = useRef<THREE.InstancedMesh>(null);
  const rockRef = useRef<THREE.InstancedMesh>(null);
  const rockOutcropRef = useRef<THREE.InstancedMesh>(null);
  const smallStoneRef = useRef<THREE.InstancedMesh>(null);

  const windUniformRef = useRef<{ value: number } | null>(null);
  const lastSyncPosRef = useRef<{
    x: number;
    z: number;
    quality: GraphicsQuality;
    isMobile: boolean;
  } | null>(null);

  const worldProps = useMemo(() => getWorldPropsData(), []);

  const spatial = useMemo(
    () => ({
      bamboo: buildSpatialFloraIndex(worldProps.bambooClumps),
      betel: buildSpatialFloraIndex(worldProps.betelPalms),
      coconut: buildSpatialFloraIndex(worldProps.coconutPalms),
      banana: buildSpatialFloraIndex(worldProps.bananaTrees),
      teaBush: buildSpatialFloraIndex(worldProps.teaBushes),
      albizia: buildSpatialFloraIndex(worldProps.albiziaShadeTrees),
      broadleaf: buildSpatialFloraIndex(worldProps.broadleafTrees),
      broadleafSpread: buildSpatialFloraIndex(worldProps.broadleafSpreadTrees),
      jungleCanopy: buildSpatialFloraIndex(worldProps.jungleCanopyTrees),
      hillTree: buildSpatialFloraIndex(worldProps.hillTrees),
      hillPine: buildSpatialFloraIndex(worldProps.hillPineTrees),
      spruce: buildSpatialFloraIndex(worldProps.spruceTrees),
      mountainFir: buildSpatialFloraIndex(worldProps.mountainFirTrees),
      rhododendron: buildSpatialFloraIndex(worldProps.rhododendronTrees),
      fallenLogs: buildSpatialFloraIndex(worldProps.fallenLogs),
      hillFern: buildSpatialFloraIndex(worldProps.hillFerns),
      shrub: buildSpatialFloraIndex(worldProps.roadsideShrubs),
      understory: buildSpatialFloraIndex(worldProps.understoryPlants),
      reed: buildSpatialFloraIndex(worldProps.reedClumps),
      grass: buildSpatialFloraIndex(worldProps.grassTufts),
    }),
    [worldProps],
  );

  const { geos, tex, mats, windUniform } = useMemo(() => {
    const maxAniso = Math.min(isMobile ? 4 : 8, gl.capabilities.getMaxAnisotropy());
    const tSet = createFoliageTextureSet(maxAniso);
    const uniform = { value: 0 };

    const bambooStalk = new THREE.MeshStandardMaterial({
      color: '#879e43',
      roughness: 0.74,
      metalness: 0.02,
    });
    applyTrunkShader(bambooStalk, uniform, 8.8);
    const bambooLeaf = new THREE.MeshStandardMaterial({
      map: tSet.bambooLeafMap,
      alphaTest: 0.36,
      roughness: 0.8,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(bambooLeaf, uniform, 0.24, 0.16, 8.8, 0.32);

    const betelTrunk = new THREE.MeshStandardMaterial({
      map: tSet.barkMap,
      normalMap: tSet.barkNormal,
      color: '#9a8c78',
      roughness: 0.9,
    });
    applyTrunkShader(betelTrunk, uniform, 9.0);
    const betelCrown = new THREE.MeshStandardMaterial({
      map: tSet.palmFrondMap,
      alphaTest: 0.34,
      roughness: 0.76,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(betelCrown, uniform, 0.24, 0.15, 9.5, 0.35);

    const coconutTrunk = new THREE.MeshStandardMaterial({
      map: tSet.barkMap,
      normalMap: tSet.barkNormal,
      color: '#7a6856',
      roughness: 0.9,
    });
    applyTrunkShader(coconutTrunk, uniform, 8.5);
    const coconutCrown = new THREE.MeshStandardMaterial({
      map: tSet.palmFrondMap,
      alphaTest: 0.34,
      roughness: 0.76,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(coconutCrown, uniform, 0.26, 0.14, 9.2, 0.35);

    const bananaStem = new THREE.MeshStandardMaterial({
      color: '#687a38',
      roughness: 0.86,
    });
    applyTrunkShader(bananaStem, uniform, 2.5);
    const bananaLeaf = new THREE.MeshStandardMaterial({
      color: '#769d3b',
      roughness: 0.64,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(bananaLeaf, uniform, 0.18, 0.32, 3.2, 0.38);

    const teaBush = new THREE.MeshStandardMaterial({
      map: tSet.teaLeafCardMap,
      alphaTest: 0.36,
      roughness: 0.76,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(teaBush, uniform, 0.095, 0.68, 1.35, 0.28);

    const albiziaTrunk = new THREE.MeshStandardMaterial({
      map: tSet.barkMap,
      normalMap: tSet.barkNormal,
      color: '#9b8d7e',
      roughness: 0.92,
    });
    applyTrunkShader(albiziaTrunk, uniform, 6.8);
    const albiziaCanopy = new THREE.MeshStandardMaterial({
      map: tSet.broadleafCardMap,
      alphaTest: 0.36,
      roughness: 0.82,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(albiziaCanopy, uniform, 0.24, 0.14, 8.2, 0.36);

    const broadleafTrunk = new THREE.MeshStandardMaterial({
      map: tSet.barkMap,
      normalMap: tSet.barkNormal,
      roughness: 0.94,
    });
    applyTrunkShader(broadleafTrunk, uniform, 5.6);
    const broadleafCanopy = new THREE.MeshStandardMaterial({
      map: tSet.broadleafCardMap,
      alphaTest: 0.36,
      roughness: 0.82,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(broadleafCanopy, uniform, 0.24, 0.15, 7.2, 0.3);

    const jungleTrunk = new THREE.MeshStandardMaterial({
      map: tSet.barkMap,
      normalMap: tSet.barkNormal,
      color: '#634f3d',
      roughness: 0.94,
    });
    applyTrunkShader(jungleTrunk, uniform, 8.6);
    const jungleCanopy = new THREE.MeshStandardMaterial({
      map: tSet.broadleafCardMap,
      alphaTest: 0.36,
      roughness: 0.82,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(jungleCanopy, uniform, 0.24, 0.12, 10.5, 0.32);

    const hillTrunk = new THREE.MeshStandardMaterial({
      map: tSet.barkMap,
      normalMap: tSet.barkNormal,
      color: '#554233',
      roughness: 0.94,
    });
    applyTrunkShader(hillTrunk, uniform, 6.0);
    const hillCanopy = new THREE.MeshStandardMaterial({
      map: tSet.broadleafCardMap,
      alphaTest: 0.36,
      roughness: 0.84,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(hillCanopy, uniform, 0.24, 0.14, 8.2, 0.28);

    const pineTrunk = new THREE.MeshStandardMaterial({
      map: tSet.coniferBarkMap,
      normalMap: tSet.barkNormal,
      color: '#9e8472',
      roughness: 0.94,
    });
    applyTrunkShader(pineTrunk, uniform, 9.9);
    const pineCanopy = new THREE.MeshStandardMaterial({
      map: tSet.pineNeedleCardMap,
      alphaTest: 0.34,
      roughness: 0.86,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(pineCanopy, uniform, 0.2, 0.12, 9.6, 0.22);

    const firTrunk = new THREE.MeshStandardMaterial({
      map: tSet.coniferBarkMap,
      normalMap: tSet.barkNormal,
      color: '#8e7869',
      roughness: 0.94,
    });
    applyTrunkShader(firTrunk, uniform, 12.2);
    const firCanopy = new THREE.MeshStandardMaterial({
      map: tSet.mountainFirCardMap,
      alphaTest: 0.34,
      roughness: 0.86,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(firCanopy, uniform, 0.18, 0.11, 12.2, 0.22);

    const spruceTrunk = new THREE.MeshStandardMaterial({
      map: tSet.coniferBarkMap,
      normalMap: tSet.barkNormal,
      color: '#917a6b',
      roughness: 0.95,
    });
    applyTrunkShader(spruceTrunk, uniform, 13.8);
    const spruceCanopy = new THREE.MeshStandardMaterial({
      map: tSet.spruceNeedleCardMap,
      alphaTest: 0.34,
      roughness: 0.88,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(spruceCanopy, uniform, 0.16, 0.10, 13.6, 0.2);

    const rhodoTrunk = new THREE.MeshStandardMaterial({
      map: tSet.barkMap,
      normalMap: tSet.barkNormal,
      color: '#5a4332',
      roughness: 0.94,
    });
    applyTrunkShader(rhodoTrunk, uniform, 4.0);
    const rhodoCanopy = new THREE.MeshStandardMaterial({
      map: tSet.rhododendronCardMap,
      alphaTest: 0.34,
      roughness: 0.82,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(rhodoCanopy, uniform, 0.2, 0.16, 5.2, 0.32);

    const fallenLogMat = new THREE.MeshStandardMaterial({
      map: tSet.barkMap,
      normalMap: tSet.barkNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.96,
      metalness: 0.02,
    });
    applyTrunkShader(fallenLogMat, uniform, 1.0, true);

    // Lightweight distant canopy LOD materials (no vertex wind shader, zero shadow cost)
    const farBroadleafMat = new THREE.MeshStandardMaterial({
      map: tSet.broadleafCardMap,
      alphaTest: 0.32,
      roughness: 0.9,
      side: THREE.DoubleSide,
    });
    applyFarOrRockShader(farBroadleafMat, 8.5, false);
    const farPineMat = new THREE.MeshStandardMaterial({
      map: tSet.pineNeedleCardMap,
      alphaTest: 0.3,
      roughness: 0.92,
      side: THREE.DoubleSide,
    });
    applyFarOrRockShader(farPineMat, 9.6, false);
    const farSpruceMat = new THREE.MeshStandardMaterial({
      map: tSet.spruceNeedleCardMap,
      alphaTest: 0.3,
      roughness: 0.92,
      side: THREE.DoubleSide,
    });
    applyFarOrRockShader(farSpruceMat, 12.5, false);
    const farFirMat = new THREE.MeshStandardMaterial({
      map: tSet.mountainFirCardMap,
      alphaTest: 0.3,
      roughness: 0.92,
      side: THREE.DoubleSide,
    });
    applyFarOrRockShader(farFirMat, 11.5, false);
    const farRhodoMat = new THREE.MeshStandardMaterial({
      map: tSet.rhododendronCardMap,
      alphaTest: 0.3,
      roughness: 0.88,
      side: THREE.DoubleSide,
    });
    applyFarOrRockShader(farRhodoMat, 5.8, false);

    const hillFern = new THREE.MeshStandardMaterial({
      map: tSet.fernFrondMap,
      alphaTest: 0.34,
      roughness: 0.84,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(hillFern, uniform, 0.16, 0.78, 1.32, 0.34);

    const shrub = new THREE.MeshStandardMaterial({
      map: tSet.broadleafCardMap,
      alphaTest: 0.38,
      roughness: 0.86,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(shrub, uniform, 0.12, 0.65, 1.75, 0.28);

    const understoryMat = new THREE.MeshStandardMaterial({
      map: tSet.understoryLeafCardMap,
      alphaTest: 0.34,
      roughness: 0.86,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(understoryMat, uniform, 0.1, 0.85, 1.1, 0.28);

    const reed = new THREE.MeshStandardMaterial({
      map: tSet.reedTuftMap,
      alphaTest: 0.32,
      roughness: 0.84,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(reed, uniform, 0.22, 0.65, 1.7, 0.38);

    const grass = new THREE.MeshStandardMaterial({
      map: tSet.grassTuftMap,
      alphaTest: 0.34,
      roughness: 0.86,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(grass, uniform, 0.15, 1.15, 0.72, 0.35);

    const rock = new THREE.MeshStandardMaterial({
      map: tSet.rockDetailMap,
      normalMap: tSet.barkNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      color: '#ffffff',
      roughness: 0.93,
      metalness: 0.03,
    });
    applyFarOrRockShader(rock, 1.2, true);

    return {
      geos: {
        bamboo: buildBambooGeos(),
        betel: buildBetelPalmGeos(),
        coconut: buildCoconutPalmGeos(),
        banana: buildBananaGeos(),
        teaBush: buildTeaBushGeo(),
        albizia: buildAlbiziaShadeGeos(),
        broadleaf: buildBroadleafTreeGeos(),
        broadleafSpread: buildBroadleafSpreadGeos(),
        jungleCanopy: buildJungleCanopyGeos(),
        hillTree: buildHillTreeGeos(),
        hillPine: buildHillPineGeos(),
        spruce: buildSpruceTreeGeos(),
        mountainFir: buildMountainFirGeos(),
        rhododendron: buildRhododendronGeos(),
        fallenLog: buildFallenLogGeo(),
        hillFern: buildHillFernGeo(),
        shrub: buildRoadsideShrubGeo(),
        understory: buildUnderstoryPlantGeo(),
        reed: buildReedClumpGeo(),
        grass: buildGrassTuftGeo(),
        rock: buildGraniteBoulderGeo(),
        rockOutcrop: buildStratifiedOutcropGeo(),
        smallStone: buildRiverStoneGeo(),
      },
      tex: tSet,
      mats: {
        bambooStalk,
        bambooLeaf,
        betelTrunk,
        betelCrown,
        coconutTrunk,
        coconutCrown,
        bananaStem,
        bananaLeaf,
        teaBush,
        albiziaTrunk,
        albiziaCanopy,
        broadleafTrunk,
        broadleafCanopy,
        jungleTrunk,
        jungleCanopy,
        hillTrunk,
        hillCanopy,
        pineTrunk,
        pineCanopy,
        spruceTrunk,
        spruceCanopy,
        firTrunk,
        firCanopy,
        rhodoTrunk,
        rhodoCanopy,
        fallenLogMat,
        farBroadleafMat,
        farPineMat,
        farSpruceMat,
        farFirMat,
        farRhodoMat,
        hillFern,
        shrub,
        understoryMat,
        reed,
        grass,
        rock,
      },
      windUniform: uniform,
    };
  }, [gl, isMobile]);

  const pendingLodQueueRef = useRef<{
    tasks: number[];
    px: number;
    pz: number;
    quality: GraphicsQuality;
    mobile: boolean;
  } | null>(null);

  useEffect(() => {
    windUniformRef.current = windUniform;
    return () => {
      windUniformRef.current = null;
    };
  }, [windUniform]);

  const runLodTask = useMemo(
    () =>
      (
        taskId: number,
        px: number,
        pz: number,
        quality: GraphicsQuality,
        mobile: boolean,
      ) => {
        const nearTreeDist = mobile
          ? quality === 'low'
            ? 145
            : quality === 'medium'
              ? 200
              : quality === 'high'
                ? 280
                : 380
          : quality === 'low'
            ? 320
            : quality === 'medium'
              ? 500
              : quality === 'high'
                ? 680
                : 850;
        const farTreeDist = mobile
          ? quality === 'low'
            ? 560
            : quality === 'medium'
              ? 780
              : quality === 'high'
                ? 1050
                : 1400
          : quality === 'low'
            ? 980
            : quality === 'medium'
              ? 1420
              : quality === 'high'
                ? 1850
                : 2300;
        const midFloraDist = mobile
          ? quality === 'low'
            ? 155
            : quality === 'medium'
              ? 220
              : quality === 'high'
                ? 300
                : 420
          : quality === 'low'
            ? 340
            : quality === 'medium'
              ? 520
              : quality === 'high'
                ? 740
                : 920;
        const teaDist = mobile
          ? quality === 'low'
            ? 140
            : quality === 'medium'
              ? 200
              : quality === 'high'
                ? 270
                : 380
          : quality === 'low'
            ? 280
            : quality === 'medium'
              ? 420
              : quality === 'high'
                ? 580
                : 720;
        const shrubDist = mobile
          ? quality === 'low'
            ? 85
            : quality === 'medium'
              ? 125
              : quality === 'high'
                ? 175
                : 240
          : quality === 'low'
            ? 200
            : quality === 'medium'
              ? 320
              : quality === 'high'
                ? 460
                : 580;
        const grassDist = mobile
          ? quality === 'low'
            ? 60
            : quality === 'medium'
              ? 90
              : quality === 'high'
                ? 128
                : 180
          : quality === 'low'
            ? 145
            : quality === 'medium'
              ? 225
              : quality === 'high'
                ? 320
                : 400;
        const baseTreeDensity =
          quality === 'low'
            ? 0.62
            : quality === 'medium'
              ? 0.85
              : quality === 'high'
                ? 1.0
                : 1.15;
        const baseDetailDensity =
          quality === 'low'
            ? 0.5
            : quality === 'medium'
              ? 0.78
              : quality === 'high'
                ? 1.0
                : 1.15;
        const treeDensity = mobile ? baseTreeDensity * 0.85 : baseTreeDensity;
        const detailDensity = mobile ? baseDetailDensity * 0.72 : baseDetailDensity;

        switch (taskId) {
          case 0:
            updateInstancedRange(
              spatial.broadleaf,
              px,
              pz,
              0,
              nearTreeDist,
              treeDensity,
              broadleafTrunkRef.current,
              broadleafCanopyRef.current,
            );
            break;
          case 1:
            updateInstancedRange(
              spatial.jungleCanopy,
              px,
              pz,
              0,
              nearTreeDist,
              treeDensity,
              jungleTrunkRef.current,
              jungleCanopyRef.current,
            );
            break;
          case 2:
            updateInstancedRange(
              spatial.albizia,
              px,
              pz,
              0,
              nearTreeDist,
              treeDensity,
              albiziaTrunkRef.current,
              albiziaCanopyRef.current,
            );
            break;
          case 3:
            updateInstancedRange(
              spatial.hillTree,
              px,
              pz,
              0,
              nearTreeDist,
              treeDensity,
              hillTrunkRef.current,
              hillCanopyRef.current,
            );
            break;
          case 4:
            updateInstancedRange(
              spatial.hillPine,
              px,
              pz,
              0,
              nearTreeDist,
              treeDensity,
              pineTrunkRef.current,
              pineCanopyRef.current,
            );
            break;
          case 5:
            updateInstancedRange(
              spatial.broadleaf,
              px,
              pz,
              nearTreeDist,
              farTreeDist,
              treeDensity,
              broadleafFarRef.current,
              null,
            );
            break;
          case 6:
            updateInstancedRange(
              spatial.jungleCanopy,
              px,
              pz,
              nearTreeDist,
              farTreeDist,
              treeDensity,
              jungleFarRef.current,
              null,
            );
            break;
          case 7:
            updateInstancedRange(
              spatial.albizia,
              px,
              pz,
              nearTreeDist,
              farTreeDist,
              treeDensity,
              albiziaFarRef.current,
              null,
            );
            break;
          case 8:
            updateInstancedRange(
              spatial.hillTree,
              px,
              pz,
              nearTreeDist,
              farTreeDist,
              treeDensity,
              hillFarRef.current,
              null,
            );
            break;
          case 9:
            updateInstancedRange(
              spatial.hillPine,
              px,
              pz,
              nearTreeDist,
              farTreeDist,
              treeDensity,
              pineFarRef.current,
              null,
            );
            break;
          case 10:
            updateInstancedRange(
              spatial.bamboo,
              px,
              pz,
              0,
              midFloraDist,
              treeDensity,
              bambooStalkRef.current,
              bambooLeafRef.current,
            );
            break;
          case 11:
            updateInstancedRange(
              spatial.betel,
              px,
              pz,
              0,
              midFloraDist,
              treeDensity,
              betelTrunkRef.current,
              betelCrownRef.current,
            );
            break;
          case 12:
            updateInstancedRange(
              spatial.coconut,
              px,
              pz,
              0,
              midFloraDist,
              treeDensity,
              coconutTrunkRef.current,
              coconutCrownRef.current,
            );
            break;
          case 13:
            updateInstancedRange(
              spatial.banana,
              px,
              pz,
              0,
              midFloraDist * 0.72,
              detailDensity,
              bananaStemRef.current,
              bananaLeafRef.current,
            );
            break;
          case 14:
            updateInstancedRange(
              spatial.teaBush,
              px,
              pz,
              0,
              teaDist,
              detailDensity,
              teaBushRef.current,
              null,
            );
            break;
          case 15:
            updateInstancedRange(
              spatial.shrub,
              px,
              pz,
              0,
              shrubDist,
              detailDensity,
              shrubRef.current,
              null,
            );
            break;
          case 16:
            updateInstancedRange(
              spatial.reed,
              px,
              pz,
              0,
              shrubDist,
              detailDensity,
              reedRef.current,
              null,
            );
            break;
          case 17:
            updateInstancedRange(
              spatial.grass,
              px,
              pz,
              0,
              grassDist,
              detailDensity,
              grassRef.current,
              null,
            );
            break;
          case 18:
            updateInstancedRange(
              spatial.mountainFir,
              px,
              pz,
              0,
              nearTreeDist,
              treeDensity,
              firTrunkRef.current,
              firCanopyRef.current,
            );
            break;
          case 19:
            updateInstancedRange(
              spatial.mountainFir,
              px,
              pz,
              nearTreeDist,
              farTreeDist,
              treeDensity,
              firFarRef.current,
              null,
            );
            break;
          case 20:
            updateInstancedRange(
              spatial.rhododendron,
              px,
              pz,
              0,
              nearTreeDist,
              treeDensity,
              rhodoTrunkRef.current,
              rhodoCanopyRef.current,
            );
            break;
          case 21:
            updateInstancedRange(
              spatial.rhododendron,
              px,
              pz,
              nearTreeDist,
              farTreeDist,
              treeDensity,
              rhodoFarRef.current,
              null,
            );
            break;
          case 22:
            updateInstancedRange(
              spatial.hillFern,
              px,
              pz,
              0,
              shrubDist,
              detailDensity,
              fernRef.current,
              null,
            );
            break;
          case 23:
            updateInstancedRange(
              spatial.spruce,
              px,
              pz,
              0,
              nearTreeDist,
              treeDensity,
              spruceTrunkRef.current,
              spruceCanopyRef.current,
            );
            break;
          case 24:
            updateInstancedRange(
              spatial.spruce,
              px,
              pz,
              nearTreeDist,
              farTreeDist,
              treeDensity,
              spruceFarRef.current,
              null,
            );
            break;
          case 25:
            updateInstancedRange(
              spatial.broadleafSpread,
              px,
              pz,
              0,
              nearTreeDist,
              treeDensity,
              broadleafSpreadTrunkRef.current,
              broadleafSpreadCanopyRef.current,
            );
            break;
          case 26:
            updateInstancedRange(
              spatial.broadleafSpread,
              px,
              pz,
              nearTreeDist,
              farTreeDist,
              treeDensity,
              broadleafSpreadFarRef.current,
              null,
            );
            break;
          case 27:
            updateInstancedRange(
              spatial.fallenLogs,
              px,
              pz,
              0,
              shrubDist,
              detailDensity,
              fallenLogRef.current,
              null,
            );
            break;
          case 28:
            updateInstancedRange(
              spatial.understory,
              px,
              pz,
              0,
              shrubDist,
              detailDensity,
              understoryRef.current,
              null,
            );
            break;
        }
      },
    [spatial],
  );

  const syncDistanceLOD = useMemo(
    () => (px: number, pz: number, quality: GraphicsQuality, mobile: boolean) => {
      for (let t = 0; t < 29; t++) {
        runLodTask(t, px, pz, quality, mobile);
      }
      pendingLodQueueRef.current = null;
    },
    [runLodTask],
  );

  const zeroDeferredFoliageCounts = useMemo(
    () => () => {
      const deferredRefs = [
        pineTrunkRef.current,
        pineCanopyRef.current,
        spruceTrunkRef.current,
        spruceCanopyRef.current,
        firTrunkRef.current,
        firCanopyRef.current,
        rhodoTrunkRef.current,
        rhodoCanopyRef.current,
        fallenLogRef.current,
        reedRef.current,
        bambooStalkRef.current,
        bambooLeafRef.current,
        betelTrunkRef.current,
        betelCrownRef.current,
        coconutTrunkRef.current,
        coconutCrownRef.current,
        bananaStemRef.current,
        bananaLeafRef.current,
        teaBushRef.current,
        broadleafFarRef.current,
        broadleafSpreadFarRef.current,
        jungleFarRef.current,
        albiziaFarRef.current,
        hillFarRef.current,
        pineFarRef.current,
        spruceFarRef.current,
        firFarRef.current,
        rhodoFarRef.current,
      ];
      for (let i = 0; i < deferredRefs.length; i++) {
        const m = deferredRefs[i];
        if (m) m.count = 0;
      }
    },
    [],
  );

  const syncCoreMountLOD = useMemo(
    () => (px: number, pz: number, quality: GraphicsQuality, mobile: boolean) => {
      zeroDeferredFoliageCounts();
      const coreTasks = [0, 25, 1, 2, 3, 15, 22, 28, 17];
      for (let i = 0; i < coreTasks.length; i++) {
        runLodTask(coreTasks[i], px, pz, quality, mobile);
      }
      pendingLodQueueRef.current = {
        tasks: [4, 23, 18, 20, 27, 16, 10, 11, 12, 13, 14, 5, 26, 6, 7, 8, 9, 24, 19, 21],
        px,
        pz,
        quality,
        mobile,
      };
    },
    [runLodTask, zeroDeferredFoliageCounts],
  );

  useLayoutEffect(() => {
    populateStaticRocks(worldProps.rocks, rockRef.current);
    populateStaticRocks(worldProps.rockOutcrops, rockOutcropRef.current);
    populateStaticRocks(worldProps.smallStones, smallStoneRef.current);
  }, [worldProps, geos, mats]);

  // Initial sync synchronously before first WebGL frame (prevents uninitialized (0,0,0) road trees)
  useLayoutEffect(() => {
    const tel = telemetryRef.current;
    const px = tel ? tel.position[0] : 0;
    const pz = tel ? tel.position[2] : 0;
    lastSyncPosRef.current = { x: px, z: pz, quality: graphicsQuality, isMobile };
    syncCoreMountLOD(px, pz, graphicsQuality, isMobile);
  }, [graphicsQuality, isMobile, syncCoreMountLOD, telemetryRef, geos, mats, worldProps]);

  useFrame((_, delta) => {
    if (windUniformRef.current) {
      const dt = Math.min(delta, 0.05);
      windUniformRef.current.value += graphicsQuality === 'low' ? dt * 0.65 : dt;
    }

    const tel = telemetryRef.current;
    if (tel) {
      const px = tel.position[0];
      const pz = tel.position[2];
      const prev = lastSyncPosRef.current;
      if (
        !prev ||
        prev.quality !== graphicsQuality ||
        prev.isMobile !== isMobile
      ) {
        lastSyncPosRef.current = { x: px, z: pz, quality: graphicsQuality, isMobile };
        syncDistanceLOD(px, pz, graphicsQuality, isMobile);
      } else if (Math.hypot(px - prev.x, pz - prev.z) >= 192) {
        lastSyncPosRef.current = { x: px, z: pz, quality: graphicsQuality, isMobile };
        pendingLodQueueRef.current = {
          tasks: [
            0, 25, 1, 2, 3, 4, 23, 18, 20, 27, 15, 22, 28, 16, 17, 10, 11, 12, 13, 14, 5, 26, 6, 7,
            8, 9, 24, 19, 21,
          ],
          px,
          pz,
          quality: graphicsQuality,
          mobile: isMobile,
        };
      }
    }

    const queue = pendingLodQueueRef.current;
    if (queue && queue.tasks.length > 0) {
      // Process exactly 1 task per frame for ultra-smooth frame pacing (zero CPU stutters)
      const taskId = queue.tasks.shift()!;
      runLodTask(taskId, queue.px, queue.pz, queue.quality, queue.mobile);
      if (queue.tasks.length === 0) {
        pendingLodQueueRef.current = null;
      }
    }
  });

  useEffect(() => {
    return () => {
      geos.bamboo.stalks.dispose();
      geos.bamboo.leaves.dispose();
      geos.betel.trunk.dispose();
      geos.betel.crown.dispose();
      geos.coconut.trunk.dispose();
      geos.coconut.crown.dispose();
      geos.banana.stem.dispose();
      geos.banana.leaves.dispose();
      geos.teaBush.dispose();
      geos.albizia.trunk.dispose();
      geos.albizia.leaves.dispose();
      geos.albizia.farCanopy.dispose();
      geos.broadleaf.trunk.dispose();
      geos.broadleaf.leaves.dispose();
      geos.broadleaf.farCanopy.dispose();
      geos.broadleafSpread.trunk.dispose();
      geos.broadleafSpread.leaves.dispose();
      geos.broadleafSpread.farCanopy.dispose();
      geos.jungleCanopy.trunk.dispose();
      geos.jungleCanopy.leaves.dispose();
      geos.jungleCanopy.farCanopy.dispose();
      geos.hillTree.trunk.dispose();
      geos.hillTree.leaves.dispose();
      geos.hillTree.farCanopy.dispose();
      geos.hillPine.trunk.dispose();
      geos.hillPine.leaves.dispose();
      geos.hillPine.farCanopy.dispose();
      geos.spruce.trunk.dispose();
      geos.spruce.leaves.dispose();
      geos.spruce.farCanopy.dispose();
      geos.mountainFir.trunk.dispose();
      geos.mountainFir.leaves.dispose();
      geos.mountainFir.farCanopy.dispose();
      geos.rhododendron.trunk.dispose();
      geos.rhododendron.leaves.dispose();
      geos.rhododendron.farCanopy.dispose();
      geos.fallenLog.dispose();
      geos.hillFern.dispose();
      geos.shrub.dispose();
      geos.understory.dispose();
      geos.reed.dispose();
      geos.grass.dispose();
      geos.rock.dispose();
      geos.rockOutcrop.dispose();
      geos.smallStone.dispose();
      tex.barkMap.dispose();
      tex.coniferBarkMap.dispose();
      tex.barkNormal.dispose();
      tex.broadleafCardMap.dispose();
      tex.teaLeafCardMap.dispose();
      tex.pineNeedleCardMap.dispose();
      tex.spruceNeedleCardMap.dispose();
      tex.mountainFirCardMap.dispose();
      tex.rhododendronCardMap.dispose();
      tex.fernFrondMap.dispose();
      tex.palmFrondMap.dispose();
      tex.bambooLeafMap.dispose();
      tex.grassTuftMap.dispose();
      tex.reedTuftMap.dispose();
      tex.understoryLeafCardMap.dispose();
      tex.rockDetailMap.dispose();
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [geos, mats, tex]);

  const castTrunkShadows = isMobile
    ? graphicsQuality === 'ultra'
    : graphicsQuality === 'high' || graphicsQuality === 'ultra';
  // Alpha-tested double-sided leaf cards casting into shadow map are prohibitively expensive on mobile GPUs & low/medium GPUs
  const castLeafShadows = !isMobile && (graphicsQuality === 'high' || graphicsQuality === 'ultra');

  return (
    <group>
      {/* Assam Bamboo Groves */}
      {worldProps.bambooClumps.length > 0 && (
        <>
          <instancedMesh
            ref={bambooStalkRef}
            args={[geos.bamboo.stalks, mats.bambooStalk, worldProps.bambooClumps.length]}
            castShadow={castTrunkShadows}
            frustumCulled={false}
          />
          <instancedMesh
            ref={bambooLeafRef}
            args={[geos.bamboo.leaves, mats.bambooLeaf, worldProps.bambooClumps.length]}
            castShadow={castLeafShadows}
            receiveShadow
            frustumCulled={false}
          />
        </>
      )}

      {/* Betel Nut / Tamul Palms */}
      {worldProps.betelPalms.length > 0 && (
        <>
          <instancedMesh
            ref={betelTrunkRef}
            args={[geos.betel.trunk, mats.betelTrunk, worldProps.betelPalms.length]}
            castShadow={castTrunkShadows}
            frustumCulled={false}
          />
          <instancedMesh
            ref={betelCrownRef}
            args={[geos.betel.crown, mats.betelCrown, worldProps.betelPalms.length]}
            castShadow={castLeafShadows}
            receiveShadow
            frustumCulled={false}
          />
        </>
      )}

      {/* Sweeping Assam Coconut Palms */}
      {worldProps.coconutPalms.length > 0 && (
        <>
          <instancedMesh
            ref={coconutTrunkRef}
            args={[geos.coconut.trunk, mats.coconutTrunk, worldProps.coconutPalms.length]}
            castShadow={castTrunkShadows}
            frustumCulled={false}
          />
          <instancedMesh
            ref={coconutCrownRef}
            args={[geos.coconut.crown, mats.coconutCrown, worldProps.coconutPalms.length]}
            castShadow={castLeafShadows}
            receiveShadow
            frustumCulled={false}
          />
        </>
      )}

      {/* Banana Clusters */}
      {worldProps.bananaTrees.length > 0 && (
        <>
          <instancedMesh
            ref={bananaStemRef}
            args={[geos.banana.stem, mats.bananaStem, worldProps.bananaTrees.length]}
            castShadow={castTrunkShadows}
            frustumCulled={false}
          />
          <instancedMesh
            ref={bananaLeafRef}
            args={[geos.banana.leaves, mats.bananaLeaf, worldProps.bananaTrees.length]}
            castShadow={castLeafShadows}
            receiveShadow={!isMobile}
            frustumCulled={false}
          />
        </>
      )}

      {/* Dense Contoured Assam Tea Bushes */}
      {worldProps.teaBushes.length > 0 && (
        <instancedMesh
          ref={teaBushRef}
          args={[geos.teaBush, mats.teaBush, worldProps.teaBushes.length]}
          castShadow={castLeafShadows}
          receiveShadow
          frustumCulled={false}
        />
      )}

      {/* Tea Estate Albizia Umbrella Shade Trees (Near + Far LOD) */}
      {worldProps.albiziaShadeTrees.length > 0 && (
        <>
          <instancedMesh
            ref={albiziaTrunkRef}
            args={[geos.albizia.trunk, mats.albiziaTrunk, worldProps.albiziaShadeTrees.length]}
            castShadow={castTrunkShadows}
            frustumCulled={false}
          />
          <instancedMesh
            ref={albiziaCanopyRef}
            args={[geos.albizia.leaves, mats.albiziaCanopy, worldProps.albiziaShadeTrees.length]}
            castShadow={castLeafShadows}
            receiveShadow
            frustumCulled={false}
          />
          <instancedMesh
            ref={albiziaFarRef}
            args={[geos.albizia.farCanopy, mats.farBroadleafMat, worldProps.albiziaShadeTrees.length]}
            frustumCulled={false}
          />
        </>
      )}

      {/* Tropical Broadleaf / Monsoon Fig Trees (Near + Far LOD) */}
      {worldProps.broadleafTrees.length > 0 && (
        <>
          <instancedMesh
            ref={broadleafTrunkRef}
            args={[geos.broadleaf.trunk, mats.broadleafTrunk, worldProps.broadleafTrees.length]}
            castShadow={castTrunkShadows}
            frustumCulled={false}
          />
          <instancedMesh
            ref={broadleafCanopyRef}
            args={[geos.broadleaf.leaves, mats.broadleafCanopy, worldProps.broadleafTrees.length]}
            castShadow={castLeafShadows}
            receiveShadow
            frustumCulled={false}
          />
          <instancedMesh
            ref={broadleafFarRef}
            args={[geos.broadleaf.farCanopy, mats.farBroadleafMat, worldProps.broadleafTrees.length]}
            frustumCulled={false}
          />
        </>
      )}

      {/* Asymmetrical Spreading Oak & Wild Fig Trees (Near + Far LOD) */}
      {worldProps.broadleafSpreadTrees.length > 0 && (
        <>
          <instancedMesh
            ref={broadleafSpreadTrunkRef}
            args={[
              geos.broadleafSpread.trunk,
              mats.broadleafTrunk,
              worldProps.broadleafSpreadTrees.length,
            ]}
            castShadow={castTrunkShadows}
            frustumCulled={false}
          />
          <instancedMesh
            ref={broadleafSpreadCanopyRef}
            args={[
              geos.broadleafSpread.leaves,
              mats.broadleafCanopy,
              worldProps.broadleafSpreadTrees.length,
            ]}
            castShadow={castLeafShadows}
            receiveShadow
            frustumCulled={false}
          />
          <instancedMesh
            ref={broadleafSpreadFarRef}
            args={[
              geos.broadleafSpread.farCanopy,
              mats.farBroadleafMat,
              worldProps.broadleafSpreadTrees.length,
            ]}
            frustumCulled={false}
          />
        </>
      )}

      {/* Towering Hollong / Jungle Canopy Trees (Near + Far LOD) */}
      {worldProps.jungleCanopyTrees.length > 0 && (
        <>
          <instancedMesh
            ref={jungleTrunkRef}
            args={[geos.jungleCanopy.trunk, mats.jungleTrunk, worldProps.jungleCanopyTrees.length]}
            castShadow={castTrunkShadows}
            frustumCulled={false}
          />
          <instancedMesh
            ref={jungleCanopyRef}
            args={[geos.jungleCanopy.leaves, mats.jungleCanopy, worldProps.jungleCanopyTrees.length]}
            castShadow={castLeafShadows}
            receiveShadow
            frustumCulled={false}
          />
          <instancedMesh
            ref={jungleFarRef}
            args={[geos.jungleCanopy.farCanopy, mats.farBroadleafMat, worldProps.jungleCanopyTrees.length]}
            frustumCulled={false}
          />
        </>
      )}

      {/* Northeast Mountain Subtropical Hill Trees (Near + Far LOD) */}
      {worldProps.hillTrees.length > 0 && (
        <>
          <instancedMesh
            ref={hillTrunkRef}
            args={[geos.hillTree.trunk, mats.hillTrunk, worldProps.hillTrees.length]}
            castShadow={castTrunkShadows}
            frustumCulled={false}
          />
          <instancedMesh
            ref={hillCanopyRef}
            args={[geos.hillTree.leaves, mats.hillCanopy, worldProps.hillTrees.length]}
            castShadow={castLeafShadows}
            receiveShadow
            frustumCulled={false}
          />
          <instancedMesh
            ref={hillFarRef}
            args={[geos.hillTree.farCanopy, mats.farBroadleafMat, worldProps.hillTrees.length]}
            frustumCulled={false}
          />
        </>
      )}

      {/* Khasi Mountain Conifer Pines (Near + Far LOD) */}
      {worldProps.hillPineTrees.length > 0 && (
        <>
          <instancedMesh
            ref={pineTrunkRef}
            args={[geos.hillPine.trunk, mats.pineTrunk, worldProps.hillPineTrees.length]}
            castShadow={castTrunkShadows}
            frustumCulled={false}
          />
          <instancedMesh
            ref={pineCanopyRef}
            args={[geos.hillPine.leaves, mats.pineCanopy, worldProps.hillPineTrees.length]}
            castShadow={castLeafShadows}
            receiveShadow
            frustumCulled={false}
          />
          <instancedMesh
            ref={pineFarRef}
            args={[geos.hillPine.farCanopy, mats.farPineMat, worldProps.hillPineTrees.length]}
            frustumCulled={false}
          />
        </>
      )}

      {/* Tall Elongated Himalayan Spruce Trees (Near + Far LOD) */}
      {worldProps.spruceTrees.length > 0 && (
        <>
          <instancedMesh
            ref={spruceTrunkRef}
            args={[geos.spruce.trunk, mats.spruceTrunk, worldProps.spruceTrees.length]}
            castShadow={castTrunkShadows}
            frustumCulled={false}
          />
          <instancedMesh
            ref={spruceCanopyRef}
            args={[geos.spruce.leaves, mats.spruceCanopy, worldProps.spruceTrees.length]}
            castShadow={castLeafShadows}
            receiveShadow
            frustumCulled={false}
          />
          <instancedMesh
            ref={spruceFarRef}
            args={[geos.spruce.farCanopy, mats.farSpruceMat, worldProps.spruceTrees.length]}
            frustumCulled={false}
          />
        </>
      )}

      {/* Eastern Himalayan Silver Fir / Deodar Cedar (Near + Far LOD) */}
      {worldProps.mountainFirTrees.length > 0 && (
        <>
          <instancedMesh
            ref={firTrunkRef}
            args={[geos.mountainFir.trunk, mats.firTrunk, worldProps.mountainFirTrees.length]}
            castShadow={castTrunkShadows}
            frustumCulled={false}
          />
          <instancedMesh
            ref={firCanopyRef}
            args={[geos.mountainFir.leaves, mats.firCanopy, worldProps.mountainFirTrees.length]}
            castShadow={castLeafShadows}
            receiveShadow
            frustumCulled={false}
          />
          <instancedMesh
            ref={firFarRef}
            args={[geos.mountainFir.farCanopy, mats.farFirMat, worldProps.mountainFirTrees.length]}
            frustumCulled={false}
          />
        </>
      )}

      {/* Sikkim & Arunachal Flowering Rhododendron Groves (Near + Far LOD) */}
      {worldProps.rhododendronTrees.length > 0 && (
        <>
          <instancedMesh
            ref={rhodoTrunkRef}
            args={[geos.rhododendron.trunk, mats.rhodoTrunk, worldProps.rhododendronTrees.length]}
            castShadow={castTrunkShadows}
            frustumCulled={false}
          />
          <instancedMesh
            ref={rhodoCanopyRef}
            args={[geos.rhododendron.leaves, mats.rhodoCanopy, worldProps.rhododendronTrees.length]}
            castShadow={castLeafShadows}
            receiveShadow
            frustumCulled={false}
          />
          <instancedMesh
            ref={rhodoFarRef}
            args={[geos.rhododendron.farCanopy, mats.farRhodoMat, worldProps.rhododendronTrees.length]}
            frustumCulled={false}
          />
        </>
      )}

      {/* Fallen Mossy Woodland Logs */}
      {worldProps.fallenLogs.length > 0 && (
        <instancedMesh
          ref={fallenLogRef}
          args={[geos.fallenLog, mats.fallenLogMat, worldProps.fallenLogs.length]}
          castShadow={castTrunkShadows}
          receiveShadow
          frustumCulled={false}
        />
      )}

      {/* Himalayan Gully Ferns & Moisture-Loving Understory */}
      {worldProps.hillFerns.length > 0 && (
        <instancedMesh
          ref={fernRef}
          args={[geos.hillFern, mats.hillFern, worldProps.hillFerns.length]}
          receiveShadow={!isMobile}
          frustumCulled={false}
        />
      )}

      {/* Roadside Wild Undergrowth & Shrubs */}
      {worldProps.roadsideShrubs.length > 0 && (
        <instancedMesh
          ref={shrubRef}
          args={[geos.shrub, mats.shrub, worldProps.roadsideShrubs.length]}
          receiveShadow={!isMobile}
          frustumCulled={false}
        />
      )}

      {/* Woodland Understory Herbs & Low Brambles */}
      {worldProps.understoryPlants.length > 0 && (
        <instancedMesh
          ref={understoryRef}
          args={[geos.understory, mats.understoryMat, worldProps.understoryPlants.length]}
          receiveShadow={!isMobile}
          frustumCulled={false}
        />
      )}

      {/* Riverbank & Pond-Edge Reeds / Kashful */}
      {worldProps.reedClumps.length > 0 && (
        <instancedMesh
          ref={reedRef}
          args={[geos.reed, mats.reed, worldProps.reedClumps.length]}
          frustumCulled={false}
        />
      )}

      {/* Paddy Rice Shoots & Wild Roadside Grass */}
      {worldProps.grassTufts.length > 0 && (
        <instancedMesh
          ref={grassRef}
          args={[geos.grass, mats.grass, worldProps.grassTufts.length]}
          frustumCulled={false}
        />
      )}

      {/* Natural Granite & Sandstone Boulders */}
      {worldProps.rocks.length > 0 && (
        <instancedMesh
          ref={rockRef}
          args={[geos.rock, mats.rock, worldProps.rocks.length]}
          castShadow={castTrunkShadows}
          receiveShadow
        />
      )}

      {/* Exposed Mountain Rock Formations & Crags */}
      {worldProps.rockOutcrops.length > 0 && (
        <instancedMesh
          ref={rockOutcropRef}
          args={[geos.rockOutcrop, mats.rock, worldProps.rockOutcrops.length]}
          castShadow={castTrunkShadows}
          receiveShadow
        />
      )}

      {/* Smaller Scree Stones & Riverbank Cobbles */}
      {worldProps.smallStones.length > 0 && (
        <instancedMesh
          ref={smallStoneRef}
          args={[geos.smallStone, mats.rock, worldProps.smallStones.length]}
          receiveShadow
        />
      )}
    </group>
  );
}
