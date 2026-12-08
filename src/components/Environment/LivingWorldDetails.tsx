'use client';

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useFrame } from '@react-three/fiber';
import {
  acquireConcreteNormalTexture,
  acquireConcreteTexture,
  acquireStoneMasonryTexture,
  createFenceWoodTexture,
} from '@/src/systems/proceduralTextures';
import type { GraphicsQuality, VehicleTelemetry } from '@/src/types/game';
import {
  getWorldPropsData,
  type ParkedVehiclePlacement,
  type RiverBoatPlacement,
  type RoadsidePropPlacement,
  type WildlifePlacement,
} from '@/src/world/worldData';

import {
  acquireSharedVehicleResources,
  DetailedVehicleMesh,
} from './vehicleModels';

interface LivingWorldDetailsProps {
  telemetryRef: React.MutableRefObject<VehicleTelemetry | null>;
  graphicsQuality?: GraphicsQuality;
  isMobile?: boolean;
}

interface BirdUnit {
  flockIdx: number;
  localOffset: [number, number, number];
  scale: number;
  phase: number;
}

function buildSkyBirdGeometry(): THREE.BufferGeometry {
  // Streamlined gull/kite silhouette in local space: nose along +Z, wingspan along ±X
  const positions = new Float32Array([
    // Left inner wing
    0.0, 0.0, 0.22,
    -0.42, 0.08, 0.02,
    0.0, 0.0, -0.24,
    // Left outer wing tip
    -0.42, 0.08, 0.02,
    -0.86, 0.02, -0.22,
    0.0, 0.0, -0.24,
    // Right inner wing
    0.0, 0.0, 0.22,
    0.0, 0.0, -0.24,
    0.42, 0.08, 0.02,
    // Right outer wing tip
    0.42, 0.08, 0.02,
    0.0, 0.0, -0.24,
    0.86, 0.02, -0.22,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildRiverBoatHullGeometry(): THREE.BufferGeometry {
  // Traditional Assam wooden Nao canoe profile (narrow upturned bow & stern)
  const shape = new THREE.Shape();
  shape.moveTo(-2.65, 0.56);
  shape.quadraticCurveTo(-2.15, 0.08, -1.35, 0.0);
  shape.lineTo(1.35, 0.0);
  shape.quadraticCurveTo(2.15, 0.08, 2.65, 0.56);
  shape.lineTo(2.15, 0.48);
  shape.quadraticCurveTo(1.35, 0.28, 0.0, 0.28);
  shape.quadraticCurveTo(-1.35, 0.28, -2.15, 0.48);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth: 1.08,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.54);
  geo.rotateY(Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

interface PropGeoPool {
  box: (w: number, h: number, d: number) => THREE.BufferGeometry;
  cyl: (rt: number, rb: number, h: number, seg?: number) => THREE.BufferGeometry;
  cone: (r: number, h: number, seg?: number) => THREE.BufferGeometry;
  sphere: (r: number, ws?: number, hs?: number) => THREE.BufferGeometry;
  plane: (w: number, h: number) => THREE.BufferGeometry;
  capsule: (r: number, len: number, capSeg?: number, radSeg?: number) => THREE.BufferGeometry;
}

function mergeLivingParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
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
  if (!merged) return new THREE.BoxGeometry(1, 1, 1);
  merged.computeBoundingSphere();
  return merged;
}

interface PropBatchSlot {
  slot: string;
  geo: THREE.BufferGeometry;
  castShadow: boolean;
  receiveShadow: boolean;
}

const _propTmpEuler = new THREE.Euler();
const _propTmpPos = new THREE.Vector3();
const _propTmpQuat = new THREE.Quaternion();
const _propTmpScale = new THREE.Vector3();
const _propTmpMat = new THREE.Matrix4();

class PropSlotBatcher {
  private buckets = new Map<
    string,
    { slot: string; castShadow: boolean; receiveShadow: boolean; parts: THREE.BufferGeometry[] }
  >();

  add(
    slot: string,
    sourceGeo: THREE.BufferGeometry,
    pos: readonly [number, number, number] = [0, 0, 0],
    rot: readonly [number, number, number] = [0, 0, 0],
    scale: readonly [number, number, number] = [1, 1, 1],
    castShadow = false,
    receiveShadow = false,
  ) {
    const cloned = sourceGeo.clone();
    _propTmpPos.set(pos[0], pos[1], pos[2]);
    _propTmpEuler.set(rot[0], rot[1], rot[2], 'XYZ');
    _propTmpQuat.setFromEuler(_propTmpEuler);
    _propTmpScale.set(scale[0], scale[1], scale[2]);
    _propTmpMat.compose(_propTmpPos, _propTmpQuat, _propTmpScale);
    cloned.applyMatrix4(_propTmpMat);

    const key = `${slot}|${castShadow ? 1 : 0}|${receiveShadow ? 1 : 0}`;
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { slot, castShadow, receiveShadow, parts: [] };
      this.buckets.set(key, bucket);
    }
    bucket.parts.push(cloned);
  }

  build(): PropBatchSlot[] {
    const out: PropBatchSlot[] = [];
    for (const bucket of this.buckets.values()) {
      const geo = bucket.parts.length === 1 ? bucket.parts[0] : mergeLivingParts(bucket.parts);
      if (bucket.parts.length === 1) {
        geo.computeBoundingSphere();
      }
      out.push({
        slot: bucket.slot,
        geo,
        castShadow: bucket.castShadow,
        receiveShadow: bucket.receiveShadow,
      });
    }
    return out;
  }
}

const RiverBoatModel = memo(function RiverBoatModel({
  boat,
  hullGeo,
  canopyGeo,
  woodMat,
  bambooMat,
  ropeMat,
  getStdMat,
  geo,
  castShadow,
  registerBoat,
}: {
  boat: RiverBoatPlacement;
  hullGeo: THREE.BufferGeometry;
  canopyGeo: THREE.BufferGeometry;
  woodMat: THREE.MeshStandardMaterial;
  bambooMat: THREE.MeshStandardMaterial;
  ropeMat: THREE.MeshStandardMaterial;
  getStdMat: (color: string, roughness?: number, metalness?: number) => THREE.MeshStandardMaterial;
  geo: PropGeoPool;
  castShadow: boolean;
  registerBoat: (g: THREE.Group | null) => void;
}) {
  const stakeMat = getStdMat('#785630', 0.92);
  const thwartMat = getStdMat('#7c4a27', 0.88);
  return (
    <group>
      {/* Fixed Bamboo Mooring Stake driven into Shallow Riverbed */}
      <mesh position={boat.stakePos} geometry={geo.cyl(0.055, 0.07, 1.55, 6)} material={stakeMat} />
      <group
        ref={registerBoat}
        position={boat.position}
        rotation={[0, boat.rotationY, 0]}
        scale={boat.scale}
      >
        <mesh geometry={hullGeo} material={woodMat} castShadow={castShadow} receiveShadow />
        {/* Inner Thwart Benches */}
        {[-0.85, 0.85].map((bz, i) => (
          <mesh key={`th-${i}`} position={[0, 0.34, bz]} geometry={geo.box(0.92, 0.06, 0.22)} material={thwartMat} />
        ))}
        {/* Woven Bamboo Chhoi Sun Canopy */}
        {boat.hasCanopy && (
          <mesh
            position={[0, 0.58, 0.15]}
            rotation={[Math.PI * 0.5, 0, 0]}
            geometry={canopyGeo}
            material={bambooMat}
            castShadow={castShadow}
          />
        )}
        {/* Wooden Boatman Oar */}
        <mesh
          position={[0.32, 0.38, -0.2]}
          rotation={[0.06, 0.14, 0]}
          geometry={geo.cyl(0.03, 0.03, 2.35, 6)}
          material={ropeMat}
        />
      </group>
    </group>
  );
});

const BatchedRoadsideProp = memo(function BatchedRoadsideProp({
  p,
  slots,
  mats,
  castShadow,
}: {
  p: RoadsidePropPlacement;
  slots: PropBatchSlot[];
  mats: Record<string, THREE.Material>;
  castShadow: boolean;
}) {
  return (
    <group position={p.position} rotation={[0, p.rotationY, 0]} scale={p.scale}>
      {slots.map((sl, i) => (
        <mesh
          key={i}
          geometry={sl.geo}
          material={mats[sl.slot]}
          castShadow={castShadow && sl.castShadow}
          receiveShadow={sl.receiveShadow}
        />
      ))}
    </group>
  );
});

const RoadsidePropModel = memo(function RoadsidePropModel({
  p,
  getStdMat,
  geo,
  propBatchPool,
  castShadow,
}: {
  p: RoadsidePropPlacement;
  getStdMat: (color: string, roughness?: number, metalness?: number) => THREE.MeshStandardMaterial;
  geo: PropGeoPool;
  propBatchPool: (key: string, builder: (b: PropSlotBatcher) => void) => PropBatchSlot[];
  castShadow: boolean;
}) {
  if (p.kind === 'bamboo-fence') {
    const slots = propBatchPool('prop:bamboo-fence', (b) => {
      for (const px of [-1.5, -0.5, 0.5, 1.5]) {
        b.add('post', geo.cyl(0.045, 0.055, 1.15, 6), [px, 0.52, 0]);
      }
      for (const ry of [0.36, 0.78]) {
        b.add('rail', geo.cyl(0.035, 0.035, 3.25, 6), [0, ry, 0], [0, 0, Math.PI * 0.5]);
      }
    });
    return (
      <BatchedRoadsideProp
        p={p}
        slots={slots}
        mats={{ post: getStdMat('#8c6d3f', 0.9), rail: getStdMat('#a68450', 0.88) }}
        castShadow={castShadow}
      />
    );
  }
  if (p.kind === 'haystack') {
    const slots = propBatchPool('prop:haystack', (b) => {
      b.add('pole', geo.cyl(0.06, 0.07, 2.6, 6), [0, 1.15, 0]);
      b.add('base', geo.cyl(0.92, 1.08, 1.2, 10), [0, 0.65, 0], [0, 0, 0], [1, 1, 1], true, true);
      b.add('top', geo.cone(1.04, 1.05, 10), [0, 1.65, 0], [0, 0, 0], [1, 1, 1], true, false);
    });
    return (
      <BatchedRoadsideProp
        p={p}
        slots={slots}
        mats={{
          pole: getStdMat('#6b4423', 0.92),
          base: getStdMat('#b59449', 0.95),
          top: getStdMat('#c4a254', 0.95),
        }}
        castShadow={castShadow}
      />
    );
  }
  if (p.kind === 'wood-stack') {
    const slots = propBatchPool('prop:wood-stack', (b) => {
      const coords = [
        [-0.28, 0.14],
        [0, 0.14],
        [0.28, 0.14],
        [-0.14, 0.36],
        [0.14, 0.36],
        [0, 0.58],
      ] as const;
      coords.forEach(([lx, ly], i) => {
        b.add(i % 2 === 0 ? 'logA' : 'logB', geo.cyl(0.11, 0.12, 1.35, 7), [lx, ly, 0], [Math.PI * 0.5, 0, 0]);
      });
    });
    return (
      <BatchedRoadsideProp
        p={p}
        slots={slots}
        mats={{ logA: getStdMat('#6e472b', 0.93), logB: getStdMat('#57361f', 0.93) }}
        castShadow={castShadow}
      />
    );
  }
  if (p.kind === 'village-well') {
    const slots = propBatchPool('prop:village-well', (b) => {
      b.add('stone', geo.cyl(0.92, 0.98, 0.96, 14), [0, 0.45, 0], [0, 0, 0], [1, 1, 1], true, true);
      b.add('coping', geo.cyl(1.02, 1.0, 0.12, 14), [0, 0.95, 0]);
      b.add('water', geo.cyl(0.68, 0.68, 0.06, 14), [0, 0.96, 0]);
      for (const px of [-0.75, 0.75]) {
        b.add('wood', geo.cyl(0.055, 0.06, 1.32, 6), [px, 1.48, 0], [0, 0, 0], [1, 1, 1], true, false);
      }
      b.add('wood', geo.cyl(0.055, 0.055, 1.65, 6), [0, 1.98, 0], [0, 0, Math.PI * 0.5]);
      b.add('roof', geo.box(1.9, 0.06, 0.95), [0, 2.26, 0.38], [0.38, 0, 0]);
      b.add('roof', geo.box(1.9, 0.06, 0.95), [0, 2.26, -0.38], [-0.38, 0, 0]);
      b.add('wood', geo.box(1.94, 0.08, 0.14), [0, 2.44, 0]);
    });
    return (
      <BatchedRoadsideProp
        p={p}
        slots={slots}
        mats={{
          wood: getStdMat('#5c3a21', 0.9),
          stone: getStdMat('#cbd5e1', 0.9),
          coping: getStdMat('#94a3b8', 0.88),
          water: getStdMat('#1e3a3a', 0.25),
          roof: getStdMat('#475569', 0.62, 0.28),
        }}
        castShadow={castShadow}
      />
    );
  }
  if (p.kind === 'tea-baskets') {
    const slots = propBatchPool('prop:tea-baskets', (b) => {
      for (const [bx, by, bz] of [
        [-0.48, 0.38, -0.2],
        [0.42, 0.38, 0.18],
        [0.0, 0.38, 0.45],
      ] as const) {
        b.add('basket', geo.cyl(0.32, 0.18, 0.72, 9), [bx, by, bz], [0, 0, 0], [1, 1, 1], true, false);
        b.add('leaf', geo.sphere(0.26, 8, 6), [bx, by + 0.34, bz]);
      }
    });
    return (
      <BatchedRoadsideProp
        p={p}
        slots={slots}
        mats={{ basket: getStdMat('#a67c46', 0.92), leaf: getStdMat('#3f7d20', 0.88) }}
        castShadow={castShadow}
      />
    );
  }
  if (p.kind === 'firewood-shed') {
    const slots = propBatchPool('prop:firewood-shed', (b) => {
      b.add('base', geo.box(2.1, 0.22, 1.35), [0, -0.05, 0], [0, 0, 0], [1, 1, 1], false, true);
      for (const [px, pz, py, h] of [
        [-0.86, -0.46, 0.72, 1.44],
        [0.86, -0.46, 0.72, 1.44],
        [-0.86, 0.46, 0.84, 1.68],
        [0.86, 0.46, 0.84, 1.68],
      ] as const) {
        b.add('base', geo.box(0.18, 0.12, 0.18), [px, 0.1, pz]);
        b.add('post', geo.cyl(0.055, 0.065, h, 6), [px, py, pz], [0, 0, 0], [1, 1, 1], true, false);
      }
      b.add('roof', geo.box(2.25, 0.08, 1.5), [0, 1.56, 0], [-0.22, 0, 0], [1, 1, 1], true, false);
      b.add('fascia', geo.box(2.28, 0.09, 0.06), [0, 1.72, 0.72]);
      const rows = [0.18, 0.4, 0.62];
      const cols = [-0.5, -0.18, 0.16, 0.5];
      rows.forEach((ly, row) => {
        cols.forEach((lx, col) => {
          b.add(
            (row + col) % 2 === 0 ? 'logA' : 'logB',
            geo.cyl(0.1, 0.11, 0.86, 6),
            [lx + (row % 2) * 0.06, ly, 0],
            [Math.PI * 0.5, 0, 0],
          );
        });
      });
    });
    return (
      <BatchedRoadsideProp
        p={p}
        slots={slots}
        mats={{
          post: getStdMat('#5c3a21', 0.92),
          base: getStdMat('#6b6359', 0.94),
          roof: getStdMat('#374151', 0.75, 0.2),
          fascia: getStdMat('#4b301c', 0.88),
          logA: getStdMat('#6e472b', 0.93),
          logB: getStdMat('#54341e', 0.93),
        }}
        castShadow={castShadow}
      />
    );
  }
  if (p.kind === 'outdoor-bench') {
    const slots = propBatchPool('prop:outdoor-bench', (b) => {
      for (const lx of [-0.78, 0.78]) {
        b.add('leg', geo.box(0.14, 0.52, 0.46), [lx, 0.24, 0], [0, 0, 0], [1, 1, 1], true, false);
      }
      b.add('wood', geo.box(1.95, 0.09, 0.46), [0, 0.48, 0.02], [0, 0, 0], [1, 1, 1], true, false);
      b.add('wood', geo.box(1.95, 0.34, 0.07), [0, 0.82, -0.2], [-0.14, 0, 0]);
    });
    return (
      <BatchedRoadsideProp
        p={p}
        slots={slots}
        mats={{ leg: getStdMat('#57534e', 0.92), wood: getStdMat('#7c4d2b', 0.88) }}
        castShadow={castShadow}
      />
    );
  }
  if (p.kind === 'village-notice') {
    const slots = propBatchPool('prop:village-notice', (b) => {
      for (const px of [-0.75, 0.75]) {
        b.add('post', geo.box(0.11, 2.1, 0.11), [px, 1.0, 0], [0, 0, 0], [1, 1, 1], true, false);
      }
      b.add('frame', geo.box(1.76, 0.98, 0.1), [0, 1.38, 0], [0, 0, 0], [1, 1, 1], true, false);
      b.add('board', geo.plane(1.56, 0.8), [0, 1.38, 0.055]);
      [-0.44, 0.02, 0.46].forEach((fx, i) => {
        b.add('flyer', geo.plane(0.32, 0.42), [fx, 1.4 + (i % 2) * 0.06, 0.062]);
      });
      b.add('cap', geo.box(2.0, 0.07, 0.56), [0, 1.98, 0], [-0.25, 0, 0]);
    });
    return (
      <BatchedRoadsideProp
        p={p}
        slots={slots}
        mats={{
          post: getStdMat('#5c3a21', 0.9),
          frame: getStdMat('#3d2817', 0.86),
          board: getStdMat('#1e3a2f', 0.78),
          flyer: getStdMat('#fef3c7', 0.65),
          cap: getStdMat('#374151', 0.75),
        }}
        castShadow={castShadow}
      />
    );
  }
  if (p.kind === 'roadside-signpost') {
    const slots = propBatchPool('prop:roadside-signpost', (b) => {
      b.add('stone', geo.cyl(0.16, 0.21, 0.34, 7), [0, 0.14, 0], [0, 0, 0], [1, 1, 1], false, true);
      b.add('post', geo.cyl(0.065, 0.08, 2.15, 7), [0, 1.05, 0], [0, 0, 0], [1, 1, 1], true, false);
      b.add('sign', geo.box(0.78, 0.19, 0.045), [0.24, 1.82, 0.04], [0, 0.18, 0]);
      b.add('text', geo.box(0.56, 0.04, 0.01), [0.24, 1.82, 0.068], [0, 0.18, 0]);
      b.add('sign', geo.box(0.72, 0.18, 0.045), [-0.22, 1.54, -0.04], [0, -0.22, 0]);
      b.add('text', geo.box(0.52, 0.04, 0.01), [-0.22, 1.54, -0.068], [0, -0.22, 0]);
    });
    return (
      <BatchedRoadsideProp
        p={p}
        slots={slots}
        mats={{
          post: getStdMat('#5c3a21', 0.9),
          sign: getStdMat('#d6b98c', 0.84),
          text: getStdMat('#292524', 0.8),
          stone: getStdMat('#78716c', 0.92),
        }}
        castShadow={castShadow}
      />
    );
  }
  if (p.kind === 'stone-marker') {
    const slots = propBatchPool('prop:stone-marker', (b) => {
      b.add('base', geo.box(0.58, 0.22, 0.42), [0, 0.08, 0], [0, 0, 0], [1, 1, 1], false, true);
      b.add('stone', geo.box(0.4, 0.68, 0.24), [0, 0.46, 0], [0, 0, 0], [1, 1, 1], true, true);
      b.add('band', geo.box(0.41, 0.22, 0.25), [0, 0.68, 0]);
      b.add('top', geo.cyl(0.14, 0.2, 0.14, 4), [0, 0.85, 0]);
    });
    return (
      <BatchedRoadsideProp
        p={p}
        slots={slots}
        mats={{
          base: getStdMat('#68635b', 0.94),
          stone: getStdMat('#949088', 0.92),
          top: getStdMat('#eab308', 0.72),
          band: getStdMat('#f8fafc', 0.76),
        }}
        castShadow={castShadow}
      />
    );
  }
  if (p.kind === 'wooden-cart') {
    const slots = propBatchPool('prop:wooden-cart', (b) => {
      b.add('deck', geo.box(1.12, 0.08, 1.82), [0, 0.46, 0], [0, 0, 0], [1, 1, 1], false, true);
      for (const rx of [-0.53, 0.53]) {
        b.add('frame', geo.box(0.06, 0.24, 1.82), [rx, 0.62, 0]);
      }
      b.add('frame', geo.box(1.06, 0.24, 0.06), [0, 0.62, -0.88]);
      for (const hx of [-0.36, 0.36]) {
        b.add('frame', geo.cyl(0.03, 0.035, 0.75, 6), [hx, 0.56, 1.15], [0.25, 0, 0]);
      }
      for (const lx of [-0.38, 0.38]) {
        b.add('frame', geo.box(0.06, 0.44, 0.06), [lx, 0.22, 0.78]);
      }
      b.add('tire', geo.cyl(0.03, 0.03, 1.32, 6), [0, 0.36, -0.08], [0, 0, Math.PI * 0.5]);
      for (const wx of [-0.64, 0.64]) {
        b.add('tire', geo.cyl(0.36, 0.36, 0.075, 12), [wx, 0.36, -0.08], [0, 0, Math.PI * 0.5]);
        b.add('frame', geo.cyl(0.24, 0.24, 0.085, 10), [wx, 0.36, -0.08], [0, 0, Math.PI * 0.5]);
      }
      b.add('sack', geo.cyl(0.2, 0.22, 0.65, 8), [-0.2, 0.68, -0.35], [0.1, 0.2, Math.PI * 0.5]);
      b.add('sack', geo.cyl(0.19, 0.21, 0.62, 8), [0.22, 0.66, -0.25], [-0.1, -0.3, Math.PI * 0.5]);
      b.add('crate', geo.box(0.54, 0.34, 0.44), [0.04, 0.68, 0.34]);
      b.add('basket', geo.cyl(0.24, 0.18, 0.28, 8), [-0.22, 0.94, -0.15]);
    });
    return (
      <BatchedRoadsideProp
        p={p}
        slots={slots}
        mats={{
          deck: getStdMat('#7c5230', 0.9),
          frame: getStdMat('#5b3a20', 0.92),
          tire: getStdMat('#1e293b', 0.72, 0.15),
          sack: getStdMat('#b9996b', 0.94),
          basket: getStdMat('#9c733d', 0.92),
          crate: getStdMat('#8c6239', 0.88),
        }}
        castShadow={castShadow}
      />
    );
  }
  if (p.kind === 'bicycle-rack') {
    const slots = propBatchPool('prop:bicycle-rack', (b) => {
      for (const rz of [-0.36, 0.36]) {
        b.add('rack', geo.box(1.9, 0.05, 0.06), [0, 0.03, rz]);
      }
      const bikeX = [-0.62, 0.0, 0.62];
      const q = new THREE.Quaternion();
      const tmpV = new THREE.Vector3();
      const applyBike = (lx: number, ly: number, lz: number, rx: number, ry: number, rz: number, bx: number, yaw: number) => {
        q.setFromEuler(new THREE.Euler(0, yaw, 0));
        tmpV.set(lx, ly, lz).applyQuaternion(q);
        const e = new THREE.Euler().setFromQuaternion(
          q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz))),
        );
        return {
          pos: [bx + tmpV.x, tmpV.y, 0.05 + tmpV.z] as const,
          rot: [e.x, e.y, e.z] as const,
        };
      };
      bikeX.forEach((bx, i) => {
        const yaw = (i - 1) * 0.14;
        const frameSlot = `frame${i % 3}`;
        for (const wz of [-0.46, 0.46]) {
          const t = applyBike(0, 0.32, wz, 0, 0, Math.PI * 0.5, bx, yaw);
          b.add('tire', geo.cyl(0.3, 0.3, 0.045, 12), t.pos, t.rot);
        }
        const bar1 = applyBike(0, 0.58, 0, Math.PI * 0.5, 0, 0, bx, yaw);
        b.add(frameSlot, geo.cyl(0.022, 0.022, 0.68, 6), bar1.pos, bar1.rot);
        const bar2 = applyBike(0, 0.54, -0.22, -0.25, 0, 0, bx, yaw);
        b.add(frameSlot, geo.cyl(0.022, 0.022, 0.56, 6), bar2.pos, bar2.rot);
        const bar3 = applyBike(0, 0.62, 0.34, 0.22, 0, 0, bx, yaw);
        b.add(frameSlot, geo.cyl(0.022, 0.022, 0.66, 6), bar3.pos, bar3.rot);
        const handle = applyBike(0, 0.92, 0.28, 0, 0, Math.PI * 0.5, bx, yaw);
        b.add('rack', geo.cyl(0.018, 0.018, 0.42, 6), handle.pos, handle.rot);
        const seat = applyBike(0, 0.84, -0.28, 0, 0, 0, bx, yaw);
        b.add('tire', geo.box(0.11, 0.05, 0.22), seat.pos, seat.rot);
      });
    });
    return (
      <BatchedRoadsideProp
        p={p}
        slots={slots}
        mats={{
          rack: getStdMat('#64748b', 0.55, 0.45),
          tire: getStdMat('#18181b', 0.8),
          frame0: getStdMat('#1d4ed8', 0.48, 0.35),
          frame1: getStdMat('#b91c1c', 0.48, 0.35),
          frame2: getStdMat('#15803d', 0.48, 0.35),
        }}
        castShadow={castShadow}
      />
    );
  }
  if (p.kind === 'water-drums') {
    const slots = propBatchPool('prop:water-drums', (b) => {
      b.add('pad', geo.box(1.55, 0.1, 0.9), [0, 0.04, 0], [0, 0, 0], [1, 1, 1], false, true);
      b.add('blue', geo.cyl(0.26, 0.26, 0.84, 10), [-0.38, 0.5, -0.06]);
      b.add('lid', geo.cyl(0.24, 0.25, 0.04, 10), [-0.38, 0.93, -0.06]);
      b.add('teal', geo.cyl(0.25, 0.25, 0.8, 10), [0.2, 0.48, -0.1]);
      b.add('lid', geo.cyl(0.23, 0.24, 0.04, 10), [0.2, 0.89, -0.1]);
      b.add('clay', geo.sphere(0.18, 8, 8), [0.56, 0.26, 0.22]);
      b.add('clay', geo.cyl(0.09, 0.07, 0.08, 8), [0.56, 0.44, 0.22]);
      b.add('clay', geo.sphere(0.15, 8, 8), [-0.08, 0.22, 0.28]);
    });
    return (
      <BatchedRoadsideProp
        p={p}
        slots={slots}
        mats={{
          pad: getStdMat('#78716c', 0.94),
          blue: getStdMat('#1d4ed8', 0.48, 0.08),
          teal: getStdMat('#0f766e', 0.52, 0.08),
          lid: getStdMat('#0f172a', 0.6),
          clay: getStdMat('#b45309', 0.86),
        }}
        castShadow={castShadow}
      />
    );
  }
  if (p.kind === 'laundry-line') {
    const slots = propBatchPool('prop:laundry-line', (b) => {
      for (const px of [-1.25, 1.25]) {
        b.add('pole', geo.cyl(0.04, 0.05, 1.88, 6), [px, 0.92, 0]);
      }
      b.add('rope', geo.cyl(0.012, 0.012, 2.52, 6), [0, 1.72, 0], [0, 0, Math.PI * 0.5]);
      const clothSpecs: [number, number, number][] = [
        [-0.78, 0.36, 0.52],
        [-0.24, 0.34, 0.48],
        [0.28, 0.38, 0.54],
        [0.78, 0.34, 0.46],
      ];
      clothSpecs.forEach(([cx, cw, ch], i) => {
        b.add(`c${i}`, geo.box(cw, ch, 0.03), [cx, 1.7 - ch * 0.5, 0], [0.04 * (i % 2 === 0 ? 1 : -1), 0, 0]);
      });
    });
    return (
      <BatchedRoadsideProp
        p={p}
        slots={slots}
        mats={{
          pole: getStdMat('#704a2d', 0.92),
          rope: getStdMat('#d6d3d1', 0.86),
          c0: getStdMat('#f8fafc', 0.88),
          c1: getStdMat('#dc2626', 0.88),
          c2: getStdMat('#1e40af', 0.88),
          c3: getStdMat('#d97706', 0.88),
        }}
        castShadow={castShadow}
      />
    );
  }
  if (p.kind === 'shop-crates') {
    const slots = propBatchPool('prop:shop-crates', (b) => {
      b.add('wood', geo.box(0.62, 0.34, 0.48), [-0.36, 0.18, 0]);
      b.add('fruitA', geo.box(0.56, 0.06, 0.42), [-0.36, 0.36, 0]);
      b.add('slat', geo.box(0.52, 0.28, 0.42), [-0.32, 0.51, -0.08]);
      b.add('fruitB', geo.box(0.46, 0.06, 0.36), [-0.32, 0.66, -0.08]);
      b.add('sack', geo.cyl(0.2, 0.24, 0.64, 8), [0.28, 0.32, -0.06]);
      b.add('stool', geo.box(0.36, 0.06, 0.36), [0.68, 0.38, 0.16]);
      for (const sx of [-0.12, 0.12]) {
        for (const sz of [-0.12, 0.12]) {
          b.add('stool', geo.cyl(0.025, 0.025, 0.38, 6), [0.68 + sx, 0.19, 0.16 + sz]);
        }
      }
    });
    return (
      <BatchedRoadsideProp
        p={p}
        slots={slots}
        mats={{
          wood: getStdMat('#8a6036', 0.9),
          slat: getStdMat('#a47a4c', 0.88),
          sack: getStdMat('#c7ab7d', 0.94),
          fruitA: getStdMat('#ea580c', 0.72),
          fruitB: getStdMat('#16a34a', 0.75),
          stool: getStdMat('#5c3a21', 0.88),
        }}
        castShadow={castShadow}
      />
    );
  }
  const slots = propBatchPool('prop:temple-bunting', (b) => {
    [-1.4, -0.7, 0, 0.7, 1.4].forEach((fx, i) => {
      b.add(`flag${i % 3}`, geo.cone(0.16, 0.28, 3), [fx, 0, 2.1], [0, 0, Math.PI]);
    });
  });
  return (
    <BatchedRoadsideProp
      p={p}
      slots={slots}
      mats={{
        flag0: getStdMat('#f97316', 0.6),
        flag1: getStdMat('#facc15', 0.6),
        flag2: getStdMat('#dc2626', 0.6),
      }}
      castShadow={castShadow}
    />
  );
});

function getParkedShadowSize(kind: ParkedVehiclePlacement['kind']): readonly [number, number] {
  switch (kind) {
    case 'truck':
      return [2.9, 8.2];
    case 'pickup':
      return [2.45, 5.45];
    case 'van':
      return [2.35, 5.2];
    case 'suv':
      return [2.45, 4.9];
    case 'sedan':
      return [2.3, 4.75];
    case 'hatchback':
      return [2.16, 4.0];
    case 'auto':
      return [1.6, 2.9];
    case 'scooter':
      return [0.85, 1.9];
  }
}

const WildlifeModel = memo(function WildlifeModel({
  w,
  getStdMat,
  geo,
  castShadow,
  registerHead,
}: {
  w: WildlifePlacement;
  getStdMat: (color: string, roughness?: number, metalness?: number) => THREE.MeshStandardMaterial;
  geo: PropGeoPool;
  castShadow: boolean;
  registerHead?: (g: THREE.Group | null) => void;
}) {
  if (w.kind === 'egret') {
    const bodyMat = getStdMat(w.colorHex, 0.75);
    return (
      <group position={w.position} rotation={[0, w.rotationY, 0]} scale={w.scale}>
        {[-0.08, 0.08].map((lx, i) => (
          <mesh key={`el-${i}`} position={[lx, 0.25, 0]} geometry={geo.cyl(0.02, 0.02, 0.52, 5)} material={getStdMat('#1f2937', 0.8)} />
        ))}
        <mesh
          position={[0, 0.55, 0]}
          rotation={[0.22, 0, 0]}
          geometry={geo.capsule(0.14, 0.32, 4, 8)}
          material={bodyMat}
          castShadow={castShadow}
        />
        <group ref={registerHead} position={[0, 0.64, 0.18]}>
          <mesh position={[0, 0.24, 0.06]} rotation={[0.18, 0, 0]} geometry={geo.cyl(0.035, 0.048, 0.46, 6)} material={bodyMat} />
          <mesh
            position={[0, 0.45, 0.22]}
            rotation={[Math.PI * 0.5, 0, 0]}
            geometry={geo.cone(0.032, 0.22, 5)}
            material={getStdMat('#f59e0b', 0.5)}
          />
        </group>
      </group>
    );
  }

  if (w.kind === 'cattle') {
    const coatMat = getStdMat(w.colorHex, 0.88);
    const hornMat = getStdMat('#e7e5e4', 0.65);
    return (
      <group position={w.position} rotation={[0, w.rotationY, 0]} scale={w.scale}>
        <mesh position={[0, 0.88, 0]} geometry={geo.box(0.68, 0.68, 1.48)} material={coatMat} castShadow={castShadow} receiveShadow />
        {[
          [-0.22, -0.52],
          [0.22, -0.52],
          [-0.22, 0.52],
          [0.22, 0.52],
        ].map(([lx, lz], i) => (
          <mesh key={`cl-${i}`} position={[lx, 0.32, lz]} geometry={geo.cyl(0.075, 0.065, 0.66, 6)} material={coatMat} castShadow={castShadow} />
        ))}
        <group ref={registerHead} position={[0, 0.96, 0.82]}>
          <mesh position={[0, -0.05, 0.14]} rotation={[0.38, 0, 0]} geometry={geo.box(0.38, 0.42, 0.44)} material={coatMat} castShadow={castShadow} />
          {[-0.22, 0.22].map((hx, i) => (
            <mesh
              key={`hn-${i}`}
              position={[hx, 0.18, 0.1]}
              rotation={[0, 0, hx < 0 ? 0.45 : -0.45]}
              geometry={geo.cone(0.045, 0.24, 5)}
              material={hornMat}
            />
          ))}
        </group>
      </group>
    );
  }

  if (w.kind === 'rhino') {
    const hideMat = getStdMat(w.colorHex, 0.92);
    return (
      <group position={w.position} rotation={[0, w.rotationY, 0]} scale={w.scale}>
        <mesh position={[0, 1.05, 0]} geometry={geo.box(1.15, 1.05, 2.35)} material={hideMat} castShadow={castShadow} receiveShadow />
        <mesh
          position={[0, 1.1, 0.6]}
          geometry={geo.box(1.22, 1.02, 0.55)}
          material={getStdMat('#3f3f46', 0.94)}
          castShadow={castShadow}
        />
        {[
          [-0.38, -0.78],
          [0.38, -0.78],
          [-0.38, 0.78],
          [0.38, 0.78],
        ].map(([lx, lz], i) => (
          <mesh key={`rl-${i}`} position={[lx, 0.36, lz]} geometry={geo.cyl(0.16, 0.14, 0.76, 7)} material={hideMat} castShadow={castShadow} />
        ))}
        <group ref={registerHead} position={[0, 0.96, 1.38]}>
          <mesh position={[0, 0, 0.22]} rotation={[0.25, 0, 0]} geometry={geo.box(0.62, 0.62, 0.78)} material={hideMat} castShadow={castShadow} />
          <mesh
            position={[0, 0.38, 0.48]}
            rotation={[0.2, 0, 0]}
            geometry={geo.cone(0.09, 0.42, 7)}
            material={getStdMat('#27272a', 0.75)}
          />
        </group>
      </group>
    );
  }

  // Wild Assam Elephant
  const eleMat = getStdMat(w.colorHex, 0.92);
  const tuskMat = getStdMat('#fef3c7', 0.4);
  const earMat = getStdMat('#374151', 0.92);
  return (
    <group position={w.position} rotation={[0, w.rotationY, 0]} scale={w.scale}>
      <mesh position={[0, 1.85, 0]} geometry={geo.box(1.55, 1.48, 2.85)} material={eleMat} castShadow={castShadow} receiveShadow />
      {[
        [-0.52, -0.95],
        [0.52, -0.95],
        [-0.52, 0.95],
        [0.52, 0.95],
      ].map(([lx, lz], i) => (
        <mesh key={`el-${i}`} position={[lx, 0.68, lz]} geometry={geo.cyl(0.24, 0.22, 1.38, 8)} material={eleMat} castShadow={castShadow} />
      ))}
      <group ref={registerHead} position={[0, 2.02, 1.65]}>
        <mesh position={[0, 0, 0.15]} geometry={geo.box(1.1, 1.15, 0.95)} material={eleMat} castShadow={castShadow} />
        {[-0.78, 0.78].map((ex, i) => (
          <mesh
            key={`ea-${i}`}
            position={[ex, 0.05, 0.05]}
            rotation={[0, ex < 0 ? 0.25 : -0.25, 0]}
            geometry={geo.box(0.52, 0.92, 0.08)}
            material={earMat}
          />
        ))}
        {[-0.32, 0.32].map((tx, i) => (
          <mesh
            key={`tk-${i}`}
            position={[tx, -0.35, 0.78]}
            rotation={[1.1, 0, 0]}
            geometry={geo.cone(0.06, 0.72, 6)}
            material={tuskMat}
          />
        ))}
        <mesh
          position={[0, -0.82, 0.62]}
          rotation={[0.18, 0, 0]}
          geometry={geo.cyl(0.16, 0.09, 1.45, 7)}
          material={eleMat}
          castShadow={castShadow}
        />
      </group>
    </group>
  );
});

export default function LivingWorldDetails({
  telemetryRef,
  graphicsQuality = 'high',
  isMobile = false,
}: LivingWorldDetailsProps) {
  const sectorSize = isMobile ? 250 : 400;
  const worldProps = useMemo(() => getWorldPropsData(), []);

  const birdUpdateTimerRef = useRef(0);

  const boatGroupRefs = useRef<(THREE.Group | null)[]>([]);
  const wildlifeHeadRefs = useRef<(THREE.Group | null)[]>([]);
  const birdInstRef = useRef<THREE.InstancedMesh>(null);
  const lotusPadInstRef = useRef<THREE.InstancedMesh>(null);
  const lotusBloomInstRef = useRef<THREE.InstancedMesh>(null);
  const wallInstRef = useRef<THREE.InstancedMesh>(null);
  const concreteWallInstRef = useRef<THREE.InstancedMesh>(null);
  const wallCapInstRef = useRef<THREE.InstancedMesh>(null);
  const wallPierInstRef = useRef<THREE.InstancedMesh>(null);
  const wallPierCapInstRef = useRef<THREE.InstancedMesh>(null);
  const fencePostInstRef = useRef<THREE.InstancedMesh>(null);
  const woodRailInstRef = useRef<THREE.InstancedMesh>(null);
  const picketInstRef = useRef<THREE.InstancedMesh>(null);
  const wireInstRef = useRef<THREE.InstancedMesh>(null);
  const gatePostInstRef = useRef<THREE.InstancedMesh>(null);
  const gateBarInstRef = useRef<THREE.InstancedMesh>(null);
  const gateHingeInstRef = useRef<THREE.InstancedMesh>(null);
  const footpathInstRef = useRef<THREE.InstancedMesh>(null);
  const cropSoilInstRef = useRef<THREE.InstancedMesh>(null);
  const cropPlantInstRef = useRef<THREE.InstancedMesh>(null);
  const hedgeInstRef = useRef<THREE.InstancedMesh>(null);
  const irrigationBedInstRef = useRef<THREE.InstancedMesh>(null);
  const irrigationWaterInstRef = useRef<THREE.InstancedMesh>(null);

  const birdTimeUniformRef = useRef<{ value: number } | null>(null);
  const dummyObj = useMemo(() => new THREE.Object3D(), []);
  const boatPosArr = useMemo(
    () => worldProps.riverBoats.map((b) => [b.position[0], b.position[2]] as const),
    [worldProps.riverBoats],
  );
  const wildlifeBaseArr = useMemo(
    () => worldProps.wildlife.map((w) => [w.position[0], w.position[2], w.phase, w.kind] as const),
    [worldProps.wildlife],
  );
  const stoneWalls = useMemo(
    () => worldProps.boundaryWalls.filter((w) => w.style !== 'concrete'),
    [worldProps.boundaryWalls],
  );
  const concreteWalls = useMemo(
    () => worldProps.boundaryWalls.filter((w) => w.style === 'concrete'),
    [worldProps.boundaryWalls],
  );
  const wallPiers = useMemo(() => {
    const piers: {
      x: number;
      y: number;
      z: number;
      h: number;
      w: number;
      rotY: number;
      isConcrete: boolean;
      tint: [number, number, number];
    }[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < worldProps.boundaryWalls.length; i++) {
      const bw = worldProps.boundaryWalls[i];
      const sinY = Math.sin(bw.rotationY);
      const cosY = Math.cos(bw.rotationY);
      const sinP = Math.sin(bw.pitchX);
      for (const endSign of [-1, 1] as const) {
        const along = endSign * bw.length * 0.5;
        const px = bw.position[0] + sinY * along;
        const py = bw.position[1] - sinP * along;
        const pz = bw.position[2] + cosY * along;
        const key = `${Math.round(px * 1.4)},${Math.round(pz * 1.4)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        piers.push({
          x: px,
          y: py,
          z: pz,
          h: bw.height + 0.14,
          w: bw.width + 0.16,
          rotY: bw.rotationY,
          isConcrete: bw.style === 'concrete',
          tint: bw.tint,
        });
      }
    }
    return piers;
  }, [worldProps.boundaryWalls]);

  const woodRailSegments = useMemo(
    () => worldProps.fences.filter((f) => f.kind === 'wood-rail'),
    [worldProps.fences],
  );
  const wirePostSegments = useMemo(
    () => worldProps.fences.filter((f) => f.kind === 'wire-post'),
    [worldProps.fences],
  );
  const woodPicketSegments = useMemo(
    () => worldProps.fences.filter((f) => f.kind === 'wood-picket'),
    [worldProps.fences],
  );
  const fencePosts = useMemo(() => {
    const posts: {
      x: number;
      y: number;
      z: number;
      rotY: number;
      h: number;
      thickness: number;
      tint: [number, number, number];
    }[] = [];
    for (let i = 0; i < worldProps.fences.length; i++) {
      const fn = worldProps.fences[i];
      const sinY = Math.sin(fn.rotationY);
      const cosY = Math.cos(fn.rotationY);
      const sinP = Math.sin(fn.pitchX);
      const fracList = fn.length > 3.5 ? [-0.48, 0.0, 0.48] : [-0.48, 0.48];
      for (let fIdx = 0; fIdx < fracList.length; fIdx++) {
        const along = fracList[fIdx] * fn.length;
        posts.push({
          x: fn.position[0] + sinY * along,
          y: fn.position[1] + 0.43 - sinP * along,
          z: fn.position[2] + cosY * along,
          rotY: fn.rotationY,
          h: fn.kind === 'wire-post' ? 1.32 : 1.26,
          thickness: fn.kind === 'wire-post' ? 0.095 : 0.11,
          tint: fn.tint,
        });
      }
    }
    return posts;
  }, [worldProps.fences]);
  const picketSlats = useMemo(() => {
    const slats: {
      x: number;
      y: number;
      z: number;
      rotY: number;
      h: number;
      tint: [number, number, number];
    }[] = [];
    for (let i = 0; i < woodPicketSegments.length; i++) {
      const fn = woodPicketSegments[i];
      const sinY = Math.sin(fn.rotationY);
      const cosY = Math.cos(fn.rotationY);
      const sinP = Math.sin(fn.pitchX);
      const count = Math.max(4, Math.round(fn.length / 0.25));
      for (let k = 0; k < count; k++) {
        const u = (k + 0.5) / count - 0.5;
        const along = u * fn.length * 0.92;
        slats.push({
          x: fn.position[0] + sinY * along,
          y: fn.position[1] + 0.50 - sinP * along,
          z: fn.position[2] + cosY * along,
          rotY: fn.rotationY,
          h: 0.92 + ((i + k) % 3) * 0.03,
          tint: fn.tint,
        });
      }
    }
    return slats;
  }, [woodPicketSegments]);
  const cropPlantTufts = useMemo(() => {
    const tufts: {
      x: number;
      y: number;
      z: number;
      rotY: number;
      sx: number;
      sy: number;
      sz: number;
      tint: [number, number, number];
    }[] = [];
    for (let i = 0; i < worldProps.cropRows.length; i++) {
      const cr = worldProps.cropRows[i];
      if (!cr.hasFoliage) continue;
      const count = Math.max(3, Math.round(cr.scale[2] / 1.45));
      const sinY = Math.sin(cr.rotationY);
      const cosY = Math.cos(cr.rotationY);
      const sinP = Math.sin(cr.pitchX);
      for (let k = 0; k < count; k++) {
        const u = (k + 0.5) / count - 0.5;
        const along = u * cr.scale[2] * 0.88;
        tufts.push({
          x: cr.position[0] + sinY * along,
          y: cr.position[1] + cr.scale[1] * 0.65 - sinP * along,
          z: cr.position[2] + cosY * along,
          rotY: cr.rotationY + ((i + k) % 5) * 0.62,
          sx: cr.scale[0] * (0.72 + ((i + k) % 3) * 0.14),
          sy: cr.scale[1] * (1.45 + ((i * 3 + k) % 4) * 0.18),
          sz: cr.scale[0] * (0.76 + ((i + k * 2) % 3) * 0.12),
          tint: cr.cropTint,
        });
      }
    }
    return tufts;
  }, [worldProps.cropRows]);
  const hedgeClumps = useMemo(() => {
    const clumps: {
      x: number;
      y: number;
      z: number;
      rotY: number;
      sx: number;
      sy: number;
      sz: number;
      tint: [number, number, number];
    }[] = [];
    for (let i = 0; i < worldProps.hedgeRows.length; i++) {
      const hr = worldProps.hedgeRows[i];
      const count = Math.max(4, Math.round(hr.scale[2] / 1.55));
      const sinY = Math.sin(hr.rotationY);
      const cosY = Math.cos(hr.rotationY);
      for (let k = 0; k < count; k++) {
        const u = (k + 0.5) / count - 0.5;
        const along = u * hr.scale[2] * 0.9;
        clumps.push({
          x: hr.position[0] + sinY * along,
          y: hr.position[1] + hr.scale[1] * 0.15,
          z: hr.position[2] + cosY * along,
          rotY: hr.rotationY + ((i + k) % 7) * 0.45,
          sx: hr.scale[0] * (1.05 + ((i + k) % 3) * 0.16),
          sy: hr.scale[1] * (0.85 + ((i * 2 + k) % 3) * 0.18),
          sz: (hr.scale[2] / count) * 1.18,
          tint: hr.tint,
        });
      }
    }
    return clumps;
  }, [worldProps.hedgeRows]);

  // Flatten sky bird flock specs
  const birdUnits = useMemo<BirdUnit[]>(() => {
    const list: BirdUnit[] = [];
    worldProps.birdFlocks.forEach((flock, fIdx) => {
      for (let i = 0; i < flock.count; i++) {
        let ox = 0;
        let oy = 0;
        let oz = 0;
        if (flock.isVFormation) {
          const rank = Math.ceil(i / 2);
          const side = i % 2 === 1 ? -1 : 1;
          ox = i === 0 ? 0 : side * rank * 3.4;
          oy = (i % 3) * 0.45;
          oz = i === 0 ? 0 : -rank * 3.1;
        } else {
          const ang = (i / flock.count) * Math.PI * 2;
          ox = Math.cos(ang) * (5 + (i % 3) * 3.2);
          oy = ((i % 3) - 1) * 1.4;
          oz = Math.sin(ang) * (5 + (i % 2) * 3.0);
        }
        list.push({
          flockIdx: fIdx,
          localOffset: [ox, oy, oz],
          scale: flock.scale * (0.9 + (i % 3) * 0.08),
          phase: fIdx * 1.9 + i * 1.15,
        });
      }
    });
    return list;
  }, [worldProps.birdFlocks]);

  const bloomPads = useMemo(
    () => worldProps.lotusPads.filter((p) => p.hasBloom),
    [worldProps.lotusPads],
  );

  // Build sector buckets for props, parked vehicles, wildlife & moored boats
  const sectorBuckets = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        gx: number;
        gz: number;
        props: { item: RoadsidePropPlacement; idx: number }[];
        vehicles: { item: ParkedVehiclePlacement; idx: number }[];
        wildlife: { item: WildlifePlacement; idx: number }[];
        boats: { item: RiverBoatPlacement; idx: number }[];
      }
    >();
    const getBucket = (x: number, z: number) => {
      const gx = Math.floor(x / sectorSize);
      const gz = Math.floor(z / sectorSize);
      const key = `${gx},${gz}`;
      let b = map.get(key);
      if (!b) {
        b = { key, gx, gz, props: [], vehicles: [], wildlife: [], boats: [] };
        map.set(key, b);
      }
      return b;
    };
    worldProps.roadsideProps.forEach((item, idx) => {
      getBucket(item.position[0], item.position[2]).props.push({ item, idx });
    });
    worldProps.parkedVehicles.forEach((item, idx) => {
      getBucket(item.position[0], item.position[2]).vehicles.push({ item, idx });
    });
    worldProps.wildlife.forEach((item, idx) => {
      getBucket(item.position[0], item.position[2]).wildlife.push({ item, idx });
    });
    worldProps.riverBoats.forEach((item, idx) => {
      getBucket(item.position[0], item.position[2]).boats.push({ item, idx });
    });
    return Array.from(map.values());
  }, [worldProps, sectorSize]);

  const [activeSector, setActiveSector] = useState<[number, number]>(() => [
    Math.floor(-2.6 / sectorSize),
    0,
  ]);
  const activeSectorRef = useRef<[number, number]>(activeSector);

  const visibleSectorBuckets = useMemo(
    () =>
      sectorBuckets.filter(
        (b) => Math.abs(b.gx - activeSector[0]) <= 1 && Math.abs(b.gz - activeSector[1]) <= 1,
      ),
    [sectorBuckets, activeSector],
  );

  // Shared Geometries & Materials
  const resources = useMemo(() => {
    const birdGeo = buildSkyBirdGeometry();
    const phases = new Float32Array(birdUnits.length);
    for (let i = 0; i < birdUnits.length; i++) phases[i] = birdUnits[i].phase;
    birdGeo.setAttribute('aBirdPhase', new THREE.InstancedBufferAttribute(phases, 1));

    const birdTimeUniform = { value: 0 };
    const birdMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.78,
      side: THREE.DoubleSide,
    });
    birdMat.customProgramCacheKey = () => 'drivingworld_bird_v1';
    birdMat.onBeforeCompile = (shader) => {
      shader.uniforms.uBirdTime = birdTimeUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uBirdTime;
           attribute float aBirdPhase;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float flap = sin(uBirdTime * 7.2 + aBirdPhase) * 0.56;
           transformed.y += abs(position.x) * flap;`,
        );
    };

    const boatHullGeo = buildRiverBoatHullGeometry();
    const boatCanopyGeo = new THREE.CylinderGeometry(0.56, 0.56, 1.85, 8, 1, true, -Math.PI * 0.5, Math.PI);
    const boatWoodMat = new THREE.MeshStandardMaterial({ color: '#4a2e16', roughness: 0.9 });
    const boatBambooMat = new THREE.MeshStandardMaterial({
      color: '#b48a52',
      roughness: 0.92,
      side: THREE.DoubleSide,
    });
    const boatRopeMat = new THREE.MeshStandardMaterial({ color: '#9c7344', roughness: 0.88 });

    const lotusPadGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.024, 10, 1, false, 0.25, Math.PI * 1.84);
    const lotusPadMat = new THREE.MeshStandardMaterial({ color: '#2b6b2b', roughness: 0.72 });
    const lotusBloomGeo = new THREE.ConeGeometry(0.18, 0.22, 6);
    lotusBloomGeo.rotateX(Math.PI);
    lotusBloomGeo.translate(0, 0.11, 0);
    const lotusBloomMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 });

    const vehicleShared = acquireSharedVehicleResources(isMobile);
    const stoneMasonry = acquireStoneMasonryTexture(isMobile ? 4 : 8);
    const fenceWoodTex = createFenceWoodTexture(isMobile ? 4 : 8);
    const concreteHandle = acquireConcreteTexture(isMobile ? 4 : 8);
    const concreteNormalHandle = acquireConcreteNormalTexture(isMobile ? 4 : 8);
    const concreteTex = concreteHandle.texture;
    const concreteNormal = concreteNormalHandle.texture;

    const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);

    // Saddleback stone coping cap profile scaled across wall width/length
    const capShape = new THREE.Shape();
    capShape.moveTo(-0.5, -0.5);
    capShape.lineTo(0.5, -0.5);
    capShape.lineTo(0.5, 0.05);
    capShape.lineTo(0.0, 0.55);
    capShape.lineTo(-0.5, 0.05);
    capShape.closePath();
    const wallCapGeo = new THREE.ExtrudeGeometry(capShape, {
      depth: 1,
      bevelEnabled: false,
      steps: 1,
    });
    wallCapGeo.translate(0, 0, -0.5);
    wallCapGeo.computeVertexNormals();

    // 2-tier stepped pyramidal stone pier cap
    const lowerCapTier = new THREE.BoxGeometry(1.16, 0.06, 1.16);
    lowerCapTier.translate(0, -0.05, 0);
    const upperPyramid = new THREE.CylinderGeometry(0.14, 0.74, 0.14, 4);
    upperPyramid.rotateY(Math.PI * 0.25);
    upperPyramid.translate(0, 0.05, 0);
    const pierCapGeo = mergeLivingParts([lowerCapTier, upperPyramid]);

    // Chamfered timber fence post with weathered sloped cap (unit-bounded [-0.5, 0.5])
    const fenceShaft = new THREE.BoxGeometry(0.96, 0.92, 0.96);
    fenceShaft.translate(0, -0.04, 0);
    const fenceTop = new THREE.CylinderGeometry(0.24, 0.68, 0.08, 4);
    fenceTop.rotateY(Math.PI * 0.25);
    fenceTop.translate(0, 0.46, 0);
    const fencePostGeo = mergeLivingParts([fenceShaft, fenceTop]);

    // Chamfered gate post with base collar & pyramidal finial cap (unit-bounded [-0.5, 0.5])
    const gateShaft = new THREE.BoxGeometry(0.94, 0.9, 0.94);
    gateShaft.translate(0, -0.05, 0);
    const gateCollar = new THREE.BoxGeometry(1.06, 0.05, 1.06);
    gateCollar.translate(0, 0.41, 0);
    const gateFinial = new THREE.CylinderGeometry(0.18, 0.68, 0.08, 4);
    gateFinial.rotateY(Math.PI * 0.25);
    gateFinial.translate(0, 0.47, 0);
    const gatePostGeo = mergeLivingParts([gateShaft, gateCollar, gateFinial]);

    const picketShape = new THREE.Shape();
    picketShape.moveTo(-0.052, -0.46);
    picketShape.lineTo(0.052, -0.46);
    picketShape.lineTo(0.052, 0.36);
    picketShape.lineTo(0.0, 0.46);
    picketShape.lineTo(-0.052, 0.36);
    picketShape.closePath();
    const picketGeo = new THREE.ExtrudeGeometry(picketShape, {
      depth: 0.032,
      bevelEnabled: false,
      steps: 1,
    });
    picketGeo.translate(0, 0, -0.016);
    picketGeo.rotateY(Math.PI * 0.5);

    const slabGeo = new THREE.CylinderGeometry(0.54, 0.6, 1, 7);
    const cropSoilGeo = new THREE.CylinderGeometry(0.36, 0.56, 1, 6);
    cropSoilGeo.rotateX(Math.PI * 0.5);
    const bushGeo = new THREE.DodecahedronGeometry(0.5, 1);

    // Sculpted U-shaped irrigation channel / bamboo trough cross-section (unit bounded [-0.5, 0.5])
    const channelShape = new THREE.Shape();
    channelShape.moveTo(-0.5, -0.5);
    channelShape.lineTo(0.5, -0.5);
    channelShape.lineTo(0.44, 0.46);
    channelShape.lineTo(0.30, 0.46);
    channelShape.lineTo(0.26, -0.14);
    channelShape.lineTo(-0.26, -0.14);
    channelShape.lineTo(-0.30, 0.46);
    channelShape.lineTo(-0.44, 0.46);
    channelShape.closePath();
    const irrigationChannelGeo = new THREE.ExtrudeGeometry(channelShape, {
      depth: 1,
      bevelEnabled: false,
      steps: 1,
    });
    irrigationChannelGeo.translate(0, 0, -0.5);
    irrigationChannelGeo.computeVertexNormals();

    const wallMat = new THREE.MeshStandardMaterial({
      map: stoneMasonry.map,
      normalMap: stoneMasonry.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      color: '#ffffff',
      roughness: 0.94,
    });
    const concreteWallMat = new THREE.MeshStandardMaterial({
      map: concreteTex,
      normalMap: concreteNormal,
      normalScale: new THREE.Vector2(0.38, 0.38),
      color: '#ffffff',
      roughness: 0.91,
    });
    const wallCapMat = new THREE.MeshStandardMaterial({
      map: concreteTex,
      normalMap: concreteNormal,
      normalScale: new THREE.Vector2(0.32, 0.32),
      color: '#aba49a',
      roughness: 0.9,
    });
    const fenceWoodMat = new THREE.MeshStandardMaterial({
      map: fenceWoodTex.map,
      normalMap: fenceWoodTex.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      color: '#ffffff',
      roughness: 0.89,
    });
    const gateIronMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.5,
      metalness: 0.72,
    });
    const fenceWireMat = new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      roughness: 0.44,
      metalness: 0.65,
    });
    const footpathMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.92,
    });
    const cropSoilMat = new THREE.MeshStandardMaterial({
      color: '#4e3b2b',
      roughness: 0.96,
    });
    const cropPlantMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.86,
    });
    const hedgeMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.88,
    });
    const irrigationBedMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.94,
    });
    const irrigationWaterMat = new THREE.MeshStandardMaterial({
      color: '#2c5b52',
      roughness: 0.22,
      metalness: 0.14,
    });

    const pooledGeos = new Map<string, THREE.BufferGeometry>();
    const getGeo = (key: string, factory: () => THREE.BufferGeometry): THREE.BufferGeometry => {
      const existing = pooledGeos.get(key);
      if (existing) return existing;
      const g = factory();
      pooledGeos.set(key, g);
      return g;
    };
    const geo: PropGeoPool = {
      box: (w, h, d) => getGeo(`b:${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)}`, () => new THREE.BoxGeometry(w, h, d)),
      cyl: (rt, rb, h, seg = 8) =>
        getGeo(
          `c:${rt.toFixed(3)},${rb.toFixed(3)},${h.toFixed(3)},${seg}`,
          () => new THREE.CylinderGeometry(rt, rb, h, seg),
        ),
      cone: (r, h, seg = 8) =>
        getGeo(`cn:${r.toFixed(3)},${h.toFixed(3)},${seg}`, () => new THREE.ConeGeometry(r, h, seg)),
      sphere: (r, ws = 8, hs = 8) =>
        getGeo(`sp:${r.toFixed(3)},${ws},${hs}`, () => new THREE.SphereGeometry(r, ws, hs)),
      plane: (w, h) => getGeo(`pl:${w.toFixed(3)},${h.toFixed(3)}`, () => new THREE.PlaneGeometry(w, h)),
      capsule: (r, len, capSeg = 4, radSeg = 8) =>
        getGeo(
          `cp:${r.toFixed(3)},${len.toFixed(3)},${capSeg},${radSeg}`,
          () => new THREE.CapsuleGeometry(r, len, capSeg, radSeg),
        ),
    };

    const pooledStdMats = new Map<string, THREE.MeshStandardMaterial>();
    const getStdMat = (
      color: string,
      roughness = 0.85,
      metalness = 0.0,
    ): THREE.MeshStandardMaterial => {
      const key = `${color}_${roughness}_${metalness}`;
      const existing = pooledStdMats.get(key);
      if (existing) return existing;
      const mat = new THREE.MeshStandardMaterial({ color, roughness, metalness });
      pooledStdMats.set(key, mat);
      return mat;
    };

    const propBatchPoolMap = new Map<string, PropBatchSlot[]>();
    const propBatchPool = (key: string, builder: (b: PropSlotBatcher) => void): PropBatchSlot[] => {
      let slots = propBatchPoolMap.get(key);
      if (!slots) {
        const b = new PropSlotBatcher();
        builder(b);
        slots = b.build();
        propBatchPoolMap.set(key, slots);
      }
      return slots;
    };

    return {
      birdGeo,
      birdMat,
      birdTimeUniform,
      boatHullGeo,
      boatCanopyGeo,
      boatWoodMat,
      boatBambooMat,
      boatRopeMat,
      lotusPadGeo,
      lotusPadMat,
      lotusBloomGeo,
      lotusBloomMat,
      vehicleShared,
      unitBoxGeo,
      wallCapGeo,
      pierCapGeo,
      fencePostGeo,
      gatePostGeo,
      picketGeo,
      slabGeo,
      cropSoilGeo,
      bushGeo,
      irrigationChannelGeo,
      wallMat,
      concreteWallMat,
      wallCapMat,
      fenceWoodMat,
      gateIronMat,
      fenceWireMat,
      footpathMat,
      cropSoilMat,
      cropPlantMat,
      hedgeMat,
      irrigationBedMat,
      irrigationWaterMat,
      stoneMasonry,
      getStdMat,
      geo,
      propBatchPool,
      dispose: () => {
        birdGeo.dispose();
        birdMat.dispose();
        boatHullGeo.dispose();
        boatCanopyGeo.dispose();
        boatWoodMat.dispose();
        boatBambooMat.dispose();
        boatRopeMat.dispose();
        lotusPadGeo.dispose();
        lotusPadMat.dispose();
        lotusBloomGeo.dispose();
        lotusBloomMat.dispose();
        vehicleShared.dispose();
        stoneMasonry.release();
        fenceWoodTex.map.dispose();
        fenceWoodTex.normalMap.dispose();
        concreteHandle.release();
        concreteNormalHandle.release();
        unitBoxGeo.dispose();
        wallCapGeo.dispose();
        pierCapGeo.dispose();
        fencePostGeo.dispose();
        gatePostGeo.dispose();
        picketGeo.dispose();
        slabGeo.dispose();
        cropSoilGeo.dispose();
        bushGeo.dispose();
        irrigationChannelGeo.dispose();
        wallMat.dispose();
        concreteWallMat.dispose();
        wallCapMat.dispose();
        fenceWoodMat.dispose();
        gateIronMat.dispose();
        fenceWireMat.dispose();
        footpathMat.dispose();
        cropSoilMat.dispose();
        cropPlantMat.dispose();
        hedgeMat.dispose();
        irrigationBedMat.dispose();
        irrigationWaterMat.dispose();
        pooledStdMats.forEach((m) => m.dispose());
        pooledStdMats.clear();
        pooledGeos.forEach((g) => g.dispose());
        pooledGeos.clear();
        propBatchPoolMap.forEach((slots) => slots.forEach((sl) => sl.geo.dispose()));
        propBatchPoolMap.clear();
      },
    };
  }, [birdUnits, isMobile]);

  useEffect(() => {
    birdTimeUniformRef.current = resources.birdTimeUniform;
    return () => {
      birdTimeUniformRef.current = null;
      resources.dispose();
    };
  }, [resources]);

  // Populate static pond lotus pads, blooms, stone walls, fences, gates, footpaths, crops & hedges before frame 0
  useLayoutEffect(() => {
    if (birdInstRef.current) {
      birdInstRef.current.count = 0;
      if (worldProps.birdFlocks.length > 0) {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (let i = 0; i < worldProps.birdFlocks.length; i++) {
          const fl = worldProps.birdFlocks[i];
          const r = fl.orbitRadius + 24;
          if (fl.center[0] - r < minX) minX = fl.center[0] - r;
          if (fl.center[0] + r > maxX) maxX = fl.center[0] + r;
          if (fl.center[1] - 12 < minY) minY = fl.center[1] - 12;
          if (fl.center[1] + 12 > maxY) maxY = fl.center[1] + 12;
          if (fl.center[2] - r < minZ) minZ = fl.center[2] - r;
          if (fl.center[2] + r > maxZ) maxZ = fl.center[2] + r;
        }
        const cx = (minX + maxX) * 0.5;
        const cy = (minY + maxY) * 0.5;
        const cz = (minZ + maxZ) * 0.5;
        const rad = Math.hypot(maxX - cx, maxY - cy, maxZ - cz);
        birdInstRef.current.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), rad);
      }
    }

    const padMesh = lotusPadInstRef.current;
    if (padMesh && worldProps.lotusPads.length > 0) {
      for (let i = 0; i < worldProps.lotusPads.length; i++) {
        const lp = worldProps.lotusPads[i];
        dummyObj.position.set(lp.position[0], lp.position[1], lp.position[2]);
        dummyObj.rotation.set(0, lp.rotationY, 0);
        dummyObj.scale.setScalar(lp.scale);
        dummyObj.updateMatrix();
        padMesh.setMatrixAt(i, dummyObj.matrix);
      }
      padMesh.instanceMatrix.needsUpdate = true;
      padMesh.computeBoundingSphere();
    }

    const bloomMesh = lotusBloomInstRef.current;
    if (bloomMesh && bloomPads.length > 0) {
      const col = new THREE.Color();
      for (let i = 0; i < bloomPads.length; i++) {
        const lp = bloomPads[i];
        dummyObj.position.set(lp.position[0], lp.position[1] + 0.02, lp.position[2]);
        dummyObj.rotation.set(0, lp.rotationY, 0);
        dummyObj.scale.setScalar(lp.scale);
        dummyObj.updateMatrix();
        bloomMesh.setMatrixAt(i, dummyObj.matrix);
        col.setRGB(lp.bloomTint[0], lp.bloomTint[1], lp.bloomTint[2]);
        bloomMesh.setColorAt(i, col);
      }
      bloomMesh.instanceMatrix.needsUpdate = true;
      if (bloomMesh.instanceColor) bloomMesh.instanceColor.needsUpdate = true;
      bloomMesh.computeBoundingSphere();
    }

    const col = new THREE.Color();
    const wallMesh = wallInstRef.current;
    if (wallMesh && stoneWalls.length > 0) {
      for (let i = 0; i < stoneWalls.length; i++) {
        const bw = stoneWalls[i];
        dummyObj.position.set(bw.position[0], bw.position[1] - 0.08, bw.position[2]);
        dummyObj.rotation.set(bw.pitchX, bw.rotationY, 0, 'YXZ');
        dummyObj.scale.set(bw.width, bw.height + 0.28, bw.length);
        dummyObj.updateMatrix();
        wallMesh.setMatrixAt(i, dummyObj.matrix);
        col.setRGB(
          Math.min(1, bw.tint[0] * 1.45),
          Math.min(1, bw.tint[1] * 1.45),
          Math.min(1, bw.tint[2] * 1.45),
        );
        wallMesh.setColorAt(i, col);
      }
      wallMesh.instanceMatrix.needsUpdate = true;
      if (wallMesh.instanceColor) wallMesh.instanceColor.needsUpdate = true;
      wallMesh.computeBoundingSphere();
    }

    const cWallMesh = concreteWallInstRef.current;
    if (cWallMesh && concreteWalls.length > 0) {
      for (let i = 0; i < concreteWalls.length; i++) {
        const bw = concreteWalls[i];
        dummyObj.position.set(bw.position[0], bw.position[1] - 0.08, bw.position[2]);
        dummyObj.rotation.set(bw.pitchX, bw.rotationY, 0, 'YXZ');
        dummyObj.scale.set(bw.width, bw.height + 0.28, bw.length);
        dummyObj.updateMatrix();
        cWallMesh.setMatrixAt(i, dummyObj.matrix);
        col.setRGB(bw.tint[0], bw.tint[1], bw.tint[2]);
        cWallMesh.setColorAt(i, col);
      }
      cWallMesh.instanceMatrix.needsUpdate = true;
      if (cWallMesh.instanceColor) cWallMesh.instanceColor.needsUpdate = true;
      cWallMesh.computeBoundingSphere();
    }

    const capMesh = wallCapInstRef.current;
    if (capMesh && worldProps.boundaryWalls.length > 0) {
      for (let i = 0; i < worldProps.boundaryWalls.length; i++) {
        const bw = worldProps.boundaryWalls[i];
        dummyObj.position.set(bw.position[0], bw.position[1] + bw.height * 0.5 + 0.07, bw.position[2]);
        dummyObj.rotation.set(bw.pitchX, bw.rotationY, 0, 'YXZ');
        dummyObj.scale.set(bw.width + 0.11, 0.11, bw.length + 0.04);
        dummyObj.updateMatrix();
        capMesh.setMatrixAt(i, dummyObj.matrix);
      }
      capMesh.instanceMatrix.needsUpdate = true;
      capMesh.computeBoundingSphere();
    }

    const pierMesh = wallPierInstRef.current;
    const pierCapMesh = wallPierCapInstRef.current;
    if (pierMesh && pierCapMesh && wallPiers.length > 0) {
      for (let i = 0; i < wallPiers.length; i++) {
        const pr = wallPiers[i];
        dummyObj.position.set(pr.x, pr.y - 0.08, pr.z);
        dummyObj.rotation.set(0, pr.rotY, 0);
        dummyObj.scale.set(pr.w, pr.h + 0.34, pr.w);
        dummyObj.updateMatrix();
        pierMesh.setMatrixAt(i, dummyObj.matrix);
        col.setRGB(
          Math.min(1, pr.tint[0] * (pr.isConcrete ? 1.0 : 1.35)),
          Math.min(1, pr.tint[1] * (pr.isConcrete ? 1.0 : 1.35)),
          Math.min(1, pr.tint[2] * (pr.isConcrete ? 1.0 : 1.35)),
        );
        pierMesh.setColorAt(i, col);

        dummyObj.position.set(pr.x, pr.y + pr.h * 0.5 + 0.15, pr.z);
        dummyObj.rotation.set(0, pr.rotY, 0);
        dummyObj.scale.set(pr.w * 0.92, 1.0, pr.w * 0.92);
        dummyObj.updateMatrix();
        pierCapMesh.setMatrixAt(i, dummyObj.matrix);
      }
      pierMesh.instanceMatrix.needsUpdate = true;
      if (pierMesh.instanceColor) pierMesh.instanceColor.needsUpdate = true;
      pierMesh.computeBoundingSphere();
      pierCapMesh.instanceMatrix.needsUpdate = true;
      pierCapMesh.computeBoundingSphere();
    }

    const postMesh = fencePostInstRef.current;
    if (postMesh && fencePosts.length > 0) {
      for (let i = 0; i < fencePosts.length; i++) {
        const fp = fencePosts[i];
        col.setRGB(fp.tint[0], fp.tint[1], fp.tint[2]);
        dummyObj.position.set(fp.x, fp.y, fp.z);
        dummyObj.rotation.set(0, fp.rotY, 0);
        dummyObj.scale.set(fp.thickness, fp.h, fp.thickness);
        dummyObj.updateMatrix();
        postMesh.setMatrixAt(i, dummyObj.matrix);
        postMesh.setColorAt(i, col);
      }
      postMesh.instanceMatrix.needsUpdate = true;
      if (postMesh.instanceColor) postMesh.instanceColor.needsUpdate = true;
      postMesh.computeBoundingSphere();
    }

    const railMesh = woodRailInstRef.current;
    if (railMesh && (woodRailSegments.length > 0 || woodPicketSegments.length > 0)) {
      let rIdx = 0;
      for (let i = 0; i < woodRailSegments.length; i++) {
        const fn = woodRailSegments[i];
        col.setRGB(fn.tint[0], fn.tint[1], fn.tint[2]);
        for (const ry of [0.30, 0.60, 0.90]) {
          dummyObj.position.set(fn.position[0], fn.position[1] + ry, fn.position[2]);
          dummyObj.rotation.set(fn.pitchX, fn.rotationY, 0, 'YXZ');
          dummyObj.scale.set(0.055, 0.075, fn.length);
          dummyObj.updateMatrix();
          railMesh.setMatrixAt(rIdx, dummyObj.matrix);
          railMesh.setColorAt(rIdx, col);
          rIdx++;
        }
      }
      for (let i = 0; i < woodPicketSegments.length; i++) {
        const fn = woodPicketSegments[i];
        col.setRGB(fn.tint[0], fn.tint[1], fn.tint[2]);
        for (const ry of [0.32, 0.74]) {
          dummyObj.position.set(fn.position[0], fn.position[1] + ry, fn.position[2]);
          dummyObj.rotation.set(fn.pitchX, fn.rotationY, 0, 'YXZ');
          dummyObj.scale.set(0.05, 0.065, fn.length);
          dummyObj.updateMatrix();
          railMesh.setMatrixAt(rIdx, dummyObj.matrix);
          railMesh.setColorAt(rIdx, col);
          rIdx++;
        }
      }
      railMesh.instanceMatrix.needsUpdate = true;
      if (railMesh.instanceColor) railMesh.instanceColor.needsUpdate = true;
      railMesh.computeBoundingSphere();
    }

    const picketMesh = picketInstRef.current;
    if (picketMesh && picketSlats.length > 0) {
      for (let i = 0; i < picketSlats.length; i++) {
        const pk = picketSlats[i];
        col.setRGB(pk.tint[0], pk.tint[1], pk.tint[2]);
        dummyObj.position.set(pk.x, pk.y, pk.z);
        dummyObj.rotation.set(0, pk.rotY, 0);
        dummyObj.scale.set(1, pk.h, 1);
        dummyObj.updateMatrix();
        picketMesh.setMatrixAt(i, dummyObj.matrix);
        picketMesh.setColorAt(i, col);
      }
      picketMesh.instanceMatrix.needsUpdate = true;
      if (picketMesh.instanceColor) picketMesh.instanceColor.needsUpdate = true;
      picketMesh.computeBoundingSphere();
    }

    const wireMesh = wireInstRef.current;
    if (wireMesh && wirePostSegments.length > 0) {
      let wIdx = 0;
      for (let i = 0; i < wirePostSegments.length; i++) {
        const fn = wirePostSegments[i];
        for (const wy of [0.24, 0.48, 0.72, 0.96]) {
          dummyObj.position.set(fn.position[0], fn.position[1] + wy, fn.position[2]);
          dummyObj.rotation.set(fn.pitchX, fn.rotationY, 0, 'YXZ');
          dummyObj.scale.set(0.018, 0.018, fn.length);
          dummyObj.updateMatrix();
          wireMesh.setMatrixAt(wIdx, dummyObj.matrix);
          wIdx++;
        }
      }
      wireMesh.instanceMatrix.needsUpdate = true;
      wireMesh.computeBoundingSphere();
    }

    const gpMesh = gatePostInstRef.current;
    const gbMesh = gateBarInstRef.current;
    const ghMesh = gateHingeInstRef.current;
    if (gpMesh && gbMesh && ghMesh && worldProps.woodGates.length > 0) {
      let gpIdx = 0;
      let gbIdx = 0;
      let ghIdx = 0;
      for (let i = 0; i < worldProps.woodGates.length; i++) {
        const gt = worldProps.woodGates[i];
        const cosY = Math.cos(gt.rotationY);
        const sinY = Math.sin(gt.rotationY);
        col.setRGB(gt.tint[0], gt.tint[1], gt.tint[2]);
        for (const side of [-1, 1] as const) {
          const lx = side * (gt.width * 0.5 + 0.08);
          dummyObj.position.set(
            gt.position[0] + lx * cosY,
            gt.position[1] + 0.62,
            gt.position[2] - lx * sinY,
          );
          dummyObj.rotation.set(0, gt.rotationY, 0);
          dummyObj.scale.set(0.15, 1.44, 0.15);
          dummyObj.updateMatrix();
          gpMesh.setMatrixAt(gpIdx, dummyObj.matrix);
          gpMesh.setColorAt(gpIdx, col);
          gpIdx++;
        }
        // Horizontal bars & angled gate brace
        for (const [by, bzRot] of [
          [0.28, 0],
          [0.60, 0],
          [0.94, 0],
          [0.61, 0.22],
        ] as const) {
          dummyObj.position.set(gt.position[0], gt.position[1] + by, gt.position[2]);
          dummyObj.rotation.set(0, gt.rotationY, bzRot, 'YXZ');
          dummyObj.scale.set(gt.width * 0.96, 0.08, 0.065);
          dummyObj.updateMatrix();
          gbMesh.setMatrixAt(gbIdx, dummyObj.matrix);
          gbMesh.setColorAt(gbIdx, col);
          gbIdx++;
        }
        // Wrought iron hinge straps on left gate post
        const hingeLx = -(gt.width * 0.42);
        for (const hy of [0.28, 0.94]) {
          dummyObj.position.set(
            gt.position[0] + hingeLx * cosY,
            gt.position[1] + hy,
            gt.position[2] - hingeLx * sinY,
          );
          dummyObj.rotation.set(0, gt.rotationY, 0);
          dummyObj.scale.set(0.32, 0.045, 0.082);
          dummyObj.updateMatrix();
          ghMesh.setMatrixAt(ghIdx, dummyObj.matrix);
          ghIdx++;
        }
      }
      gpMesh.instanceMatrix.needsUpdate = true;
      if (gpMesh.instanceColor) gpMesh.instanceColor.needsUpdate = true;
      gpMesh.computeBoundingSphere();
      gbMesh.instanceMatrix.needsUpdate = true;
      if (gbMesh.instanceColor) gbMesh.instanceColor.needsUpdate = true;
      gbMesh.computeBoundingSphere();
      ghMesh.instanceMatrix.needsUpdate = true;
      ghMesh.computeBoundingSphere();
    }

    const fpMesh = footpathInstRef.current;
    if (fpMesh && worldProps.footpathSlabs.length > 0) {
      for (let i = 0; i < worldProps.footpathSlabs.length; i++) {
        const fs = worldProps.footpathSlabs[i];
        dummyObj.position.set(fs.position[0], fs.position[1], fs.position[2]);
        dummyObj.rotation.set(fs.rotationX, fs.rotationY, fs.rotationZ, 'YXZ');
        dummyObj.scale.set(fs.scale[0], fs.scale[1], fs.scale[2]);
        dummyObj.updateMatrix();
        fpMesh.setMatrixAt(i, dummyObj.matrix);
        col.setRGB(fs.tint[0], fs.tint[1], fs.tint[2]);
        fpMesh.setColorAt(i, col);
      }
      fpMesh.instanceMatrix.needsUpdate = true;
      if (fpMesh.instanceColor) fpMesh.instanceColor.needsUpdate = true;
      fpMesh.computeBoundingSphere();
    }

    const csMesh = cropSoilInstRef.current;
    if (csMesh && worldProps.cropRows.length > 0) {
      for (let i = 0; i < worldProps.cropRows.length; i++) {
        const cr = worldProps.cropRows[i];
        dummyObj.position.set(cr.position[0], cr.position[1], cr.position[2]);
        dummyObj.rotation.set(cr.pitchX, cr.rotationY, 0, 'YXZ');
        dummyObj.scale.set(cr.scale[0] * 1.15, cr.scale[1], cr.scale[2]);
        dummyObj.updateMatrix();
        csMesh.setMatrixAt(i, dummyObj.matrix);
      }
      csMesh.instanceMatrix.needsUpdate = true;
      csMesh.computeBoundingSphere();
    }

    const cpMesh = cropPlantInstRef.current;
    if (cpMesh && cropPlantTufts.length > 0) {
      for (let i = 0; i < cropPlantTufts.length; i++) {
        const cp = cropPlantTufts[i];
        dummyObj.position.set(cp.x, cp.y, cp.z);
        dummyObj.rotation.set(0, cp.rotY, 0);
        dummyObj.scale.set(cp.sx, cp.sy, cp.sz);
        dummyObj.updateMatrix();
        cpMesh.setMatrixAt(i, dummyObj.matrix);
        col.setRGB(cp.tint[0], cp.tint[1], cp.tint[2]);
        cpMesh.setColorAt(i, col);
      }
      cpMesh.instanceMatrix.needsUpdate = true;
      if (cpMesh.instanceColor) cpMesh.instanceColor.needsUpdate = true;
      cpMesh.computeBoundingSphere();
    }

    const hgMesh = hedgeInstRef.current;
    if (hgMesh && hedgeClumps.length > 0) {
      for (let i = 0; i < hedgeClumps.length; i++) {
        const hc = hedgeClumps[i];
        dummyObj.position.set(hc.x, hc.y, hc.z);
        dummyObj.rotation.set(0, hc.rotY, 0);
        dummyObj.scale.set(hc.sx, hc.sy, hc.sz);
        dummyObj.updateMatrix();
        hgMesh.setMatrixAt(i, dummyObj.matrix);
        col.setRGB(hc.tint[0], hc.tint[1], hc.tint[2]);
        hgMesh.setColorAt(i, col);
      }
      hgMesh.instanceMatrix.needsUpdate = true;
      if (hgMesh.instanceColor) hgMesh.instanceColor.needsUpdate = true;
      hgMesh.computeBoundingSphere();
    }

    const irBedMesh = irrigationBedInstRef.current;
    const irWaterMesh = irrigationWaterInstRef.current;
    if (irBedMesh && irWaterMesh && worldProps.irrigationChannels.length > 0) {
      for (let i = 0; i < worldProps.irrigationChannels.length; i++) {
        const ic = worldProps.irrigationChannels[i];
        const bedH = ic.style === 'bamboo-trough' ? 0.24 : 0.28;
        dummyObj.position.set(ic.position[0], ic.position[1], ic.position[2]);
        dummyObj.rotation.set(ic.pitchX, ic.rotationY, 0, 'YXZ');
        dummyObj.scale.set(ic.width, bedH, ic.length);
        dummyObj.updateMatrix();
        irBedMesh.setMatrixAt(i, dummyObj.matrix);
        col.setRGB(ic.tint[0], ic.tint[1], ic.tint[2]);
        irBedMesh.setColorAt(i, col);

        dummyObj.position.set(ic.position[0], ic.position[1] + 0.02, ic.position[2]);
        dummyObj.rotation.set(ic.pitchX, ic.rotationY, 0, 'YXZ');
        dummyObj.scale.set(ic.width * 0.56, 0.04, ic.length * 0.98);
        dummyObj.updateMatrix();
        irWaterMesh.setMatrixAt(i, dummyObj.matrix);
      }
      irBedMesh.instanceMatrix.needsUpdate = true;
      if (irBedMesh.instanceColor) irBedMesh.instanceColor.needsUpdate = true;
      irBedMesh.computeBoundingSphere();
      irWaterMesh.instanceMatrix.needsUpdate = true;
      irWaterMesh.computeBoundingSphere();
    }
  }, [
    worldProps.lotusPads,
    bloomPads,
    worldProps.boundaryWalls,
    stoneWalls,
    concreteWalls,
    wallPiers,
    worldProps.fences,
    fencePosts,
    woodRailSegments,
    woodPicketSegments,
    picketSlats,
    wirePostSegments,
    worldProps.woodGates,
    worldProps.footpathSlabs,
    worldProps.cropRows,
    cropPlantTufts,
    hedgeClumps,
    worldProps.irrigationChannels,
    worldProps.birdFlocks,
    dummyObj,
  ]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    if (birdTimeUniformRef.current) birdTimeUniformRef.current.value += dt;

    const tel = telemetryRef.current;
    const px = tel ? tel.position[0] : 0;
    const pz = tel ? tel.position[2] : 0;

    // 1. Sector windowing for roadside props, parked vehicles & wildlife
    const sx = Math.floor(px / sectorSize);
    const sz = Math.floor(pz / sectorSize);
    const prevS = activeSectorRef.current;
    if (prevS[0] !== sx || prevS[1] !== sz) {
      activeSectorRef.current = [sx, sz];
      setActiveSector([sx, sz]);
    }

    // 2. Sky bird flocks circling gently overhead (throttled ~15Hz mobile, ~28Hz desktop)
    birdUpdateTimerRef.current += dt;
    const shouldUpdateBirds = birdUpdateTimerRef.current >= (isMobile ? 0.065 : 0.035);
    const birdMesh = birdInstRef.current;
    if (shouldUpdateBirds && birdMesh && birdUnits.length > 0) {
      birdUpdateTimerRef.current = 0;
      for (let i = 0; i < birdUnits.length; i++) {
        const bu = birdUnits[i];
        const fl = worldProps.birdFlocks[bu.flockIdx];
        const ang = t * fl.speed + fl.phase;
        const fx = fl.center[0] + Math.cos(ang) * fl.orbitRadius;
        const fz = fl.center[2] + Math.sin(ang) * fl.orbitRadius;
        const fy = fl.center[1] + Math.sin(t * 0.45 + fl.phase) * 2.4;

        // Tangent heading around orbit
        const tx = -Math.sin(ang);
        const tz = Math.cos(ang);
        const rx = -tz;
        const rz = tx;
        const bx = fx + rx * bu.localOffset[0] + tx * bu.localOffset[2];
        const by = fy + bu.localOffset[1] + Math.sin(t * 1.4 + bu.phase) * 0.35;
        const bz = fz + rz * bu.localOffset[0] + tz * bu.localOffset[2];

        dummyObj.position.set(bx, by, bz);
        dummyObj.rotation.set(0, Math.atan2(tx, tz), Math.sin(t * 0.8 + bu.phase) * 0.12);
        dummyObj.scale.setScalar(bu.scale);
        dummyObj.updateMatrix();
        birdMesh.setMatrixAt(i, dummyObj.matrix);
      }
      birdMesh.count = birdUnits.length;
      birdMesh.instanceMatrix.needsUpdate = true;
    }

    // 3. Gentle rocking for nearby moored river boats
    const boatVisSq = isMobile ? 300 * 300 : 450 * 450;
    for (let i = 0; i < boatPosArr.length; i++) {
      const grp = boatGroupRefs.current[i];
      if (!grp) continue;
      const dx = boatPosArr[i][0] - px;
      const dz = boatPosArr[i][1] - pz;
      if (dx * dx + dz * dz > boatVisSq) continue;
      grp.position.y = worldProps.riverBoats[i].position[1] + Math.sin(t * 1.6 + i * 1.3) * 0.035;
      grp.rotation.z = Math.sin(t * 1.2 + i * 0.9) * 0.032;
      grp.rotation.x = Math.cos(t * 1.4 + i * 1.7) * 0.018;
    }

    // 4. Subtle wildlife head-nodding/pecking when nearby
    const wildlifeSq = isMobile ? 180 * 180 : 260 * 260;
    for (let i = 0; i < wildlifeBaseArr.length; i++) {
      const head = wildlifeHeadRefs.current[i];
      if (!head) continue;
      const [wx, wz, phase, kind] = wildlifeBaseArr[i];
      const dx = wx - px;
      const dz = wz - pz;
      if (dx * dx + dz * dz > wildlifeSq) continue;
      if (kind === 'egret') {
        head.rotation.x = Math.max(0, Math.sin(t * 1.3 + phase)) * 0.42;
      } else if (kind === 'cattle' || kind === 'rhino') {
        head.rotation.x = 0.25 + Math.sin(t * 0.9 + phase) * 0.22;
      } else {
        head.rotation.y = Math.sin(t * 0.7 + phase) * 0.16;
      }
    }
  });

  const castStructuralShadows = !isMobile && (graphicsQuality === 'high' || graphicsQuality === 'ultra');

  return (
    <group>
      {/* 1. Sky Bird Flocks */}
      {birdUnits.length > 0 && (
        <instancedMesh
          ref={birdInstRef}
          args={[resources.birdGeo, resources.birdMat, birdUnits.length]}
        />
      )}

      {/* 4. Floating Water Lilies & Lotus Blooms on Village Ponds (Pukhuri) */}
      {worldProps.lotusPads.length > 0 && (
        <instancedMesh
          ref={lotusPadInstRef}
          args={[resources.lotusPadGeo, resources.lotusPadMat, worldProps.lotusPads.length]}
          receiveShadow
        />
      )}
      {bloomPads.length > 0 && (
        <instancedMesh
          ref={lotusBloomInstRef}
          args={[resources.lotusBloomGeo, resources.lotusBloomMat, bloomPads.length]}
        />
      )}

      {/* 4b. Courtyard Stone & Concrete Boundary Walls, Corner Piers, Wood/Picket/Wire Fences, Gates, Flagstone Footpaths & Cultivated Crop Plots */}
      {stoneWalls.length > 0 && (
        <instancedMesh
          ref={wallInstRef}
          args={[resources.unitBoxGeo, resources.wallMat, stoneWalls.length]}
          castShadow={castStructuralShadows}
          receiveShadow
        />
      )}
      {concreteWalls.length > 0 && (
        <instancedMesh
          ref={concreteWallInstRef}
          args={[resources.unitBoxGeo, resources.concreteWallMat, concreteWalls.length]}
          castShadow={castStructuralShadows}
          receiveShadow
        />
      )}
      {worldProps.boundaryWalls.length > 0 && (
        <instancedMesh
          ref={wallCapInstRef}
          args={[resources.wallCapGeo, resources.wallCapMat, worldProps.boundaryWalls.length]}
          castShadow={false}
          receiveShadow
        />
      )}
      {wallPiers.length > 0 && (
        <>
          <instancedMesh
            ref={wallPierInstRef}
            args={[resources.unitBoxGeo, resources.wallMat, wallPiers.length]}
            castShadow={castStructuralShadows}
            receiveShadow
          />
          <instancedMesh
            ref={wallPierCapInstRef}
            args={[resources.pierCapGeo, resources.wallCapMat, wallPiers.length]}
            castShadow={false}
            receiveShadow
          />
        </>
      )}
      {fencePosts.length > 0 && (
        <instancedMesh
          ref={fencePostInstRef}
          args={[resources.fencePostGeo, resources.fenceWoodMat, fencePosts.length]}
          castShadow={false}
        />
      )}
      {woodRailSegments.length * 3 + woodPicketSegments.length * 2 > 0 && (
        <instancedMesh
          ref={woodRailInstRef}
          args={[
            resources.unitBoxGeo,
            resources.fenceWoodMat,
            woodRailSegments.length * 3 + woodPicketSegments.length * 2,
          ]}
          castShadow={false}
        />
      )}
      {picketSlats.length > 0 && (
        <instancedMesh
          ref={picketInstRef}
          args={[resources.picketGeo, resources.fenceWoodMat, picketSlats.length]}
          castShadow={false}
        />
      )}
      {wirePostSegments.length > 0 && (
        <instancedMesh
          ref={wireInstRef}
          args={[resources.unitBoxGeo, resources.fenceWireMat, wirePostSegments.length * 4]}
        />
      )}
      {worldProps.woodGates.length > 0 && (
        <>
          <instancedMesh
            ref={gatePostInstRef}
            args={[resources.gatePostGeo, resources.fenceWoodMat, worldProps.woodGates.length * 2]}
            castShadow={castStructuralShadows}
          />
          <instancedMesh
            ref={gateBarInstRef}
            args={[resources.unitBoxGeo, resources.fenceWoodMat, worldProps.woodGates.length * 4]}
            castShadow={false}
          />
          <instancedMesh
            ref={gateHingeInstRef}
            args={[resources.unitBoxGeo, resources.gateIronMat, worldProps.woodGates.length * 2]}
          />
        </>
      )}
      {worldProps.footpathSlabs.length > 0 && (
        <instancedMesh
          ref={footpathInstRef}
          args={[resources.slabGeo, resources.footpathMat, worldProps.footpathSlabs.length]}
          receiveShadow
        />
      )}
      {worldProps.cropRows.length > 0 && (
        <instancedMesh
          ref={cropSoilInstRef}
          args={[resources.cropSoilGeo, resources.cropSoilMat, worldProps.cropRows.length]}
          receiveShadow
        />
      )}
      {cropPlantTufts.length > 0 && (
        <instancedMesh
          ref={cropPlantInstRef}
          args={[resources.bushGeo, resources.cropPlantMat, cropPlantTufts.length]}
          castShadow={false}
          receiveShadow
        />
      )}
      {hedgeClumps.length > 0 && (
        <instancedMesh
          ref={hedgeInstRef}
          args={[resources.bushGeo, resources.hedgeMat, hedgeClumps.length]}
          castShadow={false}
          receiveShadow
        />
      )}
      {worldProps.irrigationChannels.length > 0 && (
        <>
          <instancedMesh
            ref={irrigationBedInstRef}
            args={[
              resources.irrigationChannelGeo,
              resources.irrigationBedMat,
              worldProps.irrigationChannels.length,
            ]}
            castShadow={false}
            receiveShadow
          />
          <instancedMesh
            ref={irrigationWaterInstRef}
            args={[
              resources.unitBoxGeo,
              resources.irrigationWaterMat,
              worldProps.irrigationChannels.length,
            ]}
            castShadow={false}
          />
        </>
      )}

      {/* 5. Sector-Windowed Roadside Props, Parked Vehicles, Moored Boats & Waterfront/Distant Wildlife */}
      {visibleSectorBuckets.map((bucket) => (
        <group key={`living-sector-${bucket.key}`}>
          {bucket.props.map(({ item, idx }) => (
            <RoadsidePropModel
              key={`rp-${idx}`}
              p={item}
              getStdMat={resources.getStdMat}
              geo={resources.geo}
              propBatchPool={resources.propBatchPool}
              castShadow={castStructuralShadows}
            />
          ))}
          {bucket.vehicles.map(({ item, idx }) => (
            <group key={`pv-${idx}`} position={item.position} rotation={[0, item.rotationY, 0]}>
              <group rotation={[item.pitchX ?? 0, 0, item.rollZ ?? 0]}>
                <DetailedVehicleMesh
                  kind={item.kind}
                  primaryColor={item.primaryColor}
                  secondaryColor={item.secondaryColor}
                  shadowSize={getParkedShadowSize(item.kind)}
                  shared={resources.vehicleShared}
                  withRider={false}
                />
              </group>
            </group>
          ))}
          {bucket.wildlife.map(({ item, idx }) => (
            <WildlifeModel
              key={`wl-${idx}`}
              w={item}
              getStdMat={resources.getStdMat}
              geo={resources.geo}
              castShadow={castStructuralShadows}
              registerHead={(g) => {
                wildlifeHeadRefs.current[idx] = g;
              }}
            />
          ))}
          {bucket.boats.map(({ item, idx }) => (
            <RiverBoatModel
              key={`boat-${idx}`}
              boat={item}
              hullGeo={resources.boatHullGeo}
              canopyGeo={resources.boatCanopyGeo}
              woodMat={resources.boatWoodMat}
              bambooMat={resources.boatBambooMat}
              ropeMat={resources.boatRopeMat}
              getStdMat={resources.getStdMat}
              geo={resources.geo}
              castShadow={castStructuralShadows}
              registerBoat={(g) => {
                boatGroupRefs.current[idx] = g;
              }}
            />
          ))}
        </group>
      ))}
    </group>
  );
}
