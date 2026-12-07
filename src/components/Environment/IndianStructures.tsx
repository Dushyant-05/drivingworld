'use client';

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useFrame, useThree } from '@react-three/fiber';
import type { VehicleTelemetry } from '@/src/types/game';
import { getWorldPropsData, type StructurePlacement } from '@/src/world/worldData';
import {
  acquireConcreteNormalTexture,
  acquireConcreteTexture,
  acquireStoneMasonryTexture,
  createAwningStripeTexture,
  createBannerTexture,
  createBrickPlasterTexture,
  createBuildingFacadeTexture,
  createBusRouteBoardTexture,
  createCorrugatedRoofTexture,
  createIkraWallTexture,
  createInfoBoardTexture,
  createSlateRoofTexture,
  createWoodPlankTexture,
} from '@/src/systems/proceduralTextures';

function createGablePrismGeo(): THREE.BufferGeometry {
  // Unit triangular prism: spans X in [-0.5, 0.5] (gable width), Y in [0, 1] (apex height), Z in [-0.5, 0.5] (extrusion)
  const positions = new Float32Array([
    // Front triangle (+Z)
    -0.5, 0, 0.5,
    0.5, 0, 0.5,
    0, 1, 0.5,
    // Back triangle (-Z)
    0.5, 0, -0.5,
    -0.5, 0, -0.5,
    0, 1, -0.5,
    // Left slope
    -0.5, 0, -0.5,
    -0.5, 0, 0.5,
    0, 1, 0.5,
    -0.5, 0, -0.5,
    0, 1, 0.5,
    0, 1, -0.5,
    // Right slope
    0.5, 0, 0.5,
    0.5, 0, -0.5,
    0, 1, -0.5,
    0.5, 0, 0.5,
    0, 1, -0.5,
    0, 1, 0.5,
  ]);
  const uvs = new Float32Array([
    0, 0, 1, 0, 0.5, 1,
    0, 0, 1, 0, 0.5, 1,
    0, 0, 1, 0, 1, 1,
    0, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1,
    0, 0, 1, 1, 0, 1,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function mergeNormGeos(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normed: THREE.BufferGeometry[] = [];
  for (let i = 0; i < parts.length; i++) {
    const src = parts[i];
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) {
      const count = g.getAttribute('position').count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    for (const attr of Object.keys(g.attributes)) {
      if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
        g.deleteAttribute(attr);
      }
    }
    normed.push(g);
    src.dispose();
  }
  const merged = mergeGeometries(normed, false);
  for (let i = 0; i < normed.length; i++) normed[i].dispose();
  if (!merged) return new THREE.BoxGeometry(0.1, 0.1, 0.1);
  merged.computeBoundingSphere();
  return merged;
}

function buildPart(
  geo: THREE.BufferGeometry,
  px = 0,
  py = 0,
  pz = 0,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  if (rx !== 0) geo.rotateX(rx);
  if (ry !== 0) geo.rotateY(ry);
  if (rz !== 0) geo.rotateZ(rz);
  if (px !== 0 || py !== 0 || pz !== 0) geo.translate(px, py, pz);
  return geo;
}

interface ArchMaterials {
  gableGeo: THREE.BufferGeometry;
  timberDark: THREE.MeshStandardMaterial;
  timberMid: THREE.MeshStandardMaterial;
  windowGlass: THREE.MeshStandardMaterial;
  windowWarm: THREE.MeshStandardMaterial;
  brassHandle: THREE.MeshStandardMaterial;
  lanternGlow: THREE.MeshStandardMaterial;
  groundShadow65: THREE.MeshBasicMaterial;
  groundShadow70: THREE.MeshBasicMaterial;
  groundShadow75: THREE.MeshBasicMaterial;
  stoneSill: THREE.MeshStandardMaterial;
  shutterGreen: THREE.MeshStandardMaterial;
  shutterBlue: THREE.MeshStandardMaterial;
  shutterTeak: THREE.MeshStandardMaterial;
  shutterMaroon: THREE.MeshStandardMaterial;
  railingSteel: THREE.MeshStandardMaterial;
  roofFascia: THREE.MeshStandardMaterial;
  concreteTrim: THREE.MeshStandardMaterial;
  terracotta: THREE.MeshStandardMaterial;
  pool: (key: string, factory: () => THREE.Material) => THREE.Material;
  stdMat: (
    key: string,
    params: THREE.MeshStandardMaterialParameters,
  ) => THREE.MeshStandardMaterial;
  geoPool: (key: string, factory: () => THREE.BufferGeometry) => THREE.BufferGeometry;
  box: (w: number, h: number, d: number) => THREE.BufferGeometry;
  cyl: (rt: number, rb: number, h: number, seg?: number) => THREE.BufferGeometry;
  cone: (r: number, h: number, seg?: number) => THREE.BufferGeometry;
  sphere: (r: number, ws?: number, hs?: number) => THREE.BufferGeometry;
  plane: (w: number, h: number) => THREE.BufferGeometry;
  dodeca: (r: number) => THREE.BufferGeometry;
  torus: (r: number, tube: number, rs?: number, ts?: number) => THREE.BufferGeometry;
}

function getColonialPillarGeo(arch: ArchMaterials): THREE.BufferGeometry {
  return arch.geoPool('sub:colonial-pillar', () =>
    mergeNormGeos([
      buildPart(new THREE.BoxGeometry(0.46, 0.24, 0.46), 0, -1.38, 0),
      buildPart(new THREE.CylinderGeometry(0.145, 0.185, 2.58, 10), 0, -0.02, 0),
      buildPart(new THREE.CylinderGeometry(0.18, 0.16, 0.1, 10), 0, 1.29, 0),
      buildPart(new THREE.BoxGeometry(0.46, 0.14, 0.46), 0, 1.43, 0),
    ]),
  );
}

function getTimberPostGeo(arch: ArchMaterials, h: number): THREE.BufferGeometry {
  const key = `sub:timber-post:${h.toFixed(2)}`;
  return arch.geoPool(key, () =>
    mergeNormGeos([
      buildPart(new THREE.BoxGeometry(0.24, 0.14, 0.24), 0, -h * 0.5 + 0.07, 0),
      buildPart(new THREE.BoxGeometry(0.14, h, 0.14), 0, 0, 0),
      buildPart(new THREE.BoxGeometry(0.16, 0.1, 0.34), 0, h * 0.5 - 0.07, 0),
    ]),
  );
}

function getVerandaRailGeo(arch: ArchMaterials, w: number, hasMid = true): THREE.BufferGeometry {
  const key = `sub:veranda-rail:${w.toFixed(2)}:${hasMid ? 1 : 0}`;
  return arch.geoPool(key, () => {
    const parts: THREE.BufferGeometry[] = [
      buildPart(new THREE.BoxGeometry(w, 0.085, 0.085), 0, 0.34, 0),
      buildPart(new THREE.BoxGeometry(w, 0.065, 0.065), 0, 0, 0),
    ];
    if (hasMid) {
      const count = 5;
      for (let i = 0; i < count; i++) {
        const bx = ((i + 0.5) / count - 0.5) * (w - 0.18);
        parts.push(buildPart(new THREE.BoxGeometry(0.045, 0.32, 0.045), bx, 0.17, 0));
      }
    }
    return mergeNormGeos(parts);
  });
}

function getBalconyBalustradeGeo(arch: ArchMaterials, w: number, depth = 0.88): THREE.BufferGeometry {
  const key = `sub:bal-rail:${w.toFixed(2)}:${depth.toFixed(2)}`;
  return arch.geoPool(key, () => {
    const parts: THREE.BufferGeometry[] = [
      buildPart(new THREE.BoxGeometry(w, 0.06, 0.06), 0, 0.86, depth * 0.48),
      buildPart(new THREE.BoxGeometry(w, 0.04, 0.04), 0, 0.46, depth * 0.48),
      buildPart(new THREE.BoxGeometry(0.05, 0.06, depth), -w * 0.485, 0.86, 0),
      buildPart(new THREE.BoxGeometry(0.05, 0.06, depth), w * 0.485, 0.86, 0),
    ];
    const count = 7;
    for (let i = 0; i < count; i++) {
      const bx = (i / (count - 1) - 0.5) * (w * 0.96);
      parts.push(buildPart(new THREE.BoxGeometry(0.042, 0.84, 0.042), bx, 0.44, depth * 0.48));
    }
    return mergeNormGeos(parts);
  });
}

function getBambooLadderGeo(arch: ArchMaterials): THREE.BufferGeometry {
  return arch.geoPool('sub:bamboo-ladder', () =>
    mergeNormGeos([
      buildPart(new THREE.CylinderGeometry(0.045, 0.045, 1.48, 6), -0.46, 0, 0),
      buildPart(new THREE.CylinderGeometry(0.045, 0.045, 1.48, 6), 0.46, 0, 0),
      buildPart(new THREE.BoxGeometry(0.94, 0.06, 0.08), 0, -0.45, 0),
      buildPart(new THREE.BoxGeometry(0.94, 0.06, 0.08), 0, -0.15, 0),
      buildPart(new THREE.BoxGeometry(0.94, 0.06, 0.08), 0, 0.15, 0),
      buildPart(new THREE.BoxGeometry(0.94, 0.06, 0.08), 0, 0.45, 0),
    ]),
  );
}

function getParapetCopingGeo(arch: ArchMaterials, w: number, d: number): THREE.BufferGeometry {
  const key = `sub:parapet-coping:${w.toFixed(2)}:${d.toFixed(2)}`;
  return arch.geoPool(key, () =>
    mergeNormGeos([
      buildPart(new THREE.BoxGeometry(w + 0.14, 0.09, 0.24), 0, 0, d * 0.5),
      buildPart(new THREE.BoxGeometry(w + 0.14, 0.09, 0.24), 0, 0, -d * 0.5),
      buildPart(new THREE.BoxGeometry(0.24, 0.09, d - 0.1), -w * 0.5, 0, 0),
      buildPart(new THREE.BoxGeometry(0.24, 0.09, d - 0.1), w * 0.5, 0, 0),
    ]),
  );
}

function getGableRoofSheetsGeo(
  arch: ArchMaterials,
  width: number,
  frontDepth: number,
  backDepth: number,
  frontPitch: number,
  backPitch: number,
  frontY: number,
  frontZ: number,
  backY: number,
  backZ: number,
  thickness = 0.12,
): THREE.BufferGeometry {
  const key = `sub:roof-sheets:${width.toFixed(2)}:${frontDepth.toFixed(2)}:${backDepth.toFixed(2)}:${frontPitch.toFixed(2)}:${backPitch.toFixed(2)}:${frontY.toFixed(2)}:${backY.toFixed(2)}:${thickness.toFixed(2)}`;
  return arch.geoPool(key, () =>
    mergeNormGeos([
      buildPart(
        new THREE.BoxGeometry(width, thickness, frontDepth),
        0,
        frontY,
        frontZ,
        frontPitch,
        0,
        0,
      ),
      buildPart(
        new THREE.BoxGeometry(width, thickness, backDepth),
        0,
        backY,
        backZ,
        -backPitch,
        0,
        0,
      ),
    ]),
  );
}

function getGableRoofTrimGeo(
  arch: ArchMaterials,
  width: number,
  frontDepth: number,
  backDepth: number,
  frontPitch: number,
  backPitch: number,
  frontY: number,
  frontZ: number,
  backY: number,
  backZ: number,
  ridgeY: number,
  ridgeZ: number,
  hasFinials = true,
): THREE.BufferGeometry {
  const key = `sub:roof-trim:${width.toFixed(2)}:${frontDepth.toFixed(2)}:${backDepth.toFixed(2)}:${frontPitch.toFixed(2)}:${backPitch.toFixed(2)}:${ridgeY.toFixed(2)}:${ridgeZ.toFixed(2)}:${hasFinials ? 1 : 0}`;
  return arch.geoPool(key, () => {
    const fCos = Math.cos(frontPitch);
    const fSin = Math.sin(frontPitch);
    const bCos = Math.cos(backPitch);
    const bSin = Math.sin(backPitch);
    const fEaveZ = frontZ + frontDepth * 0.5 * fCos;
    const fEaveY = frontY - frontDepth * 0.5 * fSin - 0.04;
    const bEaveZ = backZ - backDepth * 0.5 * bCos;
    const bEaveY = backY - backDepth * 0.5 * bSin - 0.04;
    const xBarge = width * 0.5 - 0.035;

    const parts: THREE.BufferGeometry[] = [
      // Ridge cap beam
      buildPart(new THREE.BoxGeometry(width + 0.1, 0.14, 0.24), 0, ridgeY, ridgeZ),
      // Front & Back eave fascia boards
      buildPart(new THREE.BoxGeometry(width + 0.04, 0.11, 0.07), 0, fEaveY, fEaveZ),
      buildPart(new THREE.BoxGeometry(width + 0.04, 0.11, 0.07), 0, bEaveY, bEaveZ),
      // Left & Right gable bargeboards
      buildPart(
        new THREE.BoxGeometry(0.07, 0.13, frontDepth),
        -xBarge,
        frontY - 0.03,
        frontZ,
        frontPitch,
        0,
        0,
      ),
      buildPart(
        new THREE.BoxGeometry(0.07, 0.13, frontDepth),
        xBarge,
        frontY - 0.03,
        frontZ,
        frontPitch,
        0,
        0,
      ),
      buildPart(
        new THREE.BoxGeometry(0.07, 0.13, backDepth),
        -xBarge,
        backY - 0.03,
        backZ,
        -backPitch,
        0,
        0,
      ),
      buildPart(
        new THREE.BoxGeometry(0.07, 0.13, backDepth),
        xBarge,
        backY - 0.03,
        backZ,
        -backPitch,
        0,
        0,
      ),
    ];
    if (hasFinials) {
      parts.push(
        buildPart(new THREE.BoxGeometry(0.09, 0.2, 0.09), -xBarge, ridgeY + 0.12, ridgeZ),
        buildPart(new THREE.BoxGeometry(0.09, 0.2, 0.09), xBarge, ridgeY + 0.12, ridgeZ),
      );
    }
    return mergeNormGeos(parts);
  });
}

function getCrossBraceBayGeo(arch: ArchMaterials, span: number, height: number): THREE.BufferGeometry {
  const key = `sub:xbrace:${span.toFixed(2)}:${height.toFixed(2)}`;
  return arch.geoPool(key, () => {
    const diagLen = Math.hypot(span, height);
    const angle = Math.atan2(height, span);
    return mergeNormGeos([
      buildPart(new THREE.BoxGeometry(diagLen, 0.09, 0.09), 0, 0, 0, 0, 0, angle),
      buildPart(new THREE.BoxGeometry(diagLen, 0.09, 0.09), 0, 0, 0, 0, 0, -angle),
    ]);
  });
}

const WindowUnit = memo(function WindowUnit({
  pos,
  rotY = 0,
  w = 1.0,
  h = 1.0,
  hasShutters = false,
  shutterOpen = true,
  shutterMat,
  hasHood = true,
  hasGrille = true,
  arch,
  emissiveWarm = false,
}: {
  pos: readonly [number, number, number];
  rotY?: number;
  w?: number;
  h?: number;
  hasShutters?: boolean;
  shutterOpen?: boolean;
  shutterMat?: THREE.MeshStandardMaterial;
  hasHood?: boolean;
  hasGrille?: boolean;
  arch: ArchMaterials;
  emissiveWarm?: boolean;
}) {
  const sMat = shutterMat ?? arch.shutterGreen;
  const frameGeo = arch.geoPool(`win-frame:${w.toFixed(2)}:${h.toFixed(2)}:${hasHood ? 1 : 0}`, () => {
    const parts: THREE.BufferGeometry[] = [
      buildPart(new THREE.BoxGeometry(w, h, 0.08)),
      buildPart(new THREE.BoxGeometry(w + 0.16, 0.075, 0.13), 0, h * 0.5 + 0.035, 0.03),
    ];
    if (hasHood) {
      parts.push(
        buildPart(new THREE.BoxGeometry(w + 0.28, 0.055, 0.28), 0, h * 0.5 + 0.08, 0.13, 0.14, 0, 0),
        buildPart(new THREE.BoxGeometry(0.055, 0.12, 0.14), -w * 0.48, h * 0.5 - 0.02, 0.08),
        buildPart(new THREE.BoxGeometry(0.055, 0.12, 0.14), w * 0.48, h * 0.5 - 0.02, 0.08),
      );
    }
    return mergeNormGeos(parts);
  });
  const mullionGeo = arch.geoPool(`win-mul:${w.toFixed(2)}:${h.toFixed(2)}:${hasGrille ? 1 : 0}`, () => {
    const parts: THREE.BufferGeometry[] = [
      buildPart(new THREE.BoxGeometry(0.045, h * 0.78, 0.025), 0, 0, 0.055),
      buildPart(new THREE.BoxGeometry(w * 0.78, 0.045, 0.025), 0, 0, 0.055),
    ];
    if (hasGrille) {
      parts.push(
        buildPart(new THREE.BoxGeometry(0.02, h * 0.76, 0.015), -w * 0.2, 0, 0.048),
        buildPart(new THREE.BoxGeometry(0.02, h * 0.76, 0.015), w * 0.2, 0, 0.048),
      );
    }
    return mergeNormGeos(parts);
  });

  return (
    <group position={pos} rotation={[0, rotY, 0]}>
      <mesh geometry={frameGeo} material={arch.timberDark} castShadow={false} />
      <mesh
        position={[0, 0, 0.025]}
        geometry={arch.box(w * 0.78, h * 0.78, 0.05)}
        material={emissiveWarm ? arch.windowWarm : arch.windowGlass}
      />
      <mesh geometry={mullionGeo} material={arch.timberMid} />
      <mesh
        position={[0, -h * 0.5 - 0.035, 0.05]}
        geometry={arch.box(w + 0.22, 0.07, 0.18)}
        material={arch.stoneSill}
      />
      {hasShutters &&
        [-1, 1].map((side, i) => (
          <mesh
            key={i}
            position={[
              shutterOpen ? side * (w * 0.68) : side * (w * 0.21),
              0,
              shutterOpen ? 0.04 : 0.06,
            ]}
            geometry={arch.box(w * 0.36, h * 0.84, 0.04)}
            material={sMat}
          />
        ))}
    </group>
  );
});

const DoorUnit = memo(function DoorUnit({
  pos,
  rotY = 0,
  w = 1.05,
  h = 1.9,
  arch,
}: {
  pos: readonly [number, number, number];
  rotY?: number;
  w?: number;
  h?: number;
  arch: ArchMaterials;
}) {
  const frameGeo = arch.geoPool(`door-frame:${w.toFixed(2)}:${h.toFixed(2)}`, () =>
    mergeNormGeos([
      buildPart(new THREE.BoxGeometry(w + 0.14, h + 0.09, 0.095)),
      buildPart(new THREE.BoxGeometry(w + 0.26, 0.09, 0.16), 0, h * 0.5 + 0.06, 0.035),
    ]),
  );
  const leafGeo = arch.geoPool(`door-leaf:${w.toFixed(2)}:${h.toFixed(2)}`, () =>
    mergeNormGeos([
      buildPart(new THREE.BoxGeometry(w * 0.88, h * 0.94, 0.07), 0, 0, 0.02),
      buildPart(new THREE.BoxGeometry(w * 0.7, 0.07, 0.02), 0, h * 0.28, 0.052),
      buildPart(new THREE.BoxGeometry(w * 0.7, 0.07, 0.02), 0, -0.02, 0.052),
      buildPart(new THREE.BoxGeometry(w * 0.7, 0.07, 0.02), 0, -h * 0.3, 0.052),
    ]),
  );
  return (
    <group position={pos} rotation={[0, rotY, 0]}>
      <mesh geometry={frameGeo} material={arch.timberDark} />
      <mesh geometry={leafGeo} material={arch.timberMid} />
      <mesh
        position={[w * 0.3, -0.05, 0.068]}
        geometry={arch.box(0.04, 0.14, 0.03)}
        material={arch.brassHandle}
      />
      <mesh
        position={[0, -h * 0.5 - 0.04, 0.12]}
        geometry={arch.box(w + 0.3, 0.08, 0.28)}
        material={arch.stoneSill}
      />
    </group>
  );
});

const AssamHouse = memo(function AssamHouse({
  s,
  roofTex,
  ikraTex,
  concreteTex,
  concreteNormal,
  arch,
}: {
  s: StructurePlacement;
  roofTex: THREE.CanvasTexture;
  ikraTex: THREE.CanvasTexture;
  concreteTex: THREE.CanvasTexture;
  concreteNormal: THREE.DataTexture;
  arch: ArchMaterials;
}) {
  const layout = s.variant % 4;
  const isStilt = layout === 1;
  const isLWing = layout === 2;
  const isWideBay = layout === 3;
  const baseY = isStilt ? 1.18 : 0.72;
  const bodyW = isWideBay ? 8.0 : 6.8;
  const shutterMat =
    s.variant % 3 === 0
      ? arch.shutterGreen
      : s.variant % 3 === 1
        ? arch.shutterBlue
        : arch.shutterTeak;
  const ikraWallMat = arch.stdMat(`ikra:${s.colorHex}`, { map: ikraTex, color: s.colorHex, roughness: 0.88 });
  const roofMat = arch.stdMat(`roof:${s.accentHex}`, { map: roofTex, color: s.accentHex, roughness: 0.56, metalness: 0.36 });
  const plinthMat = arch.stdMat('ah-plinth', {
    map: concreteTex,
    normalMap: concreteNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    color: '#8a837b',
    roughness: 0.92,
  });
  const plinthTrimMat = arch.stdMat('ah-plinth-trim', { color: '#6b645c', roughness: 0.92 });
  const postMat = arch.stdMat('ah-post', { color: '#5c3a21', roughness: 0.9 });
  const dirtPadMat = arch.stdMat('ah-dirt-pad', { color: '#6e5c4b', roughness: 0.95 });
  const deckMat = arch.stdMat('ah-deck', { color: '#7c4a27', roughness: 0.9 });
  const ladderMat = arch.stdMat('ah-lad', { color: '#946f3d', roughness: 0.88 });
  const subMat = arch.stdMat('ah-sub', { color: '#5f5852', roughness: 0.95 });
  const stepMat = arch.stdMat('ah-step1', { color: '#8c847a', roughness: 0.92 });

  const postGeo = getTimberPostGeo(arch, 2.48);
  const railGeo = getVerandaRailGeo(arch, 1.82);
  const roofWidth = bodyW + 1.28;
  const roofSheetsGeo = getGableRoofSheetsGeo(
    arch,
    roofWidth,
    2.85,
    2.85,
    0.37,
    0.37,
    baseY + 3.02,
    1.02,
    baseY + 3.02,
    -1.62,
    0.1,
  );
  const roofTrimGeo = getGableRoofTrimGeo(
    arch,
    roofWidth,
    2.85,
    2.85,
    0.37,
    0.37,
    baseY + 3.02,
    1.02,
    baseY + 3.02,
    -1.62,
    baseY + 3.55,
    -0.3,
  );
  const showMatka = s.variant % 2 === 0 && !isLWing;

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh
        position={[0, -0.25, 0]}
        rotation={[-Math.PI * 0.5, 0, 0]}
        geometry={arch.plane(bodyW + 2.2, 7.2)}
        material={arch.groundShadow70}
        receiveShadow
      />
      {isStilt ? (
        <>
          <mesh position={[0, -0.14, 0]} geometry={arch.box(7.4, 0.34, 5.8)} material={dirtPadMat} receiveShadow />
          {[-3.1, 0, 3.1].map((sx) =>
            [-2.2, 0.2, 2.3].map((sz) => (
              <mesh
                key={`stilt-${sx}-${sz}`}
                position={[sx, 0.36, sz]}
                geometry={arch.cyl(0.1, 0.13, 1.82, 7)}
                material={postMat}
                castShadow
              />
            )),
          )}
          <mesh
            position={[0, 1.16, 0]}
            geometry={arch.box(7.4, 0.16, 5.8)}
            material={deckMat}
            castShadow
            receiveShadow
          />
          <mesh
            position={[0, 0.58, 3.25]}
            rotation={[-0.45, 0, 0]}
            geometry={getBambooLadderGeo(arch)}
            material={ladderMat}
            castShadow
          />
        </>
      ) : (
        <>
          <mesh position={[0, -0.52, 0]} geometry={arch.box(bodyW + 1.0, 1.24, 6.3)} material={subMat} receiveShadow />
          <mesh
            position={[0, 0.36, 0]}
            geometry={arch.box(bodyW + 0.8, 0.72, 6.0)}
            material={plinthMat}
            castShadow
            receiveShadow
          />
          <mesh position={[0, 0.69, 0]} geometry={arch.box(bodyW + 0.88, 0.08, 6.08)} material={plinthTrimMat} />
          <mesh position={[0, 0.14, 3.32]} geometry={arch.box(2.3, 0.28, 0.72)} material={stepMat} receiveShadow />
          <mesh position={[0, 0.36, 3.12]} geometry={arch.box(2.1, 0.22, 0.48)} material={plinthMat} receiveShadow />
        </>
      )}

      {/* Ikra Walls + Corner Timber Battens + Gable Infill */}
      <mesh
        position={[0, baseY + 1.28, -0.3]}
        geometry={arch.box(bodyW, 2.58, 4.6)}
        material={ikraWallMat}
        castShadow
        receiveShadow
      />
      {[
        [-bodyW * 0.5 + 0.04, 1.96],
        [bodyW * 0.5 - 0.04, 1.96],
        [-bodyW * 0.5 + 0.04, -2.56],
        [bodyW * 0.5 - 0.04, -2.56],
      ].map(([cx, cz], i) => (
        <mesh
          key={`cb-${i}`}
          position={[cx, baseY + 1.28, cz]}
          geometry={arch.box(0.14, 2.58, 0.14)}
          material={arch.timberDark}
        />
      ))}
      <mesh
        position={[0, baseY + 2.56, -0.3]}
        rotation={[0, Math.PI * 0.5, 0]}
        scale={[4.58, 0.94, bodyW - 0.04]}
        geometry={arch.gableGeo}
        material={ikraWallMat}
        castShadow
      />

      {isLWing && (
        <group position={[-2.1, 0, 1.85]}>
          <mesh
            position={[0, baseY + 1.18, 0]}
            geometry={arch.box(2.8, 2.38, 2.5)}
            material={ikraWallMat}
            castShadow
            receiveShadow
          />
          <mesh
            position={[0, baseY + 2.66, 0]}
            rotation={[0.28, 0, 0]}
            geometry={arch.box(3.2, 0.1, 2.95)}
            material={roofMat}
            castShadow
          />
        </group>
      )}

      {(isWideBay ? [-3.3, -1.1, 1.1, 3.3] : [-2.8, -0.95, 0.95, 2.8]).map((px, i) => (
        <mesh key={i} position={[px, baseY + 1.24, 2.62]} geometry={postGeo} material={postMat} castShadow />
      ))}
      {[-1.88, 1.88].map((rx, i) => (
        <mesh key={`rail-${i}`} position={[rx, baseY + 0.38, 2.62]} geometry={railGeo} material={arch.timberMid} />
      ))}

      <DoorUnit pos={[isLWing ? 1.1 : 0, baseY + 0.96, 2.02]} arch={arch} />
      <mesh
        position={[isLWing ? 1.1 : 0, baseY + 2.05, 2.15]}
        geometry={arch.sphere(0.1, 8, 8)}
        material={arch.lanternGlow}
      />
      {showMatka && (
        <mesh
          position={[-0.95, baseY + 0.16, 2.32]}
          geometry={arch.sphere(0.17, 8, 6)}
          material={arch.terracotta}
        />
      )}
      {(isWideBay ? [-2.75, -1.35, 1.45, 2.75] : [-1.95, 1.95]).map((wx, i) => (
        <WindowUnit
          key={i}
          pos={[wx, baseY + 1.34, 2.02]}
          w={0.96}
          h={0.98}
          hasShutters
          shutterOpen={s.variant % 3 !== 2}
          shutterMat={shutterMat}
          hasHood={false}
          arch={arch}
          emissiveWarm={s.variant % 4 === 2}
        />
      ))}
      {[-bodyW * 0.5 - 0.01, bodyW * 0.5 + 0.01].map((sx, i) => (
        <WindowUnit
          key={`sw-${i}`}
          pos={[sx, baseY + 1.34, -0.35]}
          rotY={sx > 0 ? Math.PI * 0.5 : -Math.PI * 0.5}
          w={0.95}
          h={0.92}
          hasShutters
          shutterMat={shutterMat}
          arch={arch}
        />
      ))}

      {/* Merged Pitched Roof + Verandah Canopy + Merged Bargeboards/Eaves/Ridge */}
      <mesh geometry={roofSheetsGeo} material={roofMat} castShadow receiveShadow />
      <mesh
        position={[0, baseY + 2.46, 2.52]}
        rotation={[0.18, 0, 0]}
        geometry={arch.box(bodyW + 1.2, 0.09, 1.45)}
        material={roofMat}
        castShadow
        receiveShadow
      />
      <mesh geometry={roofTrimGeo} material={arch.timberDark} />
      {isWideBay && (
        <mesh
          position={[0, baseY + 3.68, 0.2]}
          geometry={arch.box(2.2, 0.42, 1.1)}
          material={roofMat}
          castShadow
        />
      )}
    </group>
  );
});

const RoadsideStall = memo(function RoadsideStall({
  s,
  roofTex,
  awningTex,
  signMap,
  arch,
}: {
  s: StructurePlacement;
  roofTex: THREE.CanvasTexture;
  awningTex: THREE.CanvasTexture;
  signMap: THREE.CanvasTexture;
  arch: ArchMaterials;
}) {
  const isTea = s.kind === 'tea-stall';
  const isKirana = s.kind === 'kirana-shop';
  const isFruit = s.kind === 'fruit-vendor';
  const isMarket = s.kind === 'market-stall';

  const plinthMat = arch.stdMat('rs-plinth', { color: '#5c381e', roughness: 0.92 });
  const poleMat = arch.stdMat('rs-pole', { color: '#6b4423', roughness: 0.9 });
  const backWallMat = arch.stdMat(`rs-bw:${s.accentHex}`, { color: s.accentHex, roughness: 0.86 });
  const counterMat = arch.stdMat(isKirana ? 'rs-cnt-k' : 'rs-cnt-w', {
    color: isKirana ? '#475569' : '#7c4a27',
    roughness: 0.88,
  });
  const counterTopMat = arch.stdMat('rs-cnt-top', { color: '#a17a4e', roughness: 0.78 });
  const benchMat = arch.stdMat('rs-bench', { color: '#854d0e', roughness: 0.88 });
  const benchLegMat = arch.stdMat('rs-bench-leg', { color: '#713f12', roughness: 0.9 });
  const bananaMat = arch.stdMat('rs-banana', { color: '#eab308', roughness: 0.55 });
  const kettleMat = arch.stdMat('rs-kettle', { color: '#d97706', metalness: 0.8, roughness: 0.28 });
  const jarMat = arch.stdMat('rs-jar', { color: '#e2e8f0', metalness: 0.08, roughness: 0.4 });
  const crateMat = arch.stdMat('rs-crate-gray', { color: '#94a3b8', metalness: 0.08, roughness: 0.65 });
  const fruitCrateMats = [
    arch.stdMat('rs-fc-0', { color: '#f59e0b', roughness: 0.65 }),
    arch.stdMat('rs-fc-1', { color: '#dc2626', roughness: 0.65 }),
    arch.stdMat('rs-fc-2', { color: '#65a30d', roughness: 0.65 }),
  ];
  const awningMat =
    isMarket || isFruit
      ? arch.stdMat(`rs-awn:${s.colorHex}`, { map: awningTex, color: s.colorHex, roughness: 0.68 })
      : arch.stdMat(`rs-roof:${s.colorHex}`, {
          map: roofTex,
          color: s.colorHex,
          roughness: 0.58,
          metalness: isKirana || isTea ? 0.35 : 0.05,
        });
  const valanceMat = arch.stdMat(`rs-val:${s.accentHex}`, { color: s.accentHex, roughness: 0.7 });
  const signMat = arch.stdMat(`rs-sign:${s.kind}`, { map: signMap, roughness: 0.45 });

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh
        position={[0, -0.1, 0.28]}
        rotation={[-Math.PI * 0.5, 0, 0]}
        geometry={arch.plane(4.4, 3.4)}
        material={arch.groundShadow65}
        receiveShadow
      />
      <mesh position={[0, -0.06, 0.28]} geometry={arch.box(3.65, 0.32, 2.75)} material={plinthMat} receiveShadow />
      {[
        [-1.65, -1.1],
        [1.65, -1.1],
        [-1.65, 1.1],
        [1.65, 1.1],
      ].map(([px, pz], i) => (
        <mesh key={i} position={[px, 1.0, pz]} geometry={arch.cyl(0.065, 0.07, 3.1, 6)} material={poleMat} castShadow />
      ))}

      {/* Knee braces on front corners */}
      {[-1.65, 1.65].map((px, i) => (
        <mesh
          key={`kb-${i}`}
          position={[px, 2.15, 0.76]}
          rotation={[0.72, 0, 0]}
          geometry={arch.box(0.06, 0.68, 0.06)}
          material={arch.timberDark}
        />
      ))}

      {(isKirana || isTea) && (
        <>
          <mesh
            position={[0, 1.22, -1.08]}
            geometry={arch.box(3.4, 2.44, 0.14)}
            material={backWallMat}
            castShadow
            receiveShadow
          />
          {/* Rear merchandise shelf */}
          <mesh position={[0, 1.38, -0.88]} geometry={arch.box(2.9, 0.07, 0.28)} material={counterTopMat} />
        </>
      )}

      {/* Counter Table + Overhanging Countertop Lip */}
      <mesh position={[0, 0.54, 0.72]} geometry={arch.box(3.2, 0.9, 0.76)} material={counterMat} castShadow receiveShadow />
      <mesh position={[0, 1.01, 0.72]} geometry={arch.box(3.32, 0.06, 0.86)} material={counterTopMat} />

      {isTea && (
        <group>
          <mesh position={[0, 0.34, 1.75]} geometry={arch.box(2.1, 0.1, 0.45)} material={benchMat} />
          {[-0.8, 0.8].map((lx, i) => (
            <mesh key={`bl-${i}`} position={[lx, 0.16, 1.75]} geometry={arch.box(0.1, 0.34, 0.4)} material={benchLegMat} />
          ))}
        </group>
      )}

      {isFruit &&
        [-1.15, -0.55, 0.65].map((bx, i) => (
          <mesh key={`ban-${i}`} position={[bx, 2.02, 1.18]} geometry={arch.cyl(0.14, 0.09, 0.48, 7)} material={bananaMat} />
        ))}

      {[-0.88, 0, 0.88].map((cx, i) => (
        <mesh
          key={i}
          position={[cx, 1.18, 0.72]}
          geometry={isTea && i === 0 ? arch.cyl(0.2, 0.24, 0.38, 10) : arch.box(0.52, 0.3, 0.44)}
          material={
            isTea
              ? i === 0
                ? kettleMat
                : jarMat
              : isMarket || isFruit
                ? fruitCrateMats[i]
                : crateMat
          }
        />
      ))}

      {/* Slanted Corrugated Tin or Striped Tarpaulin Awning + Edge Fascia */}
      <mesh
        position={[0, 2.58, 0.08]}
        rotation={[0.18, 0, 0]}
        geometry={arch.box(3.95, 0.08, 3.05)}
        material={awningMat}
        castShadow
      />
      <mesh position={[0, 2.28, 1.56]} geometry={arch.box(3.9, 0.22, 0.06)} material={valanceMat} />
      <mesh position={[0, 2.46, 1.62]} geometry={arch.box(3.0, 0.56, 0.06)} material={signMat} />
    </group>
  );
});

const TownBuilding = memo(function TownBuilding({
  s,
  facadeTex,
  awningTex,
  shopBanner,
  signIdx,
  arch,
}: {
  s: StructurePlacement;
  facadeTex: THREE.CanvasTexture;
  awningTex: THREE.CanvasTexture;
  shopBanner: THREE.CanvasTexture;
  signIdx: number;
  arch: ArchMaterials;
}) {
  const floors = 2 + (s.variant % 3);
  const height = floors * 3.1;
  const width = 6.6 + (s.variant % 3) * 1.15;
  const depth = 5.8 + ((s.variant >> 1) % 2) * 0.9;
  const hasStripedAwning = s.variant % 2 === 1;
  const hasSolarTank = s.variant % 3 === 1;
  const balconyFloors = floors >= 3 ? [3.2, 6.3] : [3.2];

  const foundMat = arch.stdMat('tb-found', { color: '#52525b', roughness: 0.94 });
  const facadeMat = arch.stdMat(`tb-fac:${s.colorHex}`, {
    map: facadeTex,
    color: s.colorHex,
    roughness: 0.86,
    metalness: 0.05,
  });
  const wallSolidMat = arch.stdMat(`tb-sol:${s.colorHex}`, { color: s.colorHex, roughness: 0.85 });
  const shutterBayMat = arch.stdMat('tb-shutter', { color: '#1e293b', roughness: 0.45, metalness: 0.22 });
  const accentMat = arch.stdMat(`tb-acc:${s.accentHex}`, { color: s.accentHex, roughness: 0.84 });
  const awningMat = hasStripedAwning
    ? arch.stdMat(`tb-awn:${s.accentHex}`, { map: awningTex, color: s.accentHex, roughness: 0.65 })
    : arch.stdMat(`tb-chh:${s.accentHex}`, { color: s.accentHex, roughness: 0.78 });
  const signMat = arch.stdMat(`tb-sign:${signIdx}`, { map: shopBanner, roughness: 0.4 });
  const slabMat = arch.stdMat('tb-slab', { color: '#cbd5e1', roughness: 0.84 });
  const acMat = arch.stdMat('tb-ac', { color: '#e2e8f0', roughness: 0.55 });
  const tankMat = arch.stdMat('tb-tank', { color: '#18181b', roughness: 0.55 });
  const solarTankMat = arch.stdMat('tb-soltank', { color: '#e2e8f0', metalness: 0.6, roughness: 0.3 });
  const solarPanelMat = arch.stdMat('tb-solpan', { color: '#0f172a', metalness: 0.4, roughness: 0.25 });

  const balRailGeo = getBalconyBalustradeGeo(arch, width * 0.74, 0.88);
  const copingGeo = getParapetCopingGeo(arch, width + 0.16, depth + 0.16);

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh
        position={[0, -0.24, 0]}
        rotation={[-Math.PI * 0.5, 0, 0]}
        geometry={arch.plane(width + 1.8, depth + 1.8)}
        material={arch.groundShadow75}
        receiveShadow
      />
      <mesh
        position={[0, -0.26, 0]}
        geometry={arch.box(width + 0.32, 0.68, depth + 0.32)}
        material={foundMat}
        receiveShadow
      />

      {/* Main Multi-Storey Block + Horizontal Floor Cornice Reveal */}
      <mesh
        position={[0, height * 0.5, 0]}
        geometry={arch.box(width, height, depth)}
        material={facadeMat}
        castShadow
        receiveShadow
      />
      <mesh position={[0, 3.04, 0]} geometry={arch.box(width + 0.12, 0.14, depth + 0.12)} material={arch.concreteTrim} />

      {/* Ground-Floor Colonnade, Roller Shutter Bay, Lock Bar & Threshold Step */}
      <mesh position={[0, 1.4, depth * 0.5 - 0.04]} geometry={arch.box(width * 0.84, 2.55, 0.14)} material={shutterBayMat} />
      <mesh position={[0, 0.26, depth * 0.5 + 0.035]} geometry={arch.box(width * 0.84, 0.08, 0.04)} material={arch.railingSteel} />
      <mesh position={[0, 0.09, depth * 0.5 + 0.35]} geometry={arch.box(width * 0.9, 0.18, 0.68)} material={arch.concreteTrim} receiveShadow />
      {[-width * 0.44, 0, width * 0.44].map((cx, i) => (
        <mesh
          key={`col-${i}`}
          position={[cx, 1.45, depth * 0.5 + 0.06]}
          geometry={arch.box(0.32, 2.9, 0.32)}
          material={accentMat}
          castShadow
        />
      ))}

      {/* Shopfront Striped Awning / Chhajja Sunshade + Signboard */}
      <mesh
        position={[0, 2.94, depth * 0.5 + 0.58]}
        rotation={[hasStripedAwning ? 0.28 : 0, 0, 0]}
        geometry={arch.box(width + 0.22, 0.14, 1.24)}
        material={awningMat}
        castShadow
      />
      <mesh position={[0, 3.3, depth * 0.5 + 1.18]} geometry={arch.box(width * 0.86, 0.72, 0.08)} material={signMat} />

      {/* Open Upper Floor Balconies (Merged 1-mesh balustrade per floor!) */}
      {balconyFloors.map((by, bi) => (
        <group key={`bal-${bi}`}>
          <mesh
            position={[0, by, depth * 0.5 + 0.44]}
            geometry={arch.box(width * 0.74, 0.14, 0.92)}
            material={slabMat}
            castShadow
            receiveShadow
          />
          <mesh
            position={[0, by, depth * 0.5 + 0.44]}
            geometry={balRailGeo}
            material={arch.railingSteel}
          />
          {[-width * 0.2, width * 0.2].map((wx, k) => (
            <WindowUnit
              key={`bw-${k}`}
              pos={[wx, by + 1.25, depth * 0.5 + 0.02]}
              w={1.05}
              h={1.25}
              hasHood={false}
              arch={arch}
            />
          ))}
        </group>
      ))}
      <mesh position={[width * 0.38, 4.15, depth * 0.5 + 0.25]} geometry={arch.box(0.72, 0.48, 0.32)} material={acMat} />

      {/* Rooftop Parapet, Coping Trim, Staircase Mumty & Water Tank */}
      <mesh position={[0, height + 0.35, 0]} geometry={arch.box(width + 0.16, 0.7, depth + 0.16)} material={accentMat} castShadow />
      <mesh position={[0, height + 0.73, 0]} geometry={copingGeo} material={arch.concreteTrim} />
      {s.variant % 2 === 0 && (
        <mesh
          position={[-width * 0.22, height + 1.05, -depth * 0.18]}
          geometry={arch.box(width * 0.34, 1.5, depth * 0.38)}
          material={wallSolidMat}
          castShadow
        />
      )}
      <mesh
        position={[width * 0.25, height + 1.15, -depth * 0.2]}
        geometry={arch.cyl(0.58, 0.58, 1.15, 10)}
        material={tankMat}
        castShadow
      />
      {hasSolarTank && (
        <group position={[0, height + 0.95, 0.4]}>
          <mesh
            position={[0, 0.36, -0.35]}
            rotation={[0, 0, Math.PI * 0.5]}
            geometry={arch.cyl(0.24, 0.24, 1.5, 10)}
            material={solarTankMat}
          />
          <mesh
            position={[0, -0.05, 0.38]}
            rotation={[0.52, 0, 0]}
            geometry={arch.box(1.6, 0.08, 1.3)}
            material={solarPanelMat}
          />
        </group>
      )}
    </group>
  );
});

const TeaFactory = memo(function TeaFactory({
  s,
  roofTex,
  ikraTex,
  concreteTex,
  concreteNormal,
  factoryBanner,
  arch,
}: {
  s: StructurePlacement;
  roofTex: THREE.CanvasTexture;
  ikraTex: THREE.CanvasTexture;
  concreteTex: THREE.CanvasTexture;
  concreteNormal: THREE.DataTexture;
  factoryBanner: THREE.CanvasTexture;
  arch: ArchMaterials;
}) {
  const plinthMat = arch.stdMat('tf-plinth', {
    map: concreteTex,
    normalMap: concreteNormal,
    normalScale: new THREE.Vector2(0.5, 0.5),
    color: '#78716c',
    roughness: 0.94,
  });
  const wallMat = arch.stdMat(`tf-wall:${s.colorHex}`, { map: ikraTex, color: s.colorHex, roughness: 0.86 });
  const roofMat = arch.stdMat(`tf-roof:${s.accentHex}`, {
    map: roofTex,
    color: s.accentHex,
    roughness: 0.55,
    metalness: 0.38,
  });
  const clerestoryMat = arch.stdMat('tf-clere', {
    map: roofTex,
    color: '#cbd5e1',
    roughness: 0.52,
    metalness: 0.35,
  });
  const chimneyMat = arch.stdMat('tf-chim', { color: '#475569', metalness: 0.48, roughness: 0.58 });
  const chimneyTopMat = arch.stdMat('tf-chim-top', { color: '#b91c1c', roughness: 0.62 });
  const steelColMat = arch.stdMat('tf-col', { color: '#334155', metalness: 0.55, roughness: 0.45 });
  const bannerMat = arch.stdMat('tf-banner', { map: factoryBanner, roughness: 0.4 });
  const pilasterMat = arch.stdMat('tf-pilaster', { color: '#9ca3af', roughness: 0.86 });

  const roofSheetsGeo = getGableRoofSheetsGeo(arch, 16.8, 5.2, 5.2, -0.28, -0.28, 6.2, 1.75, 6.2, -2.55, 0.14);
  const roofTrimGeo = getGableRoofTrimGeo(arch, 16.8, 5.2, 5.2, -0.28, -0.28, 6.2, 1.75, 6.2, -2.55, 6.9, -0.4, false);

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh
        position={[0, -0.58, 0]}
        rotation={[-Math.PI * 0.5, 0, 0]}
        geometry={arch.plane(19.2, 12.4)}
        material={arch.groundShadow75}
        receiveShadow
      />
      <mesh position={[0, -0.15, 0]} geometry={arch.box(17.2, 0.85, 10.6)} material={plinthMat} receiveShadow />
      <mesh
        position={[0, 3.05, -0.4]}
        geometry={arch.box(15.8, 5.6, 8.6)}
        material={wallMat}
        castShadow
        receiveShadow
      />
      {/* Industrial Brick/Concrete Buttress Pilasters along Hall Walls */}
      {[-7.4, -3.7, 0, 3.7, 7.4].map((bx, i) => (
        <mesh key={`tfp-${i}`} position={[bx, 3.05, 3.94]} geometry={arch.box(0.32, 5.5, 0.16)} material={pilasterMat} />
      ))}

      <mesh geometry={roofSheetsGeo} material={roofMat} castShadow receiveShadow />
      <mesh geometry={roofTrimGeo} material={arch.roofFascia} />
      <mesh position={[0, 7.2, -0.4]} geometry={arch.box(12.4, 1.2, 2.2)} material={clerestoryMat} castShadow />

      {/* Industrial Dryer Chimney + Collar Band */}
      <mesh position={[6.5, 6.8, -3.2]} geometry={arch.cyl(0.48, 0.72, 13.6, 12)} material={chimneyMat} castShadow />
      <mesh position={[6.5, 10.2, -3.2]} geometry={arch.cyl(0.62, 0.62, 0.25, 12)} material={steelColMat} />
      <mesh position={[6.5, 13.1, -3.2]} geometry={arch.cyl(0.56, 0.56, 0.85, 12)} material={chimneyTopMat} castShadow />

      {/* Front Loading Bay Portico */}
      {[-5.6, -2.0, 2.0, 5.6].map((px, i) => (
        <mesh key={`fp-${i}`} position={[px, 2.1, 5.4]} geometry={arch.box(0.24, 4.0, 0.24)} material={steelColMat} castShadow />
      ))}
      <mesh
        position={[0, 4.15, 4.7]}
        rotation={[-0.14, 0, 0]}
        geometry={arch.box(12.8, 0.12, 2.9)}
        material={roofMat}
        castShadow
      />
      <mesh position={[0, 4.85, 4.05]} geometry={arch.box(10.8, 1.35, 0.12)} material={bannerMat} />
    </group>
  );
});

const TeaBungalow = memo(function TeaBungalow({
  s,
  roofTex,
  ikraTex,
  concreteTex,
  concreteNormal,
  arch,
}: {
  s: StructurePlacement;
  roofTex: THREE.CanvasTexture;
  ikraTex: THREE.CanvasTexture;
  concreteTex: THREE.CanvasTexture;
  concreteNormal: THREE.DataTexture;
  arch: ArchMaterials;
}) {
  const subMat = arch.stdMat('tbg-sub', { color: '#6e6761', roughness: 0.95 });
  const plinthMat = arch.stdMat('tbg-plinth', {
    map: concreteTex,
    normalMap: concreteNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    color: '#9e958b',
    roughness: 0.9,
  });
  const stepMat = arch.stdMat('tbg-step', { color: '#a8a29e', roughness: 0.88 });
  const wallMat = arch.stdMat(`tbg-wall:${s.colorHex}`, { map: ikraTex, color: s.colorHex, roughness: 0.86 });
  const pillarMat = arch.stdMat('tbg-pillar', { color: '#f8fafc', roughness: 0.78 });
  const brickMat = arch.stdMat('tbg-brick', { color: '#7c2d12', roughness: 0.9 });
  const chimneyCapMat = arch.stdMat('tbg-chcap', { color: '#94a3b8', roughness: 0.85 });
  const roofMat = arch.stdMat(`tbg-roof:${s.accentHex}`, {
    map: roofTex,
    color: s.accentHex,
    roughness: 0.56,
    metalness: 0.34,
  });

  const pillarGeo = getColonialPillarGeo(arch);
  const railGeo = getVerandaRailGeo(arch, 3.1);
  const roofSheetsGeo = getGableRoofSheetsGeo(arch, 12.4, 5.1, 3.7, 0.32, 0.36, 4.52, 1.9, 4.68, -1.95, 0.12);
  const roofTrimGeo = getGableRoofTrimGeo(arch, 12.4, 5.1, 3.7, 0.32, 0.36, 4.52, 1.9, 4.68, -1.95, 5.3, -0.4);

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh position={[0, -0.32, 0]} geometry={arch.box(11.6, 0.84, 9.0)} material={subMat} receiveShadow />
      <mesh
        position={[0, 0.45, 0]}
        geometry={arch.box(11.2, 0.9, 8.6)}
        material={plinthMat}
        castShadow
        receiveShadow
      />
      <mesh position={[0, 0.87, 0]} geometry={arch.box(11.3, 0.08, 8.7)} material={stepMat} />
      <mesh position={[0, 0.28, 4.7]} geometry={arch.box(3.2, 0.56, 1.1)} material={stepMat} receiveShadow />

      <mesh position={[0, 2.5, -0.4]} geometry={arch.box(8.4, 3.2, 5.6)} material={wallMat} castShadow receiveShadow />
      <mesh
        position={[0, 4.08, -0.4]}
        rotation={[0, Math.PI * 0.5, 0]}
        scale={[5.58, 1.15, 8.36]}
        geometry={arch.gableGeo}
        material={wallMat}
        castShadow
      />

      {/* Colonial Verandah Pillars (1 draw call each incl. plinth & capital) + Merged Balustrade */}
      {[-4.8, -1.7, 1.7, 4.8].map((px, i) => (
        <mesh key={`bc-${i}`} position={[px, 2.35, 3.8]} geometry={pillarGeo} material={pillarMat} castShadow />
      ))}
      {[-3.25, 3.25].map((rx, i) => (
        <mesh key={`br-${i}`} position={[rx, 1.12, 3.8]} geometry={railGeo} material={arch.timberDark} />
      ))}

      {[-2.8, 2.8].map((wx, i) => (
        <WindowUnit
          key={`bw-${i}`}
          pos={[wx, 2.45, 2.42]}
          w={1.45}
          h={1.78}
          hasShutters
          shutterMat={arch.shutterGreen}
          hasHood={false}
          arch={arch}
        />
      ))}
      <DoorUnit pos={[0, 2.25, 2.42]} w={1.35} h={2.4} arch={arch} />
      {[-1.7, 1.7].map((lx, i) => (
        <mesh key={`bl-${i}`} position={[lx, 3.35, 3.55]} geometry={arch.sphere(0.12, 8, 8)} material={arch.lanternGlow} />
      ))}

      {/* Planter's Brick Fireplace Chimney + Corbel Crown + Terracotta Pots */}
      <mesh position={[-3.3, 4.1, -2.0]} geometry={arch.box(0.88, 3.8, 0.88)} material={brickMat} castShadow />
      <mesh position={[-3.3, 6.08, -2.0]} geometry={arch.box(1.08, 0.18, 1.08)} material={chimneyCapMat} castShadow />
      <mesh position={[-3.3, 6.32, -2.0]} geometry={arch.cyl(0.14, 0.18, 0.34, 8)} material={arch.terracotta} />

      <mesh geometry={roofSheetsGeo} material={roofMat} castShadow receiveShadow />
      <mesh geometry={roofTrimGeo} material={arch.timberDark} />
    </group>
  );
});

const BhoralGranary = memo(function BhoralGranary({
  s,
  arch,
}: {
  s: StructurePlacement;
  arch: ArchMaterials;
}) {
  const padMat = arch.stdMat('bh-pad', { color: '#6e5c4b', roughness: 0.95 });
  const stiltMat = arch.stdMat('bh-stilt', { color: '#5c3a21', roughness: 0.92 });
  const guardMat = arch.stdMat('bh-guard', { color: '#94a3b8', roughness: 0.72, metalness: 0.25 });
  const binMat = arch.stdMat(`bh-bin:${s.colorHex}`, { color: s.colorHex, roughness: 0.9 });
  const thatchMat = arch.stdMat(`bh-thatch:${s.accentHex}`, { color: s.accentHex, roughness: 0.94 });

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh position={[0, -0.08, 0]} geometry={arch.cyl(1.65, 1.75, 0.24, 10)} material={padMat} receiveShadow />
      {[
        [-0.78, -0.78],
        [0.78, -0.78],
        [-0.78, 0.78],
        [0.78, 0.78],
      ].map(([sx, sz], i) => (
        <group key={`bs-${i}`} position={[sx, 0, sz]}>
          <mesh position={[0, 0.5, 0]} geometry={arch.cyl(0.08, 0.1, 1.08, 6)} material={stiltMat} castShadow />
          {/* Traditional Assamese tin/stone rat-guard disc */}
          <mesh position={[0, 0.88, 0]} geometry={arch.cyl(0.22, 0.24, 0.05, 10)} material={guardMat} />
        </group>
      ))}
      <mesh position={[0, 1.02, 0]} geometry={arch.box(1.9, 0.1, 1.9)} material={stiltMat} />
      <mesh position={[0, 1.62, 0]} geometry={arch.cyl(1.05, 0.96, 1.35, 12)} material={binMat} castShadow receiveShadow />
      <mesh position={[0, 1.48, 0]} geometry={arch.cyl(1.04, 1.02, 0.07, 12)} material={stiltMat} />
      <mesh position={[0, 2.72, 0]} geometry={arch.cone(1.62, 1.25, 12)} material={thatchMat} castShadow receiveShadow />
      <mesh position={[0, 3.36, 0]} geometry={arch.cyl(0.16, 0.22, 0.12, 10)} material={arch.terracotta} />
    </group>
  );
});

const TeaEstateGate = memo(function TeaEstateGate({
  s,
  gateBanner,
  arch,
}: {
  s: StructurePlacement;
  gateBanner: THREE.CanvasTexture;
  arch: ArchMaterials;
}) {
  const baseMat = arch.stdMat('tg-base', { color: '#57534e', roughness: 0.94 });
  const pillarMat = arch.stdMat('tg-pil', { color: '#f5f0e4', roughness: 0.84 });
  const bandMat = arch.stdMat('tg-band', { color: '#9c4221', roughness: 0.86 });
  const roofMat = arch.stdMat('tg-roof', { color: '#14532d', roughness: 0.62 });
  const beamMat = arch.stdMat('tg-beam', { color: '#14532d', roughness: 0.45, metalness: 0.28 });
  const goldMat = arch.stdMat('tg-gold', { color: '#facc15', metalness: 0.8, roughness: 0.25 });
  const bannerMat = arch.stdMat('tg-banner', { map: gateBanner, roughness: 0.36 });

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {[-7.6, 7.6].map((px, i) => (
        <group key={`tp-${i}`} position={[px, 0, 0]}>
          <mesh position={[0, -0.25, 0]} geometry={arch.box(1.55, 0.6, 1.55)} material={baseMat} receiveShadow />
          <mesh position={[0, 2.7, 0]} geometry={arch.box(1.25, 5.4, 1.25)} material={pillarMat} castShadow receiveShadow />
          <mesh position={[0, 1.2, 0]} geometry={arch.box(1.34, 0.55, 1.34)} material={bandMat} />
          <mesh position={[0, 5.2, 0]} geometry={arch.box(1.42, 0.2, 1.42)} material={baseMat} />
          <mesh position={[0, 5.6, 0]} geometry={arch.cone(0.98, 0.85, 4)} material={roofMat} castShadow />
          <mesh position={[0, 6.18, 0]} geometry={arch.sphere(0.2, 10, 10)} material={goldMat} />
        </group>
      ))}
      <mesh position={[0, 6.2, 0]} geometry={arch.box(16.2, 0.42, 0.44)} material={beamMat} castShadow />
      <mesh position={[0, 6.2, 0.28]} geometry={arch.box(10.4, 1.35, 0.14)} material={bannerMat} />
      <mesh
        position={[0, 6.2, -0.28]}
        rotation={[0, Math.PI, 0]}
        geometry={arch.box(10.4, 1.35, 0.14)}
        material={bannerMat}
      />
    </group>
  );
});

const SmallTemple = memo(function SmallTemple({
  s,
  arch,
}: {
  s: StructurePlacement;
  arch: ArchMaterials;
}) {
  const subMat = arch.stdMat('st-sub', { color: '#78716c', roughness: 0.94 });
  const plinthMat = arch.stdMat('st-plinth', { color: '#d6d3d1', roughness: 0.88 });
  const bodyMat = arch.stdMat(`st-body:${s.colorHex}`, { color: s.colorHex, roughness: 0.78 });
  const pilMat = arch.stdMat('st-pil', { color: '#fed7aa', roughness: 0.72 });
  const spireMat = arch.stdMat(`st-spire:${s.accentHex}`, { color: s.accentHex, roughness: 0.65 });
  const upperSpireMat = arch.stdMat('st-uspire', { color: '#fb923c', roughness: 0.62 });
  const kalashMat = arch.stdMat('st-kalash', { color: '#facc15', metalness: 0.85, roughness: 0.22 });
  const sanctumMat = arch.stdMat('st-sanctum', { color: '#7c2d12', roughness: 0.82 });

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh position={[0, -0.2, 0]} geometry={arch.box(5.7, 0.5, 5.7)} material={subMat} receiveShadow />
      <mesh position={[0, 0.35, 0]} geometry={arch.box(5.5, 0.7, 5.5)} material={plinthMat} castShadow receiveShadow />
      <mesh position={[0, 0.28, 3.0]} geometry={arch.box(2.2, 0.46, 0.7)} material={plinthMat} receiveShadow />
      <mesh position={[0, 2.0, -0.3]} geometry={arch.box(3.4, 2.6, 3.4)} material={bodyMat} castShadow receiveShadow />
      <mesh position={[0, 3.24, -0.3]} geometry={arch.box(3.75, 0.22, 3.75)} material={pilMat} />
      <mesh position={[0, 1.68, 1.42]} geometry={arch.box(1.18, 1.9, 0.14)} material={sanctumMat} />
      {[-1.3, 1.3].map((px, i) => (
        <mesh key={i} position={[px, 2.0, 2.0]} geometry={arch.cyl(0.16, 0.2, 2.6, 8)} material={pilMat} castShadow />
      ))}
      <mesh position={[0, 3.8, -0.3]} geometry={arch.cone(2.1, 1.8, 4)} material={spireMat} castShadow />
      <mesh position={[0, 4.9, -0.3]} geometry={arch.cone(1.35, 1.6, 4)} material={upperSpireMat} castShadow />
      <mesh position={[0, 5.95, -0.3]} geometry={arch.sphere(0.24, 10, 10)} material={kalashMat} />
    </group>
  );
});

const BusStopShelter = memo(function BusStopShelter({
  s,
  roofTex,
  woodTex,
  concreteTex,
  concreteNormal,
  stoneMap,
  stoneNormal,
  busRouteBoard,
  busStopTotem,
  arch,
}: {
  s: StructurePlacement;
  roofTex: THREE.Texture;
  woodTex: THREE.Texture;
  concreteTex: THREE.Texture;
  concreteNormal: THREE.Texture;
  stoneMap: THREE.Texture;
  stoneNormal: THREE.Texture;
  busRouteBoard: THREE.Texture;
  busStopTotem: THREE.Texture;
  arch: ArchMaterials;
}) {
  const isTown = s.variant === 1;
  const subMat = arch.stdMat('bs-sub-stone', {
    map: stoneMap,
    normalMap: stoneNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    color: '#9ca3af',
    roughness: 0.94,
  });
  const platMat = arch.stdMat('bs-plat-conc', {
    map: concreteTex,
    normalMap: concreteNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    color: '#cbd5e1',
    roughness: 0.9,
  });
  const curbWarnMat = arch.stdMat('bs-curb-warn', { color: '#eab308', roughness: 0.78 });
  const wallMat = arch.stdMat(`bs-wall:${s.colorHex}`, {
    map: concreteTex,
    normalMap: concreteNormal,
    normalScale: new THREE.Vector2(0.32, 0.32),
    color: s.colorHex,
    roughness: 0.72,
  });
  const poleMat = arch.stdMat('bs-pole', { color: '#cbd5e1', metalness: 0.65, roughness: 0.32 });
  const accMat = arch.stdMat(`bs-acc:${s.accentHex}`, {
    color: s.accentHex,
    roughness: 0.52,
    metalness: 0.2,
  });
  const tinRoofMat = arch.stdMat(`bs-tin:${s.accentHex}`, {
    map: roofTex,
    color: s.accentHex,
    roughness: 0.6,
    metalness: 0.25,
  });
  const benchWoodMat = arch.stdMat('bs-bench-wood', {
    map: woodTex,
    color: '#b45309',
    roughness: 0.84,
  });
  const routeBoardMat = arch.stdMat('bs-route-board', {
    map: busRouteBoard,
    roughness: 0.42,
  });
  const totemSignMat = arch.stdMat('bs-totem-sign', {
    map: busStopTotem,
    roughness: 0.36,
  });

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Foundation footing & textured waiting plinth */}
      <mesh position={[0, -0.18, 0]} geometry={arch.box(5.05, 0.46, 2.28)} material={subMat} receiveShadow />
      <mesh position={[0, 0.08, 0]} geometry={arch.box(4.95, 0.16, 2.18)} material={platMat} receiveShadow />
      {/* Yellow boarding safety edge stripe */}
      <mesh position={[0, 0.165, 1.01]} geometry={arch.box(4.92, 0.02, 0.14)} material={curbWarnMat} />

      {isTown ? (
        <>
          {/* Town / Highway Concrete Bus Shelter */}
          <mesh position={[0, 1.24, -0.92]} geometry={arch.box(4.72, 2.18, 0.14)} material={wallMat} castShadow receiveShadow />
          <mesh position={[0, 2.38, -0.92]} geometry={arch.box(4.78, 0.12, 0.2)} material={arch.concreteTrim} />
          {/* Side masonry windbreak half-walls */}
          {[-2.28, 2.28].map((wx, i) => (
            <group key={`bsw-${i}`} position={[wx, 0, 0]}>
              <mesh position={[0, 0.68, -0.18]} geometry={arch.box(0.14, 1.08, 1.48)} material={wallMat} castShadow />
              <mesh position={[0, 1.24, -0.18]} geometry={arch.box(0.2, 0.08, 1.54)} material={arch.concreteTrim} />
            </group>
          ))}
          {/* Brushed tubular steel front stanchions with base flanges */}
          {[-2.14, 2.14].map((px, i) => (
            <group key={`bsp-${i}`} position={[px, 0, 0.78]}>
              <mesh position={[0, 0.2, 0]} geometry={arch.box(0.22, 0.08, 0.22)} material={arch.railingSteel} />
              <mesh position={[0, 1.32, 0]} geometry={arch.cyl(0.065, 0.075, 2.35, 8)} material={poleMat} castShadow />
            </group>
          ))}
          {/* Cantilevered RCC canopy slab + municipal accent fascia */}
          <mesh
            position={[0, 2.52, -0.04]}
            rotation={[0.09, 0, 0]}
            geometry={arch.box(5.05, 0.14, 2.38)}
            material={platMat}
            castShadow
            receiveShadow
          />
          <mesh position={[0, 2.42, 1.13]} geometry={arch.box(5.06, 0.22, 0.08)} material={accMat} />
          {/* Steel-framed public waiting bench with backrest */}
          <mesh position={[0, 0.52, -0.36]} geometry={arch.box(3.48, 0.09, 0.46)} material={poleMat} />
          <mesh position={[0, 0.84, -0.62]} rotation={[0.12, 0, 0]} geometry={arch.box(3.48, 0.34, 0.06)} material={accMat} />
          {[-1.35, 0, 1.35].map((lx, i) => (
            <mesh key={`bsl-${i}`} position={[lx, 0.32, -0.38]} geometry={arch.box(0.08, 0.34, 0.4)} material={arch.railingSteel} />
          ))}
        </>
      ) : (
        <>
          {/* Rural / Hill Timber & Corrugated-Tin Bus Shelter */}
          <mesh position={[0, 0.62, -0.9]} geometry={arch.box(4.78, 0.96, 0.24)} material={subMat} castShadow receiveShadow />
          <mesh position={[0, 1.13, -0.9]} geometry={arch.box(4.84, 0.08, 0.3)} material={arch.concreteTrim} />
          <mesh position={[0, 1.72, -0.9]} geometry={arch.box(4.56, 1.14, 0.12)} material={wallMat} castShadow />
          {/* Stone dwarf wing walls */}
          {[-2.28, 2.28].map((wx, i) => (
            <group key={`bsrw-${i}`} position={[wx, 0, -0.22]}>
              <mesh position={[0, 0.56, 0]} geometry={arch.box(0.22, 0.84, 1.32)} material={subMat} castShadow />
              <mesh position={[0, 1.0, 0]} geometry={arch.box(0.26, 0.08, 1.38)} material={arch.concreteTrim} />
            </group>
          ))}
          {/* Timber support posts */}
          {[-2.14, 2.14].map((px, i) => (
            <mesh
              key={`bsrp-${i}`}
              position={[px, 1.3, 0.72]}
              geometry={getTimberPostGeo(arch, 2.28)}
              material={arch.timberDark}
              castShadow
            />
          ))}
          {/* Pitched corrugated tin roof + timber eaves */}
          <mesh
            position={[0, 0, 0]}
            geometry={getGableRoofSheetsGeo(arch, 5.2, 1.35, 1.35, 0.22, 0.22, 2.66, 0.56, 2.66, -0.56, 0.075)}
            material={tinRoofMat}
            castShadow
            receiveShadow
          />
          <mesh position={[0, 2.42, 1.08]} geometry={arch.box(5.22, 0.14, 0.06)} material={arch.roofFascia} />
          <mesh position={[0, 2.79, -0.02]} geometry={arch.box(5.24, 0.08, 0.14)} material={arch.roofFascia} />
          {/* Slatted timber waiting bench */}
          <mesh position={[0, 0.51, -0.34]} geometry={arch.box(3.4, 0.09, 0.48)} material={benchWoodMat} />
          <mesh position={[0, 0.83, -0.58]} rotation={[0.1, 0, 0]} geometry={arch.box(3.4, 0.26, 0.07)} material={benchWoodMat} />
          {[-1.25, 1.25].map((lx, i) => (
            <mesh key={`bsbl-${i}`} position={[lx, 0.31, -0.35]} geometry={arch.box(0.22, 0.32, 0.42)} material={subMat} />
          ))}
        </>
      )}

      {/* Interior framed ASTC Bus Route & Timetable Board */}
      <mesh position={[1.18, 1.56, -0.82]} geometry={arch.box(1.36, 0.94, 0.05)} material={arch.railingSteel} />
      <mesh position={[1.18, 1.56, -0.785]} geometry={arch.plane(1.26, 0.84)} material={routeBoardMat} />

      {/* Roadside ASTC BUS STOP pole totem */}
      <group position={[2.76, 0, 0.82]}>
        <mesh position={[0, 0.14, 0]} geometry={arch.cyl(0.14, 0.16, 0.28, 8)} material={arch.concreteTrim} />
        <mesh position={[0, 1.48, 0]} geometry={arch.cyl(0.045, 0.05, 2.7, 8)} material={arch.railingSteel} />
        <mesh position={[0, 2.52, 0]} geometry={arch.box(0.88, 0.48, 0.05)} material={arch.railingSteel} />
        <mesh position={[0, 2.52, 0.028]} geometry={arch.plane(0.82, 0.42)} material={totemSignMat} />
        <mesh position={[0, 2.52, -0.028]} rotation={[0, Math.PI, 0]} geometry={arch.plane(0.82, 0.42)} material={totemSignMat} />
      </group>
    </group>
  );
});

const MountainViewpoint = memo(function MountainViewpoint({
  s,
  arch,
}: {
  s: StructurePlacement;
  arch: ArchMaterials;
}) {
  const subMat = arch.stdMat('mv-sub', { color: '#57534e', roughness: 0.95 });
  const platMat = arch.stdMat('mv-plat', { color: '#78716c', roughness: 0.92 });
  const woodCapMat = arch.stdMat('mv-wcap', { color: '#78350f', roughness: 0.85 });
  const colMat = arch.stdMat('mv-col', { color: '#7f1d1d', roughness: 0.82 });
  const goldTrimMat = arch.stdMat('mv-gtrim', { color: '#eab308', roughness: 0.55 });
  const roofMat = arch.stdMat('mv-roof', { color: '#991b1b', roughness: 0.75 });
  const finialMat = arch.stdMat('mv-finial', { color: '#f59e0b', metalness: 0.78, roughness: 0.28 });
  const cairnMats = [
    arch.stdMat('mv-c0', { color: '#64748b', roughness: 0.94 }),
    arch.stdMat('mv-c1', { color: '#78716c', roughness: 0.94 }),
    arch.stdMat('mv-c2', { color: '#94a3b8', roughness: 0.92 }),
  ];

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh position={[0, -0.28, 0]} geometry={arch.box(8.7, 0.62, 5.4)} material={subMat} receiveShadow />
      <mesh position={[0, 0.25, 0]} geometry={arch.box(8.5, 0.5, 5.2)} material={platMat} receiveShadow />
      <mesh position={[0, 0.82, -2.25]} geometry={arch.box(8.5, 0.78, 0.45)} material={subMat} castShadow />
      <mesh position={[0, 1.24, -2.25]} geometry={arch.box(8.7, 0.1, 0.55)} material={woodCapMat} />
      {[-4.05, 4.05].map((px, i) => (
        <mesh key={`mvp-${i}`} position={[px, 0.9, -2.25]} geometry={arch.box(0.62, 0.98, 0.62)} material={platMat} />
      ))}
      {[-1.55, 1.55].map((px, i) => (
        <group key={i} position={[px, 0, 0.4]}>
          <mesh position={[0, 1.75, 0]} geometry={arch.cyl(0.12, 0.14, 2.8, 8)} material={colMat} castShadow />
          <mesh position={[0, 2.95, 0]} geometry={arch.box(0.38, 0.22, 0.38)} material={goldTrimMat} />
        </group>
      ))}
      <mesh position={[0, 3.28, 0.4]} geometry={arch.cone(2.75, 1.15, 4)} material={roofMat} castShadow />
      <mesh position={[0, 3.92, 0.4]} geometry={arch.cone(0.45, 0.45, 8)} material={finialMat} />
      <mesh position={[0, 0.72, -1.35]} geometry={arch.box(2.6, 0.12, 0.52)} material={woodCapMat} />
      {[-0.95, 0.95].map((lx, i) => (
        <mesh key={`mvl-${i}`} position={[lx, 0.58, -1.35]} geometry={arch.box(0.14, 0.28, 0.42)} material={subMat} />
      ))}
      <group position={[-3.3, 0.5, 1.2]}>
        <mesh position={[0, 0.18, 0]} geometry={arch.dodeca(0.34)} material={cairnMats[0]} />
        <mesh position={[0.02, 0.52, -0.02]} geometry={arch.dodeca(0.24)} material={cairnMats[1]} />
        <mesh position={[0, 0.78, 0]} geometry={arch.dodeca(0.16)} material={cairnMats[2]} />
      </group>
    </group>
  );
});

const HimalayanMonastery = memo(function HimalayanMonastery({
  s,
  concreteTex,
  concreteNormal,
  arch,
}: {
  s: StructurePlacement;
  concreteTex: THREE.CanvasTexture;
  concreteNormal: THREE.DataTexture;
  arch: ArchMaterials;
}) {
  const subMat = arch.stdMat('hm-sub', { color: '#4b5563', roughness: 0.95 });
  const terraceMat = arch.stdMat('hm-terr', {
    map: concreteTex,
    normalMap: concreteNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    color: '#cbd5e1',
    roughness: 0.9,
  });
  const stepMat = arch.stdMat('hm-step', { color: '#94a3b8', roughness: 0.92 });
  const wallMat = arch.stdMat(`hm-wall:${s.colorHex}`, { color: s.colorHex, roughness: 0.86 });
  const friezeMat = arch.stdMat(`hm-frieze:${s.accentHex}`, { color: s.accentHex, roughness: 0.78 });
  const goldMat = arch.stdMat('hm-gold', { color: '#f59e0b', metalness: 0.62, roughness: 0.34 });
  const winFrameMat = arch.stdMat('hm-wframe', { color: '#7f1d1d', roughness: 0.8 });
  const winLintelMat = arch.stdMat('hm-wlint', { color: '#eab308', roughness: 0.55 });
  const pillarMat = arch.stdMat('hm-pil', { color: '#b91c1c', roughness: 0.72 });
  const doorMat = arch.stdMat('hm-door', { color: '#7c2d12', roughness: 0.75 });
  const roofLowerMat = arch.stdMat('hm-rlow', { color: '#b45309', metalness: 0.45, roughness: 0.42 });
  const roofUpperMat = arch.stdMat('hm-rup', { color: '#d97706', metalness: 0.62, roughness: 0.32 });
  const spireMat = arch.stdMat('hm-spire', { color: '#facc15', metalness: 0.84, roughness: 0.22 });
  const finialMat = arch.stdMat('hm-fin', { color: '#fde047', metalness: 0.86, roughness: 0.2 });

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh
        position={[0, -0.98, 0]}
        rotation={[-Math.PI * 0.5, 0, 0]}
        geometry={arch.plane(16.8, 13.4)}
        material={arch.groundShadow75}
        receiveShadow
      />
      <mesh position={[0, -0.45, 0]} geometry={arch.box(14.8, 1.1, 11.4)} material={subMat} receiveShadow />
      <mesh
        position={[0, 0.42, 0]}
        geometry={arch.box(14.4, 0.85, 11.0)}
        material={terraceMat}
        castShadow
        receiveShadow
      />
      {[0, 1, 2].map((st) => (
        <mesh
          key={`ms-${st}`}
          position={[0, 0.14 + st * 0.24, 6.2 - st * 0.42]}
          geometry={arch.box(4.2, 0.26, 0.65)}
          material={stepMat}
          receiveShadow
        />
      ))}
      <mesh position={[0, 3.05, -0.6]} geometry={arch.box(10.8, 4.4, 7.6)} material={wallMat} castShadow receiveShadow />
      <mesh position={[0, 5.05, -0.6]} geometry={arch.box(11.1, 0.72, 7.9)} material={friezeMat} castShadow />
      <mesh position={[0, 5.46, -0.6]} geometry={arch.box(11.2, 0.14, 8.0)} material={goldMat} />

      {[-3.4, 3.4].map((wx, i) => (
        <group key={`mw-${i}`} position={[wx, 3.15, 3.22]}>
          <mesh geometry={arch.box(1.6, 1.75, 0.1)} material={winFrameMat} />
          <mesh position={[0, -0.05, 0.04]} geometry={arch.box(1.1, 1.25, 0.06)} material={arch.windowGlass} />
          <mesh position={[0, 0.96, 0.06]} geometry={arch.box(1.85, 0.2, 0.16)} material={winLintelMat} />
        </group>
      ))}

      <mesh position={[0, 1.9, 3.8]} geometry={arch.box(4.4, 0.35, 1.9)} material={winFrameMat} castShadow />
      {[-1.7, 1.7].map((px, i) => (
        <mesh key={`mp-${i}`} position={[px, 2.2, 4.35]} geometry={arch.cyl(0.18, 0.22, 2.8, 10)} material={pillarMat} castShadow />
      ))}
      <mesh position={[0, 2.15, 3.22]} geometry={arch.box(2.1, 2.6, 0.12)} material={doorMat} />
      <mesh position={[0, 3.85, 4.42]} geometry={arch.box(4.8, 0.45, 2.3)} material={pillarMat} castShadow />
      <mesh position={[0, 4.28, 4.42]} geometry={arch.cone(3.4, 1.1, 4)} material={roofUpperMat} castShadow />

      <mesh position={[0, 6.2, -0.6]} geometry={arch.box(7.2, 1.4, 5.2)} material={friezeMat} castShadow />
      <mesh
        position={[0, 5.8, -0.6]}
        rotation={[0, Math.PI * 0.25, 0]}
        geometry={arch.cone(8.4, 1.75, 4)}
        material={roofLowerMat}
        castShadow
      />
      <mesh
        position={[0, 7.45, -0.6]}
        rotation={[0, Math.PI * 0.25, 0]}
        geometry={arch.cone(5.4, 1.85, 4)}
        material={roofUpperMat}
        castShadow
      />
      <mesh position={[0, 8.85, -0.6]} geometry={arch.cyl(0.14, 0.36, 1.35, 10)} material={spireMat} castShadow />
      <mesh position={[0, 9.75, -0.6]} geometry={arch.sphere(0.24, 10, 10)} material={finialMat} />
      <mesh position={[0, 4.82, 4.55]} rotation={[Math.PI * 0.5, 0, 0]} geometry={arch.torus(0.38, 0.07, 8, 16)} material={spireMat} />
    </group>
  );
});

const BuddhistChorten = memo(function BuddhistChorten({
  s,
  arch,
}: {
  s: StructurePlacement;
  arch: ArchMaterials;
}) {
  const plinthMat = arch.stdMat('bc-plinth', { color: '#64748b', roughness: 0.94 });
  const bodyMat = arch.stdMat(`bc-body:${s.colorHex}`, { color: s.colorHex, roughness: 0.86 });
  const bandMat = arch.stdMat('bc-band', { color: '#991b1b', roughness: 0.78 });
  const harmikaMat = arch.stdMat(`bc-harm:${s.accentHex}`, { color: s.accentHex, metalness: 0.62, roughness: 0.32 });
  const spireMat = arch.stdMat('bc-spire', { color: '#f59e0b', metalness: 0.75, roughness: 0.26 });
  const finialMat = arch.stdMat('bc-fin', { color: '#fde047', metalness: 0.85, roughness: 0.2 });
  const domeGeo = arch.geoPool('bc-dome-hemi', () => new THREE.SphereGeometry(1.06, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5));

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh position={[0, -0.25, 0]} geometry={arch.box(4.6, 0.65, 4.6)} material={plinthMat} receiveShadow />
      <mesh position={[0, 0.38, 0]} geometry={arch.box(4.2, 0.76, 4.2)} material={bodyMat} castShadow receiveShadow />
      <mesh position={[0, 1.02, 0]} geometry={arch.box(3.35, 0.56, 3.35)} material={bodyMat} castShadow receiveShadow />
      <mesh position={[0, 1.48, 0]} geometry={arch.box(2.75, 0.38, 2.75)} material={bandMat} />
      <mesh position={[0, 2.28, 0]} geometry={arch.cyl(1.05, 1.28, 1.28, 16)} material={bodyMat} castShadow receiveShadow />
      <mesh position={[0, 2.95, 0]} geometry={domeGeo} material={bodyMat} castShadow />
      <mesh position={[0, 3.56, 0]} geometry={arch.box(1.08, 0.56, 1.08)} material={harmikaMat} castShadow />
      <mesh position={[0, 4.68, 0]} geometry={arch.cone(0.48, 1.72, 14)} material={spireMat} castShadow />
      <mesh position={[0, 5.75, 0]} geometry={arch.sphere(0.16, 10, 10)} material={finialMat} />
    </group>
  );
});

const PrayerWheelShrine = memo(function PrayerWheelShrine({
  s,
  arch,
}: {
  s: StructurePlacement;
  arch: ArchMaterials;
}) {
  const subMat = arch.stdMat('pw-sub', { color: '#57534e', roughness: 0.94 });
  const baseMat = arch.stdMat('pw-base', { color: '#e7e5e4', roughness: 0.88 });
  const postMat = arch.stdMat(`pw-post:${s.colorHex}`, { color: s.colorHex, roughness: 0.78 });
  const wheelMat = arch.stdMat('pw-wheel', { color: '#f59e0b', metalness: 0.72, roughness: 0.28 });
  const capMat = arch.stdMat('pw-cap', { color: '#991b1b', roughness: 0.6 });
  const axleMat = arch.stdMat('pw-axle', { color: '#451a03', roughness: 0.7 });
  const eaveMat = arch.stdMat('pw-eave', { color: '#7f1d1d', roughness: 0.74 });
  const roofMat = arch.stdMat('pw-roof', { color: '#b45309', metalness: 0.35, roughness: 0.5 });

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh position={[0, -0.2, 0]} geometry={arch.box(4.6, 0.52, 2.2)} material={subMat} receiveShadow />
      <mesh position={[0, 0.35, 0]} geometry={arch.box(4.4, 0.7, 1.9)} material={baseMat} castShadow receiveShadow />
      {[-1.85, 1.85].map((px, i) => (
        <mesh key={`pw-p-${i}`} position={[px, 1.48, 0]} geometry={arch.cyl(0.11, 0.13, 2.15, 8)} material={postMat} castShadow />
      ))}
      {[-1.1, 0, 1.1].map((wx, i) => (
        <group key={`wheel-${i}`} position={[wx, 1.25, 0]}>
          <mesh geometry={arch.cyl(0.32, 0.32, 0.88, 14)} material={wheelMat} castShadow />
          <mesh position={[0, 0.45, 0]} geometry={arch.cyl(0.35, 0.35, 0.08, 14)} material={capMat} />
          <mesh position={[0, -0.45, 0]} geometry={arch.cyl(0.35, 0.35, 0.08, 14)} material={capMat} />
          <mesh geometry={arch.cyl(0.04, 0.04, 1.38, 6)} material={axleMat} />
        </group>
      ))}
      <mesh position={[0, 2.58, 0]} geometry={arch.box(4.9, 0.2, 2.5)} material={eaveMat} castShadow />
      <mesh
        position={[0, 2.95, 0]}
        rotation={[0, Math.PI * 0.25, 0]}
        geometry={arch.cone(2.55, 0.85, 4)}
        material={roofMat}
        castShadow
      />
    </group>
  );
});

const HimalayanHouse = memo(function HimalayanHouse({
  s,
  roofTex,
  concreteTex,
  concreteNormal,
  arch,
}: {
  s: StructurePlacement;
  roofTex: THREE.CanvasTexture;
  concreteTex: THREE.CanvasTexture;
  concreteNormal: THREE.DataTexture;
  arch: ArchMaterials;
}) {
  const twoStorey = s.variant === 1;
  const upperTopY = twoStorey ? 4.6 : 3.8;
  const subMat = arch.stdMat('hh-sub', { color: '#4b5563', roughness: 0.95 });
  const groundMat = arch.stdMat('hh-ground', {
    map: concreteTex,
    normalMap: concreteNormal,
    normalScale: new THREE.Vector2(0.6, 0.6),
    color: '#78716c',
    roughness: 0.93,
  });
  const upperMat = arch.stdMat(`hh-upper:${s.colorHex}`, { color: s.colorHex, roughness: 0.86 });
  const winBoxMat = arch.stdMat('hh-wbox', { color: '#7f1d1d', roughness: 0.82 });
  const lintelMat = arch.stdMat('hh-lint', { color: '#d97706', roughness: 0.62 });
  const roofMat = arch.stdMat(`hh-roof:${s.accentHex}`, {
    map: roofTex,
    color: s.accentHex,
    roughness: 0.58,
    metalness: 0.32,
  });

  const balRailGeo = getVerandaRailGeo(arch, 7.55);
  const roofBaseY = twoStorey ? 5.05 : 4.25;
  const ridgeY = twoStorey ? 5.72 : 4.92;
  const roofSheetsGeo = getGableRoofSheetsGeo(arch, 8.2, 3.6, 3.6, 0.38, 0.38, roofBaseY, 1.55, roofBaseY, -1.55, 0.12);
  const roofTrimGeo = getGableRoofTrimGeo(arch, 8.2, 3.6, 3.6, 0.38, 0.38, roofBaseY, 1.55, roofBaseY, -1.55, ridgeY, 0);

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh position={[0, -0.55, 0]} geometry={arch.box(7.9, 1.38, 6.3)} material={subMat} receiveShadow />
      <mesh position={[0, 1.05, 0]} geometry={arch.box(7.2, 2.1, 5.4)} material={groundMat} castShadow receiveShadow />
      {/* Ground Corner Stone Quoins */}
      {[
        [-3.56, 2.66],
        [3.56, 2.66],
      ].map(([qx, qz], i) => (
        <mesh key={`hq-${i}`} position={[qx, 1.05, qz]} geometry={arch.box(0.24, 2.08, 0.24)} material={subMat} />
      ))}
      <DoorUnit pos={[-1.4, 0.96, 2.72]} w={1.0} h={1.82} arch={arch} />
      <WindowUnit pos={[1.55, 1.15, 2.72]} w={1.05} h={0.92} arch={arch} />

      <mesh
        position={[0, twoStorey ? 3.35 : 2.95, 0]}
        geometry={arch.box(7.45, twoStorey ? 2.5 : 1.7, 5.65)}
        material={upperMat}
        castShadow
        receiveShadow
      />
      <mesh
        position={[0, upperTopY - 0.02, 0]}
        rotation={[0, Math.PI * 0.5, 0]}
        scale={[5.62, 1.15, 7.4]}
        geometry={arch.gableGeo}
        material={upperMat}
        castShadow
      />
      {[-2.1, 2.1].map((wx, i) => (
        <group key={`hw-${i}`} position={[wx, twoStorey ? 3.35 : 2.95, 2.86]}>
          <mesh geometry={arch.box(1.28, 1.05, 0.08)} material={winBoxMat} />
          <mesh
            position={[0, 0, 0.04]}
            geometry={arch.box(0.88, 0.72, 0.04)}
            material={s.variant % 2 === 0 ? arch.windowWarm : arch.windowGlass}
          />
          <mesh position={[0, 0, 0.065]} geometry={arch.box(0.045, 0.72, 0.02)} material={arch.timberMid} />
          <mesh position={[0, 0.62, 0.04]} geometry={arch.box(1.44, 0.16, 0.12)} material={lintelMat} />
        </group>
      ))}
      {/* Open Timber Balcony Deck + Merged Rail & Balusters */}
      <mesh position={[0, 2.18, 3.05]} geometry={arch.box(7.6, 0.14, 0.68)} material={arch.timberDark} castShadow />
      <mesh position={[0, 2.52, 3.34]} geometry={balRailGeo} material={arch.timberMid} />

      {/* Merged Mountain Pitched Roof + Bargeboards/Eaves/Ridge */}
      <mesh geometry={roofSheetsGeo} material={roofMat} castShadow receiveShadow />
      <mesh geometry={roofTrimGeo} material={arch.timberDark} />
    </group>
  );
});

const MountainCabin = memo(function MountainCabin({
  s,
  woodTex,
  slateTex,
  stoneMap,
  stoneNormal,
  arch,
}: {
  s: StructurePlacement;
  woodTex: THREE.CanvasTexture;
  slateTex: THREE.CanvasTexture;
  stoneMap: THREE.CanvasTexture;
  stoneNormal: THREE.DataTexture;
  arch: ArchMaterials;
}) {
  const hasPorchDeck = s.variant !== 2;
  const plinthMat = arch.stdMat('mc-plinth', {
    map: stoneMap,
    normalMap: stoneNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    color: '#948e85',
    roughness: 0.94,
  });
  const deckMat = arch.stdMat('mc-deck', { map: woodTex, color: '#704a2d', roughness: 0.9 });
  const stepMat = arch.stdMat('mc-step', { color: '#6b655e', roughness: 0.93 });
  const bodyMat = arch.stdMat(`mc-body:${s.colorHex}`, { map: woodTex, color: s.colorHex, roughness: 0.86 });
  const chimMat = arch.stdMat('mc-chim', {
    map: stoneMap,
    normalMap: stoneNormal,
    normalScale: new THREE.Vector2(0.5, 0.5),
    color: '#7d776f',
    roughness: 0.95,
  });
  const chimCapMat = arch.stdMat('mc-ccap', { color: '#475569', roughness: 0.88 });
  const roofMat = arch.stdMat(`mc-roof:${s.accentHex}`, { map: slateTex, color: s.accentHex, roughness: 0.82 });

  const postGeo = getTimberPostGeo(arch, 2.16);
  const railGeo = getVerandaRailGeo(arch, 2.55);
  const roofSheetsGeo = getGableRoofSheetsGeo(arch, 6.9, 3.6, 2.85, 0.44, 0.44, 3.36, 1.15, 3.5, -1.52, 0.14);
  const roofTrimGeo = getGableRoofTrimGeo(arch, 6.9, 3.6, 2.85, 0.44, 0.44, 3.36, 1.15, 3.5, -1.52, 4.02, -0.35);

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh position={[0, -0.4, 0.15]} geometry={arch.box(6.9, 1.52, 5.9)} material={plinthMat} castShadow receiveShadow />
      <mesh position={[0, 0.42, 0.2]} geometry={arch.box(6.6, 0.16, 5.6)} material={deckMat} castShadow receiveShadow />
      <mesh position={[0, 0.18, 3.22]} geometry={arch.box(2.0, 0.44, 0.7)} material={stepMat} receiveShadow />

      <mesh position={[0, 1.72, -0.35]} geometry={arch.box(5.8, 2.5, 4.2)} material={bodyMat} castShadow receiveShadow />
      <mesh
        position={[0, 2.95, -0.35]}
        rotation={[0, Math.PI * 0.5, 0]}
        scale={[4.18, 1.04, 5.76]}
        geometry={arch.gableGeo}
        material={bodyMat}
        castShadow
      />

      <mesh position={[-2.55, 2.35, -1.25]} geometry={arch.box(0.92, 4.9, 0.96)} material={chimMat} castShadow receiveShadow />
      <mesh position={[-2.55, 4.92, -1.25]} geometry={arch.box(1.08, 0.16, 1.12)} material={chimCapMat} />
      <mesh position={[-2.55, 5.18, -1.25]} geometry={arch.cyl(0.16, 0.2, 0.42, 8)} material={arch.terracotta} />

      {hasPorchDeck &&
        [-2.75, 0, 2.75].map((px, i) => (
          <mesh key={`mcp-${i}`} position={[px, 1.54, 2.68]} geometry={postGeo} material={arch.timberDark} castShadow />
        ))}
      {hasPorchDeck &&
        [-1.38, 1.38].map((rx, i) => (
          <mesh key={`mcr-${i}`} position={[rx, 0.76, 2.68]} geometry={railGeo} material={arch.timberMid} />
        ))}

      <DoorUnit pos={[0, 1.38, 1.77]} w={0.98} h={1.85} arch={arch} />
      <mesh position={[0, 2.48, 1.88]} geometry={arch.sphere(0.085, 8, 8)} material={arch.lanternGlow} />
      {[-1.75, 1.75].map((wx, i) => (
        <WindowUnit
          key={`mcw-${i}`}
          pos={[wx, 1.78, 1.77]}
          w={1.02}
          h={0.94}
          hasShutters
          shutterMat={arch.shutterGreen}
          hasHood={false}
          arch={arch}
          emissiveWarm={s.variant === 0}
        />
      ))}
      <WindowUnit
        pos={[2.91, 1.78, -0.35]}
        rotY={Math.PI * 0.5}
        w={0.95}
        h={0.88}
        arch={arch}
        emissiveWarm={s.variant === 0}
      />

      <mesh geometry={roofSheetsGeo} material={roofMat} castShadow receiveShadow />
      <mesh geometry={roofTrimGeo} material={arch.timberDark} />
    </group>
  );
});

const ModernRuralHouse = memo(function ModernRuralHouse({
  s,
  brickPlasterTex,
  concreteTex,
  concreteNormal,
  arch,
}: {
  s: StructurePlacement;
  brickPlasterTex: THREE.CanvasTexture;
  concreteTex: THREE.CanvasTexture;
  concreteNormal: THREE.DataTexture;
  arch: ArchMaterials;
}) {
  const hasMumty = s.variant % 2 === 0;
  const subMat = arch.stdMat('mr-sub', { color: '#64605a', roughness: 0.95 });
  const plinthMat = arch.stdMat('mr-plinth', {
    map: concreteTex,
    normalMap: concreteNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    color: '#9b958c',
    roughness: 0.9,
  });
  const step1Mat = arch.stdMat('mr-s1', { color: '#969089', roughness: 0.92 });
  const step2Mat = arch.stdMat('mr-s2', { color: '#a8a29e', roughness: 0.9 });
  const bodyMat = arch.stdMat(`mr-body:${s.colorHex}`, { map: brickPlasterTex, color: s.colorHex, roughness: 0.86 });
  const solidMat = arch.stdMat(`mr-sol:${s.colorHex}`, { color: s.colorHex, roughness: 0.86 });
  const accMat = arch.stdMat(`mr-acc:${s.accentHex}`, { color: s.accentHex, roughness: 0.84 });
  const slabMat = arch.stdMat('mr-slab', { color: '#cbd5e1', roughness: 0.86 });
  const tankMat = arch.stdMat('mr-tank', { color: '#18181b', roughness: 0.55 });
  const pipeMat = arch.stdMat('mr-pipe', { color: '#cbd5e1', roughness: 0.65 });

  const copingGeo = getParapetCopingGeo(arch, 7.56, 5.86);
  const railGeo = getVerandaRailGeo(arch, 1.76);

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh position={[0, -0.5, 0]} geometry={arch.box(7.8, 1.4, 6.4)} material={subMat} receiveShadow />
      <mesh position={[0, 0.34, 0]} geometry={arch.box(7.6, 0.68, 6.2)} material={plinthMat} castShadow receiveShadow />
      <mesh position={[0, 0.65, 0]} geometry={arch.box(7.7, 0.08, 6.3)} material={arch.concreteTrim} />
      <mesh position={[0, 0.14, 3.42]} geometry={arch.box(2.4, 0.28, 0.72)} material={step1Mat} receiveShadow />
      <mesh position={[0, 0.36, 3.18]} geometry={arch.box(2.2, 0.22, 0.5)} material={step2Mat} receiveShadow />

      <mesh position={[0, 2.08, -0.25]} geometry={arch.box(7.0, 2.86, 5.1)} material={bodyMat} castShadow receiveShadow />
      {/* Corner Concrete Pilasters */}
      {[
        [-3.46, 2.26],
        [3.46, 2.26],
      ].map(([px, pz], i) => (
        <mesh key={`mrq-${i}`} position={[px, 2.08, pz]} geometry={arch.box(0.22, 2.86, 0.22)} material={accMat} />
      ))}

      {[-2.9, -0.95, 0.95, 2.9].map((px, i) => (
        <group key={`mrp-${i}`} position={[px, 1.98, 2.75]}>
          <mesh geometry={arch.box(0.24, 2.66, 0.24)} material={accMat} castShadow />
          <mesh position={[0, -1.25, 0]} geometry={arch.box(0.32, 0.16, 0.32)} material={arch.concreteTrim} />
        </group>
      ))}
      {[-1.92, 1.92].map((rx, i) => (
        <mesh key={`mvr-${i}`} position={[rx, 0.84, 2.75]} geometry={railGeo} material={arch.railingSteel} />
      ))}
      <mesh position={[0, 3.36, 2.68]} geometry={arch.box(7.35, 0.18, 1.25)} material={accMat} castShadow />

      <DoorUnit pos={[0, 1.66, 2.32]} w={1.08} h={1.95} arch={arch} />
      <mesh position={[0, 2.8, 2.45]} geometry={arch.sphere(0.09, 8, 8)} material={arch.lanternGlow} />
      {[-2.05, 2.05].map((wx, i) => (
        <WindowUnit
          key={`mrw-${i}`}
          pos={[wx, 2.04, 2.32]}
          w={1.12}
          h={1.02}
          hasShutters
          shutterMat={s.variant % 2 === 0 ? arch.shutterBlue : arch.shutterGreen}
          hasHood={false}
          arch={arch}
        />
      ))}
      {[-3.51, 3.51].map((sx, i) => (
        <WindowUnit
          key={`mrsw-${i}`}
          pos={[sx, 2.04, -0.25]}
          rotY={sx > 0 ? Math.PI * 0.5 : -Math.PI * 0.5}
          w={1.0}
          h={0.96}
          hasHood
          arch={arch}
        />
      ))}

      {/* Rainwater Downspout Pipe */}
      <mesh position={[3.58, 2.1, -2.55]} geometry={arch.cyl(0.055, 0.055, 3.1, 6)} material={pipeMat} />

      <mesh position={[0, 3.62, -0.15]} geometry={arch.box(7.5, 0.24, 5.8)} material={slabMat} castShadow receiveShadow />
      <mesh position={[0, 3.96, -0.15]} geometry={arch.box(7.56, 0.56, 5.86)} material={accMat} castShadow />
      <mesh position={[0, 4.26, -0.15]} geometry={copingGeo} material={arch.concreteTrim} />
      {hasMumty && (
        <mesh position={[-1.7, 4.66, -0.9]} geometry={arch.box(2.3, 1.5, 2.1)} material={solidMat} castShadow />
      )}
      <mesh position={[1.95, 4.68, -1.0]} geometry={arch.cyl(0.56, 0.56, 1.12, 12)} material={tankMat} castShadow />
    </group>
  );
});

const VillageHall = memo(function VillageHall({
  s,
  brickPlasterTex,
  roofTex,
  stoneMap,
  stoneNormal,
  hallBanner,
  arch,
}: {
  s: StructurePlacement;
  brickPlasterTex: THREE.CanvasTexture;
  roofTex: THREE.CanvasTexture;
  stoneMap: THREE.CanvasTexture;
  stoneNormal: THREE.DataTexture;
  hallBanner: THREE.CanvasTexture;
  arch: ArchMaterials;
}) {
  const hallVariant = s.variant % 2;
  const subMat = arch.stdMat('vh-sub', {
    map: stoneMap,
    normalMap: stoneNormal,
    normalScale: new THREE.Vector2(0.5, 0.5),
    color: '#918a80',
    roughness: 0.94,
  });
  const plinthMat = arch.stdMat('vh-plinth', { color: '#b5afa6', roughness: 0.9 });
  const stepMat = arch.stdMat('vh-step', { color: '#a8a29e', roughness: 0.9 });
  const wallMat = arch.stdMat(`vh-wall:${s.colorHex}`, { map: brickPlasterTex, color: s.colorHex, roughness: 0.86 });
  const accMat = arch.stdMat(`vh-acc:${s.accentHex}`, { color: s.accentHex, roughness: 0.82 });
  const roofMat = arch.stdMat(`vh-roof:${s.accentHex}`, {
    map: roofTex,
    color: s.accentHex,
    roughness: 0.58,
    metalness: 0.34,
  });
  const bannerMat = arch.stdMat(`vh-ban:${hallVariant}`, { map: hallBanner, roughness: 0.4 });
  const flagMat = arch.stdMat('vh-flag', { color: '#cbd5e1', metalness: 0.7, roughness: 0.35 });

  const roofSheetsGeo = getGableRoofSheetsGeo(arch, 12.8, 4.8, 3.9, 0.29, 0.29, 4.18, 1.75, 4.26, -1.9, 0.14);
  const roofTrimGeo = getGableRoofTrimGeo(arch, 12.8, 4.8, 3.9, 0.29, 0.29, 4.18, 1.75, 4.26, -1.9, 4.78, -0.35);

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh position={[0, -0.45, 0]} geometry={arch.box(13.4, 1.4, 8.2)} material={subMat} receiveShadow />
      <mesh position={[0, 0.38, 0]} geometry={arch.box(12.9, 0.42, 7.8)} material={plinthMat} castShadow receiveShadow />
      <mesh position={[0, 0.24, 4.25]} geometry={arch.box(4.0, 0.52, 1.1)} material={stepMat} receiveShadow />

      <mesh position={[0, 2.15, -0.35]} geometry={arch.box(11.8, 3.25, 6.2)} material={wallMat} castShadow receiveShadow />
      <mesh
        position={[0, 3.76, -0.35]}
        rotation={[0, Math.PI * 0.5, 0]}
        scale={[6.18, 0.98, 11.74]}
        geometry={arch.gableGeo}
        material={wallMat}
        castShadow
      />

      {[-5.2, -2.6, 0, 2.6, 5.2].map((px, i) => (
        <group key={`vhp-${i}`} position={[px, 2.05, 3.4]}>
          <mesh geometry={arch.box(0.28, 3.0, 0.28)} material={accMat} castShadow />
          <mesh position={[0, -1.42, 0]} geometry={arch.box(0.38, 0.18, 0.38)} material={arch.concreteTrim} />
          <mesh position={[0, 1.42, 0]} geometry={arch.box(0.38, 0.16, 0.38)} material={arch.concreteTrim} />
        </group>
      ))}
      <DoorUnit pos={[0, 1.72, 2.77]} w={1.8} h={2.25} arch={arch} />
      {[-4.0, -2.0, 2.0, 4.0].map((wx, i) => (
        <WindowUnit
          key={`vhw-${i}`}
          pos={[wx, 2.15, 2.77]}
          w={1.15}
          h={1.28}
          hasShutters
          shutterMat={arch.shutterBlue}
          hasHood={false}
          arch={arch}
        />
      ))}

      <mesh geometry={roofSheetsGeo} material={roofMat} castShadow receiveShadow />
      <mesh geometry={roofTrimGeo} material={arch.timberDark} />
      <mesh position={[0, 3.35, 3.55]} geometry={arch.box(6.4, 0.92, 0.1)} material={bannerMat} />
      {/* Civic Flagpole Mast */}
      <mesh position={[5.6, 2.35, 3.6]} geometry={arch.cyl(0.045, 0.06, 3.6, 8)} material={flagMat} />
    </group>
  );
});

const UtilityShed = memo(function UtilityShed({
  s,
  brickPlasterTex,
  woodTex,
  roofTex,
  arch,
}: {
  s: StructurePlacement;
  brickPlasterTex: THREE.CanvasTexture;
  woodTex: THREE.CanvasTexture;
  roofTex: THREE.CanvasTexture;
  arch: ArchMaterials;
}) {
  const isWood = s.variant % 2 === 0;
  const plinthMat = arch.stdMat('us-plinth', { color: '#78716c', roughness: 0.95 });
  const bodyMat = arch.stdMat(`us-body:${isWood ? 'w' : 'b'}:${s.colorHex}`, {
    map: isWood ? woodTex : brickPlasterTex,
    color: s.colorHex,
    roughness: 0.88,
  });
  const roofMat = arch.stdMat(`us-roof:${s.accentHex}`, {
    map: roofTex,
    color: s.accentHex,
    roughness: 0.6,
    metalness: 0.32,
  });
  const doorMat = arch.stdMat('us-door', { color: '#334155', roughness: 0.55, metalness: 0.35 });
  const louverMat = arch.stdMat('us-louv', { color: '#1e293b', roughness: 0.6 });
  const boxMat = arch.stdMat('us-box', { color: '#475569', roughness: 0.5, metalness: 0.4 });

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh position={[0, -0.25, 0]} geometry={arch.box(4.4, 0.84, 3.8)} material={plinthMat} receiveShadow />
      <mesh position={[0, 1.25, 0]} geometry={arch.box(3.6, 2.32, 3.0)} material={bodyMat} castShadow receiveShadow />
      <mesh
        position={[0, 2.52, 0]}
        rotation={[0.2, 0, 0]}
        geometry={arch.box(4.2, 0.1, 3.6)}
        material={roofMat}
        castShadow
      />
      <mesh position={[0, 2.16, 1.77]} geometry={arch.box(4.24, 0.1, 0.06)} material={arch.roofFascia} />
      <mesh position={[-0.65, 1.08, 1.52]} geometry={arch.box(1.06, 1.94, 0.06)} material={arch.timberDark} />
      <mesh position={[-0.65, 1.08, 1.54]} geometry={arch.box(0.94, 1.84, 0.08)} material={doorMat} />
      <mesh position={[0.9, 1.65, 1.52]} geometry={arch.box(0.95, 0.55, 0.08)} material={louverMat} />
      <mesh position={[1.86, 1.3, 0.4]} geometry={arch.box(0.18, 0.65, 0.45)} material={boxMat} />
    </group>
  );
});

const BridgesideHut = memo(function BridgesideHut({
  s,
  concreteTex,
  concreteNormal,
  slateTex,
  stoneMap,
  stoneNormal,
  arch,
}: {
  s: StructurePlacement;
  concreteTex: THREE.CanvasTexture;
  concreteNormal: THREE.DataTexture;
  slateTex: THREE.CanvasTexture;
  stoneMap: THREE.CanvasTexture;
  stoneNormal: THREE.DataTexture;
  arch: ArchMaterials;
}) {
  const plinthMat = arch.stdMat('bhut-plinth', {
    map: stoneMap,
    normalMap: stoneNormal,
    normalScale: new THREE.Vector2(0.5, 0.5),
    color: '#8c857d',
    roughness: 0.94,
  });
  const wallMat = arch.stdMat(`bhut-wall:${s.colorHex}`, {
    map: concreteTex,
    normalMap: concreteNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
    color: s.colorHex,
    roughness: 0.86,
  });
  const gableMat = arch.stdMat(`bhut-gab:${s.colorHex}`, { color: s.colorHex, roughness: 0.86 });
  const roofMat = arch.stdMat(`bhut-roof:${s.accentHex}`, { map: slateTex, color: s.accentHex, roughness: 0.8 });
  const gaugeMat = arch.stdMat('bhut-gauge', { color: '#f8fafc', roughness: 0.6 });
  const gaugeMarkMat = arch.stdMat('bhut-gmark', { color: '#dc2626', roughness: 0.55 });

  const roofSheetsGeo = getGableRoofSheetsGeo(arch, 3.9, 2.05, 2.05, 0.36, 0.36, 2.86, 0.85, 2.86, -0.85, 0.12);
  const roofTrimGeo = getGableRoofTrimGeo(arch, 3.9, 2.05, 2.05, 0.36, 0.36, 2.86, 0.85, 2.86, -0.85, 3.24, 0);

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh position={[0, -0.34, 0]} geometry={arch.box(4.3, 1.12, 3.9)} material={plinthMat} receiveShadow />
      <mesh position={[0, 1.34, 0]} geometry={arch.box(3.3, 2.38, 2.9)} material={wallMat} castShadow receiveShadow />
      <mesh
        position={[0, 2.52, 0]}
        rotation={[0, Math.PI * 0.5, 0]}
        scale={[2.88, 0.62, 3.28]}
        geometry={arch.gableGeo}
        material={gableMat}
        castShadow
      />
      <WindowUnit pos={[0, 1.56, 1.47]} w={1.45} h={0.95} arch={arch} />
      <DoorUnit pos={[1.67, 1.15, 0]} rotY={Math.PI * 0.5} w={0.9} h={1.88} arch={arch} />

      <mesh geometry={roofSheetsGeo} material={roofMat} castShadow />
      <mesh geometry={roofTrimGeo} material={arch.timberDark} />

      <mesh position={[-1.95, 1.15, 1.45]} geometry={arch.box(0.16, 2.2, 0.16)} material={gaugeMat} castShadow />
      <mesh position={[-1.95, 1.75, 1.54]} geometry={arch.box(0.18, 0.45, 0.04)} material={gaugeMarkMat} />
    </group>
  );
});

const WaterTower = memo(function WaterTower({
  s,
  arch,
}: {
  s: StructurePlacement;
  arch: ArchMaterials;
}) {
  const padMat = arch.stdMat('wt-pad', { color: '#78716c', roughness: 0.94 });
  const legMat = arch.stdMat('wt-leg', { color: '#cbd5e1', roughness: 0.86 });
  const braceMat = arch.stdMat('wt-brace', { color: '#94a3b8', roughness: 0.85 });
  const tankMat = arch.stdMat(`wt-tank:${s.colorHex}`, { color: s.colorHex, roughness: 0.78 });
  const bandMat = arch.stdMat(`wt-band:${s.accentHex}`, { color: s.accentHex, roughness: 0.62 });
  const pipeMat = arch.stdMat('wt-pipe', { color: '#334155', metalness: 0.45, roughness: 0.55 });

  const xBraceGeo = getCrossBraceBayGeo(arch, 2.7, 2.25);

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh position={[0, -0.28, 0]} geometry={arch.box(4.5, 0.92, 4.5)} material={padMat} receiveShadow />
      {[
        [-1.35, -1.35],
        [1.35, -1.35],
        [-1.35, 1.35],
        [1.35, 1.35],
      ].map(([lx, lz], i) => (
        <mesh
          key={`wtl-${i}`}
          position={[lx, 3.1, lz]}
          geometry={arch.cyl(0.19, 0.24, 6.2, 8)}
          material={legMat}
          castShadow
          receiveShadow
        />
      ))}
      {[2.4, 4.8].map((by, idx) => (
        <mesh key={`wtb-${idx}`} position={[0, by, 0]} geometry={arch.box(2.95, 0.22, 2.95)} material={braceMat} castShadow />
      ))}
      {/* Diagonal Structural Cross Bracing */}
      <mesh position={[0, 1.25, 1.35]} geometry={xBraceGeo} material={braceMat} />
      <mesh position={[0, 3.6, 1.35]} geometry={xBraceGeo} material={braceMat} />
      <mesh position={[0, 6.22, 0]} geometry={arch.cyl(2.25, 2.15, 0.28, 16)} material={braceMat} castShadow receiveShadow />
      <mesh position={[0, 7.65, 0]} geometry={arch.cyl(1.95, 1.95, 2.6, 18)} material={tankMat} castShadow receiveShadow />
      <mesh position={[0, 7.65, 0]} geometry={arch.cyl(1.98, 1.98, 0.48, 18)} material={bandMat} />
      <mesh position={[0, 9.28, 0]} geometry={arch.cone(2.1, 0.72, 18)} material={bandMat} castShadow />
      <mesh position={[0, 3.1, 0]} geometry={arch.cyl(0.14, 0.14, 6.2, 8)} material={pipeMat} castShadow />
    </group>
  );
});

const RestStop = memo(function RestStop({
  s,
  slateTex,
  restStopBanner,
  arch,
}: {
  s: StructurePlacement;
  slateTex: THREE.CanvasTexture;
  restStopBanner: THREE.CanvasTexture;
  arch: ArchMaterials;
}) {
  const padMat = arch.stdMat('rst-pad', { color: '#78716c', roughness: 0.94 });
  const topMat = arch.stdMat('rst-top', { color: '#9e9589', roughness: 0.92 });
  const postMat = arch.stdMat('rst-post', { color: '#5c3a21', roughness: 0.9 });
  const tblMat = arch.stdMat(`rst-tbl:${s.colorHex}`, { color: s.colorHex, roughness: 0.86 });
  const benchMat = arch.stdMat('rst-bn', { color: '#854d0e', roughness: 0.88 });
  const roofMat = arch.stdMat(`rst-roof:${s.accentHex}`, { map: slateTex, color: s.accentHex, roughness: 0.82 });
  const bannerMat = arch.stdMat('rst-ban', { map: restStopBanner, roughness: 0.45 });

  const roofSheetsGeo = getGableRoofSheetsGeo(arch, 5.4, 2.1, 2.1, 0.3, 0.3, 2.9, 0.92, 2.9, -0.92, 0.1);
  const roofTrimGeo = getGableRoofTrimGeo(arch, 5.4, 2.1, 2.1, 0.3, 0.3, 2.9, 0.92, 2.9, -0.92, 3.24, 0);

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh position={[0, -0.22, 0]} geometry={arch.box(6.2, 0.68, 4.6)} material={padMat} receiveShadow />
      <mesh position={[0, 0.15, 0]} geometry={arch.box(5.9, 0.14, 4.3)} material={topMat} receiveShadow />
      {[
        [-2.2, -1.3],
        [2.2, -1.3],
        [-2.2, 1.3],
        [2.2, 1.3],
      ].map(([px, pz], i) => (
        <group key={`rsp-${i}`} position={[px, 0, pz]}>
          <mesh position={[0, 0.28, 0]} geometry={arch.box(0.32, 0.24, 0.32)} material={padMat} />
          <mesh position={[0, 1.45, 0]} geometry={arch.cyl(0.11, 0.13, 2.65, 8)} material={postMat} castShadow />
        </group>
      ))}
      <mesh position={[0, 0.84, 0]} geometry={arch.box(2.3, 0.1, 0.92)} material={tblMat} />
      {[-0.75, 0.75].map((lx, i) => (
        <mesh key={`rstl-${i}`} position={[lx, 0.5, 0]} geometry={arch.box(0.12, 0.62, 1.85)} material={postMat} />
      ))}
      {[-0.86, 0.86].map((bz, i) => (
        <mesh key={`rsb-${i}`} position={[0, 0.52, bz]} geometry={arch.box(2.2, 0.1, 0.36)} material={benchMat} />
      ))}
      <mesh geometry={roofSheetsGeo} material={roofMat} castShadow />
      <mesh geometry={roofTrimGeo} material={arch.timberDark} />
      <mesh position={[0, 2.38, 1.42]} geometry={arch.box(3.8, 0.52, 0.08)} material={bannerMat} />
    </group>
  );
});

const InfoBoard = memo(function InfoBoard({
  s,
  slateTex,
  boardTex,
  boardIdx,
  arch,
}: {
  s: StructurePlacement;
  slateTex: THREE.CanvasTexture;
  boardTex: THREE.CanvasTexture;
  boardIdx: number;
  arch: ArchMaterials;
}) {
  const padMat = arch.stdMat('ib-pad', { color: '#64605a', roughness: 0.94 });
  const postMat = arch.stdMat(`ib-post:${s.colorHex}`, { color: s.colorHex, roughness: 0.88 });
  const frameMat = arch.stdMat('ib-frame', { color: '#3f2818', roughness: 0.86 });
  const boardMat = arch.stdMat(`ib-board:${boardIdx}`, { map: boardTex, roughness: 0.42 });
  const roofMat = arch.stdMat(`ib-roof:${s.accentHex}`, { map: slateTex, color: s.accentHex, roughness: 0.8 });

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh position={[0, -0.18, 0]} geometry={arch.box(2.75, 0.65, 0.9)} material={padMat} receiveShadow />
      {[-1.08, 1.08].map((px, i) => (
        <mesh key={`ibp-${i}`} position={[px, 1.25, 0]} geometry={arch.box(0.14, 2.45, 0.14)} material={postMat} castShadow />
      ))}
      <mesh position={[0, 1.56, 0]} geometry={arch.box(2.38, 1.24, 0.14)} material={frameMat} castShadow />
      <mesh position={[0, 1.56, 0.08]} geometry={arch.plane(2.18, 1.08)} material={boardMat} />
      <mesh
        position={[0, 1.56, -0.08]}
        rotation={[0, Math.PI, 0]}
        geometry={arch.plane(2.18, 1.08)}
        material={boardMat}
      />
      <mesh
        position={[0, 2.42, 0.22]}
        rotation={[0.32, 0, 0]}
        geometry={arch.box(2.8, 0.08, 0.52)}
        material={roofMat}
      />
      <mesh
        position={[0, 2.42, -0.22]}
        rotation={[-0.32, 0, 0]}
        geometry={arch.box(2.8, 0.08, 0.52)}
        material={roofMat}
      />
    </group>
  );
});

interface IndianStructuresProps {
  telemetryRef?: React.MutableRefObject<VehicleTelemetry | null>;
  isMobile?: boolean;
}

interface StructureBucket {
  key: string;
  gx: number;
  gz: number;
  items: { s: StructurePlacement; idx: number }[];
}

export default function IndianStructures({
  telemetryRef,
  isMobile = false,
}: IndianStructuresProps) {
  const { gl } = useThree();
  const sectorSize = isMobile ? 480 : 800;
  const worldProps = useMemo(() => getWorldPropsData(), []);
  const [activeSector, setActiveSector] = useState<[number, number]>(() => [
    Math.floor(-2.6 / sectorSize),
    0,
  ]);
  const activeSectorRef = useRef<[number, number]>(activeSector);

  const sectorBuckets = useMemo(() => {
    const map = new Map<string, StructureBucket>();
    worldProps.structures.forEach((s, idx) => {
      const gx = Math.floor(s.position[0] / sectorSize);
      const gz = Math.floor(s.position[2] / sectorSize);
      const key = `${gx},${gz}`;
      let bucket = map.get(key);
      if (!bucket) {
        bucket = { key, gx, gz, items: [] };
        map.set(key, bucket);
      }
      bucket.items.push({ s, idx });
    });
    return Array.from(map.values());
  }, [worldProps, sectorSize]);

  const visibleSectorBuckets = useMemo(
    () =>
      sectorBuckets.filter(
        (b) => Math.abs(b.gx - activeSector[0]) <= 1 && Math.abs(b.gz - activeSector[1]) <= 1,
      ),
    [sectorBuckets, activeSector],
  );

  useFrame(() => {
    const pos = telemetryRef?.current?.position;
    if (!pos) return;
    const px = Math.floor(pos[0] / sectorSize);
    const pz = Math.floor(pos[2] / sectorSize);
    const prev = activeSectorRef.current;
    if (prev[0] === px && prev[1] === pz) return;

    activeSectorRef.current = [px, pz];
    setActiveSector([px, pz]);
  });

  const textures = useMemo(() => {
    const maxAniso = Math.min(isMobile ? 4 : 8, gl.capabilities.getMaxAnisotropy());
    const roofTex = createCorrugatedRoofTexture(maxAniso);
    const facadeTex = createBuildingFacadeTexture(maxAniso);
    const ikraTex = createIkraWallTexture(maxAniso);
    const awningTex = createAwningStripeTexture(maxAniso);
    const concreteHandle = acquireConcreteTexture(maxAniso);
    const concreteNormalHandle = acquireConcreteNormalTexture(maxAniso);
    const concreteTex = concreteHandle.texture;
    const concreteNormal = concreteNormalHandle.texture;
    const tollBanner = createBannerTexture(
      'FASTag TOLL PLAZA · NH-37',
      'KEEP LEFT  ·  ALL LANES OPEN',
      '#1e3a8a',
      '#ffffff',
      '#facc15',
    );
    const pumpBanner = createBannerTexture(
      'BHARAT FUEL STATION',
      'PETROL  ·  DIESEL  ·  AIR  ·  24 HRS',
      '#0f172a',
      '#ffffff',
      '#f97316',
    );
    const dhabaBanner = createBannerTexture(
      'ASSAM HIGHWAY DHABA',
      'FRESH CHAI  ·  THALI  ·  PARKING',
      '#7c2d12',
      '#fef3c7',
      '#f59e0b',
    );
    const teaFactoryBanner = createBannerTexture(
      'UPPER ASSAM TEA FACTORY · EST. 1954',
      'ORTHODOX & CTC LEAF PROCESSING UNIT',
      '#14532d',
      '#fef9c3',
      '#eab308',
    );
    const teaGateBanner = createBannerTexture(
      'UPPER ASSAM TEA ESTATE',
      'WELCOME TO JORHAT HERITAGE GARDENS',
      '#14532d',
      '#fef9c3',
      '#facc15',
    );
    const teaSign = createBannerTexture(
      'ASSAM CHAI & SNACKS',
      'FRESH MILK TEA · SAMOSA · BISCUITS',
      '#92400e',
      '#fef3c7',
      '#facc15',
    );
    const kiranaSign = createBannerTexture(
      'SHARMA KIRANA STORE',
      'GENERAL PROVISIONS · COLD DRINKS',
      '#1e40af',
      '#ffffff',
      '#f97316',
    );
    const fruitSign = createBannerTexture(
      'FRESH ASSAM FRUITS',
      'BANANA · PINEAPPLE · TENDER COCONUT',
      '#14532d',
      '#fef9c3',
      '#eab308',
    );
    const shopSigns = [
      createBannerTexture('JANATA MEDICALS', 'PHARMACY · 24X7 CARE', '#065f46', '#ffffff', '#fde047'),
      createBannerTexture('BRAHMAPUTRA TRADERS', 'HARDWARE · PAINTS · CEMENT', '#7f1d1d', '#ffffff', '#f59e0b'),
      createBannerTexture('JORHAT SWEETS & BAKERY', 'PITHA · JALEBI · CHAI', '#9a3412', '#fef3c7', '#facc15'),
      createBannerTexture('NORTH-EAST ELECTRONICS', 'MOBILE · RECHARGE · SERVICE', '#1e3a8a', '#ffffff', '#38bdf8'),
      createBannerTexture('ASSAM SILK EMPORIUM', 'MUGA · PAT · ERANDI WEAVES', '#7f1d1d', '#fef2f2', '#facc15'),
      createBannerTexture('KAZIRANGA BOOK HOUSE', 'STATIONERY · BOOKS · PRINTS', '#1e40af', '#ffffff', '#93c5fd'),
      createBannerTexture('BHARAT TYRE & MOTORS', 'WHEEL ALIGNMENT · SPARES', '#0f172a', '#ffffff', '#f97316'),
      createBannerTexture('SHIVAM TEXTILES', 'SAREES · KURTAS · HANDLOOM', '#064e3b', '#fef3c7', '#facc15'),
    ];
    const billboards = [
      createBannerTexture(
        'ASSAM GOLD TEA',
        'PURE UPPER ASSAM LEAF · SINCE 1968',
        '#14532d',
        '#fef9c3',
        '#eab308',
      ),
      createBannerTexture(
        'KAZIRANGA ECO RESORT',
        'HERITAGE COTTAGES · 18 KM AHEAD',
        '#1e293b',
        '#f8fafc',
        '#10b981',
      ),
      createBannerTexture(
        'DRIVE SAFE ON NH-37',
        'OBEY SPEED LIMITS · KEEP LEFT LANE',
        '#1e40af',
        '#ffffff',
        '#facc15',
      ),
      createBannerTexture(
        'JORHAT BAZAAR & HANDLOOM',
        'MUGA SILK · BAMBOO CRAFT · TOWN CENTER',
        '#7f1d1d',
        '#fef2f2',
        '#f59e0b',
      ),
    ];

    const woodTex = createWoodPlankTexture(maxAniso);
    const slateTex = createSlateRoofTexture(maxAniso);
    const brickPlasterTex = createBrickPlasterTexture(maxAniso);
    const stoneMasonry = acquireStoneMasonryTexture(maxAniso);
    const hallBanners = [
      createBannerTexture(
        'GRAM PANCHAYAT BHAWAN',
        'VILLAGE COUNCIL  ·  PUBLIC HALL',
        '#1e3a5f',
        '#ffffff',
        '#facc15',
      ),
      createBannerTexture(
        'UPPER ASSAM PRIMARY SCHOOL',
        'GOVT. L.P. SCHOOL  ·  EST. 1978',
        '#14532d',
        '#fef9c3',
        '#f59e0b',
      ),
    ];
    const restStopBanner = createBannerTexture(
      'ROADSIDE REST & TEA STOP',
      'SHADED SEATING  ·  WATER STAND',
      '#273526',
      '#fef3c7',
      '#eab308',
    );
    const infoBoards = [0, 1, 2, 3, 4].map((v) => createInfoBoardTexture(v));
    const busRouteBoard = createBusRouteBoardTexture(maxAniso);
    const busStopTotem = createBannerTexture(
      'BUS STOP',
      'ASTC · ASSAM STATE TRANSPORT',
      '#1d4ed8',
      '#ffffff',
      '#facc15',
    );
    const matPool = new Map<string, THREE.Material>();
    const geoPoolMap = new Map<string, THREE.BufferGeometry>();

    const pool = (key: string, factory: () => THREE.Material) => {
      let m = matPool.get(key);
      if (!m) {
        m = factory();
        matPool.set(key, m);
      }
      return m;
    };
    const geoPool = (key: string, factory: () => THREE.BufferGeometry) => {
      let g = geoPoolMap.get(key);
      if (!g) {
        g = factory();
        geoPoolMap.set(key, g);
      }
      return g;
    };

    const arch: ArchMaterials = {
      gableGeo: createGablePrismGeo(),
      timberDark: new THREE.MeshStandardMaterial({ color: '#4a2e1a', roughness: 0.88 }),
      timberMid: new THREE.MeshStandardMaterial({ color: '#6b4423', roughness: 0.85 }),
      windowGlass: new THREE.MeshStandardMaterial({
        color: '#162436',
        roughness: 0.22,
        metalness: 0.32,
      }),
      windowWarm: new THREE.MeshStandardMaterial({
        color: '#292524',
        emissive: '#f59e0b',
        emissiveIntensity: 0.34,
        roughness: 0.32,
      }),
      brassHandle: new THREE.MeshStandardMaterial({ color: '#d97706', metalness: 0.75, roughness: 0.3 }),
      lanternGlow: new THREE.MeshStandardMaterial({
        color: '#fef3c7',
        emissive: '#f59e0b',
        emissiveIntensity: 1.4,
      }),
      groundShadow65: new THREE.MeshBasicMaterial({ color: '#1a1512', transparent: true, opacity: 0.65 }),
      groundShadow70: new THREE.MeshBasicMaterial({ color: '#1a1512', transparent: true, opacity: 0.7 }),
      groundShadow75: new THREE.MeshBasicMaterial({ color: '#1a1512', transparent: true, opacity: 0.75 }),
      stoneSill: new THREE.MeshStandardMaterial({ color: '#a8a29e', roughness: 0.9 }),
      shutterGreen: new THREE.MeshStandardMaterial({ color: '#1e5638', roughness: 0.82 }),
      shutterBlue: new THREE.MeshStandardMaterial({ color: '#274c77', roughness: 0.82 }),
      shutterTeak: new THREE.MeshStandardMaterial({ color: '#784421', roughness: 0.8 }),
      shutterMaroon: new THREE.MeshStandardMaterial({ color: '#7f1d1d', roughness: 0.82 }),
      railingSteel: new THREE.MeshStandardMaterial({
        color: '#374151',
        roughness: 0.45,
        metalness: 0.6,
      }),
      roofFascia: new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.65, metalness: 0.2 }),
      concreteTrim: new THREE.MeshStandardMaterial({ color: '#b8b2a8', roughness: 0.88 }),
      terracotta: new THREE.MeshStandardMaterial({ color: '#9a3412', roughness: 0.84 }),
      pool,
      stdMat: (key, params) =>
        pool(key, () => new THREE.MeshStandardMaterial(params)) as THREE.MeshStandardMaterial,
      geoPool,
      box: (w, h, d) =>
        geoPool(`b:${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)}`, () => new THREE.BoxGeometry(w, h, d)),
      cyl: (rt, rb, h, seg = 8) =>
        geoPool(
          `c:${rt.toFixed(3)},${rb.toFixed(3)},${h.toFixed(3)},${seg}`,
          () => new THREE.CylinderGeometry(rt, rb, h, seg),
        ),
      cone: (r, h, seg = 8) =>
        geoPool(`cn:${r.toFixed(3)},${h.toFixed(3)},${seg}`, () => new THREE.ConeGeometry(r, h, seg)),
      sphere: (r, ws = 8, hs = 8) =>
        geoPool(`sp:${r.toFixed(3)},${ws},${hs}`, () => new THREE.SphereGeometry(r, ws, hs)),
      plane: (w, h) => geoPool(`pl:${w.toFixed(3)},${h.toFixed(3)}`, () => new THREE.PlaneGeometry(w, h)),
      dodeca: (r) => geoPool(`dd:${r.toFixed(3)}`, () => new THREE.DodecahedronGeometry(r, 0)),
      torus: (r, tube, rs = 8, ts = 16) =>
        geoPool(`tr:${r.toFixed(3)},${tube.toFixed(3)},${rs},${ts}`, () => new THREE.TorusGeometry(r, tube, rs, ts)),
    };

    return {
      roofTex,
      facadeTex,
      ikraTex,
      awningTex,
      concreteTex,
      concreteNormal,
      concreteHandle,
      concreteNormalHandle,
      woodTex,
      slateTex,
      brickPlasterTex,
      stoneMap: stoneMasonry.map,
      stoneNormal: stoneMasonry.normalMap,
      stoneMasonryHandle: stoneMasonry,
      tollBanner,
      pumpBanner,
      dhabaBanner,
      teaFactoryBanner,
      teaGateBanner,
      teaSign,
      kiranaSign,
      fruitSign,
      shopSigns,
      billboards,
      hallBanners,
      restStopBanner,
      infoBoards,
      busRouteBoard,
      busStopTotem,
      arch,
      matPool,
      geoPoolMap,
    };
  }, [gl, isMobile]);

  useEffect(() => {
    return () => {
      textures.roofTex.dispose();
      textures.facadeTex.dispose();
      textures.ikraTex.dispose();
      textures.awningTex.dispose();
      textures.concreteHandle.release();
      textures.concreteNormalHandle.release();
      textures.woodTex.dispose();
      textures.slateTex.dispose();
      textures.brickPlasterTex.dispose();
      textures.stoneMasonryHandle.release();
      textures.tollBanner.dispose();
      textures.pumpBanner.dispose();
      textures.dhabaBanner.dispose();
      textures.teaFactoryBanner.dispose();
      textures.teaGateBanner.dispose();
      textures.teaSign.dispose();
      textures.kiranaSign.dispose();
      textures.fruitSign.dispose();
      textures.shopSigns.forEach((s) => s.dispose());
      textures.billboards.forEach((b) => b.dispose());
      textures.hallBanners.forEach((h) => h.dispose());
      textures.restStopBanner.dispose();
      textures.infoBoards.forEach((b) => b.dispose());
      textures.busRouteBoard.dispose();
      textures.busStopTotem.dispose();
      textures.arch.gableGeo.dispose();
      textures.arch.timberDark.dispose();
      textures.arch.timberMid.dispose();
      textures.arch.windowGlass.dispose();
      textures.arch.windowWarm.dispose();
      textures.arch.brassHandle.dispose();
      textures.arch.lanternGlow.dispose();
      textures.arch.groundShadow65.dispose();
      textures.arch.groundShadow70.dispose();
      textures.arch.groundShadow75.dispose();
      textures.arch.stoneSill.dispose();
      textures.arch.shutterGreen.dispose();
      textures.arch.shutterBlue.dispose();
      textures.arch.shutterTeak.dispose();
      textures.arch.shutterMaroon.dispose();
      textures.arch.railingSteel.dispose();
      textures.arch.roofFascia.dispose();
      textures.arch.concreteTrim.dispose();
      textures.arch.terracotta.dispose();
      textures.matPool.forEach((m) => m.dispose());
      textures.matPool.clear();
      textures.geoPoolMap.forEach((g) => g.dispose());
      textures.geoPoolMap.clear();
    };
  }, [textures]);

  const { tollPlaza, petrolPump, highwayDhaba } = worldProps;
  const { arch } = textures;

  const tollIslandMat = arch.stdMat('hero:toll-island', {
    map: textures.concreteTex,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    color: '#adb5bd',
    roughness: 0.85,
  });
  const tollBoothMat = arch.stdMat('hero:toll-booth', { color: '#f8fafc', roughness: 0.55 });
  const tollGlassMat = arch.stdMat('hero:toll-glass', { color: '#0f172a', roughness: 0.18, metalness: 0.5 });
  const tollColMat = arch.stdMat('hero:toll-col', { color: '#1e3a8a', roughness: 0.45, metalness: 0.4 });
  const tollArmMat = arch.stdMat('hero:toll-arm', { color: '#facc15', roughness: 0.5 });
  const tollCanopyMat = arch.stdMat('hero:toll-canopy', { color: '#1e3a8a', roughness: 0.42, metalness: 0.3 });
  const tollBannerMat = arch.stdMat('hero:toll-banner', { map: textures.tollBanner, roughness: 0.35 });

  const pumpPadMat = arch.stdMat('hero:pump-pad', { color: '#64748b', roughness: 0.88 });
  const pumpColMat = arch.stdMat('hero:pump-col', { color: '#e2e8f0', roughness: 0.4, metalness: 0.35 });
  const pumpIslandMat = arch.stdMat('hero:pump-isl', { color: '#cbd5e1', roughness: 0.8 });
  const pumpDispenserMat = arch.stdMat('hero:pump-disp', { color: '#ea580c', roughness: 0.42 });
  const pumpCanopyMat = arch.stdMat('hero:pump-canopy', { color: '#0f172a', roughness: 0.4, metalness: 0.3 });
  const pumpBannerMat = arch.stdMat('hero:pump-banner', { map: textures.pumpBanner, roughness: 0.35 });
  const pumpShopMat = arch.stdMat('hero:pump-shop', { color: '#f1f5f9', roughness: 0.75 });

  const dhabaPadMat = arch.stdMat('hero:dhaba-pad', { color: '#a8a29e', roughness: 0.92 });
  const dhabaPostMat = arch.stdMat('hero:dhaba-post', { color: '#78350f', roughness: 0.88 });
  const dhabaWallMat = arch.stdMat('hero:dhaba-wall', { color: '#fef3c7', roughness: 0.86 });
  const dhabaRoofMat = arch.stdMat('hero:dhaba-roof', {
    map: textures.roofTex,
    color: '#9a3412',
    roughness: 0.55,
    metalness: 0.35,
  });
  const dhabaBannerMat = arch.stdMat('hero:dhaba-banner', { map: textures.dhabaBanner, roughness: 0.4 });
  const dhabaTableMat = arch.stdMat('hero:dhaba-table', { color: '#92400e', roughness: 0.85 });

  return (
    <group>
      {/* 1. NHAI FASTag Toll Plaza */}
      <group position={tollPlaza.position} rotation={[0, tollPlaza.rotationY, 0]}>
        {[-9.6, -4.8, 0, 4.8, 9.6].map((ix, i) => (
          <group key={`toll-island-${i}`} position={[ix, 0, 0]}>
            <mesh
              position={[0, 0.25, 0]}
              geometry={arch.box(1.05, 0.5, 11.5)}
              material={tollIslandMat}
              castShadow
              receiveShadow
            />
            <mesh position={[0, 1.55, 0]} geometry={arch.box(0.92, 2.2, 3.2)} material={tollBoothMat} castShadow />
            <mesh position={[0, 1.85, 0]} geometry={arch.box(0.96, 0.95, 2.2)} material={tollGlassMat} />
            <mesh position={[0, 3.1, 0]} geometry={arch.cyl(0.2, 0.22, 6.2, 8)} material={tollColMat} castShadow />
            {i < 4 && (
              <mesh
                position={[2.35, 1.95, -2.5]}
                rotation={[0, 0, 0.62]}
                geometry={arch.box(3.4, 0.09, 0.09)}
                material={tollArmMat}
              />
            )}
          </group>
        ))}

        <mesh
          position={[0, 6.05, 0]}
          geometry={arch.box(24.4, 0.95, 6.4)}
          material={tollCanopyMat}
          castShadow
          receiveShadow
        />
        <mesh position={[0, 6.05, 3.25]} geometry={arch.plane(18.5, 1.65)} material={tollBannerMat} />
        <mesh
          position={[0, 6.05, -3.25]}
          rotation={[0, Math.PI, 0]}
          geometry={arch.plane(18.5, 1.65)}
          material={tollBannerMat}
        />
      </group>

      {/* 2. Bharat Fuel Petrol Pump */}
      <group position={petrolPump.position} rotation={[0, petrolPump.rotationY, 0]}>
        <mesh position={[0, 0.06, 0]} geometry={arch.box(15.5, 0.12, 13.0)} material={pumpPadMat} receiveShadow />
        {[
          [-5.2, -2.4],
          [5.2, -2.4],
          [-5.2, 2.4],
          [5.2, 2.4],
        ].map(([px, pz], i) => (
          <mesh key={i} position={[px, 2.6, pz]} geometry={arch.box(0.4, 5.2, 0.4)} material={pumpColMat} castShadow />
        ))}
        {[-3.2, 3.2].map((dx, i) => (
          <group key={i} position={[dx, 0.12, 0]}>
            <mesh position={[0, 0.12, 0]} geometry={arch.box(1.4, 0.24, 4.2)} material={pumpIslandMat} receiveShadow />
            {[-1.1, 1.1].map((pz, j) => (
              <mesh
                key={j}
                position={[0, 1.05, pz]}
                geometry={arch.box(0.72, 1.7, 0.55)}
                material={pumpDispenserMat}
                castShadow
              />
            ))}
          </group>
        ))}
        <mesh position={[0, 5.35, 0]} geometry={arch.box(14.2, 0.85, 8.6)} material={pumpCanopyMat} castShadow />
        <mesh position={[0, 5.35, 4.35]} geometry={arch.plane(13.2, 1.1)} material={pumpBannerMat} />
        <mesh position={[0, 1.8, -5.2]} geometry={arch.box(9.4, 3.4, 3.4)} material={pumpShopMat} castShadow receiveShadow />
        <mesh position={[7.4, 3.4, 4.8]} geometry={arch.box(1.35, 6.8, 0.45)} material={pumpDispenserMat} castShadow />
      </group>

      {/* 3. Assam Highway Dhaba */}
      <group position={highwayDhaba.position} rotation={[0, highwayDhaba.rotationY, 0]}>
        <mesh position={[0, 0.12, 0]} geometry={arch.box(13.0, 0.24, 9.0)} material={dhabaPadMat} receiveShadow />
        {[-5.2, -1.8, 1.8, 5.2].map((px, i) => (
          <mesh key={i} position={[px, 1.75, 2.8]} geometry={arch.cyl(0.1, 0.12, 3.3, 7)} material={dhabaPostMat} castShadow />
        ))}
        <mesh position={[0, 1.75, -2.5]} geometry={arch.box(11.2, 3.3, 2.2)} material={dhabaWallMat} castShadow receiveShadow />
        <mesh
          position={[0, 3.65, 0.2]}
          rotation={[0.14, 0, 0]}
          geometry={arch.box(12.8, 0.12, 8.2)}
          material={dhabaRoofMat}
          castShadow
        />
        <mesh position={[0, 3.25, 4.15]} geometry={arch.plane(10.5, 1.25)} material={dhabaBannerMat} />
        {[-3.2, 0, 3.2].map((tx, i) => (
          <mesh key={i} position={[tx, 0.58, 1.2]} geometry={arch.box(1.9, 0.55, 1.2)} material={dhabaTableMat} />
        ))}
      </group>

      {/* 4. Sector-Windowed Roadside Villages, Tea Estate Structures, Shops, Town Buildings, Temples, Bus Stops & Hoardings */}
      {visibleSectorBuckets.map((bucket) => (
        <group key={`sector-${bucket.key}`}>
          {bucket.items.map(({ s, idx }) => {
            if (s.kind === 'assam-house') {
              return (
                <AssamHouse
                  key={`str-${idx}`}
                  s={s}
                  roofTex={textures.roofTex}
                  ikraTex={textures.ikraTex}
                  concreteTex={textures.concreteTex}
                  concreteNormal={textures.concreteNormal}
                  arch={arch}
                />
              );
            }
            if (s.kind === 'tea-factory') {
              return (
                <TeaFactory
                  key={`str-${idx}`}
                  s={s}
                  roofTex={textures.roofTex}
                  ikraTex={textures.ikraTex}
                  concreteTex={textures.concreteTex}
                  concreteNormal={textures.concreteNormal}
                  factoryBanner={textures.teaFactoryBanner}
                  arch={arch}
                />
              );
            }
            if (s.kind === 'tea-bungalow') {
              return (
                <TeaBungalow
                  key={`str-${idx}`}
                  s={s}
                  roofTex={textures.roofTex}
                  ikraTex={textures.ikraTex}
                  concreteTex={textures.concreteTex}
                  concreteNormal={textures.concreteNormal}
                  arch={arch}
                />
              );
            }
            if (s.kind === 'bhoral') {
              return <BhoralGranary key={`str-${idx}`} s={s} arch={arch} />;
            }
            if (s.kind === 'tea-gate') {
              return <TeaEstateGate key={`str-${idx}`} s={s} gateBanner={textures.teaGateBanner} arch={arch} />;
            }
            if (
              s.kind === 'tea-stall' ||
              s.kind === 'fruit-vendor' ||
              s.kind === 'kirana-shop' ||
              s.kind === 'market-stall'
            ) {
              const signMap =
                s.kind === 'tea-stall'
                  ? textures.teaSign
                  : s.kind === 'kirana-shop'
                    ? textures.kiranaSign
                    : textures.fruitSign;
              return (
                <RoadsideStall
                  key={`str-${idx}`}
                  s={s}
                  roofTex={textures.roofTex}
                  awningTex={textures.awningTex}
                  signMap={signMap}
                  arch={arch}
                />
              );
            }
            if (s.kind === 'town-building') {
              const signIdx = idx % textures.shopSigns.length;
              return (
                <TownBuilding
                  key={`str-${idx}`}
                  s={s}
                  facadeTex={textures.facadeTex}
                  awningTex={textures.awningTex}
                  shopBanner={textures.shopSigns[signIdx]}
                  signIdx={signIdx}
                  arch={arch}
                />
              );
            }
            if (s.kind === 'temple') {
              return <SmallTemple key={`str-${idx}`} s={s} arch={arch} />;
            }
            if (s.kind === 'monastery') {
              return (
                <HimalayanMonastery
                  key={`str-${idx}`}
                  s={s}
                  concreteTex={textures.concreteTex}
                  concreteNormal={textures.concreteNormal}
                  arch={arch}
                />
              );
            }
            if (s.kind === 'chorten') {
              return <BuddhistChorten key={`str-${idx}`} s={s} arch={arch} />;
            }
            if (s.kind === 'prayer-wheel-shrine') {
              return <PrayerWheelShrine key={`str-${idx}`} s={s} arch={arch} />;
            }
            if (s.kind === 'himalayan-house') {
              return (
                <HimalayanHouse
                  key={`str-${idx}`}
                  s={s}
                  roofTex={textures.roofTex}
                  concreteTex={textures.concreteTex}
                  concreteNormal={textures.concreteNormal}
                  arch={arch}
                />
              );
            }
            if (s.kind === 'bus-stop') {
              return (
                <BusStopShelter
                  key={`str-${idx}`}
                  s={s}
                  roofTex={textures.roofTex}
                  woodTex={textures.woodTex}
                  concreteTex={textures.concreteTex}
                  concreteNormal={textures.concreteNormal}
                  stoneMap={textures.stoneMap}
                  stoneNormal={textures.stoneNormal}
                  busRouteBoard={textures.busRouteBoard}
                  busStopTotem={textures.busStopTotem}
                  arch={arch}
                />
              );
            }
            if (s.kind === 'viewpoint') {
              return <MountainViewpoint key={`str-${idx}`} s={s} arch={arch} />;
            }
            if (s.kind === 'mountain-cabin') {
              return (
                <MountainCabin
                  key={`str-${idx}`}
                  s={s}
                  woodTex={textures.woodTex}
                  slateTex={textures.slateTex}
                  stoneMap={textures.stoneMap}
                  stoneNormal={textures.stoneNormal}
                  arch={arch}
                />
              );
            }
            if (s.kind === 'modern-rural-house') {
              return (
                <ModernRuralHouse
                  key={`str-${idx}`}
                  s={s}
                  brickPlasterTex={textures.brickPlasterTex}
                  concreteTex={textures.concreteTex}
                  concreteNormal={textures.concreteNormal}
                  arch={arch}
                />
              );
            }
            if (s.kind === 'village-hall') {
              return (
                <VillageHall
                  key={`str-${idx}`}
                  s={s}
                  brickPlasterTex={textures.brickPlasterTex}
                  roofTex={textures.roofTex}
                  stoneMap={textures.stoneMap}
                  stoneNormal={textures.stoneNormal}
                  hallBanner={textures.hallBanners[s.variant % textures.hallBanners.length]}
                  arch={arch}
                />
              );
            }
            if (s.kind === 'utility-shed') {
              return (
                <UtilityShed
                  key={`str-${idx}`}
                  s={s}
                  brickPlasterTex={textures.brickPlasterTex}
                  woodTex={textures.woodTex}
                  roofTex={textures.roofTex}
                  arch={arch}
                />
              );
            }
            if (s.kind === 'bridgeside-hut') {
              return (
                <BridgesideHut
                  key={`str-${idx}`}
                  s={s}
                  concreteTex={textures.concreteTex}
                  concreteNormal={textures.concreteNormal}
                  slateTex={textures.slateTex}
                  stoneMap={textures.stoneMap}
                  stoneNormal={textures.stoneNormal}
                  arch={arch}
                />
              );
            }
            if (s.kind === 'water-tower') {
              return <WaterTower key={`str-${idx}`} s={s} arch={arch} />;
            }
            if (s.kind === 'rest-stop') {
              return (
                <RestStop
                  key={`str-${idx}`}
                  s={s}
                  slateTex={textures.slateTex}
                  restStopBanner={textures.restStopBanner}
                  arch={arch}
                />
              );
            }
            if (s.kind === 'info-board') {
              const boardIdx = s.variant % textures.infoBoards.length;
              return (
                <InfoBoard
                  key={`str-${idx}`}
                  s={s}
                  slateTex={textures.slateTex}
                  boardTex={textures.infoBoards[boardIdx]}
                  boardIdx={boardIdx}
                  arch={arch}
                />
              );
            }
            if (s.kind === 'billboard') {
              const bbIdx = s.variant % textures.billboards.length;
              const banner = textures.billboards[bbIdx];
              const bbPoleMat = arch.stdMat('bb-pole', { color: '#475569', metalness: 0.7, roughness: 0.4 });
              const bbFrameMat = arch.stdMat('bb-frame', { color: '#1e293b', roughness: 0.6 });
              const bbFaceMat = arch.stdMat(`bb-face:${bbIdx}`, { map: banner, roughness: 0.35 });
              return (
                <group key={`str-${idx}`} position={s.position} rotation={[0, s.rotationY, 0]}>
                  {[-2.4, 2.4].map((px, i) => (
                    <mesh
                      key={i}
                      position={[px, 2.8, 0]}
                      geometry={arch.cyl(0.14, 0.16, 5.6, 8)}
                      material={bbPoleMat}
                      castShadow
                    />
                  ))}
                  <mesh position={[0, 4.7, 0.1]} geometry={arch.box(7.4, 2.4, 0.18)} material={bbFrameMat} castShadow />
                  <mesh position={[0, 4.7, 0.21]} geometry={arch.plane(7.1, 2.15)} material={bbFaceMat} />
                </group>
              );
            }
            return null;
          })}
        </group>
      ))}
    </group>
  );
}
