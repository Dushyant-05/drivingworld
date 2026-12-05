'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsEnvironment } from '@/src/physics/rapierWorld';
import { createContactShadowTexture } from '@/src/systems/proceduralTextures';
import type { VehicleTelemetry } from '@/src/types/game';
import {
  IndianTrafficManager,
  type TrafficPlayerInput,
  type TrafficUnitSpec,
} from '@/src/world/trafficSystem';

interface IndianTrafficProps {
  telemetryRef: React.MutableRefObject<VehicleTelemetry | null>;
  physicsEnvRef: React.MutableRefObject<PhysicsEnvironment | null>;
  physicsReady: boolean;
  isMobile?: boolean;
}

interface SharedTrafficResources {
  wheelGeo: THREE.CylinderGeometry;
  rimGeo: THREE.CylinderGeometry;
  smallWheelGeo: THREE.CylinderGeometry;
  smallRimGeo: THREE.CylinderGeometry;
  busBodyGeo: THREE.BufferGeometry;
  sedanBodyGeo: THREE.BufferGeometry;
  suvBodyGeo: THREE.BufferGeometry;
  hatchBodyGeo: THREE.BufferGeometry;
  sedanGlassGeo: THREE.BufferGeometry;
  suvGlassGeo: THREE.BufferGeometry;
  hatchGlassGeo: THREE.BufferGeometry;
  autoCanopyGeo: THREE.BufferGeometry;
  tireMat: THREE.MeshStandardMaterial;
  rimMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshStandardMaterial;
  grilleMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  chromeMat: THREE.MeshStandardMaterial;
  riderMat: THREE.MeshStandardMaterial;
  shadowTex: THREE.CanvasTexture;
  contactShadowMat: THREE.MeshBasicMaterial;
  getPaintMat: (color: string, glossy?: boolean) => THREE.Material;
  disposePooled: () => void;
}

interface RapierTrafficHandle {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  enabled: boolean;
}

function makeTrafficSilhouette(
  pts: [number, number][],
  width: number,
  bevel = 0.05,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth: width - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -(width - bevel * 2) * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

const _upOffset = new THREE.Vector3();
const _kPos = { x: 0, y: 0, z: 0 };
const _kRot = { x: 0, y: 0, z: 0, w: 1 };

function VehicleWheel({
  pos,
  scale,
  isSmall,
  isRight,
  shared,
  registerSteer,
  registerSpin,
}: {
  pos: readonly [number, number, number];
  scale?: readonly [number, number, number];
  isSmall?: boolean;
  isRight?: boolean;
  shared: SharedTrafficResources;
  registerSteer?: (g: THREE.Group | null) => void;
  registerSpin: (g: THREE.Group | null) => void;
}) {
  const tireGeo = isSmall ? shared.smallWheelGeo : shared.wheelGeo;
  const rimGeo = isSmall ? shared.smallRimGeo : shared.rimGeo;
  const rimOffset = (isRight ? 1 : -1) * (isSmall ? 0.082 : 0.122);

  return (
    <group position={pos} scale={scale} ref={registerSteer}>
      <group ref={registerSpin}>
        <mesh geometry={tireGeo} material={shared.tireMat} castShadow />
        <mesh
          position={[rimOffset, 0, 0]}
          geometry={rimGeo}
          material={shared.rimMat}
        />
      </group>
    </group>
  );
}

function TrafficVehicleModel({
  spec,
  shared,
  registerBody,
  registerShadow,
  registerWheelSteer,
  registerWheelSpin,
  registerBrakeMat,
}: {
  spec: TrafficUnitSpec;
  shared: SharedTrafficResources;
  registerBody: (grp: THREE.Group | null) => void;
  registerShadow: (mesh: THREE.Mesh | null) => void;
  registerWheelSteer: (index: number, grp: THREE.Group | null) => void;
  registerWheelSpin: (index: number, grp: THREE.Group | null) => void;
  registerBrakeMat: (mat: THREE.MeshStandardMaterial | null) => void;
}) {
  const { kind, primaryColor, secondaryColor, halfExtents } = spec;
  const primaryMat = shared.getPaintMat(
    primaryColor,
    kind === 'sedan' || kind === 'suv' || kind === 'hatchback',
  );
  const secondaryMat = shared.getPaintMat(secondaryColor, false);

  const shadowW = halfExtents[0] * 2.35;
  const shadowL = halfExtents[2] * 2.18;

  const brakeMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#dc2626',
        emissive: '#ef4444',
        emissiveIntensity: 0.85,
        toneMapped: false,
      }),
    [],
  );

  useEffect(() => {
    registerBrakeMat(brakeMat);
    return () => {
      registerBrakeMat(null);
      brakeMat.dispose();
    };
  }, [brakeMat, registerBrakeMat]);

  if (kind === 'bus') {
    return (
      <group>
        <mesh
          ref={registerShadow}
          position={[0, 0.03, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={shared.contactShadowMat}
          renderOrder={1}
        >
          <planeGeometry args={[shadowW, shadowL]} />
        </mesh>

        <group ref={registerBody}>
          {/* Sculpted Indian State / Tourist Coach Body */}
          <mesh geometry={shared.busBodyGeo} material={primaryMat} castShadow receiveShadow />
          {/* Upper Cream / Accent Window Band */}
          <mesh position={[0, 2.02, 0.06]} material={secondaryMat} castShadow>
            <boxGeometry args={[2.32, 0.88, 8.78]} />
          </mesh>
          {/* Panoramic Front Windshield & Side Windows (solid thin box so visible from all angles) */}
          <mesh position={[0, 1.98, -4.58]} material={shared.glassMat}>
            <boxGeometry args={[2.1, 0.94, 0.06]} />
          </mesh>
          {/* Route Destination Header Strip */}
          <mesh position={[0, 2.52, -4.54]}>
            <boxGeometry args={[1.6, 0.16, 0.06]} />
            <meshStandardMaterial
              color="#fef3c7"
              emissive="#f59e0b"
              emissiveIntensity={0.7}
            />
          </mesh>
          {/* Front Grille & Mirrors */}
          <mesh position={[0, 0.82, -4.57]} material={shared.grilleMat}>
            <boxGeometry args={[1.45, 0.4, 0.05]} />
          </mesh>
          {[-1.24, 1.24].map((mx, i) => (
            <mesh key={`bm-${i}`} position={[mx, 2.06, -4.35]} material={shared.grilleMat}>
              <boxGeometry args={[0.14, 0.34, 0.14]} />
            </mesh>
          ))}
          <mesh position={[1.18, 2.0, -0.2]} material={shared.glassMat}>
            <boxGeometry args={[0.04, 0.72, 7.6]} />
          </mesh>
          <mesh position={[-1.18, 2.0, -0.2]} material={shared.glassMat}>
            <boxGeometry args={[0.04, 0.72, 7.6]} />
          </mesh>
          {/* Rooftop Luggage Rack */}
          <mesh position={[0, 2.7, 0.8]} material={shared.chromeMat} castShadow>
            <boxGeometry args={[2.0, 0.22, 5.2]} />
          </mesh>
          {/* Headlights & Taillights */}
          {[-0.82, 0.82].map((lx, i) => (
            <mesh key={`hl-${i}`} position={[lx, 0.78, -4.57]} material={shared.headlightMat}>
              <boxGeometry args={[0.32, 0.18, 0.05]} />
            </mesh>
          ))}
          {[-0.86, 0.86].map((lx, i) => (
            <mesh key={`tl-${i}`} position={[lx, 0.82, 4.57]} material={brakeMat}>
              <boxGeometry args={[0.3, 0.2, 0.05]} />
            </mesh>
          ))}
        </group>

        {/* 4 Wheels */}
        {(
          [
            [-1.08, 0.44, -2.75],
            [1.08, 0.44, -2.75],
            [-1.08, 0.44, 2.55],
            [1.08, 0.44, 2.55],
          ] as const
        ).map((pos, idx) => (
          <VehicleWheel
            key={idx}
            pos={pos}
            scale={[1.2, 1.25, 1.25]}
            isRight={pos[0] > 0}
            shared={shared}
            registerSteer={idx < 2 ? (g) => registerWheelSteer(idx, g) : undefined}
            registerSpin={(g) => registerWheelSpin(idx, g)}
          />
        ))}
      </group>
    );
  }

  if (kind === 'truck') {
    return (
      <group>
        <mesh
          ref={registerShadow}
          position={[0, 0.03, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={shared.contactShadowMat}
          renderOrder={1}
        >
          <planeGeometry args={[shadowW, shadowL]} />
        </mesh>

        <group ref={registerBody}>
          {/* Forward Cab */}
          <mesh position={[0, 1.48, -2.42]} material={primaryMat} castShadow receiveShadow>
            <boxGeometry args={[2.22, 1.95, 2.4]} />
          </mesh>
          {/* Solid Cab Windshield (visible from all angles) */}
          <mesh position={[0, 1.84, -3.62]} material={shared.glassMat}>
            <boxGeometry args={[1.94, 0.72, 0.05]} />
          </mesh>
          {/* Front Grille & Bumper */}
          <mesh position={[0, 0.96, -3.63]} material={shared.grilleMat}>
            <boxGeometry args={[1.64, 0.52, 0.06]} />
          </mesh>
          <mesh position={[0, 0.56, -3.64]} material={shared.chromeMat}>
            <boxGeometry args={[2.24, 0.24, 0.14]} />
          </mesh>
          {/* Decorative Crown Visor */}
          <mesh position={[0, 2.58, -3.2]} material={secondaryMat} castShadow>
            <boxGeometry args={[2.28, 0.28, 1.0]} />
          </mesh>
          {/* Side Mirrors */}
          {[-1.2, 1.2].map((mx, i) => (
            <mesh key={`tm-${i}`} position={[mx, 1.85, -3.35]} material={shared.grilleMat}>
              <boxGeometry args={[0.12, 0.34, 0.12]} />
            </mesh>
          ))}
          {/* High-Sided Cargo Bed */}
          <mesh position={[0, 1.85, 1.35]} material={secondaryMat} castShadow receiveShadow>
            <boxGeometry args={[2.3, 2.35, 4.95]} />
          </mesh>
          {/* Rear Yellow Decorative Tailboard */}
          <mesh position={[0, 1.02, 3.84]}>
            <boxGeometry args={[2.1, 0.65, 0.06]} />
            <meshStandardMaterial color="#facc15" roughness={0.5} />
          </mesh>
          {/* Headlights & Taillights */}
          {[-0.78, 0.78].map((lx, i) => (
            <mesh key={`hl-${i}`} position={[lx, 0.8, -3.64]} material={shared.headlightMat}>
              <boxGeometry args={[0.28, 0.16, 0.05]} />
            </mesh>
          ))}
          {[-0.84, 0.84].map((lx, i) => (
            <mesh key={`tl-${i}`} position={[lx, 0.74, 3.86]} material={brakeMat}>
              <boxGeometry args={[0.28, 0.18, 0.05]} />
            </mesh>
          ))}
        </group>

        {/* 4 Wheels */}
        {(
          [
            [-1.06, 0.44, -2.55],
            [1.06, 0.44, -2.55],
            [-1.06, 0.44, 2.15],
            [1.06, 0.44, 2.15],
          ] as const
        ).map((pos, idx) => (
          <VehicleWheel
            key={idx}
            pos={pos}
            scale={[1.25, 1.25, 1.25]}
            isRight={pos[0] > 0}
            shared={shared}
            registerSteer={idx < 2 ? (g) => registerWheelSteer(idx, g) : undefined}
            registerSpin={(g) => registerWheelSpin(idx, g)}
          />
        ))}
      </group>
    );
  }

  if (kind === 'auto') {
    return (
      <group>
        <mesh
          ref={registerShadow}
          position={[0, 0.03, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={shared.contactShadowMat}
          renderOrder={1}
        >
          <planeGeometry args={[shadowW, shadowL]} />
        </mesh>

        <group ref={registerBody}>
          <mesh position={[0, 0.66, 0.08]} material={primaryMat} castShadow receiveShadow>
            <boxGeometry args={[1.28, 0.74, 2.38]} />
          </mesh>
          <mesh position={[0, 0.85, -1.1]} rotation={[-0.25, 0, 0]} material={primaryMat} castShadow>
            <boxGeometry args={[0.88, 0.85, 0.42]} />
          </mesh>
          <mesh position={[0, 1.28, -0.92]} rotation={[0.2, 0, 0]} material={shared.glassMat}>
            <boxGeometry args={[0.98, 0.45, 0.06]} />
          </mesh>
          <mesh geometry={shared.autoCanopyGeo} material={secondaryMat} castShadow />
          <mesh position={[0, 0.85, -1.32]} material={shared.headlightMat}>
            <cylinderGeometry args={[0.1, 0.1, 0.06, 10]} />
          </mesh>
          {[-0.45, 0.45].map((lx, i) => (
            <mesh key={`tl-${i}`} position={[lx, 0.64, 1.28]} material={brakeMat}>
              <boxGeometry args={[0.18, 0.12, 0.05]} />
            </mesh>
          ))}
        </group>

        {(
          [
            [0, 0.24, -1.02],
            [-0.58, 0.24, 0.86],
            [0.58, 0.24, 0.86],
          ] as const
        ).map((pos, idx) => (
          <VehicleWheel
            key={idx}
            pos={pos}
            isSmall
            isRight={pos[0] > 0}
            shared={shared}
            registerSteer={idx === 0 ? (g) => registerWheelSteer(0, g) : undefined}
            registerSpin={(g) => registerWheelSpin(idx, g)}
          />
        ))}
      </group>
    );
  }

  if (kind === 'motorcycle' || kind === 'scooter') {
    const isScooter = kind === 'scooter';
    const wheelY = isScooter ? 0.212 : 0.26;
    return (
      <group>
        <mesh
          ref={registerShadow}
          position={[0, 0.03, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={shared.contactShadowMat}
          renderOrder={1}
        >
          <planeGeometry args={[0.95, 2.1]} />
        </mesh>

        <group ref={registerBody}>
          <mesh position={[0, 0.56, 0.05]} material={primaryMat} castShadow>
            <boxGeometry
              args={[isScooter ? 0.44 : 0.3, isScooter ? 0.42 : 0.34, 1.38]}
            />
          </mesh>
          {isScooter && (
            <mesh position={[0, 0.68, -0.54]} rotation={[0.18, 0, 0]} material={primaryMat} castShadow>
              <boxGeometry args={[0.42, 0.62, 0.22]} />
            </mesh>
          )}
          <mesh position={[0, 0.82, 0.24]} material={shared.grilleMat} castShadow>
            <boxGeometry args={[0.28, 0.12, 0.68]} />
          </mesh>
          <mesh position={[0, 0.98, -0.52]} material={shared.chromeMat} castShadow>
            <boxGeometry args={[0.66, 0.06, 0.08]} />
          </mesh>
          <mesh position={[0, 0.9, -0.66]} material={shared.headlightMat}>
            <boxGeometry args={[0.18, 0.14, 0.06]} />
          </mesh>
          <mesh position={[0, 0.78, 0.75]} material={brakeMat}>
            <boxGeometry args={[0.14, 0.1, 0.05]} />
          </mesh>
          <mesh position={[0, 1.18, 0.16]} rotation={[-0.22, 0, 0]} material={secondaryMat} castShadow>
            <boxGeometry args={[0.38, 0.54, 0.26]} />
          </mesh>
          <mesh position={[0, 1.56, 0.04]} material={shared.riderMat} castShadow>
            <sphereGeometry args={[0.16, 10, 10]} />
          </mesh>
        </group>

        {(
          [
            [0, wheelY, -0.62],
            [0, wheelY, 0.62],
          ] as const
        ).map((pos, idx) => (
          <VehicleWheel
            key={idx}
            pos={pos}
            scale={isScooter ? [0.85, 0.88, 0.88] : [0.85, 1.08, 1.08]}
            isSmall
            shared={shared}
            registerSteer={idx === 0 ? (g) => registerWheelSteer(0, g) : undefined}
            registerSpin={(g) => registerWheelSpin(idx, g)}
          />
        ))}
      </group>
    );
  }

  // Hatchbacks, Sedans & SUVs
  const isSuv = kind === 'suv';
  const isHatch = kind === 'hatchback';
  const bodyLen = isSuv ? 4.4 : isHatch ? 3.55 : 4.25;
  const bodyWidth = isSuv ? 1.86 : isHatch ? 1.64 : 1.74;
  const wheelZ = isHatch ? 1.14 : 1.38;
  const wheelX = bodyWidth * 0.48;
  const wheelY = isSuv ? 0.39 : 0.335;

  const bodyGeo = isSuv
    ? shared.suvBodyGeo
    : isHatch
      ? shared.hatchBodyGeo
      : shared.sedanBodyGeo;
  const glassGeo = isSuv
    ? shared.suvGlassGeo
    : isHatch
      ? shared.hatchGlassGeo
      : shared.sedanGlassGeo;

  return (
    <group>
      <mesh
        ref={registerShadow}
        position={[0, 0.03, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={shared.contactShadowMat}
        renderOrder={1}
      >
        <planeGeometry args={[shadowW, shadowL]} />
      </mesh>

      <group ref={registerBody}>
        {/* Sculpted Beveled Car Body & Sloped Greenhouse */}
        <mesh geometry={bodyGeo} material={primaryMat} castShadow receiveShadow />
        {/* Flush Sloped-Windshield Glass Wrap */}
        <mesh geometry={glassGeo} material={shared.glassMat} />
        {/* Front Grille */}
        <mesh position={[0, 0.56, -bodyLen * 0.5 - 0.01]} material={shared.grilleMat}>
          <boxGeometry args={[bodyWidth * 0.52, 0.22, 0.05]} />
        </mesh>
        {/* Front & Rear Bumpers */}
        <mesh position={[0, 0.36, -bodyLen * 0.5 - 0.02]} material={secondaryMat}>
          <boxGeometry args={[bodyWidth * 0.96, 0.24, 0.12]} />
        </mesh>
        <mesh position={[0, 0.38, bodyLen * 0.5 + 0.02]} material={secondaryMat}>
          <boxGeometry args={[bodyWidth * 0.96, 0.24, 0.12]} />
        </mesh>
        {/* Side Mirrors */}
        {[-bodyWidth * 0.53, bodyWidth * 0.53].map((mx, i) => (
          <mesh
            key={`m-${i}`}
            position={[mx, isSuv ? 1.1 : 0.94, isHatch ? -0.45 : -0.58]}
            material={primaryMat}
          >
            <boxGeometry args={[0.16, 0.1, 0.14]} />
          </mesh>
        ))}
        {/* SUV Roof Rails */}
        {isSuv &&
          [-0.58, 0.58].map((rx, i) => (
            <mesh key={`rail-${i}`} position={[rx, 1.77, 0.42]} material={shared.chromeMat}>
              <boxGeometry args={[0.06, 0.06, 1.85]} />
            </mesh>
          ))}
        {/* Headlights & Dynamic Brake Taillights */}
        {[-bodyWidth * 0.34, bodyWidth * 0.34].map((lx, i) => (
          <mesh
            key={`hl-${i}`}
            position={[lx, isSuv ? 0.72 : 0.62, -bodyLen * 0.5 - 0.02]}
            material={shared.headlightMat}
          >
            <boxGeometry args={[0.28, 0.14, 0.04]} />
          </mesh>
        ))}
        {[-bodyWidth * 0.34, bodyWidth * 0.34].map((lx, i) => (
          <mesh
            key={`tl-${i}`}
            position={[lx, isSuv ? 0.78 : 0.66, bodyLen * 0.5 + 0.02]}
            material={brakeMat}
          >
            <boxGeometry args={[0.3, 0.14, 0.05]} />
          </mesh>
        ))}
      </group>

      {/* 4 Wheels (Front 2 articulate steering) */}
      {(
        [
          [-wheelX, wheelY, -wheelZ],
          [wheelX, wheelY, -wheelZ],
          [-wheelX, wheelY, wheelZ],
          [wheelX, wheelY, wheelZ],
        ] as const
      ).map((pos, idx) => (
        <VehicleWheel
          key={idx}
          pos={pos}
          scale={isSuv ? [1.05, 1.12, 1.12] : [0.95, 0.95, 0.95]}
          isRight={pos[0] > 0}
          shared={shared}
          registerSteer={idx < 2 ? (g) => registerWheelSteer(idx, g) : undefined}
          registerSpin={(g) => registerWheelSpin(idx, g)}
        />
      ))}
    </group>
  );
}

export default function IndianTraffic({
  telemetryRef,
  physicsEnvRef,
  physicsReady,
  isMobile = false,
}: IndianTrafficProps) {
  const [trafficManager] = useState(() => new IndianTrafficManager());
  const unitCount = trafficManager.units.length;

  const groupRefs = useRef<(THREE.Group | null)[]>([]);
  const bodyRefs = useRef<(THREE.Group | null)[]>([]);
  const contactShadowRefs = useRef<(THREE.Mesh | null)[]>([]);
  const wheelSteerRefs = useRef<(THREE.Group | null)[][]>(
    Array.from({ length: unitCount }, () => []),
  );
  const wheelSpinRefs = useRef<(THREE.Group | null)[][]>(
    Array.from({ length: unitCount }, () => []),
  );
  const brakeMatRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const shadowCullStateRef = useRef<boolean[]>(
    Array.from({ length: unitCount }, () => true),
  );
  const shadowMeshesRef = useRef<THREE.Mesh[][]>(
    Array.from({ length: unitCount }, () => []),
  );
  const rapierHandlesRef = useRef<RapierTrafficHandle[]>([]);

  const shared = useMemo<SharedTrafficResources>(() => {
    const wheelGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.24, 14);
    wheelGeo.rotateZ(Math.PI * 0.5);
    const rimGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.02, 12);
    rimGeo.rotateZ(Math.PI * 0.5);

    const smallWheelGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.16, 12);
    smallWheelGeo.rotateZ(Math.PI * 0.5);
    const smallRimGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.02, 10);
    smallRimGeo.rotateZ(Math.PI * 0.5);

    const busBodyGeo = makeTrafficSilhouette(
      [
        [-4.55, 0.45],
        [-4.55, 1.9],
        [-4.32, 2.55],
        [4.45, 2.58],
        [4.55, 2.35],
        [4.55, 0.45],
      ],
      2.3,
      0.08,
    );
    const sedanBodyGeo = makeTrafficSilhouette(
      [
        [-2.12, 0.32],
        [-2.08, 0.72],
        [-1.08, 0.9],
        [-0.45, 1.42],
        [0.85, 1.42],
        [1.48, 0.95],
        [2.08, 0.86],
        [2.12, 0.34],
      ],
      1.74,
      0.06,
    );
    const suvBodyGeo = makeTrafficSilhouette(
      [
        [-2.2, 0.34],
        [-2.15, 0.92],
        [-1.18, 1.08],
        [-0.55, 1.72],
        [1.52, 1.72],
        [2.1, 1.12],
        [2.18, 0.36],
      ],
      1.86,
      0.07,
    );
    const hatchBodyGeo = makeTrafficSilhouette(
      [
        [-1.77, 0.3],
        [-1.72, 0.74],
        [-0.88, 0.92],
        [-0.25, 1.42],
        [1.18, 1.42],
        [1.68, 0.9],
        [1.76, 0.32],
      ],
      1.64,
      0.06,
    );
    const autoCanopyGeo = makeTrafficSilhouette(
      [
        [-0.86, 1.24],
        [-0.64, 1.72],
        [1.12, 1.7],
        [1.18, 1.24],
      ],
      1.22,
      0.04,
    );

    const sedanGlassGeo = makeTrafficSilhouette(
      [
        [-1.0, 0.96],
        [-0.48, 1.36],
        [0.82, 1.36],
        [1.4, 0.98],
      ],
      1.77,
      0.02,
    );
    const suvGlassGeo = makeTrafficSilhouette(
      [
        [-1.12, 1.14],
        [-0.58, 1.64],
        [1.46, 1.64],
        [1.98, 1.16],
      ],
      1.89,
      0.02,
    );
    const hatchGlassGeo = makeTrafficSilhouette(
      [
        [-0.82, 0.98],
        [-0.28, 1.36],
        [1.12, 1.36],
        [1.56, 0.96],
      ],
      1.67,
      0.02,
    );

    const shadowTex = createContactShadowTexture();
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    });

    const pooledPaintMats = new Map<string, THREE.Material>();
    const getPaintMat = (color: string, glossy = false): THREE.Material => {
      const key = `${color}_${glossy ? (isMobile ? 'gm' : 'g') : 'm'}`;
      const existing = pooledPaintMats.get(key);
      if (existing) return existing;
      const mat = glossy
        ? isMobile
          ? new THREE.MeshStandardMaterial({
              color,
              roughness: 0.24,
              metalness: 0.5,
              envMapIntensity: 1.3,
            })
          : new THREE.MeshPhysicalMaterial({
              color,
              roughness: 0.2,
              metalness: 0.58,
              clearcoat: 0.85,
              clearcoatRoughness: 0.08,
              envMapIntensity: 1.4,
            })
        : new THREE.MeshStandardMaterial({
            color,
            roughness: 0.44,
            metalness: 0.22,
          });
      pooledPaintMats.set(key, mat);
      return mat;
    };

    return {
      wheelGeo,
      rimGeo,
      smallWheelGeo,
      smallRimGeo,
      busBodyGeo,
      sedanBodyGeo,
      suvBodyGeo,
      hatchBodyGeo,
      sedanGlassGeo,
      suvGlassGeo,
      hatchGlassGeo,
      autoCanopyGeo,
      tireMat: new THREE.MeshStandardMaterial({
        color: '#18181b',
        roughness: 0.86,
        metalness: 0.04,
      }),
      rimMat: new THREE.MeshStandardMaterial({
        color: '#d4dce6',
        metalness: 0.86,
        roughness: 0.22,
      }),
      glassMat: new THREE.MeshStandardMaterial({
        color: '#0f172a',
        roughness: 0.08,
        metalness: 0.65,
        envMapIntensity: 1.4,
      }),
      grilleMat: new THREE.MeshStandardMaterial({
        color: '#111318',
        roughness: 0.72,
        metalness: 0.25,
      }),
      headlightMat: new THREE.MeshStandardMaterial({
        color: '#fff7ed',
        emissive: '#fef3c7',
        emissiveIntensity: 1.6,
        toneMapped: false,
      }),
      chromeMat: new THREE.MeshStandardMaterial({
        color: '#cbd5e1',
        metalness: 0.82,
        roughness: 0.22,
      }),
      riderMat: new THREE.MeshStandardMaterial({
        color: '#1e293b',
        roughness: 0.45,
        metalness: 0.2,
      }),
      shadowTex,
      contactShadowMat,
      getPaintMat,
      disposePooled: () => {
        for (const m of pooledPaintMats.values()) {
          m.dispose();
        }
        pooledPaintMats.clear();
      },
    };
  }, [isMobile]);

  useEffect(() => {
    return () => {
      shared.wheelGeo.dispose();
      shared.rimGeo.dispose();
      shared.smallWheelGeo.dispose();
      shared.smallRimGeo.dispose();
      shared.busBodyGeo.dispose();
      shared.sedanBodyGeo.dispose();
      shared.suvBodyGeo.dispose();
      shared.hatchBodyGeo.dispose();
      shared.sedanGlassGeo.dispose();
      shared.suvGlassGeo.dispose();
      shared.hatchGlassGeo.dispose();
      shared.autoCanopyGeo.dispose();
      shared.tireMat.dispose();
      shared.rimMat.dispose();
      shared.glassMat.dispose();
      shared.grilleMat.dispose();
      shared.headlightMat.dispose();
      shared.chromeMat.dispose();
      shared.riderMat.dispose();
      shared.contactShadowMat.dispose();
      shared.shadowTex.dispose();
      shared.disposePooled();
    };
  }, [shared]);

  // Cache shadow-casting mesh lists once on mount so useFrame never calls grp.traverse
  useEffect(() => {
    const meshesByUnit = shadowMeshesRef.current;
    for (let i = 0; i < unitCount; i++) {
      const grp = groupRefs.current[i];
      const list: THREE.Mesh[] = [];
      if (grp) {
        const contact = contactShadowRefs.current[i];
        grp.traverse((obj) => {
          if ('isMesh' in obj && obj.isMesh && obj !== contact && obj.castShadow) {
            list.push(obj as THREE.Mesh);
          }
        });
      }
      meshesByUnit[i] = list;
    }
  }, [unitCount]);

  // Register kinematic Rapier bodies (distance-culled per frame so distant cars consume zero broadphase cost)
  useEffect(() => {
    if (!physicsReady) return;
    const env = physicsEnvRef.current;
    if (!env) return;

    const { rapier, world } = env;
    const createdHandles: RapierTrafficHandle[] = [];

    for (const u of trafficManager.units) {
      const [hx, hy, hz] = u.spec.halfExtents;
      const rbDesc = rapier.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(u.position.x, u.position.y + hy + 0.24, u.position.z)
        .setRotation({
          x: u.quaternion.x,
          y: u.quaternion.y,
          z: u.quaternion.z,
          w: u.quaternion.w,
        });
      const body = world.createRigidBody(rbDesc);
      const colDesc = rapier.ColliderDesc.cuboid(
        Math.max(0.22, hx - 0.05),
        Math.max(0.55, hy + 0.18),
        Math.max(0.45, hz - 0.05),
      )
        .setFriction(0.16)
        .setFrictionCombineRule(rapier.CoefficientCombineRule.Min)
        .setRestitution(0.0)
        .setRestitutionCombineRule(rapier.CoefficientCombineRule.Min);
      const collider = world.createCollider(colDesc, body);
      createdHandles.push({ body, collider, enabled: true });
    }

    rapierHandlesRef.current = createdHandles;

    return () => {
      const w = env.world;
      for (const item of createdHandles) {
        try {
          w.removeRigidBody(item.body);
        } catch {
          // Ignore if world already freed
        }
      }
      rapierHandlesRef.current = [];
    };
  }, [physicsReady, physicsEnvRef, trafficManager]);

  useFrame((_, rawDelta) => {
    const tel = telemetryRef.current;
    const playerInput: TrafficPlayerInput = tel
      ? {
          position: tel.position,
          velocity: tel.velocity,
          quaternion: tel.quaternion,
        }
      : { position: [0, 10, 0] };

    trafficManager.step(rawDelta, playerInput);

    const px = playerInput.position[0];
    const pz = playerInput.position[2];
    const units = trafficManager.units;
    const handles = rapierHandlesRef.current;

    const visRadiusSq = isMobile ? 300 * 300 : 420 * 420;
    const shadowRadiusSq = isMobile ? 75 * 75 : 120 * 120;
    const contactShadowSq = isMobile ? 115 * 115 : 165 * 165;
    const wheelAnimSq = isMobile ? 140 * 140 : 210 * 210;
    const physicsRadiusSq = isMobile ? 220 * 220 : 350 * 350;
    let shadowTogglesLeft = isMobile ? 2 : 8;

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      const dx = u.position.x - px;
      const dz = u.position.z - pz;
      const distSq = dx * dx + dz * dz;

      const grp = groupRefs.current[i];
      const isVisible = distSq < visRadiusSq;
      if (grp) {
        grp.visible = isVisible;
        if (isVisible) {
          grp.position.copy(u.position);
          grp.quaternion.copy(u.quaternion);
        }
      }

      if (isVisible) {
        // Distance-culled shadow casting (budgeted per frame using pre-cached mesh lists)
        const wantsShadow = distSq < shadowRadiusSq;
        if (shadowCullStateRef.current[i] !== wantsShadow && shadowTogglesLeft > 0) {
          shadowCullStateRef.current[i] = wantsShadow;
          shadowTogglesLeft--;
          const list = shadowMeshesRef.current[i];
          if (list) {
            for (let k = 0; k < list.length; k++) {
              list[k].castShadow = wantsShadow;
            }
          }
        }

        // Contact shadow visibility
        const cShadow = contactShadowRefs.current[i];
        if (cShadow) {
          cShadow.visible = distSq < contactShadowSq;
        }

        // Sprung body pitch (braking dive/squat) & roll
        const bodyGrp = bodyRefs.current[i];
        if (bodyGrp) {
          bodyGrp.rotation.x = u.visualPitch;
          bodyGrp.rotation.z = u.visualRoll;
        }

        // Wheel spin & front wheel steering (skip beyond anim threshold)
        if (distSq < wheelAnimSq) {
          const steers = wheelSteerRefs.current[i];
          if (steers) {
            for (let s = 0; s < steers.length; s++) {
              const st = steers[s];
              if (st) st.rotation.y = u.steerAngle;
            }
          }
          const spins = wheelSpinRefs.current[i];
          if (spins) {
            for (let w = 0; w < spins.length; w++) {
              const sp = spins[w];
              if (sp) sp.rotation.x = u.wheelSpin;
            }
          }
        }

        // Dynamic brake taillights
        const bMat = brakeMatRefs.current[i];
        if (bMat) {
          bMat.emissiveIntensity = 0.8 + u.brakeIntensity * 3.6;
        }
      }

      // Distance-culled Rapier kinematic collider (eliminates distant broadphase cost)
      const handle = handles[i];
      if (handle) {
        const shouldEnable = distSq < physicsRadiusSq;

        if (shouldEnable) {
          _upOffset
            .set(0, u.spec.halfExtents[1] + 0.24, 0)
            .applyQuaternion(u.quaternion);
          _kPos.x = u.position.x + _upOffset.x;
          _kPos.y = u.position.y + _upOffset.y;
          _kPos.z = u.position.z + _upOffset.z;
          _kRot.x = u.quaternion.x;
          _kRot.y = u.quaternion.y;
          _kRot.z = u.quaternion.z;
          _kRot.w = u.quaternion.w;

          if (!handle.enabled) {
            handle.body.setTranslation(_kPos, false);
            handle.body.setRotation(_kRot, false);
            handle.collider.setEnabled(true);
            handle.enabled = true;
          } else {
            handle.body.setNextKinematicTranslation(_kPos);
            handle.body.setNextKinematicRotation(_kRot);
          }
        } else if (handle.enabled) {
          handle.collider.setEnabled(false);
          handle.enabled = false;
        }
      }
    }
  }, -3);

  return (
    <group>
      {trafficManager.units.map((u, idx) => (
        <group
          key={u.spec.id}
          ref={(el) => {
            groupRefs.current[idx] = el;
          }}
          position={[u.position.x, u.position.y, u.position.z]}
          quaternion={u.quaternion}
        >
          <TrafficVehicleModel
            spec={u.spec}
            shared={shared}
            registerBody={(grp) => {
              bodyRefs.current[idx] = grp;
            }}
            registerShadow={(m) => {
              contactShadowRefs.current[idx] = m;
            }}
            registerWheelSteer={(sIdx, grp) => {
              if (!wheelSteerRefs.current[idx]) wheelSteerRefs.current[idx] = [];
              wheelSteerRefs.current[idx][sIdx] = grp;
            }}
            registerWheelSpin={(wIdx, grp) => {
              if (!wheelSpinRefs.current[idx]) wheelSpinRefs.current[idx] = [];
              wheelSpinRefs.current[idx][wIdx] = grp;
            }}
            registerBrakeMat={(mat) => {
              brakeMatRefs.current[idx] = mat;
            }}
          />
        </group>
      ))}
    </group>
  );
}
