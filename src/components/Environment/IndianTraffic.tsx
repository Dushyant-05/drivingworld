'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsEnvironment } from '@/src/physics/rapierWorld';
import type { VehicleTelemetry } from '@/src/types/game';
import {
  IndianTrafficManager,
  type TrafficUnitSpec,
} from '@/src/world/trafficSystem';

interface IndianTrafficProps {
  telemetryRef: React.MutableRefObject<VehicleTelemetry | null>;
  physicsEnvRef: React.MutableRefObject<PhysicsEnvironment | null>;
  physicsReady: boolean;
}

interface SharedTrafficMaterials {
  wheelGeo: THREE.CylinderGeometry;
  smallWheelGeo: THREE.CylinderGeometry;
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
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  chromeMat: THREE.MeshStandardMaterial;
  riderMat: THREE.MeshStandardMaterial;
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

function TrafficVehicleModel({
  spec,
  shared,
  registerWheel,
}: {
  spec: TrafficUnitSpec;
  shared: SharedTrafficMaterials;
  registerWheel: (index: number, mesh: THREE.Mesh | null) => void;
}) {
  const { kind, primaryColor, secondaryColor } = spec;

  if (kind === 'bus') {
    return (
      <group>
        {/* Sculpted Indian State / Tourist Coach Body */}
        <mesh geometry={shared.busBodyGeo} castShadow receiveShadow>
          <meshStandardMaterial color={primaryColor} roughness={0.4} metalness={0.22} />
        </mesh>
        {/* Upper Cream / Accent Window Band */}
        <mesh position={[0, 2.02, 0.06]} castShadow>
          <boxGeometry args={[2.32, 0.88, 8.78]} />
          <meshStandardMaterial color={secondaryColor} roughness={0.48} />
        </mesh>
        {/* Panoramic Front Windshield & Side Windows */}
        <mesh position={[0, 1.98, -4.64]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[2.08, 0.95]} />
          <primitive object={shared.glassMat} attach="material" />
        </mesh>
        <mesh position={[1.18, 2.0, -0.2]}>
          <boxGeometry args={[0.02, 0.72, 7.6]} />
          <primitive object={shared.glassMat} attach="material" />
        </mesh>
        <mesh position={[-1.18, 2.0, -0.2]}>
          <boxGeometry args={[0.02, 0.72, 7.6]} />
          <primitive object={shared.glassMat} attach="material" />
        </mesh>
        {/* Rooftop Luggage Rack */}
        <mesh position={[0, 2.7, 0.8]} castShadow>
          <boxGeometry args={[2.0, 0.22, 5.2]} />
          <primitive object={shared.chromeMat} attach="material" />
        </mesh>
        {/* Headlights & Taillights */}
        {[-0.82, 0.82].map((lx, i) => (
          <mesh key={`hl-${i}`} position={[lx, 0.78, -4.57]}>
            <boxGeometry args={[0.32, 0.18, 0.04]} />
            <primitive object={shared.headlightMat} attach="material" />
          </mesh>
        ))}
        {[-0.86, 0.86].map((lx, i) => (
          <mesh key={`tl-${i}`} position={[lx, 0.82, 4.57]}>
            <boxGeometry args={[0.28, 0.18, 0.04]} />
            <primitive object={shared.taillightMat} attach="material" />
          </mesh>
        ))}
        {/* 4 Wheels */}
        {(
          [
            [-1.08, 0.44, -2.75],
            [1.08, 0.44, -2.75],
            [-1.08, 0.44, 2.55],
            [1.08, 0.44, 2.55],
          ] as const
        ).map((pos, idx) => (
          <mesh
            key={idx}
            ref={(m) => registerWheel(idx, m)}
            position={pos}
            scale={[1.2, 1.25, 1.25]}
            geometry={shared.wheelGeo}
            material={shared.tireMat}
            castShadow
          />
        ))}
      </group>
    );
  }

  if (kind === 'truck') {
    return (
      <group>
        {/* Iconic Indian Saffron/Amber Forward Cab */}
        <mesh position={[0, 1.48, -2.42]} castShadow receiveShadow>
          <boxGeometry args={[2.22, 1.95, 2.4]} />
          <meshStandardMaterial color={primaryColor} roughness={0.44} metalness={0.22} />
        </mesh>
        {/* Cab Windshield */}
        <mesh position={[0, 1.82, -3.64]}>
          <planeGeometry args={[1.9, 0.72]} />
          <primitive object={shared.glassMat} attach="material" />
        </mesh>
        {/* Decorative Crown Visor */}
        <mesh position={[0, 2.58, -3.2]} castShadow>
          <boxGeometry args={[2.28, 0.28, 1.0]} />
          <meshStandardMaterial color={secondaryColor} roughness={0.5} />
        </mesh>
        {/* Rear Wooden & Tarpaulin High-Sided Cargo Bed */}
        <mesh position={[0, 1.85, 1.35]} castShadow receiveShadow>
          <boxGeometry args={[2.3, 2.35, 4.95]} />
          <meshStandardMaterial color={secondaryColor} roughness={0.78} />
        </mesh>
        {/* Rear Yellow Decorative Tailboard */}
        <mesh position={[0, 1.02, 3.84]}>
          <boxGeometry args={[2.1, 0.65, 0.06]} />
          <meshStandardMaterial color="#facc15" roughness={0.5} />
        </mesh>
        {/* Headlights & Taillights */}
        {[-0.78, 0.78].map((lx, i) => (
          <mesh key={`hl-${i}`} position={[lx, 0.8, -3.64]}>
            <boxGeometry args={[0.28, 0.16, 0.04]} />
            <primitive object={shared.headlightMat} attach="material" />
          </mesh>
        ))}
        {[-0.84, 0.84].map((lx, i) => (
          <mesh key={`tl-${i}`} position={[lx, 0.78, 3.86]}>
            <boxGeometry args={[0.26, 0.16, 0.04]} />
            <primitive object={shared.taillightMat} attach="material" />
          </mesh>
        ))}
        {/* 4 Wheels */}
        {(
          [
            [-1.06, 0.44, -2.55],
            [1.06, 0.44, -2.55],
            [-1.06, 0.44, 2.15],
            [1.06, 0.44, 2.15],
          ] as const
        ).map((pos, idx) => (
          <mesh
            key={idx}
            ref={(m) => registerWheel(idx, m)}
            position={pos}
            scale={[1.25, 1.25, 1.25]}
            geometry={shared.wheelGeo}
            material={shared.tireMat}
            castShadow
          />
        ))}
      </group>
    );
  }

  if (kind === 'auto') {
    return (
      <group>
        {/* Green & Yellow 3-Wheeler Auto-Rickshaw Lower Body */}
        <mesh position={[0, 0.66, 0.08]} castShadow receiveShadow>
          <boxGeometry args={[1.28, 0.74, 2.38]} />
          <meshStandardMaterial color={primaryColor} roughness={0.45} metalness={0.2} />
        </mesh>
        {/* Front Nose Fairing */}
        <mesh position={[0, 0.85, -1.1]} rotation={[-0.25, 0, 0]} castShadow>
          <boxGeometry args={[0.88, 0.85, 0.42]} />
          <meshStandardMaterial color={primaryColor} roughness={0.45} />
        </mesh>
        {/* Windshield */}
        <mesh position={[0, 1.28, -0.92]} rotation={[0.2, 0, 0]}>
          <boxGeometry args={[0.98, 0.45, 0.06]} />
          <primitive object={shared.glassMat} attach="material" />
        </mesh>
        {/* Iconic Yellow / Black Sculpted Soft-Top Canopy */}
        <mesh geometry={shared.autoCanopyGeo} castShadow>
          <meshStandardMaterial color={secondaryColor} roughness={0.72} />
        </mesh>
        {/* Single Center Headlight */}
        <mesh position={[0, 0.85, -1.32]}>
          <cylinderGeometry args={[0.1, 0.1, 0.06, 10]} />
          <primitive object={shared.headlightMat} attach="material" />
        </mesh>
        {/* 3 Wheels (1 front center, 2 rear) */}
        {(
          [
            [0, 0.24, -1.02],
            [-0.58, 0.24, 0.86],
            [0.58, 0.24, 0.86],
          ] as const
        ).map((pos, idx) => (
          <mesh
            key={idx}
            ref={(m) => registerWheel(idx, m)}
            position={pos}
            geometry={shared.smallWheelGeo}
            material={shared.tireMat}
            castShadow
          />
        ))}
      </group>
    );
  }

  if (kind === 'motorcycle' || kind === 'scooter') {
    const isScooter = kind === 'scooter';
    return (
      <group>
        {/* Body / Frame */}
        <mesh position={[0, 0.56, 0.05]} castShadow>
          <boxGeometry
            args={[isScooter ? 0.44 : 0.3, isScooter ? 0.42 : 0.34, 1.38]}
          />
          <meshStandardMaterial color={primaryColor} roughness={0.42} metalness={0.25} />
        </mesh>
        {isScooter && (
          <mesh position={[0, 0.68, -0.54]} rotation={[0.18, 0, 0]} castShadow>
            <boxGeometry args={[0.42, 0.62, 0.22]} />
            <meshStandardMaterial color={primaryColor} roughness={0.42} />
          </mesh>
        )}
        {/* Seat */}
        <mesh position={[0, 0.82, 0.24]} castShadow>
          <boxGeometry args={[0.28, 0.12, 0.68]} />
          <meshStandardMaterial color="#18181b" roughness={0.85} />
        </mesh>
        {/* Handlebar */}
        <mesh position={[0, 0.98, -0.52]} castShadow>
          <boxGeometry args={[0.66, 0.06, 0.08]} />
          <primitive object={shared.chromeMat} attach="material" />
        </mesh>
        {/* Headlight */}
        <mesh position={[0, 0.9, -0.66]}>
          <boxGeometry args={[0.18, 0.14, 0.06]} />
          <primitive object={shared.headlightMat} attach="material" />
        </mesh>
        {/* Rider Torso + Helmet */}
        <mesh position={[0, 1.18, 0.16]} rotation={[-0.22, 0, 0]} castShadow>
          <boxGeometry args={[0.38, 0.54, 0.26]} />
          <meshStandardMaterial color={secondaryColor} roughness={0.8} />
        </mesh>
        <mesh position={[0, 1.56, 0.04]} castShadow>
          <sphereGeometry args={[0.16, 10, 10]} />
          <primitive object={shared.riderMat} attach="material" />
        </mesh>
        {/* 2 Wheels */}
        {(
          [
            [0, 0.26, -0.62],
            [0, 0.26, 0.62],
          ] as const
        ).map((pos, idx) => (
          <mesh
            key={idx}
            ref={(m) => registerWheel(idx, m)}
            position={pos}
            scale={isScooter ? [0.85, 0.88, 0.88] : [0.85, 1.08, 1.08]}
            geometry={shared.smallWheelGeo}
            material={shared.tireMat}
            castShadow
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
      {/* Sculpted Beveled Car Body & Sloped Greenhouse */}
      <mesh geometry={bodyGeo} castShadow receiveShadow>
        <meshStandardMaterial color={primaryColor} roughness={0.3} metalness={0.44} />
      </mesh>
      {/* Flush Sloped-Windshield Glass Wrap */}
      <mesh geometry={glassGeo}>
        <primitive object={shared.glassMat} attach="material" />
      </mesh>
      {/* Front & Rear Bumpers */}
      <mesh position={[0, 0.36, -bodyLen * 0.5 - 0.02]}>
        <boxGeometry args={[bodyWidth * 0.96, 0.24, 0.12]} />
        <meshStandardMaterial color={secondaryColor} roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.38, bodyLen * 0.5 + 0.02]}>
        <boxGeometry args={[bodyWidth * 0.96, 0.24, 0.12]} />
        <meshStandardMaterial color={secondaryColor} roughness={0.6} />
      </mesh>
      {/* Headlights & Taillights */}
      {[-bodyWidth * 0.34, bodyWidth * 0.34].map((lx, i) => (
        <mesh key={`hl-${i}`} position={[lx, 0.62, -bodyLen * 0.5 - 0.02]}>
          <boxGeometry args={[0.28, 0.14, 0.04]} />
          <primitive object={shared.headlightMat} attach="material" />
        </mesh>
      ))}
      {[-bodyWidth * 0.34, bodyWidth * 0.34].map((lx, i) => (
        <mesh key={`tl-${i}`} position={[lx, 0.66, bodyLen * 0.5 + 0.02]}>
          <boxGeometry args={[0.28, 0.14, 0.04]} />
          <primitive object={shared.taillightMat} attach="material" />
        </mesh>
      ))}
      {/* 4 Wheels */}
      {(
        [
          [-wheelX, 0.34, -wheelZ],
          [wheelX, 0.34, -wheelZ],
          [-wheelX, 0.34, wheelZ],
          [wheelX, 0.34, wheelZ],
        ] as const
      ).map((pos, idx) => (
        <mesh
          key={idx}
          ref={(m) => registerWheel(idx, m)}
          position={pos}
          scale={isSuv ? [1.05, 1.12, 1.12] : [0.95, 0.95, 0.95]}
          geometry={shared.wheelGeo}
          material={shared.tireMat}
          castShadow
        />
      ))}
    </group>
  );
}

export default function IndianTraffic({
  telemetryRef,
  physicsEnvRef,
  physicsReady,
}: IndianTrafficProps) {
  const [trafficManager] = useState(() => new IndianTrafficManager());
  const groupRefs = useRef<(THREE.Group | null)[]>([]);
  const wheelRefs = useRef<(THREE.Mesh | null)[][]>(
    trafficManager.units.map(() => []),
  );
  const rapierBodiesRef = useRef<RAPIER.RigidBody[]>([]);

  const shared = useMemo<SharedTrafficMaterials>(() => {
    const wheelGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.24, 14);
    wheelGeo.rotateZ(Math.PI * 0.5);
    const smallWheelGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.16, 12);
    smallWheelGeo.rotateZ(Math.PI * 0.5);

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
        [-1.08, 0.90],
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
        [-2.20, 0.34],
        [-2.15, 0.92],
        [-1.18, 1.08],
        [-0.55, 1.72],
        [1.52, 1.72],
        [2.10, 1.12],
        [2.18, 0.36],
      ],
      1.86,
      0.07,
    );
    const hatchBodyGeo = makeTrafficSilhouette(
      [
        [-1.77, 0.30],
        [-1.72, 0.74],
        [-0.88, 0.92],
        [-0.25, 1.42],
        [1.18, 1.42],
        [1.68, 0.90],
        [1.76, 0.32],
      ],
      1.64,
      0.06,
    );
    const autoCanopyGeo = makeTrafficSilhouette(
      [
        [-0.86, 1.24],
        [-0.64, 1.72],
        [1.12, 1.70],
        [1.18, 1.24],
      ],
      1.22,
      0.04,
    );

    const sedanGlassGeo = makeTrafficSilhouette(
      [
        [-1.00, 0.96],
        [-0.48, 1.36],
        [0.82, 1.36],
        [1.40, 0.98],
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

    return {
      wheelGeo,
      smallWheelGeo,
      busBodyGeo,
      sedanBodyGeo,
      suvBodyGeo,
      hatchBodyGeo,
      sedanGlassGeo,
      suvGlassGeo,
      hatchGlassGeo,
      autoCanopyGeo,
      tireMat: new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.85 }),
      rimMat: new THREE.MeshStandardMaterial({
        color: '#cbd5e1',
        metalness: 0.7,
        roughness: 0.3,
      }),
      glassMat: new THREE.MeshStandardMaterial({
        color: '#0f172a',
        roughness: 0.12,
        metalness: 0.6,
      }),
      headlightMat: new THREE.MeshStandardMaterial({
        color: '#fff7ed',
        emissive: '#fef3c7',
        emissiveIntensity: 1.4,
      }),
      taillightMat: new THREE.MeshStandardMaterial({
        color: '#dc2626',
        emissive: '#ef4444',
        emissiveIntensity: 1.1,
      }),
      chromeMat: new THREE.MeshStandardMaterial({
        color: '#cbd5e1',
        metalness: 0.8,
        roughness: 0.25,
      }),
      riderMat: new THREE.MeshStandardMaterial({
        color: '#1e293b',
        roughness: 0.4,
        metalness: 0.2,
      }),
    };
  }, []);

  useEffect(() => {
    return () => {
      shared.wheelGeo.dispose();
      shared.smallWheelGeo.dispose();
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
      shared.headlightMat.dispose();
      shared.taillightMat.dispose();
      shared.chromeMat.dispose();
      shared.riderMat.dispose();
    };
  }, [shared]);

  // Register kinematic Rapier bodies for solid traffic vehicle collisions
  useEffect(() => {
    if (!physicsReady) return;
    const env = physicsEnvRef.current;
    if (!env) return;

    const { rapier, world } = env;
    const createdBodies: RAPIER.RigidBody[] = [];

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
      world.createCollider(colDesc, body);
      createdBodies.push(body);
    }

    rapierBodiesRef.current = createdBodies;

    return () => {
      const w = env.world;
      for (const b of createdBodies) {
        try {
          w.removeRigidBody(b);
        } catch {
          // Ignore if world already freed
        }
      }
      rapierBodiesRef.current = [];
    };
  }, [physicsReady, physicsEnvRef, trafficManager]);

  useFrame((_, rawDelta) => {
    const playerPos = telemetryRef.current?.position ?? ([0, 10, 0] as [number, number, number]);
    trafficManager.step(rawDelta, playerPos);

    const units = trafficManager.units;
    const bodies = rapierBodiesRef.current;

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      const grp = groupRefs.current[i];
      if (grp) {
        grp.position.copy(u.position);
        grp.quaternion.copy(u.quaternion);
      }

      const wheels = wheelRefs.current[i];
      if (wheels) {
        for (let w = 0; w < wheels.length; w++) {
          const wm = wheels[w];
          if (wm) wm.rotation.x = u.wheelSpin;
        }
      }

      const body = bodies[i];
      if (body) {
        _upOffset.set(0, u.spec.halfExtents[1] + 0.24, 0).applyQuaternion(u.quaternion);
        _kPos.x = u.position.x + _upOffset.x;
        _kPos.y = u.position.y + _upOffset.y;
        _kPos.z = u.position.z + _upOffset.z;
        _kRot.x = u.quaternion.x;
        _kRot.y = u.quaternion.y;
        _kRot.z = u.quaternion.z;
        _kRot.w = u.quaternion.w;
        body.setNextKinematicTranslation(_kPos);
        body.setNextKinematicRotation(_kRot);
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
            registerWheel={(wIdx, mesh) => {
              if (!wheelRefs.current[idx]) wheelRefs.current[idx] = [];
              wheelRefs.current[idx][wIdx] = mesh;
            }}
          />
        </group>
      ))}
    </group>
  );
}
