'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { LANDMARK_T, roadSpline } from '@/src/world/roadSpline';
import {
  getSpeedBreakerPlacements,
  shouldHaveGuardrailOnRoad,
} from '@/src/world/terrainGeometry';
import {
  buildRoadMeshData,
  buildRoadVergeGeometry,
  getWorldPropsData,
  type ElectricPolePlacement,
  type IndianSignKind,
} from '@/src/world/worldData';
import {
  createConcreteTexture,
  createCrosswalkTexture,
  createRoadTextures,
  createSignTexture,
} from '@/src/systems/proceduralTextures';

function buildGuardrailBeams(): THREE.BufferGeometry {
  const vertices: number[] = [];
  const indices: number[] = [];

  const profile = [
    { y: 0.42, inShift: 0.0 },
    { y: 0.52, inShift: 0.065 },
    { y: 0.58, inShift: 0.015 },
    { y: 0.65, inShift: 0.065 },
    { y: 0.74, inShift: 0.0 },
  ];
  const pLen = profile.length;

  for (const road of roadSpline.roads) {
    const count = road.samples.length;
    const vertSteps = road.closed ? count + 1 : count;
    const segCount = road.closed ? count : count - 1;

    for (const side of [-1, 1] as const) {
      const base = vertices.length / 3;
      for (let i = 0; i < vertSteps; i++) {
        const s = road.samples[i % count];
        const railOffset = s.halfWidth + 0.68;
        for (let p = 0; p < pLen; p++) {
          const lat = side * (railOffset - profile[p].inShift);
          const cx = s.point.x + s.right.x * lat;
          const cz = s.point.z + s.right.z * lat;
          vertices.push(cx, s.point.y + profile[p].y, cz);
        }
      }

      for (let i = 0; i < segCount; i++) {
        if (!shouldHaveGuardrailOnRoad(road, i, side)) continue;
        for (let p = 0; p < pLen - 1; p++) {
          const a = base + i * pLen + p;
          const b = base + i * pLen + p + 1;
          const c = base + (i + 1) * pLen + p;
          const d = base + (i + 1) * pLen + p + 1;
          if (side === 1) {
            indices.push(a, c, b, b, c, d);
          } else {
            indices.push(a, b, c, b, d, c);
          }
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertices), 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildRoadsideDrainCurbs(): THREE.BufferGeometry {
  const vertices: number[] = [];
  const indices: number[] = [];
  const mainSamples = roadSpline.roads[0].samples;

  for (const road of roadSpline.roads) {
    const count = road.samples.length;
    const vertSteps = road.closed ? count + 1 : count;
    const segCount = road.closed ? count : count - 1;

    for (const side of [-1, 1] as const) {
      const base = vertices.length / 3;
      for (let i = 0; i < vertSteps; i++) {
        const s = road.samples[i % count];
        const innerOff = s.halfWidth + 0.04;
        const midOff = s.halfWidth + 0.48;
        const outerOff = s.halfWidth + 0.92;
        const ix = s.point.x + s.right.x * side * innerOff;
        const iz = s.point.z + s.right.z * side * innerOff;
        const mx = s.point.x + s.right.x * side * midOff;
        const mz = s.point.z + s.right.z * side * midOff;
        const ox = s.point.x + s.right.x * side * outerOff;
        const oz = s.point.z + s.right.z * side * outerOff;
        vertices.push(ix, s.point.y + 0.015, iz);
        vertices.push(mx, s.point.y - 0.14, mz);
        vertices.push(ox, s.point.y - 0.02, oz);
      }

      for (let i = 0; i < segCount; i++) {
        const s = road.samples[i];
        if (s.isBridge) continue;
        const active =
          s.regionId === 'northeast-mountains' || s.regionId === 'indian-town';
        if (!active) continue;

        if (road.id === 'main') {
          let skipJunc = false;
          for (let j = 0; j < roadSpline.junctions.length; j++) {
            const junc = roadSpline.junctions[j];
            if (junc.side !== side) continue;
            const dx = s.point.x - junc.x;
            const dz = s.point.z - junc.z;
            if (dx * dx + dz * dz < 18 * 18) {
              skipJunc = true;
              break;
            }
          }
          if (skipJunc) continue;
          if (
            Math.abs(s.t - LANDMARK_T.TOWN_INTERSECTION_1) < 0.003 ||
            Math.abs(s.t - LANDMARK_T.TOWN_INTERSECTION_2) < 0.003
          ) {
            continue;
          }
        } else {
          // Skip branch gutter segments inside main road corridor
          const sNext = road.samples[i + 1];
          const midX = (s.point.x + sNext.point.x) * 0.5;
          const midZ = (s.point.z + sNext.point.z) * 0.5;
          let nearMain = false;
          for (let m = 0; m < mainSamples.length; m += 8) {
            const mp = mainSamples[m].point;
            if ((midX - mp.x) ** 2 + (midZ - mp.z) ** 2 < 24 * 24) {
              nearMain = true;
              break;
            }
          }
          if (nearMain && (i < 10 || i > segCount - 11)) continue;
        }

        const a = base + i * 3;
        const b = a + 1;
        const c = a + 2;
        const d = base + (i + 1) * 3;
        const e = d + 1;
        const f = d + 2;
        if (side === 1) {
          indices.push(a, b, d, b, e, d, b, c, e, c, f, e);
        } else {
          indices.push(a, d, b, b, d, e, b, e, c, c, e, f);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertices), 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildOverheadWiresGeometry(
  poles: ElectricPolePlacement[],
): THREE.BufferGeometry {
  const positions: number[] = [];
  const wireSubSteps = 5;

  for (let i = 0; i < poles.length - 1; i++) {
    const a = poles[i];
    const b = poles[i + 1];
    if (a.roadId !== b.roadId) continue;
    const dx = b.topPos[0] - a.topPos[0];
    const dy = b.topPos[1] - a.topPos[1];
    const dz = b.topPos[2] - a.topPos[2];
    const dist = Math.hypot(dx, dy, dz);
    if (dist > 80 || dist < 1) continue;

    for (const wireShift of [-0.52, 0.0, 0.52]) {
      const lenXZ = Math.hypot(dx, dz) || 1;
      const perpX = (-dz / lenXZ) * wireShift;
      const perpZ = (dx / lenXZ) * wireShift;

      for (let s = 0; s < wireSubSteps; s++) {
        const u0 = s / wireSubSteps;
        const u1 = (s + 1) / wireSubSteps;
        const sag0 = Math.sin(u0 * Math.PI) * 0.62;
        const sag1 = Math.sin(u1 * Math.PI) * 0.62;

        positions.push(
          a.topPos[0] + dx * u0 + perpX,
          a.topPos[1] + dy * u0 - sag0,
          a.topPos[2] + dz * u0 + perpZ,
          a.topPos[0] + dx * u1 + perpX,
          a.topPos[1] + dy * u1 - sag1,
          a.topPos[2] + dz * u1 + perpZ,
        );
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geo;
}

function createSpeedBreakerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#18181b';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#facc15';
  for (let x = -32; x < 288; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 16, 0);
    ctx.lineTo(x + 32, 64);
    ctx.lineTo(x + 16, 64);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(5, 1);
  return tex;
}

function createVergeGravelTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Smooth Assam laterite shoulder -> crushed shingle gravel -> grassy embankment fringe
  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0.0, '#3e3832');
  grad.addColorStop(0.20, '#664c36');
  grad.addColorStop(0.52, '#74543a');
  grad.addColorStop(0.80, '#6b5340');
  grad.addColorStop(0.92, '#555f34');
  grad.addColorStop(1.0, '#435e2f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  let s = 1419;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  // Crushed river stones & compacted laterite clods
  for (let i = 0; i < 22000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const edgeGrass = x > size * 0.72 && rand() > 0.45;
    if (edgeGrass) {
      const g = Math.floor(68 + rand() * 44);
      ctx.fillStyle = `rgba(${g - 12},${g + 12},${g - 26},0.42)`;
      ctx.fillRect(x, y, 2.0, 4.0);
    } else {
      const shade = Math.floor(58 + rand() * 78);
      ctx.fillStyle = `rgba(${shade + 22},${shade + 4},${shade - 14},0.36)`;
      const sz = rand() > 0.85 ? 3.2 : 2.0;
      ctx.fillRect(x, y, sz, sz);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export default function MountainRoad() {
  const { gl } = useThree();
  const postsRef = useRef<THREE.InstancedMesh>(null);
  const delineatorRef = useRef<THREE.InstancedMesh>(null);
  const medianBaseRef = useRef<THREE.InstancedMesh>(null);
  const medianCapRef = useRef<THREE.InstancedMesh>(null);
  const milestoneBaseRef = useRef<THREE.InstancedMesh>(null);
  const milestoneCapRef = useRef<THREE.InstancedMesh>(null);
  const poleMastRef = useRef<THREE.InstancedMesh>(null);
  const poleArmRef = useRef<THREE.InstancedMesh>(null);

  const worldProps = useMemo(() => getWorldPropsData(), []);
  const speedBreakers = useMemo(() => getSpeedBreakerPlacements(), []);

  const {
    road2LaneGeo,
    road4LaneGeo,
    roadTownGeo,
    roadRuralGeo,
    junctionApronGeo,
    bridgeDeckGeo,
    bridgeCurbGeo,
    vergeGeo,
    vergeTex,
    concreteTex,
    crosswalkTex,
    crosswalkSlabs,
    bridgeJoints,
    railBeamGeo,
    drainCurbGeo,
    wireGeo,
    spurGeos,
    roadTextures,
    signTextures,
    breakerTex,
    postGeo,
    delineatorGeo,
    medianBaseGeo,
    medianCapGeo,
    milestoneBaseGeo,
    milestoneCapGeo,
    poleMastGeo,
    poleArmGeo,
  } = useMemo(() => {
    const roadMesh = buildRoadMeshData();
    const vGeo = buildRoadVergeGeometry();
    const beamGeo = buildGuardrailBeams();
    const drainGeo = buildRoadsideDrainCurbs();
    const wires = buildOverheadWiresGeometry(worldProps.electricPoles);

    const sGeos = worldProps.spurRoads.map((slab) => {
      const geo = new THREE.PlaneGeometry(slab.width, slab.length);
      const uv = geo.attributes.uv;
      const uScale = slab.kind === 'forecourt' ? slab.width / 10 : 1;
      const vScale = slab.kind === 'forecourt' ? slab.length / 10 : slab.length / 12;
      for (let k = 0; k < uv.count; k++) {
        uv.setXY(k, uv.getX(k) * uScale, uv.getY(k) * vScale);
      }
      uv.needsUpdate = true;
      return geo;
    });

    const maxAniso = Math.min(16, gl.capabilities.getMaxAnisotropy());
    const rTex = createRoadTextures(maxAniso);
    const vTex = createVergeGravelTexture(maxAniso);
    const cTex = createConcreteTexture(maxAniso);
    const cwTex = createCrosswalkTexture(maxAniso);

    // Town zebra crosswalks flanking the 2 Jorhat Town cross-streets
    const cwSlabs: {
      position: [number, number, number];
      quaternion: [number, number, number, number];
      width: number;
    }[] = [];
    const cwUp = new THREE.Vector3(0, 1, 0);
    const cwMat = new THREE.Matrix4();
    const cwQuat = new THREE.Quaternion();
    for (const baseT of [LANDMARK_T.TOWN_INTERSECTION_1, LANDMARK_T.TOWN_INTERSECTION_2]) {
      for (const dt of [-0.0022, 0.0022]) {
        const s = roadSpline.getSampleAtT(baseT + dt);
        const fwd = s.tangent.clone().normalize();
        const right = new THREE.Vector3().crossVectors(fwd, cwUp).normalize();
        const orthoUp = new THREE.Vector3().crossVectors(right, fwd).normalize();
        cwMat.makeBasis(right, orthoUp, fwd);
        cwQuat.setFromRotationMatrix(cwMat);
        const xRotate = new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(1, 0, 0),
          -Math.PI * 0.5,
        );
        cwQuat.multiply(xRotate);
        cwSlabs.push({
          position: [s.point.x, s.point.y + 0.012, s.point.z],
          quaternion: [cwQuat.x, cwQuat.y, cwQuat.z, cwQuat.w],
          width: s.halfWidth * 1.82,
        });
      }
    }

    // Steel expansion-joint strips at every bridge deck entry & exit
    const joints: {
      position: [number, number, number];
      quaternion: [number, number, number, number];
      width: number;
    }[] = [];
    for (const road of roadSpline.roads) {
      const count = road.samples.length;
      for (let i = 0; i < count - 1; i++) {
        const s = road.samples[i];
        const sNext = road.samples[(i + 1) % count];
        if (s.isBridge !== sNext.isBridge) {
          const edge = s.isBridge ? s : sNext;
          const fwd = edge.tangent.clone().normalize();
          const right = new THREE.Vector3().crossVectors(fwd, cwUp).normalize();
          const orthoUp = new THREE.Vector3().crossVectors(right, fwd).normalize();
          cwMat.makeBasis(right, orthoUp, fwd);
          cwQuat.setFromRotationMatrix(cwMat);
          joints.push({
            position: [edge.point.x, edge.point.y + 0.008, edge.point.z],
            quaternion: [cwQuat.x, cwQuat.y, cwQuat.z, cwQuat.w],
            width: edge.halfWidth * 1.98,
          });
        }
      }
    }

    const kinds: IndianSignKind[] = [
      'speed-30',
      'speed-40',
      'speed-60',
      'speed-80',
      'speed-100',
      'chevron-left',
      'chevron-right',
      'breaker-warn',
      'gantry-nh',
      'gantry-town',
    ];
    const sTex = {} as Record<IndianSignKind, THREE.CanvasTexture>;
    for (const k of kinds) {
      sTex[k] = createSignTexture(k);
    }

    const sbTex = createSpeedBreakerTexture();

    const pGeo = new THREE.BoxGeometry(0.11, 0.8, 0.11);
    pGeo.translate(0, 0.37, 0);

    const delGeo = new THREE.BoxGeometry(0.12, 0.08, 0.04);
    delGeo.translate(0, 0.8, 0);

    const mBaseGeo = new THREE.BoxGeometry(0.76, 0.72, 3.6);
    mBaseGeo.translate(0, 0.36, 0);
    const mCapGeo = new THREE.BoxGeometry(0.46, 0.16, 3.6);
    mCapGeo.translate(0, 0.78, 0);

    const msBase = new THREE.BoxGeometry(0.42, 0.62, 0.22);
    msBase.translate(0, 0.31, 0);
    const msCap = new THREE.CylinderGeometry(0.21, 0.21, 0.22, 10, 1, false, 0, Math.PI);
    msCap.rotateY(Math.PI * 0.5);
    msCap.rotateZ(Math.PI * 0.5);
    msCap.translate(0, 0.64, 0);

    const epMast = new THREE.CylinderGeometry(0.09, 0.14, 7.0, 8);
    epMast.translate(0, 3.5, 0);
    const epArm = new THREE.BoxGeometry(1.25, 0.08, 0.09);
    epArm.translate(0, 6.72, 0);

    return {
      road2LaneGeo: roadMesh.geometry2Lane,
      road4LaneGeo: roadMesh.geometry4Lane,
      roadTownGeo: roadMesh.geometryTown,
      roadRuralGeo: roadMesh.geometryRural,
      junctionApronGeo: roadMesh.junctionApronGeo,
      bridgeDeckGeo: roadMesh.bridgeDeckGeo,
      bridgeCurbGeo: roadMesh.bridgeCurbGeo,
      vergeGeo: vGeo,
      vergeTex: vTex,
      concreteTex: cTex,
      crosswalkTex: cwTex,
      crosswalkSlabs: cwSlabs,
      bridgeJoints: joints,
      railBeamGeo: beamGeo,
      drainCurbGeo: drainGeo,
      wireGeo: wires,
      spurGeos: sGeos,
      roadTextures: rTex,
      signTextures: sTex,
      breakerTex: sbTex,
      postGeo: pGeo,
      delineatorGeo: delGeo,
      medianBaseGeo: mBaseGeo,
      medianCapGeo: mCapGeo,
      milestoneBaseGeo: msBase,
      milestoneCapGeo: msCap,
      poleMastGeo: epMast,
      poleArmGeo: epArm,
    };
  }, [gl, worldProps.electricPoles, worldProps.spurRoads]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (postsRef.current && delineatorRef.current && worldProps.guardrailPosts.length > 0) {
      for (let i = 0; i < worldProps.guardrailPosts.length; i++) {
        const post = worldProps.guardrailPosts[i];
        dummy.position.set(post.position[0], post.position[1], post.position[2]);
        dummy.rotation.set(0, post.rotationY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        postsRef.current.setMatrixAt(i, dummy.matrix);
        delineatorRef.current.setMatrixAt(i, dummy.matrix);
      }
      postsRef.current.instanceMatrix.needsUpdate = true;
      delineatorRef.current.instanceMatrix.needsUpdate = true;
      postsRef.current.computeBoundingSphere();
      delineatorRef.current.computeBoundingSphere();
    }

    if (medianBaseRef.current && medianCapRef.current && worldProps.medianBlocks.length > 0) {
      for (let i = 0; i < worldProps.medianBlocks.length; i++) {
        const mb = worldProps.medianBlocks[i];
        dummy.position.set(mb.position[0], mb.position[1], mb.position[2]);
        dummy.rotation.set(0, mb.rotationY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        medianBaseRef.current.setMatrixAt(i, dummy.matrix);
        medianCapRef.current.setMatrixAt(i, dummy.matrix);

        color.set(i % 2 === 0 ? '#facc15' : '#1e293b');
        medianCapRef.current.setColorAt(i, color);
      }
      medianBaseRef.current.instanceMatrix.needsUpdate = true;
      medianCapRef.current.instanceMatrix.needsUpdate = true;
      if (medianCapRef.current.instanceColor) {
        medianCapRef.current.instanceColor.needsUpdate = true;
      }
      medianBaseRef.current.computeBoundingSphere();
      medianCapRef.current.computeBoundingSphere();
    }

    if (
      milestoneBaseRef.current &&
      milestoneCapRef.current &&
      worldProps.milestones.length > 0
    ) {
      for (let i = 0; i < worldProps.milestones.length; i++) {
        const ms = worldProps.milestones[i];
        dummy.position.set(ms.position[0], ms.position[1], ms.position[2]);
        dummy.rotation.set(0, ms.rotationY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        milestoneBaseRef.current.setMatrixAt(i, dummy.matrix);
        milestoneCapRef.current.setMatrixAt(i, dummy.matrix);
      }
      milestoneBaseRef.current.instanceMatrix.needsUpdate = true;
      milestoneCapRef.current.instanceMatrix.needsUpdate = true;
      milestoneBaseRef.current.computeBoundingSphere();
      milestoneCapRef.current.computeBoundingSphere();
    }

    if (poleMastRef.current && poleArmRef.current && worldProps.electricPoles.length > 0) {
      for (let i = 0; i < worldProps.electricPoles.length; i++) {
        const ep = worldProps.electricPoles[i];
        dummy.position.set(ep.position[0], ep.position[1], ep.position[2]);
        dummy.rotation.set(0, ep.rotationY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poleMastRef.current.setMatrixAt(i, dummy.matrix);
        poleArmRef.current.setMatrixAt(i, dummy.matrix);
      }
      poleMastRef.current.instanceMatrix.needsUpdate = true;
      poleArmRef.current.instanceMatrix.needsUpdate = true;
      poleMastRef.current.computeBoundingSphere();
      poleArmRef.current.computeBoundingSphere();
    }
  }, [worldProps]);

  useEffect(() => {
    return () => {
      road2LaneGeo.dispose();
      road4LaneGeo.dispose();
      roadTownGeo.dispose();
      roadRuralGeo.dispose();
      junctionApronGeo.dispose();
      bridgeDeckGeo.dispose();
      bridgeCurbGeo.dispose();
      vergeGeo.dispose();
      vergeTex.dispose();
      concreteTex.dispose();
      crosswalkTex.dispose();
      railBeamGeo.dispose();
      drainCurbGeo.dispose();
      wireGeo.dispose();
      spurGeos.forEach((g) => g.dispose());
      postGeo.dispose();
      delineatorGeo.dispose();
      medianBaseGeo.dispose();
      medianCapGeo.dispose();
      milestoneBaseGeo.dispose();
      milestoneCapGeo.dispose();
      poleMastGeo.dispose();
      poleArmGeo.dispose();
      roadTextures.asphalt2LaneMap.dispose();
      roadTextures.asphalt4LaneMap.dispose();
      roadTextures.asphaltTownMap.dispose();
      roadTextures.asphaltRuralMap.dispose();
      roadTextures.asphaltPlainMap.dispose();
      roadTextures.asphaltNormal.dispose();
      roadTextures.asphaltRoughness.dispose();
      breakerTex.dispose();
      Object.values(signTextures).forEach((t) => t.dispose());
    };
  }, [
    road2LaneGeo,
    road4LaneGeo,
    roadTownGeo,
    roadRuralGeo,
    junctionApronGeo,
    bridgeDeckGeo,
    bridgeCurbGeo,
    vergeGeo,
    vergeTex,
    concreteTex,
    crosswalkTex,
    railBeamGeo,
    drainCurbGeo,
    wireGeo,
    spurGeos,
    postGeo,
    delineatorGeo,
    medianBaseGeo,
    medianCapGeo,
    milestoneBaseGeo,
    milestoneCapGeo,
    poleMastGeo,
    poleArmGeo,
    roadTextures,
    breakerTex,
    signTextures,
  ]);

  return (
    <group>
      {/* 2-Lane State Highway & Mountain Ghat Roads */}
      <mesh geometry={road2LaneGeo} receiveShadow>
        <meshStandardMaterial
          map={roadTextures.asphalt2LaneMap}
          normalMap={roadTextures.asphaltNormal}
          normalScale={new THREE.Vector2(0.72, 0.72)}
          roughnessMap={roadTextures.asphaltRoughness}
          roughness={0.96}
          metalness={0.0}
          envMapIntensity={0.28}
          polygonOffset
          polygonOffsetFactor={-4}
          polygonOffsetUnits={-4}
        />
      </mesh>

      {/* 4-Lane Divided Indian National Highway */}
      <mesh geometry={road4LaneGeo} receiveShadow>
        <meshStandardMaterial
          map={roadTextures.asphalt4LaneMap}
          normalMap={roadTextures.asphaltNormal}
          normalScale={new THREE.Vector2(0.72, 0.72)}
          roughnessMap={roadTextures.asphaltRoughness}
          roughness={0.95}
          metalness={0.0}
          envMapIntensity={0.28}
          polygonOffset
          polygonOffsetFactor={-4}
          polygonOffsetUnits={-4}
        />
      </mesh>

      {/* Jorhat Town Main Street */}
      <mesh geometry={roadTownGeo} receiveShadow>
        <meshStandardMaterial
          map={roadTextures.asphaltTownMap}
          normalMap={roadTextures.asphaltNormal}
          normalScale={new THREE.Vector2(0.68, 0.68)}
          roughnessMap={roadTextures.asphaltRoughness}
          roughness={0.96}
          metalness={0.0}
          envMapIntensity={0.26}
          polygonOffset
          polygonOffsetFactor={-4}
          polygonOffsetUnits={-4}
        />
      </mesh>

      {/* Narrow Assam Rural Village & Tea Estate Roads */}
      <mesh geometry={roadRuralGeo} receiveShadow>
        <meshStandardMaterial
          map={roadTextures.asphaltRuralMap}
          normalMap={roadTextures.asphaltNormal}
          normalScale={new THREE.Vector2(0.78, 0.78)}
          roughnessMap={roadTextures.asphaltRoughness}
          roughness={0.97}
          metalness={0.0}
          envMapIntensity={0.24}
          polygonOffset
          polygonOffsetFactor={-4}
          polygonOffsetUnits={-4}
        />
      </mesh>

      {/* Flared T-Junction Bell-Mouth Aprons */}
      <mesh geometry={junctionApronGeo} receiveShadow>
        <meshStandardMaterial
          map={roadTextures.asphaltPlainMap}
          normalMap={roadTextures.asphaltNormal}
          normalScale={new THREE.Vector2(0.68, 0.68)}
          roughnessMap={roadTextures.asphaltRoughness}
          roughness={0.96}
          metalness={0.0}
          envMapIntensity={0.28}
          polygonOffset
          polygonOffsetFactor={-2}
          polygonOffsetUnits={-2}
        />
      </mesh>

      {/* Jorhat Town Pedestrian Zebra Crosswalks & Stop Bars */}
      {crosswalkSlabs.map((cw, idx) => (
        <mesh
          key={`cw-${idx}`}
          position={cw.position}
          quaternion={cw.quaternion}
          receiveShadow
        >
          <planeGeometry args={[cw.width, 3.2]} />
          <meshStandardMaterial
            map={crosswalkTex}
            transparent
            depthWrite={false}
            roughness={0.9}
            polygonOffset
            polygonOffsetFactor={-6}
            polygonOffsetUnits={-6}
          />
        </mesh>
      ))}

      {/* Steel Bridge Abutment Expansion Joints */}
      {bridgeJoints.map((bj, idx) => (
        <mesh
          key={`bj-${idx}`}
          position={bj.position}
          quaternion={bj.quaternion}
          receiveShadow
        >
          <boxGeometry args={[bj.width, 0.016, 0.28]} />
          <meshStandardMaterial color="#475569" metalness={0.62} roughness={0.48} />
        </mesh>
      ))}

      {/* Reinforced Concrete Bridge Decks, Side Girders & Parapet Curbs */}
      <mesh geometry={bridgeDeckGeo} castShadow receiveShadow>
        <meshStandardMaterial
          map={concreteTex}
          color="#9ca3af"
          roughness={0.9}
          metalness={0.03}
        />
      </mesh>

      <mesh geometry={bridgeCurbGeo} castShadow receiveShadow>
        <meshStandardMaterial
          map={concreteTex}
          color="#b6bcc4"
          roughness={0.88}
          metalness={0.02}
        />
      </mesh>

      {/* River & Stream Bridge Concrete Support Piers */}
      {worldProps.bridgePiers.map((pier, idx) => (
        <group key={`pier-${idx}`} position={pier.position} rotation={[0, pier.rotationY, 0]}>
          <mesh position={[-pier.width * 0.34, 0, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.58, 0.72, pier.height, 10]} />
            <meshStandardMaterial map={concreteTex} color="#8c949e" roughness={0.9} />
          </mesh>
          <mesh position={[pier.width * 0.34, 0, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.58, 0.72, pier.height, 10]} />
            <meshStandardMaterial map={concreteTex} color="#8c949e" roughness={0.9} />
          </mesh>
          <mesh position={[0, pier.height * 0.5 - 0.55, 0]} castShadow receiveShadow>
            <boxGeometry args={[pier.width * 0.92, 0.75, 1.3]} />
            <meshStandardMaterial map={concreteTex} color="#9ca3af" roughness={0.88} />
          </mesh>
        </group>
      ))}

      {/* Gravel / Laterite Road Verges Blending Asphalt Into Terrain */}
      <mesh geometry={vergeGeo} receiveShadow>
        <meshStandardMaterial
          map={vergeTex}
          roughness={0.97}
          metalness={0.0}
          envMapIntensity={0.22}
          polygonOffset
          polygonOffsetFactor={1}
          polygonOffsetUnits={1}
        />
      </mesh>

      {/* Town Cross-Streets, Petrol Pump & Dhaba Paved Forecourts */}
      {worldProps.spurRoads.map((slab, idx) => (
        <mesh
          key={`spur-${idx}`}
          geometry={spurGeos[idx]}
          position={slab.position}
          rotation={[-Math.PI * 0.5, 0, slab.rotationY]}
          receiveShadow
        >
          <meshStandardMaterial
            map={
              slab.kind === 'town-street'
                ? roadTextures.asphaltTownMap
                : roadTextures.asphaltPlainMap
            }
            normalMap={roadTextures.asphaltNormal}
            normalScale={new THREE.Vector2(0.62, 0.62)}
            roughnessMap={roadTextures.asphaltRoughness}
            roughness={0.96}
            metalness={0.0}
            envMapIntensity={0.28}
            polygonOffset
            polygonOffsetFactor={-2}
            polygonOffsetUnits={-2}
          />
        </mesh>
      ))}

      {/* Roadside Concrete Drainage V-Channels */}
      <mesh geometry={drainCurbGeo} receiveShadow>
        <meshStandardMaterial
          map={concreteTex}
          color="#9ea4ac"
          roughness={0.92}
          polygonOffset
          polygonOffsetFactor={-2}
          polygonOffsetUnits={-2}
        />
      </mesh>

      {/* Countryside & Hill Concrete Headwall Drainage Culverts */}
      {worldProps.culverts.map((c, idx) => (
        <group
          key={`culvert-${idx}`}
          position={c.position}
          rotation={[0, c.rotationY, 0]}
        >
          <mesh position={[-(c.halfWidth + 1.15), -0.32, 0]} receiveShadow>
            <boxGeometry args={[0.38, 0.72, 2.3]} />
            <meshStandardMaterial map={concreteTex} color="#9aa1a9" roughness={0.92} />
          </mesh>
          <mesh position={[c.halfWidth + 1.15, -0.32, 0]} receiveShadow>
            <boxGeometry args={[0.38, 0.72, 2.3]} />
            <meshStandardMaterial map={concreteTex} color="#9aa1a9" roughness={0.92} />
          </mesh>
          <mesh
            position={[-(c.halfWidth + 1.32), -0.38, 0]}
            rotation={[0, 0, Math.PI * 0.5]}
          >
            <cylinderGeometry args={[0.24, 0.24, 0.14, 10]} />
            <meshStandardMaterial color="#1f2937" roughness={0.95} />
          </mesh>
          <mesh
            position={[c.halfWidth + 1.32, -0.38, 0]}
            rotation={[0, 0, Math.PI * 0.5]}
          >
            <cylinderGeometry args={[0.24, 0.24, 0.14, 10]} />
            <meshStandardMaterial color="#1f2937" roughness={0.95} />
          </mesh>
        </group>
      ))}

      {/* Yellow & Black Painted Speed Breakers */}
      {speedBreakers.map((sb, idx) => (
        <mesh
          key={`sb-${idx}`}
          position={sb.position}
          quaternion={sb.quaternion}
          receiveShadow
          castShadow
        >
          <boxGeometry args={[sb.width, 0.085, 1.05]} />
          <meshStandardMaterial map={breakerTex} roughness={0.76} />
        </mesh>
      ))}

      {/* Galvanized Steel Folded W-Beam Guardrails */}
      <mesh geometry={railBeamGeo} castShadow receiveShadow>
        <meshStandardMaterial
          color="#a3acb8"
          metalness={0.82}
          roughness={0.32}
          envMapIntensity={1.3}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Instanced Steel Guardrail Posts & Reflective Amber Delineators */}
      {worldProps.guardrailPosts.length > 0 && (
        <>
          <instancedMesh
            ref={postsRef}
            args={[postGeo, undefined, worldProps.guardrailPosts.length]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#646d78" metalness={0.74} roughness={0.44} />
          </instancedMesh>
          <instancedMesh
            ref={delineatorRef}
            args={[delineatorGeo, undefined, worldProps.guardrailPosts.length]}
          >
            <meshStandardMaterial
              color="#facc15"
              emissive="#f59e0b"
              emissiveIntensity={0.45}
              roughness={0.28}
            />
          </instancedMesh>
        </>
      )}

      {/* Region C Concrete Median Divider + Yellow/Black Top Safety Curb */}
      {worldProps.medianBlocks.length > 0 && (
        <>
          <instancedMesh
            ref={medianBaseRef}
            args={[medianBaseGeo, undefined, worldProps.medianBlocks.length]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial map={concreteTex} color="#b4bac2" roughness={0.9} />
          </instancedMesh>
          <instancedMesh
            ref={medianCapRef}
            args={[medianCapGeo, undefined, worldProps.medianBlocks.length]}
            castShadow
          >
            <meshStandardMaterial roughness={0.7} />
          </instancedMesh>
        </>
      )}

      {/* Indian Yellow-Top Highway Km Milestones */}
      {worldProps.milestones.length > 0 && (
        <>
          <instancedMesh
            ref={milestoneBaseRef}
            args={[milestoneBaseGeo, undefined, worldProps.milestones.length]}
            castShadow
          >
            <meshStandardMaterial map={concreteTex} color="#f1f5f9" roughness={0.82} />
          </instancedMesh>
          <instancedMesh
            ref={milestoneCapRef}
            args={[milestoneCapGeo, undefined, worldProps.milestones.length]}
            castShadow
          >
            <meshStandardMaterial color="#eab308" roughness={0.68} />
          </instancedMesh>
        </>
      )}

      {/* Electric Poles & 3-Phase Sagging Overhead Wires */}
      {worldProps.electricPoles.length > 0 && (
        <>
          <instancedMesh
            ref={poleMastRef}
            args={[poleMastGeo, undefined, worldProps.electricPoles.length]}
            castShadow
          >
            <meshStandardMaterial color="#9ca3af" roughness={0.88} />
          </instancedMesh>
          <instancedMesh
            ref={poleArmRef}
            args={[poleArmGeo, undefined, worldProps.electricPoles.length]}
          >
            <meshStandardMaterial color="#475569" metalness={0.65} roughness={0.45} />
          </instancedMesh>
          <lineSegments geometry={wireGeo}>
            <lineBasicMaterial color="#1f2937" />
          </lineSegments>
        </>
      )}

      {/* Indian Road Signs & Overhead NH Direction Gantries */}
      {worldProps.signs.map((sign, idx) =>
        sign.isGantry ? (
          <group
            key={`sign-${idx}`}
            position={sign.position}
            rotation={[0, sign.rotationY, 0]}
          >
            <mesh position={[-10.4, 3.6, 0]} castShadow>
              <cylinderGeometry args={[0.18, 0.22, 7.2, 8]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.78} roughness={0.34} />
            </mesh>
            <mesh position={[10.4, 3.6, 0]} castShadow>
              <cylinderGeometry args={[0.18, 0.22, 7.2, 8]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.78} roughness={0.34} />
            </mesh>
            <mesh position={[0, 6.75, 0]} castShadow>
              <boxGeometry args={[21.4, 0.42, 0.42]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.78} roughness={0.34} />
            </mesh>
            <mesh position={[-4.2, 6.3, 0.3]} castShadow>
              <boxGeometry args={[8.4, 2.8, 0.14]} />
              <meshStandardMaterial
                map={signTextures[sign.kind]}
                roughness={0.32}
                metalness={0.08}
              />
            </mesh>
          </group>
        ) : (
          <group
            key={`sign-${idx}`}
            position={sign.position}
            rotation={[0, sign.rotationY, 0]}
          >
            <mesh position={[0, 1.35, 0]} castShadow>
              <cylinderGeometry args={[0.045, 0.045, 2.7, 8]} />
              <meshStandardMaterial color="#8c95a2" metalness={0.82} roughness={0.3} />
            </mesh>
            <mesh position={[0, 2.45, 0.045]} castShadow>
              <boxGeometry args={[0.84, 0.84, 0.035]} />
              <meshStandardMaterial
                map={signTextures[sign.kind]}
                roughness={0.35}
                metalness={0.1}
              />
            </mesh>
          </group>
        ),
      )}
    </group>
  );
}
