'use client';

import { useEffect, useMemo, useRef } from 'react';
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

interface FoliageInstancedProps {
  telemetryRef: React.MutableRefObject<VehicleTelemetry | null>;
  graphicsQuality: GraphicsQuality;
  isMobile?: boolean;
}

const CELL_SIZE = 200;
const GRID_COLS = Math.ceil(WORLD_BOUNDS.size / CELL_SIZE);
const GRID_ROWS = Math.ceil(WORLD_BOUNDS.size / CELL_SIZE);
const UPDATE_STEP_METERS = 64;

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
  for (let i = 0; i < count; i++) {
    const it = items[i];
    dummy.position.set(it.position[0], it.position[1], it.position[2]);
    dummy.rotation.set(0, it.rotationY, 0);
    dummy.scale.setScalar(it.scale);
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
  for (const c of clusters) {
    const angles = [0, Math.PI / 3, (2 * Math.PI) / 3];
    for (let i = 0; i < angles.length; i++) {
      const p = new THREE.PlaneGeometry(c.size, c.size);
      p.rotateX((i - 1) * 0.34);
      p.rotateY(angles[i]);
      p.translate(c.x, c.y, c.z);
      cards.push(p);
    }
    const top = new THREE.PlaneGeometry(c.size * 0.94, c.size * 0.94);
    top.rotateX(-Math.PI * 0.44);
    top.translate(c.x, c.y + c.size * 0.16, c.z);
    cards.push(top);
  }
  const merged = mergeGeometriesWithUV(cards);
  applySphericalNormals(merged, canopyCenter[0], canopyCenter[1], canopyCenter[2]);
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
    const radius = rBottom * (1 - t) + rTop * t + (t < 0.15 ? (0.15 - t) * rBottom * 0.9 : 0);
    curve.getPointAt(t, center);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    for (let j = 0; j < ringVerts; j++) {
      const idx = i * ringVerts + j;
      const theta = (j / radialSegs) * Math.PI * 2;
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
  const trunkParts: THREE.BufferGeometry[] = [];
  trunkParts.push(
    createTaperedBranch(
      [
        new THREE.Vector3(0, -0.1, 0),
        new THREE.Vector3(0.06, 1.15, 0.04),
        new THREE.Vector3(-0.04, 2.35, -0.02),
        new THREE.Vector3(0.04, 3.55, 0.02),
      ],
      0.44,
      0.2,
      8,
      7,
    ),
  );

  const limbSpecs: THREE.Vector3[][] = [
    [
      new THREE.Vector3(0.0, 2.6, 0.0),
      new THREE.Vector3(-0.78, 3.45, 0.45),
      new THREE.Vector3(-1.55, 4.2, 0.78),
    ],
    [
      new THREE.Vector3(0.02, 2.75, 0.0),
      new THREE.Vector3(0.78, 3.55, -0.38),
      new THREE.Vector3(1.55, 4.3, -0.62),
    ],
    [
      new THREE.Vector3(0.0, 2.95, 0.02),
      new THREE.Vector3(0.24, 3.75, 0.85),
      new THREE.Vector3(0.48, 4.2, 1.45),
    ],
    [
      new THREE.Vector3(0.02, 3.1, -0.02),
      new THREE.Vector3(-0.2, 4.2, -0.82),
      new THREE.Vector3(-0.45, 4.8, -1.38),
    ],
  ];
  for (const pts of limbSpecs) {
    trunkParts.push(createTaperedBranch(pts, 0.16, 0.06, 5, 5));
  }

  const leaves = createLeafCardCluster(
    [
      { x: 0, y: 5.15, z: 0, size: 4.35 },
      { x: -1.75, y: 4.4, z: 0.8, size: 3.35 },
      { x: 1.75, y: 4.5, z: -0.6, size: 3.3 },
      { x: 0.48, y: 4.25, z: 1.65, size: 3.1 },
      { x: -0.58, y: 4.55, z: -1.65, size: 3.1 },
      { x: 0.12, y: 6.25, z: 0.12, size: 3.05 },
    ],
    [0, 4.85, 0],
  );

  return {
    trunk: mergeGeometriesWithUV(trunkParts),
    leaves,
    farCanopy: createFarCanopyLODGeo(4.85, 6.4, 5.1),
  };
}

function buildJungleCanopyGeos() {
  const trunkParts: THREE.BufferGeometry[] = [
    createTaperedBranch(
      [
        new THREE.Vector3(0, -0.1, 0),
        new THREE.Vector3(0.05, 2.4, -0.04),
        new THREE.Vector3(-0.04, 5.2, 0.05),
        new THREE.Vector3(0.02, 7.6, 0.0),
      ],
      0.52,
      0.22,
      9,
      7,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.0, 5.9, 0.0),
        new THREE.Vector3(-1.3, 6.9, 0.7),
        new THREE.Vector3(-2.3, 7.6, 1.1),
      ],
      0.18,
      0.07,
      5,
      5,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.0, 6.0, 0.0),
        new THREE.Vector3(1.35, 7.0, -0.65),
        new THREE.Vector3(2.35, 7.75, -1.05),
      ],
      0.18,
      0.07,
      5,
      5,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.0, 6.2, 0.0),
        new THREE.Vector3(0.45, 7.25, 1.45),
        new THREE.Vector3(0.75, 7.85, 2.15),
      ],
      0.17,
      0.06,
      5,
      5,
    ),
  ];

  const leaves = createLeafCardCluster(
    [
      { x: 0, y: 8.6, z: 0, size: 5.2 },
      { x: -2.4, y: 7.7, z: 1.15, size: 4.1 },
      { x: 2.4, y: 7.85, z: -1.05, size: 4.05 },
      { x: 0.75, y: 7.75, z: 2.2, size: 3.85 },
      { x: -0.9, y: 7.95, z: -2.1, size: 3.85 },
      { x: 0.1, y: 9.8, z: 0.1, size: 3.7 },
      { x: -0.25, y: 6.2, z: 0.3, size: 3.35 },
    ],
    [0, 8.2, 0],
  );

  return {
    trunk: mergeGeometriesWithUV(trunkParts),
    leaves,
    farCanopy: createFarCanopyLODGeo(8.1, 8.6, 6.2),
  };
}

function buildAlbiziaShadeGeos() {
  const trunkParts: THREE.BufferGeometry[] = [
    createTaperedBranch(
      [
        new THREE.Vector3(0, -0.1, 0),
        new THREE.Vector3(0.08, 2.1, 0.04),
        new THREE.Vector3(-0.04, 4.3, -0.05),
        new THREE.Vector3(0.02, 6.1, 0.0),
      ],
      0.34,
      0.15,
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
        new THREE.Vector3(0, -0.1, 0),
        new THREE.Vector3(-0.08, 1.5, 0.05),
        new THREE.Vector3(0.06, 3.1, -0.04),
        new THREE.Vector3(0.0, 4.65, 0.0),
      ],
      0.34,
      0.12,
      8,
      7,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.02, 3.2, -0.02),
        new THREE.Vector3(-0.58, 4.1, 0.38),
        new THREE.Vector3(-0.98, 4.9, 0.65),
      ],
      0.12,
      0.045,
      4,
      5,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.02, 3.4, -0.02),
        new THREE.Vector3(0.6, 4.25, -0.28),
        new THREE.Vector3(1.0, 5.05, -0.48),
      ],
      0.12,
      0.045,
      4,
      5,
    ),
  ];

  const leaves = createLeafCardCluster(
    [
      { x: 0, y: 4.35, z: 0, size: 3.55 },
      { x: -0.95, y: 5.1, z: 0.7, size: 2.95 },
      { x: 0.98, y: 5.2, z: -0.5, size: 2.9 },
      { x: 0.1, y: 6.35, z: 0.1, size: 2.85 },
      { x: 0, y: 7.45, z: 0, size: 2.15 },
    ],
    [0, 5.4, 0],
  );

  return {
    trunk: mergeGeometriesWithUV(trunkParts),
    leaves,
    farCanopy: createFarCanopyLODGeo(5.45, 5.6, 5.2),
  };
}

function buildHillPineGeos() {
  const trunk = createTaperedBranch(
    [
      new THREE.Vector3(0, -0.1, 0),
      new THREE.Vector3(0.02, 2.8, -0.02),
      new THREE.Vector3(-0.02, 5.8, 0.02),
      new THREE.Vector3(0.0, 9.2, 0.0),
    ],
    0.32,
    0.05,
    8,
    6,
  );

  // Conical tiered needle boughs from lower skirt up to pointed apex
  const tiers = [
    { y: 3.1, r: 1.55, size: 2.8 },
    { y: 4.5, r: 1.35, size: 2.6 },
    { y: 5.9, r: 1.05, size: 2.35 },
    { y: 7.3, r: 0.72, size: 1.95 },
    { y: 8.65, r: 0.35, size: 1.55 },
  ];
  const clusters: { x: number; y: number; z: number; size: number }[] = [];
  for (let t = 0; t < tiers.length; t++) {
    const tier = tiers[t];
    clusters.push({ x: 0, y: tier.y + 0.35, z: 0, size: tier.size });
    const count = t < 3 ? 4 : 3;
    for (let k = 0; k < count; k++) {
      const ang = (k / count) * Math.PI * 2 + t * 0.7;
      clusters.push({
        x: Math.cos(ang) * tier.r,
        y: tier.y,
        z: Math.sin(ang) * tier.r,
        size: tier.size * 0.78,
      });
    }
  }
  const leaves = createLeafCardCluster(clusters, [0, 5.6, 0]);

  return {
    trunk,
    leaves,
    farCanopy: createFarCanopyLODGeo(5.8, 4.8, 6.8),
  };
}

function buildMountainFirGeos() {
  const trunk = createTaperedBranch(
    [
      new THREE.Vector3(0, -0.1, 0),
      new THREE.Vector3(0.03, 3.6, -0.02),
      new THREE.Vector3(-0.02, 7.6, 0.02),
      new THREE.Vector3(0.0, 11.4, 0.0),
    ],
    0.34,
    0.04,
    9,
    6,
  );

  // Tall slender Sikkim/Arunachal Silver Fir & Deodar tiered spire boughs
  const tiers = [
    { y: 2.8, r: 1.7, size: 3.1 },
    { y: 4.3, r: 1.48, size: 2.85 },
    { y: 5.8, r: 1.22, size: 2.55 },
    { y: 7.3, r: 0.94, size: 2.25 },
    { y: 8.8, r: 0.64, size: 1.85 },
    { y: 10.2, r: 0.34, size: 1.45 },
  ];
  const clusters: { x: number; y: number; z: number; size: number }[] = [];
  for (let t = 0; t < tiers.length; t++) {
    const tier = tiers[t];
    clusters.push({ x: 0, y: tier.y + 0.3, z: 0, size: tier.size });
    const count = t < 3 ? 4 : 3;
    for (let k = 0; k < count; k++) {
      const ang = (k / count) * Math.PI * 2 + t * 0.85;
      clusters.push({
        x: Math.cos(ang) * tier.r,
        y: tier.y,
        z: Math.sin(ang) * tier.r,
        size: tier.size * 0.76,
      });
    }
  }
  const leaves = createLeafCardCluster(clusters, [0, 6.8, 0]);

  return {
    trunk,
    leaves,
    farCanopy: createFarCanopyLODGeo(6.9, 4.6, 8.6),
  };
}

function buildRhododendronGeos() {
  // Gnarled multi-stemmed Himalayan hill rhododendron trunk & twisting limbs
  const trunkParts: THREE.BufferGeometry[] = [
    createTaperedBranch(
      [
        new THREE.Vector3(0, -0.1, 0),
        new THREE.Vector3(0.12, 0.95, 0.06),
        new THREE.Vector3(-0.08, 2.0, -0.05),
        new THREE.Vector3(0.05, 3.05, 0.02),
      ],
      0.30,
      0.13,
      7,
      6,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.04, 1.8, 0.02),
        new THREE.Vector3(-0.85, 2.65, 0.45),
        new THREE.Vector3(-1.45, 3.45, 0.72),
      ],
      0.13,
      0.045,
      5,
      5,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.04, 1.95, 0.0),
        new THREE.Vector3(0.92, 2.75, -0.42),
        new THREE.Vector3(1.52, 3.55, -0.68),
      ],
      0.13,
      0.045,
      5,
      5,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(-0.02, 2.2, -0.02),
        new THREE.Vector3(0.24, 3.05, 0.88),
        new THREE.Vector3(0.45, 3.7, 1.38),
      ],
      0.11,
      0.04,
      5,
      5,
    ),
  ];

  const leaves = createLeafCardCluster(
    [
      { x: 0, y: 3.95, z: 0, size: 3.65 },
      { x: -1.45, y: 3.55, z: 0.72, size: 2.95 },
      { x: 1.5, y: 3.65, z: -0.65, size: 2.95 },
      { x: 0.45, y: 3.75, z: 1.35, size: 2.75 },
      { x: -0.5, y: 3.85, z: -1.25, size: 2.75 },
      { x: 0.05, y: 4.95, z: 0.05, size: 2.65 },
    ],
    [0, 3.9, 0],
  );

  return {
    trunk: mergeGeometriesWithUV(trunkParts),
    leaves,
    farCanopy: createFarCanopyLODGeo(3.95, 5.4, 4.1),
  };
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
      { x: 0, y: 0.8, z: 0, size: 1.95 },
      { x: -0.48, y: 0.56, z: 0.34, size: 1.45 },
      { x: 0.46, y: 0.62, z: -0.32, size: 1.45 },
    ],
    [0, 0.54, 0],
  );
}

function buildHillFernGeo(): THREE.BufferGeometry {
  const p1 = new THREE.PlaneGeometry(1.75, 1.32);
  p1.rotateX(-0.18);
  p1.translate(0, 0.58, 0);
  const p2 = new THREE.PlaneGeometry(1.75, 1.32);
  p2.rotateY(Math.PI * 0.35);
  p2.rotateX(0.16);
  p2.translate(0, 0.58, 0);
  const p3 = new THREE.PlaneGeometry(1.75, 1.32);
  p3.rotateY(Math.PI * 0.7);
  p3.rotateZ(0.14);
  p3.translate(0, 0.56, 0);
  const merged = mergeGeometriesWithUV([p1, p2, p3]);
  applySphericalNormals(merged, 0, 0.28, 0);
  p1.dispose();
  p2.dispose();
  p3.dispose();
  return merged;
}

function buildReedClumpGeo(): THREE.BufferGeometry {
  const p1 = new THREE.PlaneGeometry(1.35, 1.75);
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
      0.86 +
      0.22 * Math.sin(x * 3.1 + y * 2.4) * Math.cos(z * 2.9) +
      0.1 * Math.sin(z * 5.4 - x * 4.2);
    const flatBase = y < -0.35 ? 0.65 : 1.0;
    pos.setXYZ(i, x * ridge, y * ridge * flatBase, z * ridge);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildGrassTuftGeo(): THREE.BufferGeometry {
  const p1 = new THREE.PlaneGeometry(0.95, 0.72);
  p1.translate(0, 0.34, 0);
  const p2 = p1.clone();
  p2.rotateY(Math.PI * 0.5);
  const p3 = p1.clone();
  p3.rotateY(Math.PI * 0.25);
  const merged = mergeGeometriesWithUV([p1, p2, p3]);
  applySphericalNormals(merged, 0, 0.16, 0);
  p1.dispose();
  p2.dispose();
  p3.dispose();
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
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWindTime;
         varying float vCanopyHeight;
         varying vec3 vFoliageWorldPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vCanopyHeight = clamp(position.y / ${canopyTop.toFixed(2)}, 0.0, 1.0);
         #ifdef USE_INSTANCING
           vec4 instOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
           float instanceSeed = fract(sin(instOrigin.x * 12.9898 + instOrigin.z * 78.233) * 43758.5453);
           float swayPhase = instOrigin.x * 0.054 + instOrigin.z * 0.047 + position.x * 0.42 + uWindTime * (1.45 + instanceSeed * 0.55);
           float gustWave = 0.65 + 0.55 * sin(instOrigin.x * 0.008 - instOrigin.z * 0.006 + uWindTime * 0.48 + instanceSeed * 3.14);
           float microVortex = sin(uWindTime * 2.3 + instOrigin.x * 0.18) * cos(uWindTime * 1.7 + instOrigin.z * 0.18) * 0.18;
         #else
           float swayPhase = position.x * 0.5 + position.z * 0.5 + uWindTime * 1.65;
           float gustWave = 0.85 + 0.3 * sin(uWindTime * 0.58);
           float microVortex = 0.0;
         #endif
         float heightWeight = clamp(position.y * ${heightScale.toFixed(3)}, 0.0, 1.0);
         float swayAmt = heightWeight * heightWeight * ${swayScale.toFixed(3)} * (gustWave + microVortex);
         float leafFlutter = sin(swayPhase * 2.8 + position.y * 1.9) * 0.28 * swayAmt;
         transformed.x += sin(swayPhase) * swayAmt + leafFlutter;
         transformed.z += cos(swayPhase * 0.78) * swayAmt * 0.78 + leafFlutter * 0.65;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         #ifdef USE_INSTANCING
           vFoliageWorldPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
         #else
           vFoliageWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         #endif`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying float vCanopyHeight;
         varying vec3 vFoliageWorldPos;
         const vec3 FOLIAGE_SUN_DIR = vec3(0.7208, 0.3145, -0.616);`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float canopyAo = mix(0.64, 1.13, smoothstep(0.04, 0.92, vCanopyHeight));
         diffuseColor.rgb *= canopyAo;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         vec3 fViewDir = normalize(cameraPosition - vFoliageWorldPos);
         float fBackLight = pow(max(0.0, dot(-fViewDir, FOLIAGE_SUN_DIR)), 2.5);
         totalEmissiveRadiance += diffuseColor.rgb * fBackLight * vec3(0.46, 0.55, 0.22) * ${translucency.toFixed(2)};`,
      )
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
           #ifdef FOG_EXP2
             float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
           #else
             float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
           #endif
           vec3 fFogDir = normalize(vFoliageWorldPos - cameraPosition);
           float fFogSun = pow(max(0.0, dot(fFogDir, FOLIAGE_SUN_DIR)), 2.2);
           vec3 fSunHaze = mix(fogColor, vec3(0.95, 0.85, 0.72), fFogSun * 0.52);
           gl_FragColor.rgb = mix( gl_FragColor.rgb, fSunHaze, fogFactor );
         #endif`,
      );
  };
  mat.needsUpdate = true;
}

function populateStaticRocks(rocks: RockInstanceData[], mesh: THREE.InstancedMesh | null) {
  if (!mesh || rocks.length === 0) return;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < rocks.length; i++) {
    const r = rocks[i];
    dummy.position.set(r.position[0], r.position[1], r.position[2]);
    dummy.rotation.set(r.rotation[0], r.rotation[1], r.rotation[2]);
    dummy.scale.set(r.scale[0], r.scale[1], r.scale[2]);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.count = rocks.length;
  mesh.instanceMatrix.needsUpdate = true;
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
  const jungleTrunkRef = useRef<THREE.InstancedMesh>(null);
  const jungleCanopyRef = useRef<THREE.InstancedMesh>(null);
  const jungleFarRef = useRef<THREE.InstancedMesh>(null);
  const hillTrunkRef = useRef<THREE.InstancedMesh>(null);
  const hillCanopyRef = useRef<THREE.InstancedMesh>(null);
  const hillFarRef = useRef<THREE.InstancedMesh>(null);
  const pineTrunkRef = useRef<THREE.InstancedMesh>(null);
  const pineCanopyRef = useRef<THREE.InstancedMesh>(null);
  const pineFarRef = useRef<THREE.InstancedMesh>(null);
  const firTrunkRef = useRef<THREE.InstancedMesh>(null);
  const firCanopyRef = useRef<THREE.InstancedMesh>(null);
  const firFarRef = useRef<THREE.InstancedMesh>(null);
  const rhodoTrunkRef = useRef<THREE.InstancedMesh>(null);
  const rhodoCanopyRef = useRef<THREE.InstancedMesh>(null);
  const rhodoFarRef = useRef<THREE.InstancedMesh>(null);
  const fernRef = useRef<THREE.InstancedMesh>(null);
  const shrubRef = useRef<THREE.InstancedMesh>(null);
  const reedRef = useRef<THREE.InstancedMesh>(null);
  const grassRef = useRef<THREE.InstancedMesh>(null);
  const rockRef = useRef<THREE.InstancedMesh>(null);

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
      jungleCanopy: buildSpatialFloraIndex(worldProps.jungleCanopyTrees),
      hillTree: buildSpatialFloraIndex(worldProps.hillTrees),
      hillPine: buildSpatialFloraIndex(worldProps.hillPineTrees),
      mountainFir: buildSpatialFloraIndex(worldProps.mountainFirTrees),
      rhododendron: buildSpatialFloraIndex(worldProps.rhododendronTrees),
      hillFern: buildSpatialFloraIndex(worldProps.hillFerns),
      shrub: buildSpatialFloraIndex(worldProps.roadsideShrubs),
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
    applyFoliageShader(teaBush, uniform, 0.08, 0.65, 1.35, 0.28);

    const albiziaTrunk = new THREE.MeshStandardMaterial({
      map: tSet.barkMap,
      normalMap: tSet.barkNormal,
      color: '#9b8d7e',
      roughness: 0.92,
    });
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
    const hillCanopy = new THREE.MeshStandardMaterial({
      map: tSet.broadleafCardMap,
      alphaTest: 0.36,
      roughness: 0.84,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(hillCanopy, uniform, 0.24, 0.14, 8.2, 0.28);

    const pineTrunk = new THREE.MeshStandardMaterial({
      map: tSet.barkMap,
      normalMap: tSet.barkNormal,
      color: '#4c382a',
      roughness: 0.94,
    });
    const pineCanopy = new THREE.MeshStandardMaterial({
      map: tSet.pineNeedleCardMap,
      alphaTest: 0.34,
      roughness: 0.86,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(pineCanopy, uniform, 0.2, 0.12, 9.6, 0.22);

    const firTrunk = new THREE.MeshStandardMaterial({
      map: tSet.barkMap,
      normalMap: tSet.barkNormal,
      color: '#45352b',
      roughness: 0.94,
    });
    const firCanopy = new THREE.MeshStandardMaterial({
      map: tSet.mountainFirCardMap,
      alphaTest: 0.34,
      roughness: 0.86,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(firCanopy, uniform, 0.18, 0.11, 11.4, 0.22);

    const rhodoTrunk = new THREE.MeshStandardMaterial({
      map: tSet.barkMap,
      normalMap: tSet.barkNormal,
      color: '#5a4332',
      roughness: 0.94,
    });
    const rhodoCanopy = new THREE.MeshStandardMaterial({
      map: tSet.rhododendronCardMap,
      alphaTest: 0.34,
      roughness: 0.82,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(rhodoCanopy, uniform, 0.2, 0.16, 5.2, 0.32);

    // Lightweight distant canopy LOD materials (no vertex wind shader, zero shadow cost)
    const farBroadleafMat = new THREE.MeshStandardMaterial({
      map: tSet.broadleafCardMap,
      alphaTest: 0.32,
      roughness: 0.9,
      side: THREE.DoubleSide,
    });
    const farPineMat = new THREE.MeshStandardMaterial({
      map: tSet.pineNeedleCardMap,
      alphaTest: 0.3,
      roughness: 0.92,
      side: THREE.DoubleSide,
    });
    const farFirMat = new THREE.MeshStandardMaterial({
      map: tSet.mountainFirCardMap,
      alphaTest: 0.3,
      roughness: 0.92,
      side: THREE.DoubleSide,
    });
    const farRhodoMat = new THREE.MeshStandardMaterial({
      map: tSet.rhododendronCardMap,
      alphaTest: 0.3,
      roughness: 0.88,
      side: THREE.DoubleSide,
    });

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
      normalMap: tSet.barkNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      color: '#696e74',
      roughness: 0.94,
      metalness: 0.03,
    });

    return {
      geos: {
        bamboo: buildBambooGeos(),
        betel: buildBetelPalmGeos(),
        coconut: buildCoconutPalmGeos(),
        banana: buildBananaGeos(),
        teaBush: buildTeaBushGeo(),
        albizia: buildAlbiziaShadeGeos(),
        broadleaf: buildBroadleafTreeGeos(),
        jungleCanopy: buildJungleCanopyGeos(),
        hillTree: buildHillTreeGeos(),
        hillPine: buildHillPineGeos(),
        mountainFir: buildMountainFirGeos(),
        rhododendron: buildRhododendronGeos(),
        hillFern: buildHillFernGeo(),
        shrub: buildRoadsideShrubGeo(),
        reed: buildReedClumpGeo(),
        grass: buildGrassTuftGeo(),
        rock: buildGraniteBoulderGeo(),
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
        firTrunk,
        firCanopy,
        rhodoTrunk,
        rhodoCanopy,
        farBroadleafMat,
        farPineMat,
        farFirMat,
        farRhodoMat,
        hillFern,
        shrub,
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
        }
      },
    [spatial],
  );

  const syncDistanceLOD = useMemo(
    () => (px: number, pz: number, quality: GraphicsQuality, mobile: boolean) => {
      for (let t = 0; t < 23; t++) {
        runLodTask(t, px, pz, quality, mobile);
      }
      pendingLodQueueRef.current = null;
    },
    [runLodTask],
  );

  // Initial sync & rock population on mount or graphics quality change
  useEffect(() => {
    populateStaticRocks(worldProps.rocks, rockRef.current);
    const tel = telemetryRef.current;
    const px = tel ? tel.position[0] : 0;
    const pz = tel ? tel.position[2] : 0;
    lastSyncPosRef.current = { x: px, z: pz, quality: graphicsQuality, isMobile };
    syncDistanceLOD(px, pz, graphicsQuality, isMobile);
  }, [graphicsQuality, isMobile, syncDistanceLOD, telemetryRef, worldProps]);

  useFrame((_, delta) => {
    if (graphicsQuality !== 'low' && windUniformRef.current) {
      windUniformRef.current.value += Math.min(delta, 0.05);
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
      } else if (Math.hypot(px - prev.x, pz - prev.z) >= UPDATE_STEP_METERS) {
        lastSyncPosRef.current = { x: px, z: pz, quality: graphicsQuality, isMobile };
        pendingLodQueueRef.current = {
          tasks: [0, 1, 2, 3, 4, 18, 20, 15, 22, 16, 17, 10, 11, 12, 13, 14, 5, 6, 7, 8, 9, 19, 21],
          px,
          pz,
          quality: graphicsQuality,
          mobile: isMobile,
        };
      }
    }

    const queue = pendingLodQueueRef.current;
    if (queue && queue.tasks.length > 0) {
      const batch = isMobile ? 3 : 4;
      for (let i = 0; i < batch && queue.tasks.length > 0; i++) {
        const taskId = queue.tasks.shift()!;
        runLodTask(taskId, queue.px, queue.pz, queue.quality, queue.mobile);
      }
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
      geos.jungleCanopy.trunk.dispose();
      geos.jungleCanopy.leaves.dispose();
      geos.jungleCanopy.farCanopy.dispose();
      geos.hillTree.trunk.dispose();
      geos.hillTree.leaves.dispose();
      geos.hillTree.farCanopy.dispose();
      geos.hillPine.trunk.dispose();
      geos.hillPine.leaves.dispose();
      geos.hillPine.farCanopy.dispose();
      geos.mountainFir.trunk.dispose();
      geos.mountainFir.leaves.dispose();
      geos.mountainFir.farCanopy.dispose();
      geos.rhododendron.trunk.dispose();
      geos.rhododendron.leaves.dispose();
      geos.rhododendron.farCanopy.dispose();
      geos.hillFern.dispose();
      geos.shrub.dispose();
      geos.reed.dispose();
      geos.grass.dispose();
      geos.rock.dispose();
      tex.barkMap.dispose();
      tex.barkNormal.dispose();
      tex.broadleafCardMap.dispose();
      tex.teaLeafCardMap.dispose();
      tex.pineNeedleCardMap.dispose();
      tex.mountainFirCardMap.dispose();
      tex.rhododendronCardMap.dispose();
      tex.fernFrondMap.dispose();
      tex.palmFrondMap.dispose();
      tex.bambooLeafMap.dispose();
      tex.grassTuftMap.dispose();
      tex.reedTuftMap.dispose();
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [geos, mats, tex]);

  const castTrunkShadows = isMobile
    ? graphicsQuality === 'high' || graphicsQuality === 'ultra'
    : graphicsQuality !== 'low';
  // Alpha-tested double-sided leaf cards casting into shadow map are prohibitively expensive on mobile GPUs
  const castLeafShadows = !isMobile && graphicsQuality !== 'low';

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

      {/* Mountain Granite Outcrops */}
      {worldProps.rocks.length > 0 && (
        <instancedMesh
          ref={rockRef}
          args={[geos.rock, mats.rock, worldProps.rocks.length]}
          castShadow={castTrunkShadows}
          receiveShadow
        />
      )}
    </group>
  );
}
