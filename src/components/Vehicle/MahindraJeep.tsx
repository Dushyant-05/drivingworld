'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import {
  createBannerTexture,
  createContactShadowTexture,
  createTireTexture,
} from '@/src/systems/proceduralTextures';
import type { VehicleTelemetry } from '@/src/types/game';

interface MahindraJeepProps {
  telemetryRef: React.MutableRefObject<VehicleTelemetry | null>;
  paintColor?: string;
  isMobile?: boolean;
}

// Matches physics WHEEL_MOUNTS in vehiclePhysics.ts
const WHEEL_MOUNT_COORDS: readonly [number, number, number][] = [
  [-0.76, 0.36, -1.19], // FL
  [0.76, 0.36, -1.19],  // FR
  [-0.76, 0.36, 1.19],  // RL
  [0.76, 0.36, 1.19],   // RR
];

const TIRE_RADIUS = 0.39;
const TIRE_WIDTH = 0.25;
const EQ_SUSP_OFFSET = -0.135;

const _shadowInvQuat = new THREE.Quaternion();
const _shadowLocalUp = new THREE.Vector3();
const _planeNormalZ = new THREE.Vector3(0, 0, 1);
const _shadowRotQuat = new THREE.Quaternion();

function createSideTubGeometry(): THREE.BufferGeometry {
  // Classic MM540 flat-fender side profile in (z, y), extruded along X
  // -Z is front nose (-1.82), +Z is rear tailgate (+1.78)
  const s = new THREE.Shape();
  s.moveTo(-1.76, 0.56); // front nose bottom above bumper
  s.lineTo(-1.76, 0.90); // nose top before bonnet
  s.lineTo(-0.34, 0.93); // cowl base of windshield
  s.lineTo(-0.18, 0.88); // subtle door threshold rise
  // Classic Jeep low-cut door notch
  s.lineTo(-0.10, 0.69);
  s.lineTo(0.42, 0.69);
  s.lineTo(0.50, 0.89); // rear quarter beltline
  s.lineTo(1.74, 0.89); // rear corner top
  s.lineTo(1.74, 0.36); // rear tail lower corner
  // Rear wheel arch cutout centered at z = +1.19
  s.lineTo(1.62, 0.36);
  s.lineTo(1.52, 0.63);
  s.lineTo(0.86, 0.63);
  s.lineTo(0.76, 0.36);
  // Rocker panel under door
  s.lineTo(-0.74, 0.26);
  // Front wheel well cutout centered at z = -1.19
  s.lineTo(-0.80, 0.56);
  s.lineTo(-1.54, 0.56);
  s.lineTo(-1.76, 0.56);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.09,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.014,
    bevelSegments: 2,
    curveSegments: 6,
  });
  // Extrude runs along +Z initially; rotate so profile lies in YZ and extrudes along X
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createBonnetGeometry(): THREE.BufferGeometry {
  // Sculpted clamshell MM540 hood: narrower at front grille, flaring toward cowl
  const zStations = [-1.78, -1.68, -1.42, -1.05, -0.68, -0.36];
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < zStations.length; i++) {
    const z = zStations[i];
    const t = (z - -1.78) / (-0.36 - -1.78); // 0 front -> 1 cowl
    const halfW = 0.45 + t * 0.26; // 0.45m nose grille width -> 0.71m at cowl
    const baseEdgeY = 0.88 + t * 0.05;
    const crownY = 0.935 + t * 0.045;
    const shoulderW = halfW * 0.68;

    const ring: [number, number][] = [
      [-halfW, baseEdgeY - 0.04],
      [-halfW, baseEdgeY],
      [-shoulderW, crownY - 0.008],
      [0, crownY],
      [shoulderW, crownY - 0.008],
      [halfW, baseEdgeY],
      [halfW, baseEdgeY - 0.04],
    ];
    for (let k = 0; k < ring.length; k++) {
      positions.push(ring[k][0], ring[k][1], z);
    }
  }

  const ptsPerRing = 7;
  for (let i = 0; i < zStations.length - 1; i++) {
    for (let k = 0; k < ptsPerRing - 1; k++) {
      const a = i * ptsPerRing + k;
      const b = i * ptsPerRing + k + 1;
      const c = (i + 1) * ptsPerRing + k;
      const d = (i + 1) * ptsPerRing + k + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createFrontFenderFlareGeometry(): THREE.BufferGeometry {
  // Classic flat-topped Jeep front fender with outward flare and bevel lip
  const s = new THREE.Shape();
  s.moveTo(-1.76, 0.56);
  s.lineTo(-1.62, 0.87);
  s.lineTo(-0.82, 0.87);
  s.lineTo(-0.62, 0.30);
  s.lineTo(-0.74, 0.28);
  s.lineTo(-0.87, 0.72);
  s.lineTo(-1.54, 0.72);
  s.lineTo(-1.68, 0.54);
  s.lineTo(-1.76, 0.56);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.21,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createRearFenderFlareGeometry(): THREE.BufferGeometry {
  // Trapezoidal black ABS rear wheel-arch flare centered around z = 1.19
  const s = new THREE.Shape();
  s.moveTo(0.70, 0.34);
  s.lineTo(0.84, 0.69);
  s.lineTo(1.54, 0.69);
  s.lineTo(1.68, 0.34);
  s.lineTo(1.58, 0.34);
  s.lineTo(1.48, 0.61);
  s.lineTo(0.90, 0.61);
  s.lineTo(0.80, 0.34);
  s.lineTo(0.70, 0.34);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 1,
  });
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createRollCageGeometry(): THREE.BufferGeometry {
  // Continuous 4-point B-pillar + C-pillar tubular steel safety hoop & overhead rails
  const ptsB = [
    new THREE.Vector3(-0.68, 0.88, 0.48),
    new THREE.Vector3(-0.66, 1.46, 0.52),
    new THREE.Vector3(-0.56, 1.50, 0.52),
    new THREE.Vector3(0.56, 1.50, 0.52),
    new THREE.Vector3(0.66, 1.46, 0.52),
    new THREE.Vector3(0.68, 0.88, 0.48),
  ];
  const curveB = new THREE.CatmullRomCurve3(ptsB, false, 'centripetal', 0.12);
  return new THREE.TubeGeometry(curveB, 28, 0.026, 8, false);
}

function createRearCageGeo(): THREE.BufferGeometry {
  const ptsC = [
    new THREE.Vector3(-0.68, 0.89, 1.66),
    new THREE.Vector3(-0.65, 1.44, 1.58),
    new THREE.Vector3(-0.55, 1.47, 1.58),
    new THREE.Vector3(0.55, 1.47, 1.58),
    new THREE.Vector3(0.65, 1.44, 1.58),
    new THREE.Vector3(0.68, 0.89, 1.66),
  ];
  const curveC = new THREE.CatmullRomCurve3(ptsC, false, 'centripetal', 0.12);
  return new THREE.TubeGeometry(curveC, 24, 0.024, 8, false);
}

function AllTerrainWheel({
  side,
  isFront,
  tireTex,
  mountRef,
  steerRef,
  spinRef,
  mountPos,
}: {
  side: -1 | 1;
  isFront: boolean;
  tireTex: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture };
  mountRef: (el: THREE.Group | null) => void;
  steerRef: (el: THREE.Group | null) => void;
  spinRef: (el: THREE.Group | null) => void;
  mountPos: readonly [number, number, number];
}) {
  const outerFace = side; // -1 left (-X), +1 right (+X)
  const lugAngles = [0, 1, 2, 3, 4, 5];

  return (
    <group
      ref={mountRef}
      position={[mountPos[0], mountPos[1] + EQ_SUSP_OFFSET, mountPos[2]]}
    >
      <group ref={steerRef}>
        <group ref={spinRef}>
          {/* Main chunky all-terrain carcass */}
          <mesh rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
            <cylinderGeometry args={[TIRE_RADIUS, TIRE_RADIUS, TIRE_WIDTH, 28]} />
            <meshStandardMaterial
              map={tireTex.map}
              bumpMap={tireTex.bump}
              bumpScale={0.022}
              color="#1b1e23"
              roughness={0.86}
              metalness={0.04}
            />
          </mesh>

          {/* Rounded shoulder rings to soften cylindrical profile */}
          <mesh position={[-TIRE_WIDTH * 0.42, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[TIRE_RADIUS - 0.036, 0.036, 10, 28]} />
            <meshStandardMaterial color="#181b20" roughness={0.84} metalness={0.04} />
          </mesh>
          <mesh position={[TIRE_WIDTH * 0.42, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[TIRE_RADIUS - 0.036, 0.036, 10, 28]} />
            <meshStandardMaterial color="#181b20" roughness={0.84} metalness={0.04} />
          </mesh>

          {/* Chunky AT tread blocks around circumference */}
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((idx) => {
            const ang = (idx / 16) * Math.PI * 2;
            const rLug = TIRE_RADIUS - 0.004;
            return (
              <mesh
                key={idx}
                position={[
                  (idx % 2 === 0 ? 1 : -1) * 0.068,
                  Math.cos(ang) * rLug,
                  Math.sin(ang) * rLug,
                ]}
                rotation={[ang, 0, 0]}
              >
                <boxGeometry args={[0.072, 0.022, 0.056]} />
                <meshStandardMaterial color="#15181d" roughness={0.9} metalness={0.03} />
              </mesh>
            );
          })}

          {/* Deep-dish classic steel off-road rim */}
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.23, 0.23, TIRE_WIDTH + 0.008, 22]} />
            <meshStandardMaterial color="#1f242c" metalness={0.55} roughness={0.38} />
          </mesh>

          {/* Outer steel rim lip */}
          <mesh position={[outerFace * (TIRE_WIDTH * 0.46), 0, 0]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.215, 0.022, 10, 24]} />
            <meshStandardMaterial color="#d2d7df" metalness={0.78} roughness={0.28} />
          </mesh>

          {/* Recessed center dish */}
          <mesh
            position={[outerFace * (TIRE_WIDTH * 0.34), 0, 0]}
            rotation={[0, 0, Math.PI / 2]}
          >
            <cylinderGeometry args={[0.17, 0.19, 0.045, 20]} />
            <meshStandardMaterial color="#272c35" metalness={0.58} roughness={0.34} />
          </mesh>

          {/* 6 steel wheel lug nuts */}
          {lugAngles.map((k) => {
            const a = (k / 6) * Math.PI * 2;
            return (
              <mesh
                key={k}
                position={[
                  outerFace * (TIRE_WIDTH * 0.44),
                  Math.cos(a) * 0.115,
                  Math.sin(a) * 0.115,
                ]}
                rotation={[0, 0, Math.PI / 2]}
              >
                <cylinderGeometry args={[0.012, 0.012, 0.026, 6]} />
                <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.22} />
              </mesh>
            );
          })}

          {/* Classic 4x4 locking hub (front) or heavy grease cap (rear) */}
          <mesh
            position={[outerFace * (TIRE_WIDTH * 0.52), 0, 0]}
            rotation={[0, 0, Math.PI / 2]}
          >
            <cylinderGeometry
              args={[isFront ? 0.052 : 0.056, isFront ? 0.058 : 0.06, isFront ? 0.068 : 0.042, 14]}
            />
            <meshStandardMaterial
              color={isFront ? '#94a3b8' : '#181b21'}
              metalness={isFront ? 0.85 : 0.45}
              roughness={isFront ? 0.25 : 0.45}
            />
          </mesh>
          {isFront && (
            <mesh
              position={[outerFace * (TIRE_WIDTH * 0.65), 0, 0]}
              rotation={[0, 0, Math.PI / 2]}
            >
              <cylinderGeometry args={[0.036, 0.036, 0.022, 10]} />
              <meshStandardMaterial color="#991b1b" metalness={0.5} roughness={0.35} />
            </mesh>
          )}
        </group>
      </group>
    </group>
  );
}

export default function MahindraJeep({
  telemetryRef,
  paintColor = '#efe8d8',
  isMobile = false,
}: MahindraJeepProps) {
  const rootRef = useRef<THREE.Group>(null);
  const engineVibrRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Mesh>(null);
  const shadowMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const wheelMountRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const wheelSteerRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const wheelSpinRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const frontAxleRef = useRef<THREE.Group>(null);
  const rearAxleRef = useRef<THREE.Group>(null);
  const steeringWheelRef = useRef<THREE.Group>(null);
  const brakeMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const reverseMatRef = useRef<THREE.MeshStandardMaterial>(null);

  const {
    sideTubGeo,
    bonnetGeo,
    frontFenderGeo,
    rearFenderGeo,
    rollCageMainGeo,
    rollCageRearGeo,
    shadowTex,
    tireTex,
    plateTex,
  } = useMemo(() => {
    return {
      sideTubGeo: createSideTubGeometry(),
      bonnetGeo: createBonnetGeometry(),
      frontFenderGeo: createFrontFenderFlareGeometry(),
      rearFenderGeo: createRearFenderFlareGeometry(),
      rollCageMainGeo: createRollCageGeometry(),
      rollCageRearGeo: createRearCageGeo(),
      shadowTex: createContactShadowTexture(),
      tireTex: createTireTexture(),
      plateTex: createBannerTexture('AS 01 · MM 540', 'CLASSIC 4X4', '#f8fafc', '#0f172a', '#1e293b'),
    };
  }, []);

  useEffect(() => {
    return () => {
      sideTubGeo.dispose();
      bonnetGeo.dispose();
      frontFenderGeo.dispose();
      rearFenderGeo.dispose();
      rollCageMainGeo.dispose();
      rollCageRearGeo.dispose();
      shadowTex.dispose();
      tireTex.map.dispose();
      tireTex.bump.dispose();
      plateTex.dispose();
    };
  }, [
    sideTubGeo,
    bonnetGeo,
    frontFenderGeo,
    rearFenderGeo,
    rollCageMainGeo,
    rollCageRearGeo,
    shadowTex,
    tireTex,
    plateTex,
  ]);

  useFrame((state) => {
    const tel = telemetryRef.current;
    const root = rootRef.current;
    if (!tel || !root) return;

    root.position.set(tel.position[0], tel.position[1], tel.position[2]);
    root.quaternion.set(
      tel.quaternion[0],
      tel.quaternion[1],
      tel.quaternion[2],
      tel.quaternion[3],
    );

    // Subtle diesel idle pulse on bonnet/windshield group only at near-standstill (< 2e-4 m amplitude)
    if (engineVibrRef.current) {
      const idleFactor = Math.max(0, 1 - tel.speedKmh / 18) * 0.00055;
      const t = state.clock.elapsedTime;
      engineVibrRef.current.position.y = Math.sin(t * 28) * idleFactor;
    }

    // Keep contact shadow flat on road beneath chassis
    if (shadowRef.current && shadowMatRef.current) {
      _shadowInvQuat.copy(root.quaternion).invert();
      _shadowLocalUp.set(0, 1, 0).applyQuaternion(_shadowInvQuat).normalize();
      _shadowRotQuat.setFromUnitVectors(_planeNormalZ, _shadowLocalUp);
      shadowRef.current.quaternion.copy(_shadowRotQuat);
      shadowRef.current.position.y = -0.14;
      let groundedCount = 0;
      for (let i = 0; i < 4; i++) {
        if (tel.wheels[i].grounded) groundedCount++;
      }
      shadowMatRef.current.opacity = 0.28 + (groundedCount / 4) * 0.42;
    }

    // Articulate all 4 wheels cleanly from Rapier suspension & steering telemetry
    let flY = WHEEL_MOUNT_COORDS[0][1] + EQ_SUSP_OFFSET;
    let frY = WHEEL_MOUNT_COORDS[1][1] + EQ_SUSP_OFFSET;
    let rlY = WHEEL_MOUNT_COORDS[2][1] + EQ_SUSP_OFFSET;
    let rrY = WHEEL_MOUNT_COORDS[3][1] + EQ_SUSP_OFFSET;

    for (let i = 0; i < 4; i++) {
      const w = tel.wheels[i];
      const mount = wheelMountRefs.current[i];
      const steer = wheelSteerRefs.current[i];
      const spin = wheelSpinRefs.current[i];
      const hubY = WHEEL_MOUNT_COORDS[i][1] + w.suspensionOffset;

      if (i === 0) flY = hubY;
      else if (i === 1) frY = hubY;
      else if (i === 2) rlY = hubY;
      else rrY = hubY;

      if (mount) mount.position.y = hubY;
      if (steer && i < 2) steer.rotation.y = w.steerAngle;
      if (spin) spin.rotation.x = -w.spinAngle;
    }

    // Live solid axles articulate directly between left/right hubs
    if (frontAxleRef.current) {
      frontAxleRef.current.position.y = (flY + frY) * 0.5;
      frontAxleRef.current.rotation.z = Math.atan2(frY - flY, 1.52);
    }
    if (rearAxleRef.current) {
      rearAxleRef.current.position.y = (rlY + rrY) * 0.5;
      rearAxleRef.current.rotation.z = Math.atan2(rrY - rlY, 1.52);
    }

    // Steering wheel rotates in driver cockpit
    if (steeringWheelRef.current) {
      steeringWheelRef.current.rotation.z = tel.steerAngle * 2.1;
    }

    // Tail lamps & reverse lamp glow
    if (brakeMatRef.current) {
      brakeMatRef.current.emissiveIntensity = tel.isBraking || tel.handbrake ? 3.2 : 0.72;
    }
    if (reverseMatRef.current) {
      reverseMatRef.current.emissiveIntensity = tel.isReversing ? 3.0 : 0.08;
    }
  });

  const bodyFinishProps = isMobile
    ? { color: paintColor, metalness: 0.16, roughness: 0.36 }
    : { color: paintColor, metalness: 0.20, roughness: 0.32, clearcoat: 0.38, clearcoatRoughness: 0.24 };

  const darkSteel = '#17191e';
  const slateTrim = '#252932';
  const leatherTan = '#6b472b';

  return (
    <group ref={rootRef}>
      {/* Grounded contact shadow */}
      <mesh ref={shadowRef} position={[0, -0.14, 0.02]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[2.38, 4.35]} />
        <meshBasicMaterial
          ref={shadowMatRef}
          map={shadowTex}
          transparent
          opacity={0.7}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-1}
        />
      </mesh>

      {/* Main Chassis & Body */}
      <group ref={engineVibrRef}>
        {/* Steel ladder chassis rails & crossmembers */}
        <mesh position={[-0.42, 0.23, 0]} castShadow>
          <boxGeometry args={[0.075, 0.10, 3.55]} />
          <meshStandardMaterial color={darkSteel} metalness={0.5} roughness={0.62} />
        </mesh>
        <mesh position={[0.42, 0.23, 0]} castShadow>
          <boxGeometry args={[0.075, 0.10, 3.55]} />
          <meshStandardMaterial color={darkSteel} metalness={0.5} roughness={0.62} />
        </mesh>
        {/* Front & rear skid/diff guard crossmembers */}
        <mesh position={[0, 0.22, -1.35]}>
          <boxGeometry args={[0.92, 0.08, 0.12]} />
          <meshStandardMaterial color={darkSteel} metalness={0.48} roughness={0.65} />
        </mesh>
        <mesh position={[0, 0.24, 1.32]}>
          <boxGeometry args={[0.92, 0.08, 0.12]} />
          <meshStandardMaterial color={darkSteel} metalness={0.48} roughness={0.65} />
        </mesh>

        {/* Underbody tub floor & rear cargo deck */}
        <mesh position={[0, 0.33, 0.16]} castShadow receiveShadow>
          <boxGeometry args={[1.42, 0.07, 2.75]} />
          <meshStandardMaterial color="#1d2026" metalness={0.35} roughness={0.72} />
        </mesh>
        {/* Transmission tunnel */}
        <mesh position={[0, 0.42, -0.22]}>
          <boxGeometry args={[0.28, 0.14, 0.92]} />
          <meshStandardMaterial color="#1f232a" metalness={0.28} roughness={0.76} />
        </mesh>

        {/* Left & Right extruded classic MM540 flat-fender body tub walls */}
        <mesh position={[-0.73, 0, 0]} geometry={sideTubGeo} castShadow receiveShadow>
          <meshPhysicalMaterial {...bodyFinishProps} />
        </mesh>
        <mesh position={[0.64, 0, 0]} geometry={sideTubGeo} castShadow receiveShadow>
          <meshPhysicalMaterial {...bodyFinishProps} />
        </mesh>

        {/* Sculpted Clamshell Bonnet */}
        <mesh geometry={bonnetGeo} castShadow receiveShadow>
          <meshPhysicalMaterial {...bodyFinishProps} />
        </mesh>

        {/* Bonnet Cooling Louver Strips & Rubber Latches */}
        {[-1, 1].map((side) => (
          <group key={side}>
            {/* Side fender cowl step */}
            <mesh position={[side * 0.56, 0.87, -1.06]} castShadow>
              <boxGeometry args={[0.26, 0.045, 1.25]} />
              <meshPhysicalMaterial {...bodyFinishProps} />
            </mesh>
            {/* Rubber bonnet hold-down latch */}
            <mesh position={[side * 0.46, 0.87, -1.56]}>
              <boxGeometry args={[0.032, 0.11, 0.048]} />
              <meshStandardMaterial color="#121418" roughness={0.85} metalness={0.05} />
            </mesh>
            {/* Side bonnet louvers */}
            {[-1.32, -1.24, -1.16, -1.08, -1.00].map((lz) => (
              <mesh key={lz} position={[side * 0.47, 0.875, lz]} rotation={[0, 0, side * 0.25]}>
                <boxGeometry args={[0.025, 0.055, 0.028]} />
                <meshStandardMaterial color={darkSteel} roughness={0.7} />
              </mesh>
            ))}
            {/* Front & Rear Flared Wheel Arches (black matte trim) */}
            <mesh
              position={[side === -1 ? -0.92 : 0.71, 0, 0]}
              geometry={frontFenderGeo}
              castShadow
              receiveShadow
            >
              <meshStandardMaterial color={darkSteel} roughness={0.62} metalness={0.14} />
            </mesh>
            <mesh
              position={[side === -1 ? -0.84 : 0.70, 0, 0]}
              geometry={rearFenderGeo}
              castShadow
              receiveShadow
            >
              <meshStandardMaterial color={darkSteel} roughness={0.62} metalness={0.14} />
            </mesh>

            {/* Steel side step / rock slider */}
            <mesh position={[side * 0.78, 0.29, -0.02]} castShadow>
              <boxGeometry args={[0.17, 0.04, 1.18]} />
              <meshStandardMaterial color={darkSteel} metalness={0.48} roughness={0.68} />
            </mesh>
            {/* Outer door hinge blocks & handle */}
            <mesh position={[side * 0.755, 0.66, -0.32]}>
              <boxGeometry args={[0.03, 0.04, 0.06]} />
              <meshStandardMaterial color={darkSteel} metalness={0.6} roughness={0.45} />
            </mesh>
            <mesh position={[side * 0.755, 0.50, -0.32]}>
              <boxGeometry args={[0.03, 0.04, 0.06]} />
              <meshStandardMaterial color={darkSteel} metalness={0.6} roughness={0.45} />
            </mesh>
            <mesh position={[side * 0.76, 0.65, 0.34]}>
              <boxGeometry args={[0.035, 0.028, 0.095]} />
              <meshStandardMaterial color={darkSteel} metalness={0.65} roughness={0.4} />
            </mesh>
          </group>
        ))}

        {/* Cowl panel between bonnet and windshield */}
        <mesh position={[0, 0.92, -0.36]} castShadow receiveShadow>
          <boxGeometry args={[1.44, 0.08, 0.14]} />
          <meshPhysicalMaterial {...bodyFinishProps} />
        </mesh>
        {/* Fresh air intake vent on cowl */}
        <mesh position={[0, 0.962, -0.37]}>
          <boxGeometry args={[0.42, 0.015, 0.065]} />
          <meshStandardMaterial color={darkSteel} roughness={0.7} />
        </mesh>

        {/* CLASSIC 7-SLOT VERTICAL FRONT GRILLE & ROUND HEADLAMPS */}
        <group position={[0, 0.71, -1.78]}>
          {/* Painted grille surround fascia */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={[1.22, 0.41, 0.07]} />
            <meshPhysicalMaterial {...bodyFinishProps} />
          </mesh>
          {/* Matte black radiator backing behind vertical slots */}
          <mesh position={[0, -0.01, 0.015]}>
            <boxGeometry args={[0.64, 0.28, 0.03]} />
            <meshStandardMaterial color="#0b0d11" roughness={0.9} />
          </mesh>
          {/* 7 classic vertical grille slots */}
          {[-0.255, -0.17, -0.085, 0, 0.085, 0.17, 0.255].map((gx, idx) => (
            <mesh key={idx} position={[gx, -0.01, -0.025]}>
              <boxGeometry args={[0.044, 0.255, 0.03]} />
              <meshStandardMaterial color="#0d0f14" roughness={0.85} />
            </mesh>
          ))}
          {/* Chrome Mahindra vintage nose badge */}
          <mesh position={[0, 0.155, -0.038]}>
            <boxGeometry args={[0.14, 0.028, 0.014]} />
            <meshStandardMaterial color="#d9dfe8" metalness={0.88} roughness={0.2} />
          </mesh>

          {/* Left & Right Round Chrome-Bezel Headlamps + Amber Turn Indicators */}
          {[-0.44, 0.44].map((hx, idx) => (
            <group key={idx} position={[hx, 0.03, -0.03]}>
              {/* Chrome outer ring */}
              <mesh rotation={[0, Math.PI, 0]}>
                <torusGeometry args={[0.105, 0.016, 10, 24]} />
                <meshStandardMaterial color="#e2e8f0" metalness={0.94} roughness={0.14} />
              </mesh>
              {/* Warm halogen reflector */}
              <mesh position={[0, 0, 0.008]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.095, 0.095, 0.02, 20]} />
                <meshStandardMaterial
                  color="#fffbeb"
                  emissive="#fef08a"
                  emissiveIntensity={2.6}
                  roughness={0.15}
                />
              </mesh>
              {/* Clear headlamp glass cover */}
              <mesh position={[0, 0, -0.01]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.098, 0.098, 0.008, 20]} />
                <meshPhysicalMaterial
                  color="#ffffff"
                  transparent
                  opacity={0.28}
                  roughness={0.05}
                  metalness={0.1}
                />
              </mesh>
              {/* Amber indicator lamp below headlight */}
              <mesh position={[hx > 0 ? 0.06 : -0.06, -0.145, 0.0]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.034, 0.034, 0.028, 12]} />
                <meshStandardMaterial
                  color="#f59e0b"
                  emissive="#d97706"
                  emissiveIntensity={0.6}
                  roughness={0.25}
                />
              </mesh>
            </group>
          ))}
        </group>

        {/* HEAVY STEEL FRONT BUMPER WITH TOW SHACKLES & BRUSH BAR */}
        <group position={[0, 0.40, -1.91]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[1.64, 0.11, 0.13]} />
            <meshStandardMaterial color={darkSteel} metalness={0.55} roughness={0.48} />
          </mesh>
          {/* Tapered bumper end-caps */}
          {[-0.84, 0.84].map((bx, idx) => (
            <mesh key={idx} position={[bx, 0, 0.035]} rotation={[0, bx > 0 ? -0.35 : 0.35, 0]}>
              <boxGeometry args={[0.10, 0.105, 0.11]} />
              <meshStandardMaterial color={darkSteel} metalness={0.55} roughness={0.48} />
            </mesh>
          ))}
          {/* Center A-frame nudge bar */}
          <mesh position={[-0.30, 0.17, 0.01]} rotation={[0, 0, -0.22]}>
            <cylinderGeometry args={[0.022, 0.022, 0.28, 10]} />
            <meshStandardMaterial color={darkSteel} metalness={0.6} roughness={0.42} />
          </mesh>
          <mesh position={[0.30, 0.17, 0.01]} rotation={[0, 0, 0.22]}>
            <cylinderGeometry args={[0.022, 0.022, 0.28, 10]} />
            <meshStandardMaterial color={darkSteel} metalness={0.6} roughness={0.42} />
          </mesh>
          <mesh position={[0, 0.29, 0.01]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.022, 0.022, 0.56, 10]} />
            <meshStandardMaterial color={darkSteel} metalness={0.6} roughness={0.42} />
          </mesh>
          {/* Red forged recovery D-shackles */}
          {[-0.42, 0.42].map((sx, idx) => (
            <mesh key={idx} position={[sx, -0.02, -0.08]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.032, 0.009, 8, 14]} />
              <meshStandardMaterial color="#b91c1c" metalness={0.42} roughness={0.42} />
            </mesh>
          ))}
          {/* Front number plate */}
          <mesh position={[0, -0.01, -0.068]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.38, 0.085]} />
            <meshStandardMaterial map={plateTex} roughness={0.35} />
          </mesh>
        </group>

        {/* UPRIGHT FRAMED WINDSHIELD + WIPERS + VINTAGE MIRRORS */}
        <group position={[0, 1.22, -0.33]} rotation={[-0.14, 0, 0]}>
          {/* Outer steel windshield frame */}
          <mesh position={[0, 0.25, 0]} castShadow>
            <boxGeometry args={[1.40, 0.055, 0.048]} />
            <meshStandardMaterial color={darkSteel} metalness={0.45} roughness={0.48} />
          </mesh>
          <mesh position={[0, -0.25, 0]} castShadow>
            <boxGeometry args={[1.42, 0.065, 0.052]} />
            <meshStandardMaterial color={darkSteel} metalness={0.45} roughness={0.48} />
          </mesh>
          <mesh position={[-0.68, 0, 0]} castShadow>
            <boxGeometry args={[0.055, 0.54, 0.05]} />
            <meshStandardMaterial color={darkSteel} metalness={0.45} roughness={0.48} />
          </mesh>
          <mesh position={[0.68, 0, 0]} castShadow>
            <boxGeometry args={[0.055, 0.54, 0.05]} />
            <meshStandardMaterial color={darkSteel} metalness={0.45} roughness={0.48} />
          </mesh>
          {/* Windshield tinted laminated glass */}
          <mesh position={[0, 0, 0.004]}>
            <planeGeometry args={[1.30, 0.45]} />
            <meshPhysicalMaterial
              color="#9fb8c9"
              transparent
              opacity={0.28}
              roughness={0.08}
              metalness={0.12}
              side={THREE.DoubleSide}
            />
          </mesh>
          {/* Interior rearview mirror */}
          <mesh position={[0, 0.17, 0.06]}>
            <boxGeometry args={[0.16, 0.045, 0.025]} />
            <meshStandardMaterial color="#111318" roughness={0.5} />
          </mesh>
          {/* Dual windshield wipers */}
          {[-0.28, 0.24].map((wx, idx) => (
            <mesh key={idx} position={[wx, -0.14, -0.028]} rotation={[0, 0, 0.35]}>
              <boxGeometry args={[0.015, 0.24, 0.012]} />
              <meshStandardMaterial color="#0d0f14" roughness={0.7} />
            </mesh>
          ))}
          {/* Vintage round hinge-mounted side mirrors */}
          {[-1, 1].map((side) => (
            <group key={side} position={[side * 0.72, -0.10, -0.01]}>
              <mesh position={[side * 0.08, 0.04, 0]} rotation={[0, 0, side * -0.45]}>
                <cylinderGeometry args={[0.008, 0.008, 0.18, 8]} />
                <meshStandardMaterial color={darkSteel} metalness={0.65} roughness={0.38} />
              </mesh>
              <mesh position={[side * 0.14, 0.10, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.062, 0.062, 0.018, 16]} />
                <meshStandardMaterial color={darkSteel} metalness={0.55} roughness={0.4} />
              </mesh>
            </group>
          ))}
        </group>

        {/* TASTEFUL BLACK TUBULAR STEEL ROLL CAGE */}
        <mesh geometry={rollCageMainGeo} castShadow>
          <meshStandardMaterial color={darkSteel} metalness={0.52} roughness={0.44} />
        </mesh>
        <mesh geometry={rollCageRearGeo} castShadow>
          <meshStandardMaterial color={darkSteel} metalness={0.52} roughness={0.44} />
        </mesh>
        {/* Overhead longitudinal & front A-pillar tie bars */}
        {[-0.58, 0.58].map((rx, idx) => (
          <group key={idx}>
            <mesh position={[rx, 1.485, 1.05]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.022, 0.022, 1.08, 8]} />
              <meshStandardMaterial color={darkSteel} metalness={0.52} roughness={0.44} />
            </mesh>
            <mesh position={[rx * 1.04, 1.45, 0.09]} rotation={[Math.PI / 2 - 0.06, 0, 0]} castShadow>
              <cylinderGeometry args={[0.02, 0.02, 0.86, 8]} />
              <meshStandardMaterial color={darkSteel} metalness={0.52} roughness={0.44} />
            </mesh>
          </group>
        ))}

        {/* DETAILED OPEN-TOP INTERIOR: DASHBOARD, GAUGES, STEERING WHEEL & SEATS */}
        <group>
          {/* Steel dash fascia */}
          <mesh position={[0, 0.82, -0.26]} castShadow>
            <boxGeometry args={[1.34, 0.22, 0.16]} />
            <meshStandardMaterial color={slateTrim} metalness={0.32} roughness={0.62} />
          </mesh>
          {/* Padded dash top */}
          <mesh position={[0, 0.93, -0.26]}>
            <boxGeometry args={[1.34, 0.035, 0.18]} />
            <meshStandardMaterial color="#13151a" roughness={0.82} />
          </mesh>
          {/* Instrument cluster binnacle (Right-Hand Drive — Indian MM540!) */}
          <mesh position={[0.35, 0.83, -0.17]}>
            <boxGeometry args={[0.32, 0.12, 0.04]} />
            <meshStandardMaterial color="#0f1116" roughness={0.65} />
          </mesh>
          {[0.28, 0.35, 0.42].map((gx, i) => (
            <mesh key={i} position={[gx, 0.83, -0.148]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.036, 0.036, 0.01, 14]} />
              <meshStandardMaterial
                color="#090b10"
                emissive="#f59e0b"
                emissiveIntensity={0.45}
                roughness={0.3}
              />
            </mesh>
          ))}
          {/* Classic passenger steel grab bar */}
          <mesh position={[-0.36, 0.82, -0.15]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.012, 0.012, 0.36, 8]} />
            <meshStandardMaterial color="#d4d8df" metalness={0.78} roughness={0.28} />
          </mesh>

          {/* RHD Steering Column & Articulating 3-Spoke Steering Wheel */}
          <mesh position={[0.35, 0.78, -0.08]} rotation={[Math.PI / 2 - 0.38, 0, 0]}>
            <cylinderGeometry args={[0.024, 0.028, 0.30, 10]} />
            <meshStandardMaterial color={darkSteel} metalness={0.45} roughness={0.55} />
          </mesh>
          <group ref={steeringWheelRef} position={[0.35, 0.84, 0.04]} rotation={[-0.38, 0, 0]}>
            <mesh>
              <torusGeometry args={[0.165, 0.018, 10, 24]} />
              <meshStandardMaterial color="#121418" roughness={0.72} metalness={0.12} />
            </mesh>
            <mesh>
              <cylinderGeometry args={[0.04, 0.04, 0.032, 14]} />
              <meshStandardMaterial color="#1e222a" roughness={0.5} />
            </mesh>
            {[0, 2.1, -2.1].map((ang, i) => (
              <mesh
                key={i}
                position={[Math.sin(ang) * 0.08, Math.cos(ang) * 0.08, 0]}
                rotation={[0, 0, -ang]}
              >
                <boxGeometry args={[0.02, 0.14, 0.012]} />
                <meshStandardMaterial color="#cbd5e1" metalness={0.82} roughness={0.25} />
              </mesh>
            ))}
          </group>

          {/* Gear Stick + 4x4 Transfer Case Lever */}
          <group position={[0.02, 0.48, 0.02]}>
            <mesh position={[-0.03, 0.18, 0]} rotation={[0.16, 0, 0]}>
              <cylinderGeometry args={[0.009, 0.011, 0.38, 8]} />
              <meshStandardMaterial color="#181b20" metalness={0.55} roughness={0.45} />
            </mesh>
            <mesh position={[-0.03, 0.37, 0.03]}>
              <sphereGeometry args={[0.024, 10, 10]} />
              <meshStandardMaterial color="#101216" roughness={0.6} />
            </mesh>
            <mesh position={[0.07, 0.12, -0.06]} rotation={[-0.12, 0, 0]}>
              <cylinderGeometry args={[0.008, 0.01, 0.25, 8]} />
              <meshStandardMaterial color="#181b20" metalness={0.55} roughness={0.45} />
            </mesh>
            <mesh position={[0.07, 0.245, -0.075]}>
              <sphereGeometry args={[0.02, 10, 10]} />
              <meshStandardMaterial color="#7f1d1d" roughness={0.55} />
            </mesh>
          </group>

          {/* Driver & Co-Driver Heritage Leatherette Bucket Seats */}
          {[-0.36, 0.36].map((sx, idx) => (
            <group key={idx} position={[sx, 0.50, 0.32]}>
              {/* Seat cushion */}
              <mesh castShadow receiveShadow>
                <boxGeometry args={[0.45, 0.12, 0.46]} />
                <meshStandardMaterial color={leatherTan} roughness={0.78} metalness={0.04} />
              </mesh>
              {/* Backrest */}
              <mesh position={[0, 0.29, 0.19]} rotation={[-0.14, 0, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.43, 0.50, 0.11]} />
                <meshStandardMaterial color={leatherTan} roughness={0.78} metalness={0.04} />
              </mesh>
              {/* Subtle headrest */}
              <mesh position={[0, 0.60, 0.23]} rotation={[-0.08, 0, 0]} castShadow>
                <boxGeometry args={[0.24, 0.15, 0.085]} />
                <meshStandardMaterial color="#583a22" roughness={0.78} />
              </mesh>
            </group>
          ))}

          {/* Rear Bench Seat */}
          <group position={[0, 0.54, 1.24]}>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[1.18, 0.12, 0.44]} />
              <meshStandardMaterial color={leatherTan} roughness={0.78} />
            </mesh>
            <mesh position={[0, 0.25, 0.18]} rotation={[-0.1, 0, 0]} castShadow receiveShadow>
              <boxGeometry args={[1.16, 0.42, 0.10]} />
              <meshStandardMaterial color={leatherTan} roughness={0.78} />
            </mesh>
          </group>
        </group>

        {/* REAR TAILGATE, FULL-SIZE SPARE WHEEL, JERRYCAN, REAR BUMPER & LAMPS */}
        <group>
          {/* Tailgate panel */}
          <mesh position={[0, 0.62, 1.72]} castShadow receiveShadow>
            <boxGeometry args={[1.38, 0.52, 0.06]} />
            <meshPhysicalMaterial {...bodyFinishProps} />
          </mesh>

          {/* Heavy steel rear bumper + corner bumperettes */}
          <mesh position={[0, 0.34, 1.83]} castShadow receiveShadow>
            <boxGeometry args={[1.64, 0.11, 0.11]} />
            <meshStandardMaterial color={darkSteel} metalness={0.55} roughness={0.48} />
          </mesh>
          {/* Rear number plate */}
          <mesh position={[-0.45, 0.52, 1.76]}>
            <planeGeometry args={[0.36, 0.085]} />
            <meshStandardMaterial map={plateTex} roughness={0.35} />
          </mesh>

          {/* Working Brake/Tail Lamps + Reverse Light */}
          {[-0.64, 0.64].map((tx, idx) => (
            <group key={idx} position={[tx, 0.60, 1.756]}>
              {/* Black housing */}
              <mesh>
                <boxGeometry args={[0.095, 0.21, 0.026]} />
                <meshStandardMaterial color="#101216" roughness={0.7} />
              </mesh>
              {/* Red brake / tail lens */}
              <mesh position={[0, 0.04, 0.015]}>
                <boxGeometry args={[0.072, 0.10, 0.01]} />
                <meshStandardMaterial
                  ref={idx === 0 ? brakeMatRef : undefined}
                  color="#dc2626"
                  emissive="#ef4444"
                  emissiveIntensity={0.72}
                  roughness={0.22}
                />
              </mesh>
              {/* Amber indicator lower */}
              <mesh position={[0, -0.055, 0.015]}>
                <boxGeometry args={[0.072, 0.055, 0.01]} />
                <meshStandardMaterial color="#d97706" emissive="#b45309" emissiveIntensity={0.22} />
              </mesh>
            </group>
          ))}
          {/* Center-right reverse lamp */}
          <mesh position={[0.45, 0.44, 1.756]}>
            <boxGeometry args={[0.09, 0.055, 0.022]} />
            <meshStandardMaterial
              ref={reverseMatRef}
              color="#f8fafc"
              emissive="#ffffff"
              emissiveIntensity={0.08}
              roughness={0.2}
            />
          </mesh>

          {/* Tailgate-mounted Full-Size AT Spare Wheel */}
          <group position={[0.14, 0.72, 1.88]} rotation={[0, Math.PI / 2, 0]}>
            <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.36, 0.36, 0.22, 24]} />
              <meshStandardMaterial
                map={tireTex.map}
                bumpMap={tireTex.bump}
                bumpScale={0.02}
                color="#1b1e23"
                roughness={0.86}
              />
            </mesh>
            <mesh rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.21, 0.21, 0.228, 18]} />
              <meshStandardMaterial color="#252932" metalness={0.55} roughness={0.38} />
            </mesh>
            <mesh position={[0.115, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[0.195, 0.018, 8, 20]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.82} roughness={0.25} />
            </mesh>
          </group>

          {/* Classic Rear Steel Jerrycan in Cage Bracket */}
          <group position={[-0.44, 0.72, 1.84]}>
            <mesh castShadow>
              <boxGeometry args={[0.24, 0.34, 0.14]} />
              <meshStandardMaterial color="#364231" metalness={0.35} roughness={0.58} />
            </mesh>
            {/* Jerrycan cap */}
            <mesh position={[0.05, 0.18, 0.02]}>
              <cylinderGeometry args={[0.022, 0.022, 0.03, 10]} />
              <meshStandardMaterial color={darkSteel} metalness={0.5} roughness={0.45} />
            </mesh>
          </group>

          {/* Exhaust tailpipe under rear left */}
          <mesh position={[-0.50, 0.21, 1.66]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.026, 0.026, 0.42, 10]} />
            <meshStandardMaterial color="#64748b" metalness={0.75} roughness={0.38} />
          </mesh>
        </group>

        {/* RAISED SUSPENSION COILS / SHOCK STRUTS */}
        {WHEEL_MOUNT_COORDS.map((coord, idx) => (
          <mesh
            key={idx}
            position={[coord[0] * 0.72, 0.36, coord[2]]}
            rotation={[0, 0, coord[0] > 0 ? 0.12 : -0.12]}
          >
            <cylinderGeometry args={[0.026, 0.026, 0.34, 10]} />
            <meshStandardMaterial color="#334155" metalness={0.65} roughness={0.38} />
          </mesh>
        ))}
      </group>

      {/* LIVE SOLID FRONT & REAR AXLE HOUSINGS WITH DIFFERENTIAL PUMPKINS */}
      <group ref={frontAxleRef} position={[0, WHEEL_MOUNT_COORDS[0][1] + EQ_SUSP_OFFSET, -1.19]}>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.036, 0.036, 1.38, 12]} />
          <meshStandardMaterial color={darkSteel} metalness={0.5} roughness={0.58} />
        </mesh>
        <mesh position={[0.14, 0, 0]}>
          <sphereGeometry args={[0.095, 12, 10]} />
          <meshStandardMaterial color="#1f232b" metalness={0.52} roughness={0.56} />
        </mesh>
      </group>

      <group ref={rearAxleRef} position={[0, WHEEL_MOUNT_COORDS[2][1] + EQ_SUSP_OFFSET, 1.19]}>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.038, 0.038, 1.38, 12]} />
          <meshStandardMaterial color={darkSteel} metalness={0.5} roughness={0.58} />
        </mesh>
        <mesh position={[0.06, 0, 0]}>
          <sphereGeometry args={[0.10, 12, 10]} />
          <meshStandardMaterial color="#1f232b" metalness={0.52} roughness={0.56} />
        </mesh>
      </group>

      {/* FOUR ARTICULATED ALL-TERRAIN WHEELS */}
      {WHEEL_MOUNT_COORDS.map((pos, idx) => (
        <AllTerrainWheel
          key={idx}
          side={idx % 2 === 0 ? -1 : 1}
          isFront={idx < 2}
          tireTex={tireTex}
          mountPos={pos}
          mountRef={(el) => {
            wheelMountRefs.current[idx] = el;
          }}
          steerRef={(el) => {
            wheelSteerRefs.current[idx] = el;
          }}
          spinRef={(el) => {
            wheelSpinRefs.current[idx] = el;
          }}
        />
      ))}
    </group>
  );
}
