'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import {
  acquireContactShadowTexture,
  acquireTireTexture,
  createBannerTexture,
  createCarbonTexture,
} from '@/src/systems/proceduralTextures';
import type { VehicleTelemetry } from '@/src/types/game';

interface SportsCarProps {
  telemetryRef: React.MutableRefObject<VehicleTelemetry | null>;
  paintColor: string;
  isMobile?: boolean;
}

const WHEEL_MOUNT_COORDS: readonly [number, number, number][] = [
  [-0.86, 0.30, -1.38], // FL
  [0.86, 0.30, -1.38],  // FR
  [-0.88, 0.30, 1.36],  // RL
  [0.88, 0.30, 1.36],   // RR
];

const _shadowInvQuat = new THREE.Quaternion();
const _shadowLocalUp = new THREE.Vector3();
const _planeNormalZ = new THREE.Vector3(0, 0, 1);
const _shadowRotQuat = new THREE.Quaternion();

function smooth01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function wheelArchLift(z: number, centerZ: number, radius: number): number {
  const d = Math.abs(z - centerZ);
  if (d >= radius) return 0;
  const u = d / radius;
  return Math.sqrt(Math.max(0, 1 - u * u));
}

function createSculptedBodyGeometry(): THREE.BufferGeometry {
  // 29 longitudinal stations from front nose (-2.18) to rear tail (+2.18)
  const zStations = [
    -2.18, -2.11, -1.98, -1.82, -1.64, -1.48, -1.38, -1.24, -1.04, -0.82,
    -0.58, -0.32, -0.05, 0.22, 0.48, 0.72, 0.94, 1.14, 1.28, 1.36,
    1.48, 1.66, 1.84, 2.00, 2.12, 2.18,
  ];

  // Cross-section ring has 16 vertices per station (clockwise when viewed from -Z)
  const ringCount = 16;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s < zStations.length; s++) {
    const z = zStations[s];
    const u = (z + 2.18) / 4.36; // 0 = front tip, 1 = rear tail

    // Aerodynamic Coke-bottle planform width: tapered nose -> wide front arch -> pinched waist -> muscular rear haunch
    let halfW = 0.89;
    if (u < 0.22) {
      const f = u / 0.22;
      halfW = 0.64 + smooth01(f) * 0.31;
    } else if (u < 0.52) {
      const f = (u - 0.22) / 0.3;
      halfW = 0.95 - Math.sin(f * Math.PI) * 0.055;
    } else if (u < 0.84) {
      const f = (u - 0.52) / 0.32;
      halfW = 0.94 + Math.sin(f * Math.PI * 0.85) * 0.055;
    } else {
      const f = (u - 0.84) / 0.16;
      halfW = 0.975 - smooth01(f) * 0.095;
    }

    // Smooth wheel well cutouts around front (-1.38) & rear (+1.36) axles
    const fLift = wheelArchLift(z, -1.38, 0.43);
    const rLift = wheelArchLift(z, 1.36, 0.46);
    const archFactor = Math.max(fLift, rLift);

    // Lower rocker clearance & front chin / rear diffuser upward kick
    const noseKick = u < 0.06 ? (1 - u / 0.06) * 0.07 : 0;
    const rearDiffuserKick = u > 0.9 ? ((u - 0.9) / 0.1) * 0.11 : 0;
    const yBottomCenter = 0.065 + noseKick + rearDiffuserKick;
    const ySillOuter = yBottomCenter + archFactor * 0.44;
    const xUnderTray = halfW * (0.86 - archFactor * 0.2);

    // Top deck height profile: sleek wedge nose -> sculpted fenders -> rear haunch -> Kammback tail
    let yBeltOuter = 0.56;
    let yDeckCenter = 0.58;
    if (u < 0.12) {
      const f = smooth01(u / 0.12);
      yBeltOuter = 0.26 + f * 0.24;
      yDeckCenter = 0.24 + f * 0.23;
    } else if (u < 0.36) {
      const f = smooth01((u - 0.12) / 0.24);
      yBeltOuter = 0.5 + f * 0.09;
      yDeckCenter = 0.47 + f * 0.12;
    } else if (u < 0.65) {
      const f = (u - 0.36) / 0.29;
      yBeltOuter = 0.59 + f * 0.03;
      yDeckCenter = 0.59 + f * 0.02;
    } else if (u < 0.93) {
      const f = smooth01((u - 0.65) / 0.28);
      yBeltOuter = 0.62 + Math.sin(f * Math.PI * 0.72) * 0.07;
      yDeckCenter = 0.61 + f * 0.05;
    } else {
      const f = (u - 0.93) / 0.07;
      yBeltOuter = 0.65 - f * 0.07;
      yDeckCenter = 0.66 - f * 0.07;
    }

    // Subtle hood power bulge on front deck + rear deck ridge
    const hoodBulge = u > 0.08 && u < 0.35 ? Math.sin(((u - 0.08) / 0.27) * Math.PI) * 0.035 : 0;
    const yMidSide = (ySillOuter + yBeltOuter) * 0.5 + 0.03;
    const xMidMax = halfW + (archFactor > 0 ? archFactor * 0.035 : 0.025);
    const xBelt = halfW * 0.9;
    const xFenderCrest = halfW * 0.68;
    const yFenderCrest = yBeltOuter + 0.028;

    // 16 vertices around cross-section (bottom center -> right -> top center -> left)
    const ring: [number, number][] = [
      [0, yBottomCenter],
      [xUnderTray * 0.65, yBottomCenter + 0.01],
      [xUnderTray, ySillOuter],
      [xMidMax, yMidSide],
      [xBelt, yBeltOuter],
      [xFenderCrest, yFenderCrest],
      [halfW * 0.34, yDeckCenter + hoodBulge * 0.5],
      [0, yDeckCenter + hoodBulge],
      [-halfW * 0.34, yDeckCenter + hoodBulge * 0.5],
      [-xFenderCrest, yFenderCrest],
      [-xBelt, yBeltOuter],
      [-xMidMax, yMidSide],
      [-xUnderTray, ySillOuter],
      [-xUnderTray * 0.65, yBottomCenter + 0.01],
      // Repeat bottom center seam avoided — 14 unique points around ring!
    ];

    // Push 14 points (update ringCount below to match)
    for (let j = 0; j < ring.length; j++) {
      positions.push(ring[j][0], ring[j][1], z);
    }
  }

  const ptsPerRing = 14;
  const stCount = zStations.length;
  for (let s = 0; s < stCount - 1; s++) {
    for (let j = 0; j < ptsPerRing; j++) {
      const jNext = (j + 1) % ptsPerRing;
      const a = s * ptsPerRing + j;
      const b = s * ptsPerRing + jNext;
      const c = (s + 1) * ptsPerRing + j;
      const d = (s + 1) * ptsPerRing + jNext;
      indices.push(a, b, c, b, d, c);
    }
  }

  // Front cap center & fan
  const frontCenterIdx = positions.length / 3;
  positions.push(0, 0.24, zStations[0] - 0.02);
  for (let j = 0; j < ptsPerRing; j++) {
    const jNext = (j + 1) % ptsPerRing;
    indices.push(frontCenterIdx, jNext, j);
  }

  // Rear cap center & fan
  const rearStart = (stCount - 1) * ptsPerRing;
  const rearCenterIdx = positions.length / 3;
  positions.push(0, 0.39, zStations[stCount - 1] + 0.02);
  for (let j = 0; j < ptsPerRing; j++) {
    const jNext = (j + 1) % ptsPerRing;
    indices.push(rearCenterIdx, rearStart + j, rearStart + jNext);
  }

  void ringCount;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createSculptedCabinGeometry(): THREE.BufferGeometry {
  // Lofted curved glasshouse canopy from windshield cowl (-0.95) to fastback rear deck (+1.55)
  const stations = [
    { z: -0.95, halfBase: 0.72, halfTop: 0.56, yBase: 0.56, yTop: 0.61 },
    { z: -0.72, halfBase: 0.71, halfTop: 0.55, yBase: 0.58, yTop: 0.78 },
    { z: -0.44, halfBase: 0.70, halfTop: 0.53, yBase: 0.59, yTop: 0.94 },
    { z: -0.14, halfBase: 0.69, halfTop: 0.52, yBase: 0.60, yTop: 1.02 },
    { z: 0.18, halfBase: 0.69, halfTop: 0.52, yBase: 0.60, yTop: 1.03 },
    { z: 0.52, halfBase: 0.68, halfTop: 0.50, yBase: 0.61, yTop: 0.98 },
    { z: 0.86, halfBase: 0.66, halfTop: 0.47, yBase: 0.62, yTop: 0.89 },
    { z: 1.20, halfBase: 0.62, halfTop: 0.42, yBase: 0.63, yTop: 0.77 },
    { z: 1.54, halfBase: 0.56, halfTop: 0.36, yBase: 0.62, yTop: 0.66 },
  ];

  const ptsPerRing = 8;
  const positions: number[] = [];
  const indices: number[] = [];

  for (const st of stations) {
    const yMid = (st.yBase + st.yTop) * 0.5 + 0.02;
    const wMid = (st.halfBase + st.halfTop) * 0.5 + 0.02;
    const ring: [number, number][] = [
      [0, st.yBase],
      [st.halfBase, st.yBase + 0.01],
      [wMid, yMid],
      [st.halfTop, st.yTop - 0.025],
      [0, st.yTop + 0.015],
      [-st.halfTop, st.yTop - 0.025],
      [-wMid, yMid],
      [-st.halfBase, st.yBase + 0.01],
    ];
    for (const [rx, ry] of ring) {
      positions.push(rx, ry, st.z);
    }
  }

  for (let s = 0; s < stations.length - 1; s++) {
    for (let j = 0; j < ptsPerRing; j++) {
      const jNext = (j + 1) % ptsPerRing;
      const a = s * ptsPerRing + j;
      const b = s * ptsPerRing + jNext;
      const c = (s + 1) * ptsPerRing + j;
      const d = (s + 1) * ptsPerRing + jNext;
      indices.push(a, b, c, b, d, c);
    }
  }

  const frontC = positions.length / 3;
  positions.push(0, 0.58, stations[0].z - 0.01);
  for (let j = 0; j < ptsPerRing; j++) {
    indices.push(frontC, (j + 1) % ptsPerRing, j);
  }

  const rearBase = (stations.length - 1) * ptsPerRing;
  const rearC = positions.length / 3;
  positions.push(0, 0.64, stations[stations.length - 1].z + 0.01);
  for (let j = 0; j < ptsPerRing; j++) {
    indices.push(rearC, rearBase + j, rearBase + ((j + 1) % ptsPerRing));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createSculptedRoofGeometry(): THREE.BufferGeometry {
  // Painted roof skin & fastback buttress pillars overlapping top of cabin cleanly
  const stations = [
    { z: -0.34, w: 0.49, ySide: 0.945, yPeak: 0.985 },
    { z: -0.05, w: 0.50, ySide: 1.01, yPeak: 1.045 },
    { z: 0.26, w: 0.50, ySide: 1.015, yPeak: 1.048 },
    { z: 0.62, w: 0.48, ySide: 0.96, yPeak: 0.99 },
    { z: 1.02, w: 0.44, ySide: 0.85, yPeak: 0.875 },
    { z: 1.44, w: 0.39, ySide: 0.70, yPeak: 0.72 },
  ];

  const ptsPerRing = 6;
  const positions: number[] = [];
  const indices: number[] = [];

  for (const st of stations) {
    const ring: [number, number][] = [
      [0, st.ySide - 0.04],
      [st.w, st.ySide - 0.01],
      [st.w * 0.72, st.yPeak - 0.005],
      [0, st.yPeak],
      [-st.w * 0.72, st.yPeak - 0.005],
      [-st.w, st.ySide - 0.01],
    ];
    for (const [rx, ry] of ring) {
      positions.push(rx, ry, st.z);
    }
  }

  for (let s = 0; s < stations.length - 1; s++) {
    for (let j = 0; j < ptsPerRing; j++) {
      const jNext = (j + 1) % ptsPerRing;
      const a = s * ptsPerRing + j;
      const b = s * ptsPerRing + jNext;
      const c = (s + 1) * ptsPerRing + j;
      const d = (s + 1) * ptsPerRing + jNext;
      indices.push(a, b, c, b, d, c);
    }
  }

  const frontC = positions.length / 3;
  positions.push(0, stations[0].ySide, stations[0].z - 0.01);
  for (let j = 0; j < ptsPerRing; j++) {
    indices.push(frontC, (j + 1) % ptsPerRing, j);
  }
  const rearBase = (stations.length - 1) * ptsPerRing;
  const rearC = positions.length / 3;
  positions.push(0, stations[stations.length - 1].ySide, stations[stations.length - 1].z + 0.01);
  for (let j = 0; j < ptsPerRing; j++) {
    indices.push(rearC, rearBase + j, rearBase + ((j + 1) % ptsPerRing));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createSpoilerWingGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.20, 0.025);
  shape.quadraticCurveTo(0.0, 0.06, 0.20, 0.01);
  shape.lineTo(0.20, -0.018);
  shape.quadraticCurveTo(0.0, 0.015, -0.20, -0.012);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth: 1.68,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.014,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.84);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createAeroMirrorGeometry(): THREE.BufferGeometry {
  // Tapered teardrop aerodynamic mirror pod
  const geo = new THREE.SphereGeometry(0.082, 14, 10);
  geo.scale(1.18, 0.62, 0.92);
  return geo;
}

interface WheelAssemblyProps {
  index: number;
  isRight: boolean;
  isRear: boolean;
  tireMap: THREE.CanvasTexture;
  tireBump: THREE.CanvasTexture;
  steerRef: (el: THREE.Group | null) => void;
  spinRef: (el: THREE.Group | null) => void;
  mountRef: (el: THREE.Group | null) => void;
}

function WheelAssembly({
  isRight,
  isRear,
  tireMap,
  tireBump,
  steerRef,
  spinRef,
  mountRef,
}: WheelAssemblyProps) {
  const tireWidth = isRear ? 0.31 : 0.27;
  const spokeAngles = [0, 1, 2, 3, 4].map((k) => (k * Math.PI * 2) / 5);
  const rimSide = isRight ? 1 : -1;

  return (
    <group ref={mountRef}>
      <group ref={steerRef}>
        {/* Stationary 6-Piston Red Performance Caliper */}
        <mesh
          position={[rimSide * 0.045, 0.02, isRear ? -0.155 : 0.155]}
          castShadow
        >
          <boxGeometry args={[0.085, 0.145, 0.095]} />
          <meshStandardMaterial color="#dc2626" roughness={0.28} metalness={0.4} />
        </mesh>

        {/* Rotating Tire + Forged Y-Spoke Alloy Rim + Slotted Brake Rotor */}
        <group ref={spinRef}>
          {/* Treaded Rubber Tire */}
          <mesh rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
            <cylinderGeometry args={[0.34, 0.34, tireWidth, 32]} />
            <meshStandardMaterial
              map={tireMap}
              bumpMap={tireBump}
              bumpScale={0.018}
              roughness={0.82}
              metalness={0.06}
            />
          </mesh>

          {/* Outer & Inner Tire Sidewall Profile Rings */}
          <mesh position={[rimSide * (tireWidth * 0.45), 0, 0]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.275, 0.064, 12, 32]} />
            <meshStandardMaterial color="#191c22" roughness={0.78} metalness={0.06} />
          </mesh>

          {/* Dark Forged Wheel Barrel */}
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.238, 0.238, tireWidth * 0.92, 28]} />
            <meshStandardMaterial color="#21252d" metalness={0.88} roughness={0.26} />
          </mesh>

          {/* Ventilated Steel Brake Rotor Disc */}
          <mesh position={[rimSide * 0.032, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.195, 0.195, 0.032, 28]} />
            <meshStandardMaterial color="#a6afbc" metalness={0.92} roughness={0.24} />
          </mesh>

          {/* 5 Twin Y-Spoke Forged Alloy Spokes */}
          {spokeAngles.map((angle, idx) => (
            <group key={idx} rotation={[angle, 0, 0]}>
              <mesh
                position={[rimSide * (tireWidth * 0.47), 0.115, 0.025]}
                rotation={[0.22, 0, 0]}
              >
                <boxGeometry args={[0.024, 0.23, 0.024]} />
                <meshStandardMaterial color="#d8dde5" metalness={0.94} roughness={0.14} />
              </mesh>
              <mesh
                position={[rimSide * (tireWidth * 0.47), 0.115, -0.025]}
                rotation={[-0.22, 0, 0]}
              >
                <boxGeometry args={[0.024, 0.23, 0.024]} />
                <meshStandardMaterial color="#d8dde5" metalness={0.94} roughness={0.14} />
              </mesh>
            </group>
          ))}

          {/* Machined Outer Rim Lip */}
          <mesh position={[rimSide * (tireWidth * 0.49), 0, 0]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.23, 0.018, 10, 32]} />
            <meshStandardMaterial color="#e6ebf2" metalness={0.96} roughness={0.12} />
          </mesh>

          {/* Center Lock Hub Cap */}
          <mesh position={[rimSide * (tireWidth * 0.50), 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.056, 0.056, 0.032, 16]} />
            <meshStandardMaterial color="#b91c1c" metalness={0.74} roughness={0.24} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

export default function SportsCar({
  telemetryRef,
  paintColor,
  isMobile = false,
}: SportsCarProps) {
  const rootRef = useRef<THREE.Group>(null);
  const sprungBodyRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Mesh>(null);
  const shadowMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const wheelMountRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const wheelSteerRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const wheelSpinRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const brakeMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const rainLightMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const reverseMatRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const exhaustGlowMatRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const bodyPitchRef = useRef(0);
  const bodyRollRef = useRef(0);
  const bodyHeaveRef = useRef(0);

  const {
    bodyGeo,
    cabinGeo,
    roofGeo,
    wingGeo,
    mirrorGeo,
    carbonTex,
    shadowHandle,
    shadowTex,
    tireTex,
    plateTex,
  } = useMemo(() => {
    const sh = acquireContactShadowTexture();
    const tt = acquireTireTexture();
    return {
      bodyGeo: createSculptedBodyGeometry(),
      cabinGeo: createSculptedCabinGeometry(),
      roofGeo: createSculptedRoofGeometry(),
      wingGeo: createSpoilerWingGeometry(),
      mirrorGeo: createAeroMirrorGeometry(),
      carbonTex: createCarbonTexture(),
      shadowHandle: sh,
      shadowTex: sh.texture,
      tireTex: tt,
      plateTex: createBannerTexture('AS 01 · OR 26', 'DRIVINGWORLD GT-R', '#f8fafc', '#0f172a', '#1e40af'),
    };
  }, []);

  useEffect(() => {
    return () => {
      bodyGeo.dispose();
      cabinGeo.dispose();
      roofGeo.dispose();
      wingGeo.dispose();
      mirrorGeo.dispose();
      carbonTex.dispose();
      shadowHandle.release();
      tireTex.release();
      plateTex.dispose();
    };
  }, [bodyGeo, cabinGeo, roofGeo, wingGeo, mirrorGeo, carbonTex, shadowHandle, tireTex, plateTex]);

  useFrame((_, rawDelta) => {
    const tel = telemetryRef.current;
    const root = rootRef.current;
    if (!tel || !root) return;

    const dt = Math.min(rawDelta, 0.05);

    root.position.set(tel.position[0], tel.position[1], tel.position[2]);
    root.quaternion.set(
      tel.quaternion[0],
      tel.quaternion[1],
      tel.quaternion[2],
      tel.quaternion[3],
    );

    // Subtle sprung-body dive (braking), squat (acceleration), and cornering body roll
    if (sprungBodyRef.current && dt > 0) {
      const targetPitch = THREE.MathUtils.clamp(tel.longitudinalG * 0.026, -0.026, 0.032);
      const targetRoll = THREE.MathUtils.clamp(tel.lateralG * 0.024, -0.028, 0.028);
      const targetHeave = -Math.abs(targetPitch) * 0.25;

      bodyPitchRef.current = THREE.MathUtils.damp(bodyPitchRef.current, targetPitch, 10.5, dt);
      bodyRollRef.current = THREE.MathUtils.damp(bodyRollRef.current, targetRoll, 9.5, dt);
      bodyHeaveRef.current = THREE.MathUtils.damp(bodyHeaveRef.current, targetHeave, 11.0, dt);

      sprungBodyRef.current.rotation.x = bodyPitchRef.current;
      sprungBodyRef.current.rotation.z = bodyRollRef.current;
      sprungBodyRef.current.position.y = bodyHeaveRef.current;
    }

    let groundOffsetSum = 0;
    let groundedCount = 0;
    for (let i = 0; i < 4; i++) {
      const mount = wheelMountRefs.current[i];
      const steer = wheelSteerRefs.current[i];
      const spin = wheelSpinRefs.current[i];
      const wTel = tel.wheels[i];
      const baseCoord = WHEEL_MOUNT_COORDS[i];

      if (wTel.grounded) {
        groundOffsetSum += baseCoord[1] + wTel.suspensionOffset - 0.34;
        groundedCount++;
      }

      if (mount) {
        mount.position.set(
          baseCoord[0],
          baseCoord[1] + wTel.suspensionOffset,
          baseCoord[2],
        );
      }
      if (steer) {
        steer.rotation.y = wTel.steerAngle;
      }
      if (spin) {
        spin.rotation.x = wTel.spinAngle;
      }
    }

    if (shadowRef.current && shadowMatRef.current) {
      const avgGroundLocalY = groundedCount > 0 ? groundOffsetSum / groundedCount : -0.15;
      shadowRef.current.position.y = THREE.MathUtils.clamp(avgGroundLocalY + 0.025, -0.13, -0.02);
      _shadowInvQuat.copy(root.quaternion).invert();
      _shadowLocalUp.set(0, 1, 0).applyQuaternion(_shadowInvQuat).normalize();
      if (_shadowLocalUp.y > 0.2) {
        _shadowRotQuat.setFromUnitVectors(_planeNormalZ, _shadowLocalUp);
        shadowRef.current.quaternion.copy(_shadowRotQuat);
      }
      shadowMatRef.current.opacity = 0.72 * (groundedCount / 4);
    }

    const brakeGlow = tel.isBraking ? Math.max(0.65, tel.brake, tel.handbrake ? 0.9 : 0.65) : 0;
    if (brakeMatRef.current) {
      brakeMatRef.current.emissiveIntensity = 1.05 + brakeGlow * 4.4;
    }
    if (rainLightMatRef.current) {
      rainLightMatRef.current.emissiveIntensity = 1.5 + brakeGlow * 2.8;
    }
    const revEmissive = tel.isReversing ? 3.8 : 0.05;
    for (let i = 0; i < 2; i++) {
      const m = reverseMatRefs.current[i];
      if (m) m.emissiveIntensity = revEmissive;
    }
    const rpmFrac = THREE.MathUtils.clamp((tel.rpm - 2200) / 5600, 0, 1);
    const exEmissive = tel.throttle * (0.25 + rpmFrac * 1.15);
    for (let i = 0; i < 4; i++) {
      const m = exhaustGlowMatRefs.current[i];
      if (m) m.emissiveIntensity = exEmissive;
    }
  }, -1);

  return (
    <group ref={rootRef}>
      {/* Grounding Contact Shadow Plane kept level above road surface with polygonOffset to avoid z-fighting */}
      <mesh
        ref={shadowRef}
        position={[0, -0.115, 0.02]}
        rotation={[-Math.PI / 2, 0, 0]}
        renderOrder={2}
      >
        <planeGeometry args={[2.45, 4.95]} />
        <meshBasicMaterial
          ref={shadowMatRef}
          map={shadowTex}
          transparent
          opacity={0.72}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-6}
          polygonOffsetUnits={-6}
        />
      </mesh>

      {/* Sprung Bodywork Group (subtle dive, squat & cornering roll over grounded wheels) */}
      <group ref={sprungBodyRef}>
      {/* 1. Lofted 3D Sculpted GT Bodywork (Clearcoat Metallic + Subtle Iridescence) */}
      <mesh geometry={bodyGeo} castShadow receiveShadow>
        <meshPhysicalMaterial
          color={paintColor}
          metalness={0.72}
          roughness={0.17}
          clearcoat={1.0}
          clearcoatRoughness={0.035}
          iridescence={0.14}
          iridescenceIOR={1.32}
          envMapIntensity={1.6}
        />
      </mesh>

      {/* Carbon Hood Heat Extractor Vents */}
      {[-0.31, 0.31].map((vx, i) => (
        <mesh key={`vent-${i}`} position={[vx, 0.56, -1.24]} rotation={[0.09, 0, 0]}>
          <boxGeometry args={[0.21, 0.025, 0.36]} />
          <meshStandardMaterial map={carbonTex} color="#1a1d24" roughness={0.38} metalness={0.28} />
        </mesh>
      ))}

      {/* Curved Wheel Arch Lip Flares Framing Open Wheel Wells */}
      {WHEEL_MOUNT_COORDS.map((coord, idx) => (
        <mesh
          key={`arch-${idx}`}
          position={[coord[0] > 0 ? coord[0] + 0.08 : coord[0] - 0.08, 0.24, coord[2]]}
          rotation={[0, Math.PI / 2, 0]}
          castShadow={!isMobile}
        >
          <torusGeometry args={[0.425, 0.048, 10, 24, Math.PI]} />
          <meshPhysicalMaterial
            color={paintColor}
            metalness={0.72}
            roughness={0.17}
            clearcoat={1.0}
            clearcoatRoughness={0.04}
            envMapIntensity={1.55}
          />
        </mesh>
      ))}

      {/* Sculpted Side Air Intake Scoops behind Doors */}
      {[-0.91, 0.91].map((x, idx) => (
        <mesh key={`scoop-${idx}`} position={[x, 0.36, 0.62]} rotation={[0, x > 0 ? -0.06 : 0.06, 0]} castShadow={!isMobile}>
          <boxGeometry args={[0.08, 0.24, 0.54]} />
          <meshStandardMaterial map={carbonTex} color="#12141a" roughness={0.5} metalness={0.25} />
        </mesh>
      ))}

      {/* 2. Lofted Curved Fastback Glasshouse & Sculpted Roof Shell */}
      <mesh geometry={cabinGeo} castShadow>
        <meshPhysicalMaterial
          color="#0b111b"
          metalness={0.22}
          roughness={0.035}
          clearcoat={1.0}
          clearcoatRoughness={0.025}
          envMapIntensity={1.85}
        />
      </mesh>
      <mesh geometry={roofGeo} castShadow receiveShadow>
        <meshPhysicalMaterial
          color={paintColor}
          metalness={0.72}
          roughness={0.17}
          clearcoat={1.0}
          clearcoatRoughness={0.035}
          envMapIntensity={1.6}
        />
      </mesh>

      {/* Windshield Wiper Blades */}
      <mesh position={[-0.2, 0.61, -0.89]} rotation={[0.18, 0.22, 0]}>
        <boxGeometry args={[0.42, 0.015, 0.025]} />
        <meshStandardMaterial color="#111318" roughness={0.6} />
      </mesh>
      <mesh position={[0.24, 0.61, -0.89]} rotation={[0.18, 0.22, 0]}>
        <boxGeometry args={[0.42, 0.015, 0.025]} />
        <meshStandardMaterial color="#111318" roughness={0.6} />
      </mesh>

      {/* 3. Carbon Aero Front Splitter, Winglets, Side Skirts & Rear Diffuser */}
      <mesh position={[0, 0.045, -2.14]} castShadow={!isMobile}>
        <boxGeometry args={[1.66, 0.04, 0.32]} />
        <meshStandardMaterial map={carbonTex} color="#1b1e26" roughness={0.36} metalness={0.28} />
      </mesh>
      {[-0.84, 0.84].map((wx, idx) => (
        <mesh key={`canard-${idx}`} position={[wx, 0.09, -2.10]}>
          <boxGeometry args={[0.03, 0.12, 0.24]} />
          <meshStandardMaterial map={carbonTex} color="#151820" roughness={0.38} />
        </mesh>
      ))}
      {[-0.88, 0.88].map((x, idx) => (
        <mesh key={`skirt-${idx}`} position={[x, 0.06, -0.02]} castShadow={!isMobile}>
          <boxGeometry args={[0.14, 0.055, 1.98]} />
          <meshStandardMaterial map={carbonTex} color="#1b1e26" roughness={0.38} metalness={0.25} />
        </mesh>
      ))}
      <mesh position={[0, 0.14, 2.13]} castShadow={!isMobile}>
        <boxGeometry args={[1.64, 0.18, 0.24]} />
        <meshStandardMaterial map={carbonTex} color="#171a20" roughness={0.42} metalness={0.25} />
      </mesh>
      {[-0.44, -0.15, 0.15, 0.44].map((x, idx) => (
        <mesh key={`fin-${idx}`} position={[x, 0.11, 2.21]}>
          <boxGeometry args={[0.032, 0.14, 0.16]} />
          <meshStandardMaterial color="#111318" roughness={0.5} metalness={0.4} />
        </mesh>
      ))}
      {/* F1-style Center Diffuser Brake Rain Light */}
      <mesh position={[0, 0.16, 2.25]}>
        <boxGeometry args={[0.11, 0.06, 0.02]} />
        <meshStandardMaterial
          ref={rainLightMatRef}
          color="#ef4444"
          emissive="#ef4444"
          emissiveIntensity={1.5}
          toneMapped={false}
        />
      </mesh>

      {/* Front Honeycomb Intake Grille & Rear License Plate */}
      <mesh position={[0, 0.19, -2.18]}>
        <boxGeometry args={[1.18, 0.16, 0.06]} />
        <meshStandardMaterial color="#0d0f14" roughness={0.68} metalness={0.35} />
      </mesh>
      <mesh position={[0, 0.34, 2.21]}>
        <planeGeometry args={[0.48, 0.12]} />
        <meshStandardMaterial map={plateTex} roughness={0.4} />
      </mesh>

      {/* 4. Swan-Neck Carbon Rear Wing Spoiler */}
      <mesh position={[0, 0.88, 2.08]} geometry={wingGeo} castShadow>
        <meshStandardMaterial map={carbonTex} color="#1c2028" roughness={0.3} metalness={0.38} />
      </mesh>
      {[-0.44, 0.44].map((x, idx) => (
        <mesh key={`pylon-${idx}`} position={[x, 0.74, 2.01]} rotation={[0.25, 0, 0]} castShadow={!isMobile}>
          <boxGeometry args={[0.04, 0.28, 0.12]} />
          <meshStandardMaterial color="#11141a" metalness={0.85} roughness={0.26} />
        </mesh>
      ))}
      {[-0.85, 0.85].map((x, idx) => (
        <mesh key={`endplate-${idx}`} position={[x, 0.87, 2.08]}>
          <boxGeometry args={[0.032, 0.17, 0.38]} />
          <meshStandardMaterial color="#151820" roughness={0.36} metalness={0.35} />
        </mesh>
      ))}

      {/* 5. Sculpted Teardrop Side Mirrors */}
      {[-1, 1].map((side) => (
        <group key={`mirror-${side}`} position={[side * 0.88, 0.66, -0.58]}>
          <mesh position={[-side * 0.06, -0.02, 0]} rotation={[0, 0, side * 0.35]}>
            <boxGeometry args={[0.12, 0.028, 0.055]} />
            <meshStandardMaterial color="#181b21" roughness={0.4} metalness={0.4} />
          </mesh>
          <mesh geometry={mirrorGeo} castShadow={!isMobile}>
            <meshPhysicalMaterial
              color={paintColor}
              metalness={0.72}
              roughness={0.17}
              clearcoat={1.0}
              envMapIntensity={1.6}
            />
          </mesh>
        </group>
      ))}

      {/* 6. Quad Burnt-Titanium Exhausts with Dark Bores & Subtle Throttle Ember Glow */}
      {[-0.58, -0.45, 0.45, 0.58].map((x, idx) => (
        <group key={`ex-${idx}`} position={[x, 0.15, 2.22]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.048, 0.048, 0.13, 16]} />
            <meshStandardMaterial color="#b4bcc8" metalness={0.96} roughness={0.14} />
          </mesh>
          <mesh position={[0, 0, 0.066]}>
            <circleGeometry args={[0.036, 12]} />
            <meshStandardMaterial
              ref={(el) => {
                exhaustGlowMatRefs.current[idx] = el;
              }}
              color="#090b0e"
              emissive="#ff5a1f"
              emissiveIntensity={0}
              roughness={0.9}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}

      {/* 7. Multi-Element LED Headlights with Clear Outer Lens */}
      {[-0.44, 0.44].map((x, idx) => (
        <group key={`hl-${idx}`} position={[x, 0.305, -2.04]} rotation={[0.18, x > 0 ? -0.22 : 0.22, 0]}>
          <mesh>
            <boxGeometry args={[0.32, 0.10, 0.12]} />
            <meshStandardMaterial color="#0f1218" roughness={0.22} metalness={0.7} />
          </mesh>
          <mesh position={[0, -0.022, -0.05]}>
            <boxGeometry args={[0.28, 0.03, 0.03]} />
            <meshStandardMaterial
              color="#ffffff"
              emissive="#e0f2fe"
              emissiveIntensity={2.8}
              toneMapped={false}
            />
          </mesh>
          {[-0.058, 0.058].map((px, pIdx) => (
            <mesh key={pIdx} position={[px, 0.012, -0.054]}>
              <sphereGeometry args={[0.028, 12, 12]} />
              <meshStandardMaterial
                color="#f8fafc"
                emissive="#fef3c7"
                emissiveIntensity={2.6}
                toneMapped={false}
              />
            </mesh>
          ))}
          <mesh position={[0, 0, -0.065]}>
            <boxGeometry args={[0.32, 0.10, 0.018]} />
            <meshPhysicalMaterial
              color="#e2e8f0"
              transparent
              opacity={0.26}
              roughness={0.04}
              clearcoat={1.0}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}

      {/* 8. Full-Width Recessed LED Taillight Bar, Brake Lights & Reverse Lamps */}
      <mesh position={[0, 0.51, 2.185]}>
        <boxGeometry args={[1.66, 0.09, 0.04]} />
        <meshStandardMaterial color="#111318" roughness={0.3} metalness={0.5} />
      </mesh>
      <mesh position={[0, 0.51, 2.205]}>
        <boxGeometry args={[1.56, 0.05, 0.04]} />
        <meshStandardMaterial
          ref={brakeMatRef}
          color="#ef4444"
          emissive="#ef4444"
          emissiveIntensity={1.05}
          toneMapped={false}
        />
      </mesh>
      {[-0.24, 0.24].map((x, idx) => (
        <mesh key={`rev-${idx}`} position={[x, 0.44, 2.205]}>
          <boxGeometry args={[0.14, 0.032, 0.04]} />
          <meshStandardMaterial
            ref={(el) => {
              reverseMatRefs.current[idx] = el;
            }}
            color="#f8fafc"
            emissive="#f8fafc"
            emissiveIntensity={0.05}
            toneMapped={false}
          />
        </mesh>
      ))}
      </group>

      {/* 9. Four Independent Articulated Wheels (FL, FR, RL, RR) */}
      {WHEEL_MOUNT_COORDS.map((coord, i) => (
        <WheelAssembly
          key={i}
          index={i}
          isRight={coord[0] > 0}
          isRear={coord[2] > 0}
          tireMap={tireTex.map}
          tireBump={tireTex.bump}
          mountRef={(el) => {
            wheelMountRefs.current[i] = el;
          }}
          steerRef={(el) => {
            wheelSteerRefs.current[i] = el;
          }}
          spinRef={(el) => {
            wheelSpinRefs.current[i] = el;
          }}
        />
      ))}
    </group>
  );
}
