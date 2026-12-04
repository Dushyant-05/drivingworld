'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { createFoliageTextureSet } from '@/src/systems/proceduralTextures';
import type { GraphicsQuality } from '@/src/types/game';
import { getWorldPropsData, type FloraInstanceData } from '@/src/world/worldData';

interface FoliageInstancedProps {
  graphicsQuality: GraphicsQuality;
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
      (pos.getY(i) - centerY) * 0.85 + 0.35,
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
    const top = new THREE.PlaneGeometry(c.size * 0.92, c.size * 0.92);
    top.rotateX(-Math.PI * 0.42);
    top.translate(c.x, c.y + c.size * 0.16, c.z);
    cards.push(top);
  }
  const merged = mergeGeometriesWithUV(cards);
  applySphericalNormals(merged, canopyCenter[0], canopyCenter[1], canopyCenter[2]);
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
        new THREE.Vector3(0.04, 3.45, 0.02),
      ],
      0.42,
      0.19,
      8,
      7,
    ),
  );

  const limbSpecs: THREE.Vector3[][] = [
    [
      new THREE.Vector3(0.0, 2.6, 0.0),
      new THREE.Vector3(-0.72, 3.45, 0.42),
      new THREE.Vector3(-1.45, 4.15, 0.72),
    ],
    [
      new THREE.Vector3(0.02, 2.75, 0.0),
      new THREE.Vector3(0.75, 3.55, -0.35),
      new THREE.Vector3(1.48, 4.25, -0.58),
    ],
    [
      new THREE.Vector3(0.0, 2.95, 0.02),
      new THREE.Vector3(0.22, 3.7, 0.82),
      new THREE.Vector3(0.45, 4.15, 1.38),
    ],
    [
      new THREE.Vector3(0.02, 3.1, -0.02),
      new THREE.Vector3(-0.18, 4.2, -0.78),
      new THREE.Vector3(-0.42, 4.75, -1.32),
    ],
  ];
  for (const pts of limbSpecs) {
    trunkParts.push(createTaperedBranch(pts, 0.16, 0.06, 5, 5));
  }

  const leaves = createLeafCardCluster(
    [
      { x: 0, y: 5.1, z: 0, size: 4.15 },
      { x: -1.65, y: 4.35, z: 0.75, size: 3.2 },
      { x: 1.65, y: 4.45, z: -0.55, size: 3.15 },
      { x: 0.45, y: 4.2, z: 1.55, size: 2.95 },
      { x: -0.55, y: 4.5, z: -1.55, size: 2.95 },
      { x: 0.1, y: 6.15, z: 0.1, size: 2.85 },
    ],
    [0, 4.85, 0],
  );

  return {
    trunk: mergeGeometriesWithUV(trunkParts),
    leaves,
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
      0.32,
      0.11,
      8,
      7,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.02, 3.2, -0.02),
        new THREE.Vector3(-0.55, 4.1, 0.35),
        new THREE.Vector3(-0.92, 4.85, 0.6),
      ],
      0.11,
      0.045,
      4,
      5,
    ),
    createTaperedBranch(
      [
        new THREE.Vector3(0.02, 3.4, -0.02),
        new THREE.Vector3(0.58, 4.25, -0.25),
        new THREE.Vector3(0.95, 5.0, -0.45),
      ],
      0.11,
      0.045,
      4,
      5,
    ),
  ];

  const leaves = createLeafCardCluster(
    [
      { x: 0, y: 4.2, z: 0, size: 3.35 },
      { x: -0.85, y: 5.05, z: 0.65, size: 2.8 },
      { x: 0.92, y: 5.15, z: -0.45, size: 2.75 },
      { x: 0.1, y: 6.25, z: 0.1, size: 2.65 },
      { x: 0, y: 7.35, z: 0, size: 1.95 },
    ],
    [0, 5.4, 0],
  );

  return { trunk: mergeGeometriesWithUV(trunkParts), leaves };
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
      const tipPos = curve.getPoint(0.72 + l * 0.22);
      const p1 = new THREE.PlaneGeometry(2.15, 2.15);
      p1.rotateY(l * 1.1);
      p1.translate(tipPos.x, tipPos.y, tipPos.z);
      const p2 = new THREE.PlaneGeometry(2.15, 2.15);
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

function createArchedPalmCrown(frondCount: number, frondLength: number, crownY: number, tipX = 0, tipZ = 0) {
  const fronds: THREE.BufferGeometry[] = [];
  for (let i = 0; i < frondCount; i++) {
    const angle = (i / frondCount) * Math.PI * 2 + (i % 2) * 0.15;
    const f = new THREE.PlaneGeometry(1.45, frondLength, 1, 4);
    // Curve the plane vertices downward like a real arching palm frond!
    const pos = f.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const ly = pos.getY(v) + frondLength * 0.5; // 0 at stem base -> frondLength at tip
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
  // Slender straight-with-gentle-sway Areca Nut (Tamul) trunk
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
  // Iconic sweeping curved Assam coconut trunk leaning gently outward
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
    const paddle = new THREE.PlaneGeometry(0.68, 2.05, 1, 4);
    const pos = paddle.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const ly = pos.getY(v) + 1.025;
      const t = ly / 2.05;
      const droop = Math.sin(t * Math.PI * 0.65) * 0.38 - t * t * 0.92;
      pos.setY(v, droop);
      pos.setZ(v, t * 1.95);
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
      { x: 0, y: 0.48, z: 0, size: 1.65 },
      { x: -0.45, y: 0.42, z: 0.25, size: 1.35 },
      { x: 0.45, y: 0.44, z: -0.25, size: 1.35 },
    ],
    [0, 0.35, 0],
  );
}

function buildRoadsideShrubGeo(): THREE.BufferGeometry {
  return createLeafCardCluster(
    [
      { x: 0, y: 0.78, z: 0, size: 1.85 },
      { x: -0.45, y: 0.56, z: 0.32, size: 1.35 },
      { x: 0.42, y: 0.6, z: -0.28, size: 1.35 },
    ],
    [0, 0.55, 0],
  );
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
  const p1 = new THREE.PlaneGeometry(0.86, 0.64);
  p1.translate(0, 0.30, 0);
  const p2 = p1.clone();
  p2.rotateY(Math.PI * 0.5);
  const p3 = p1.clone();
  p3.rotateY(Math.PI * 0.25);
  const merged = mergeGeometriesWithUV([p1, p2, p3]);
  applySphericalNormals(merged, 0, 0.15, 0);
  p1.dispose();
  p2.dispose();
  p3.dispose();
  return merged;
}

function applyFloraInstances(
  items: FloraInstanceData[],
  dummy: THREE.Object3D,
  color: THREE.Color,
  primaryMesh: THREE.InstancedMesh | null,
  secondaryMesh?: THREE.InstancedMesh | null,
  tintSecondary = true,
) {
  if (items.length === 0) return;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    dummy.position.set(item.position[0], item.position[1], item.position[2]);
    dummy.rotation.set(0, item.rotationY, 0);
    dummy.scale.setScalar(item.scale);
    dummy.updateMatrix();

    if (primaryMesh) {
      primaryMesh.setMatrixAt(i, dummy.matrix);
    }
    if (secondaryMesh) {
      secondaryMesh.setMatrixAt(i, dummy.matrix);
      if (tintSecondary) {
        color.setRGB(item.tint[0], item.tint[1], item.tint[2]);
        secondaryMesh.setColorAt(i, color);
      }
    } else if (primaryMesh && tintSecondary) {
      color.setRGB(item.tint[0], item.tint[1], item.tint[2]);
      primaryMesh.setColorAt(i, color);
    }
  }

  if (primaryMesh) {
    primaryMesh.instanceMatrix.needsUpdate = true;
    if (primaryMesh.instanceColor) primaryMesh.instanceColor.needsUpdate = true;
    primaryMesh.computeBoundingSphere();
  }
  if (secondaryMesh) {
    secondaryMesh.instanceMatrix.needsUpdate = true;
    if (secondaryMesh.instanceColor) secondaryMesh.instanceColor.needsUpdate = true;
    secondaryMesh.computeBoundingSphere();
  }
}

function applyWindSwayShader(
  mat: THREE.MeshStandardMaterial,
  windUniform: { value: number },
  swayScale = 0.24,
  heightScale = 0.16,
) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWindTime;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         #ifdef USE_INSTANCING
           vec4 instOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
           float swayPhase = instOrigin.x * 0.042 + instOrigin.z * 0.036 + position.x * 0.35 + uWindTime * 1.6;
         #else
           float swayPhase = position.x * 0.5 + position.z * 0.5 + uWindTime * 1.6;
         #endif
         float heightWeight = clamp(position.y * ${heightScale.toFixed(3)}, 0.0, 1.0);
         float swayAmt = heightWeight * heightWeight * ${swayScale.toFixed(3)};
         transformed.x += sin(swayPhase) * swayAmt;
         transformed.z += cos(swayPhase * 0.73) * swayAmt * 0.75;`,
      );
  };
  mat.needsUpdate = true;
}

export default function FoliageInstanced({ graphicsQuality }: FoliageInstancedProps) {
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
  const broadleafTrunkRef = useRef<THREE.InstancedMesh>(null);
  const broadleafCanopyRef = useRef<THREE.InstancedMesh>(null);
  const hillTrunkRef = useRef<THREE.InstancedMesh>(null);
  const hillCanopyRef = useRef<THREE.InstancedMesh>(null);
  const shrubRef = useRef<THREE.InstancedMesh>(null);
  const grassRef = useRef<THREE.InstancedMesh>(null);
  const rockRef = useRef<THREE.InstancedMesh>(null);

  const windUniformRef = useRef<{ value: number } | null>(null);

  const worldProps = useMemo(() => getWorldPropsData(), []);

  const { geos, tex, mats, windUniform } = useMemo(() => {
    const maxAniso = Math.min(8, gl.capabilities.getMaxAnisotropy());
    const tSet = createFoliageTextureSet(maxAniso);
    const uniform = { value: 0 };

    const bambooStalk = new THREE.MeshStandardMaterial({
      color: '#879e43',
      roughness: 0.74,
      metalness: 0.02,
    });
    const bambooLeaf = new THREE.MeshStandardMaterial({
      map: tSet.bambooLeafMap,
      alphaTest: 0.38,
      roughness: 0.82,
      side: THREE.DoubleSide,
    });
    applyWindSwayShader(bambooLeaf, uniform, 0.22, 0.18);

    const betelTrunk = new THREE.MeshStandardMaterial({
      map: tSet.barkMap,
      normalMap: tSet.barkNormal,
      color: '#9a8c78',
      roughness: 0.9,
    });
    const betelCrown = new THREE.MeshStandardMaterial({
      map: tSet.palmFrondMap,
      alphaTest: 0.36,
      roughness: 0.78,
      side: THREE.DoubleSide,
    });
    applyWindSwayShader(betelCrown, uniform, 0.24, 0.16);

    const coconutTrunk = new THREE.MeshStandardMaterial({
      map: tSet.barkMap,
      normalMap: tSet.barkNormal,
      color: '#7a6856',
      roughness: 0.9,
    });
    const coconutCrown = new THREE.MeshStandardMaterial({
      map: tSet.palmFrondMap,
      alphaTest: 0.36,
      roughness: 0.78,
      side: THREE.DoubleSide,
    });
    applyWindSwayShader(coconutCrown, uniform, 0.26, 0.15);

    const bananaStem = new THREE.MeshStandardMaterial({
      color: '#687a38',
      roughness: 0.86,
    });
    const bananaLeaf = new THREE.MeshStandardMaterial({
      color: '#769d3b',
      roughness: 0.68,
      side: THREE.DoubleSide,
    });
    applyWindSwayShader(bananaLeaf, uniform, 0.18, 0.32);

    const teaBush = new THREE.MeshStandardMaterial({
      map: tSet.broadleafCardMap,
      alphaTest: 0.42,
      roughness: 0.84,
      side: THREE.DoubleSide,
    });
    applyWindSwayShader(teaBush, uniform, 0.08, 0.65);

    const broadleafTrunk = new THREE.MeshStandardMaterial({
      map: tSet.barkMap,
      normalMap: tSet.barkNormal,
      roughness: 0.94,
    });
    const broadleafCanopy = new THREE.MeshStandardMaterial({
      map: tSet.broadleafCardMap,
      alphaTest: 0.42,
      roughness: 0.84,
      side: THREE.DoubleSide,
    });
    applyWindSwayShader(broadleafCanopy, uniform, 0.25, 0.16);

    const hillTrunk = new THREE.MeshStandardMaterial({
      map: tSet.barkMap,
      normalMap: tSet.barkNormal,
      color: '#554233',
      roughness: 0.94,
    });
    const hillCanopy = new THREE.MeshStandardMaterial({
      map: tSet.broadleafCardMap,
      alphaTest: 0.42,
      roughness: 0.85,
      side: THREE.DoubleSide,
    });
    applyWindSwayShader(hillCanopy, uniform, 0.25, 0.16);

    const shrub = new THREE.MeshStandardMaterial({
      map: tSet.broadleafCardMap,
      alphaTest: 0.42,
      roughness: 0.88,
      side: THREE.DoubleSide,
    });
    applyWindSwayShader(shrub, uniform, 0.12, 0.65);

    const grass = new THREE.MeshStandardMaterial({
      map: tSet.grassTuftMap,
      alphaTest: 0.38,
      roughness: 0.88,
      side: THREE.DoubleSide,
    });
    applyWindSwayShader(grass, uniform, 0.14, 1.2);

    const rock = new THREE.MeshStandardMaterial({
      normalMap: tSet.barkNormal,
      normalScale: new THREE.Vector2(0.5, 0.5),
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
        broadleaf: buildBroadleafTreeGeos(),
        hillTree: buildHillTreeGeos(),
        shrub: buildRoadsideShrubGeo(),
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
        broadleafTrunk,
        broadleafCanopy,
        hillTrunk,
        hillCanopy,
        shrub,
        grass,
        rock,
      },
      windUniform: uniform,
    };
  }, [gl]);

  useEffect(() => {
    windUniformRef.current = windUniform;
    return () => {
      windUniformRef.current = null;
    };
  }, [windUniform]);

  // Populate instance matrices and per-instance organic color variations
  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    applyFloraInstances(
      worldProps.bambooClumps,
      dummy,
      color,
      bambooStalkRef.current,
      bambooLeafRef.current,
      true,
    );
    applyFloraInstances(
      worldProps.betelPalms,
      dummy,
      color,
      betelTrunkRef.current,
      betelCrownRef.current,
      true,
    );
    applyFloraInstances(
      worldProps.coconutPalms,
      dummy,
      color,
      coconutTrunkRef.current,
      coconutCrownRef.current,
      true,
    );
    applyFloraInstances(
      worldProps.bananaTrees,
      dummy,
      color,
      bananaStemRef.current,
      bananaLeafRef.current,
      true,
    );
    applyFloraInstances(
      worldProps.teaBushes,
      dummy,
      color,
      teaBushRef.current,
      null,
      true,
    );
    applyFloraInstances(
      worldProps.broadleafTrees,
      dummy,
      color,
      broadleafTrunkRef.current,
      broadleafCanopyRef.current,
      true,
    );
    applyFloraInstances(
      worldProps.hillTrees,
      dummy,
      color,
      hillTrunkRef.current,
      hillCanopyRef.current,
      true,
    );
    applyFloraInstances(
      worldProps.roadsideShrubs,
      dummy,
      color,
      shrubRef.current,
      null,
      true,
    );
    applyFloraInstances(
      worldProps.grassTufts,
      dummy,
      color,
      grassRef.current,
      null,
      true,
    );

    if (rockRef.current && worldProps.rocks.length > 0) {
      for (let i = 0; i < worldProps.rocks.length; i++) {
        const r = worldProps.rocks[i];
        dummy.position.set(r.position[0], r.position[1], r.position[2]);
        dummy.rotation.set(r.rotation[0], r.rotation[1], r.rotation[2]);
        dummy.scale.set(r.scale[0], r.scale[1], r.scale[2]);
        dummy.updateMatrix();
        rockRef.current.setMatrixAt(i, dummy.matrix);
      }
      rockRef.current.instanceMatrix.needsUpdate = true;
      rockRef.current.computeBoundingSphere();
    }
  }, [worldProps]);

  // Apply Graphics Quality LOD density scaling cleanly via InstancedMesh.count (no rebuild!)
  useEffect(() => {
    const treeScale =
      graphicsQuality === 'low' ? 0.5 : graphicsQuality === 'medium' ? 0.78 : 1.0;
    const detailScale =
      graphicsQuality === 'low' ? 0.35 : graphicsQuality === 'medium' ? 0.68 : 1.0;

    const setCount = (mesh: THREE.InstancedMesh | null, maxLen: number, factor: number) => {
      if (mesh) mesh.count = Math.max(0, Math.floor(maxLen * factor));
    };

    setCount(bambooStalkRef.current, worldProps.bambooClumps.length, treeScale);
    setCount(bambooLeafRef.current, worldProps.bambooClumps.length, treeScale);
    setCount(betelTrunkRef.current, worldProps.betelPalms.length, treeScale);
    setCount(betelCrownRef.current, worldProps.betelPalms.length, treeScale);
    setCount(coconutTrunkRef.current, worldProps.coconutPalms.length, treeScale);
    setCount(coconutCrownRef.current, worldProps.coconutPalms.length, treeScale);
    setCount(bananaStemRef.current, worldProps.bananaTrees.length, treeScale);
    setCount(bananaLeafRef.current, worldProps.bananaTrees.length, treeScale);
    setCount(broadleafTrunkRef.current, worldProps.broadleafTrees.length, treeScale);
    setCount(broadleafCanopyRef.current, worldProps.broadleafTrees.length, treeScale);
    setCount(hillTrunkRef.current, worldProps.hillTrees.length, treeScale);
    setCount(hillCanopyRef.current, worldProps.hillTrees.length, treeScale);
    setCount(teaBushRef.current, worldProps.teaBushes.length, detailScale);
    setCount(shrubRef.current, worldProps.roadsideShrubs.length, detailScale);
    setCount(grassRef.current, worldProps.grassTufts.length, detailScale);
    setCount(rockRef.current, worldProps.rocks.length, treeScale);
  }, [graphicsQuality, worldProps]);

  useFrame((_, delta) => {
    if (graphicsQuality !== 'low' && windUniformRef.current) {
      windUniformRef.current.value += Math.min(delta, 0.05);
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
      geos.broadleaf.trunk.dispose();
      geos.broadleaf.leaves.dispose();
      geos.hillTree.trunk.dispose();
      geos.hillTree.leaves.dispose();
      geos.shrub.dispose();
      geos.grass.dispose();
      geos.rock.dispose();
      tex.barkMap.dispose();
      tex.barkNormal.dispose();
      tex.broadleafCardMap.dispose();
      tex.palmFrondMap.dispose();
      tex.bambooLeafMap.dispose();
      tex.grassTuftMap.dispose();
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [geos, mats, tex]);

  const castTreeShadows = graphicsQuality !== 'low';

  return (
    <group>
      {/* Assam Bamboo Clumps */}
      {worldProps.bambooClumps.length > 0 && (
        <>
          <instancedMesh
            ref={bambooStalkRef}
            args={[geos.bamboo.stalks, mats.bambooStalk, worldProps.bambooClumps.length]}
            castShadow={castTreeShadows}
          />
          <instancedMesh
            ref={bambooLeafRef}
            args={[geos.bamboo.leaves, mats.bambooLeaf, worldProps.bambooClumps.length]}
            castShadow={castTreeShadows}
            receiveShadow
          />
        </>
      )}

      {/* Betel Nut / Tamul Palms */}
      {worldProps.betelPalms.length > 0 && (
        <>
          <instancedMesh
            ref={betelTrunkRef}
            args={[geos.betel.trunk, mats.betelTrunk, worldProps.betelPalms.length]}
            castShadow={castTreeShadows}
          />
          <instancedMesh
            ref={betelCrownRef}
            args={[geos.betel.crown, mats.betelCrown, worldProps.betelPalms.length]}
            castShadow={castTreeShadows}
            receiveShadow
          />
        </>
      )}

      {/* Sweeping Assam Coconut Palms */}
      {worldProps.coconutPalms.length > 0 && (
        <>
          <instancedMesh
            ref={coconutTrunkRef}
            args={[geos.coconut.trunk, mats.coconutTrunk, worldProps.coconutPalms.length]}
            castShadow={castTreeShadows}
          />
          <instancedMesh
            ref={coconutCrownRef}
            args={[geos.coconut.crown, mats.coconutCrown, worldProps.coconutPalms.length]}
            castShadow={castTreeShadows}
            receiveShadow
          />
        </>
      )}

      {/* Banana Plants */}
      {worldProps.bananaTrees.length > 0 && (
        <>
          <instancedMesh
            ref={bananaStemRef}
            args={[geos.banana.stem, mats.bananaStem, worldProps.bananaTrees.length]}
            castShadow={castTreeShadows}
          />
          <instancedMesh
            ref={bananaLeafRef}
            args={[geos.banana.leaves, mats.bananaLeaf, worldProps.bananaTrees.length]}
            castShadow={castTreeShadows}
            receiveShadow
          />
        </>
      )}

      {/* Contoured Assam Tea Bushes */}
      {worldProps.teaBushes.length > 0 && (
        <instancedMesh
          ref={teaBushRef}
          args={[geos.teaBush, mats.teaBush, worldProps.teaBushes.length]}
          castShadow={castTreeShadows}
          receiveShadow
        />
      )}

      {/* Tropical Broadleaf / Banyan & Albizia Shade Trees */}
      {worldProps.broadleafTrees.length > 0 && (
        <>
          <instancedMesh
            ref={broadleafTrunkRef}
            args={[geos.broadleaf.trunk, mats.broadleafTrunk, worldProps.broadleafTrees.length]}
            castShadow={castTreeShadows}
          />
          <instancedMesh
            ref={broadleafCanopyRef}
            args={[geos.broadleaf.leaves, mats.broadleafCanopy, worldProps.broadleafTrees.length]}
            castShadow={castTreeShadows}
            receiveShadow
          />
        </>
      )}

      {/* Northeast Mountain Subtropical Hill Trees */}
      {worldProps.hillTrees.length > 0 && (
        <>
          <instancedMesh
            ref={hillTrunkRef}
            args={[geos.hillTree.trunk, mats.hillTrunk, worldProps.hillTrees.length]}
            castShadow={castTreeShadows}
          />
          <instancedMesh
            ref={hillCanopyRef}
            args={[geos.hillTree.leaves, mats.hillCanopy, worldProps.hillTrees.length]}
            castShadow={castTreeShadows}
            receiveShadow
          />
        </>
      )}

      {/* Roadside Wild Ferns & Shrubs */}
      {worldProps.roadsideShrubs.length > 0 && (
        <instancedMesh
          ref={shrubRef}
          args={[geos.shrub, mats.shrub, worldProps.roadsideShrubs.length]}
          receiveShadow
        />
      )}

      {/* Paddy Rice Shoots & Wild Roadside Grass */}
      {worldProps.grassTufts.length > 0 && (
        <instancedMesh
          ref={grassRef}
          args={[geos.grass, mats.grass, worldProps.grassTufts.length]}
        />
      )}

      {/* Mountain Granite Outcrops */}
      {worldProps.rocks.length > 0 && (
        <instancedMesh
          ref={rockRef}
          args={[geos.rock, mats.rock, worldProps.rocks.length]}
          castShadow={castTreeShadows}
          receiveShadow
        />
      )}
    </group>
  );
}
