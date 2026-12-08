'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsEnvironment } from '@/src/physics/rapierWorld';
import type { GameMode, GraphicsQuality, VehicleTelemetry } from '@/src/types/game';
import {
  IndianTrafficManager,
  TRAFFIC_UNIT_COUNT,
  type TrafficPlayerInput,
  type TrafficUnitSpec,
  type TrafficVehicleKind,
} from '@/src/world/trafficSystem';
import {
  acquireSharedVehicleResources,
  DetailedVehicleMesh,
  type SharedVehicleResources,
} from './vehicleModels';

interface IndianTrafficProps {
  gameMode: GameMode;
  telemetryRef: React.MutableRefObject<VehicleTelemetry | null>;
  physicsEnvRef: React.MutableRefObject<PhysicsEnvironment | null>;
  physicsReady: boolean;
  isMobile?: boolean;
  graphicsQuality?: GraphicsQuality;
}

interface RapierTrafficHandle {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  enabled: boolean;
  isDynamic: boolean;
}

const WHEEL_SPIN_FACTOR: Record<TrafficVehicleKind, number> = {
  bus: 0.35 / (0.35 * 1.25),
  truck: 0.35 / (0.35 * 1.25),
  pickup: 0.35 / (0.35 * 1.14),
  van: 0.35 / (0.35 * 1.06),
  suv: 0.35 / (0.35 * 1.12),
  sedan: 0.35 / (0.35 * 0.96),
  hatchback: 0.35 / (0.35 * 0.96),
  auto: 0.35 / 0.24,
  motorcycle: 0.35 / (0.24 * 1.08),
  scooter: 0.35 / (0.24 * 0.88),
};

const _upOffset = new THREE.Vector3();
const _kPos = { x: 0, y: 0, z: 0 };
const _kRot = { x: 0, y: 0, z: 0, w: 1 };
const _fallbackPos: [number, number, number] = [0, 10, 0];
const _playerInput: TrafficPlayerInput = { position: _fallbackPos };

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
  shared: SharedVehicleResources;
  registerBody: (grp: THREE.Group | null) => void;
  registerShadow: (mesh: THREE.Mesh | null) => void;
  registerWheelSteer: (index: number, grp: THREE.Group | null) => void;
  registerWheelSpin: (index: number, grp: THREE.Group | null) => void;
  registerBrakeMat: (mat: THREE.MeshStandardMaterial | null) => void;
}) {
  const { kind, primaryColor, secondaryColor, halfExtents } = spec;
  const shadowSize = useMemo(
    () =>
      kind === 'motorcycle' || kind === 'scooter'
        ? ([0.95, 2.1] as const)
        : ([halfExtents[0] * 2.35, halfExtents[2] * 2.18] as const),
    [kind, halfExtents],
  );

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

  return (
    <DetailedVehicleMesh
      kind={kind}
      primaryColor={primaryColor}
      secondaryColor={secondaryColor}
      shadowSize={shadowSize}
      shared={shared}
      brakeMat={brakeMat}
      withRider
      registerBody={registerBody}
      registerShadow={registerShadow}
      registerWheelSteer={registerWheelSteer}
      registerWheelSpin={registerWheelSpin}
    />
  );
}

export default function IndianTraffic({
  gameMode,
  telemetryRef,
  physicsEnvRef,
  physicsReady,
  isMobile = false,
  graphicsQuality = 'high',
}: IndianTrafficProps) {
  const [trafficManager] = useState(() => new IndianTrafficManager());
  const unitCount = TRAFFIC_UNIT_COUNT;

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

  const shared = useMemo<SharedVehicleResources>(
    () => acquireSharedVehicleResources(isMobile),
    [isMobile],
  );

  useEffect(() => {
    return () => {
      shared.dispose();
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
      createdHandles.push({ body, collider, enabled: true, isDynamic: false });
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

  // Sync static visibility culling and disable active colliders whenever returning to or booting into menu
  useEffect(() => {
    if (gameMode === 'playing') return;

    const tel = telemetryRef.current;
    const px = tel ? tel.position[0] : 0;
    const pz = tel ? tel.position[2] : 0;
    const visRadiusSq = isMobile ? 300 * 300 : 420 * 420;
    const units = trafficManager.units;
    const handles = rapierHandlesRef.current;

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      const dx = u.position.x - px;
      const dz = u.position.z - pz;
      const isVisible = dx * dx + dz * dz < visRadiusSq;
      const grp = groupRefs.current[i];
      if (grp) {
        grp.visible = isVisible;
        if (isVisible) {
          grp.position.copy(u.position);
          grp.quaternion.copy(u.quaternion);
        }
      }
      const cShadow = contactShadowRefs.current[i];
      if (cShadow) {
        cShadow.visible = false;
      }
      const handle = handles[i];
      if (handle && handle.enabled) {
        handle.collider.setEnabled(false);
        handle.enabled = false;
      }
    }
  }, [gameMode, physicsReady, isMobile, telemetryRef, trafficManager]);

  useFrame((_, rawDelta) => {
    if (gameMode !== 'playing') return;

    const dt = Math.min(rawDelta, 0.05);
    const tel = telemetryRef.current;
    if (tel) {
      _playerInput.position = tel.position;
      _playerInput.velocity = tel.velocity;
      _playerInput.quaternion = tel.quaternion;
      _playerInput.speedKmh = tel.speedKmh;
    } else {
      _playerInput.position = _fallbackPos;
      _playerInput.velocity = undefined;
      _playerInput.quaternion = undefined;
      _playerInput.speedKmh = undefined;
    }

    trafficManager.step(dt, _playerInput);

    const px = _playerInput.position[0];
    const pz = _playerInput.position[2];
    const units = trafficManager.units;
    const handles = rapierHandlesRef.current;
    const env = physicsEnvRef.current;

    const isLow = graphicsQuality === 'low';
    const isMed = graphicsQuality === 'medium';
    const visRadiusSq = isLow
      ? (isMobile ? 240 * 240 : 340 * 340)
      : isMed
        ? (isMobile ? 280 * 280 : 390 * 390)
        : (isMobile ? 320 * 320 : 440 * 440);
    const shadowRadiusSq = isLow
      ? 0
      : isMed
        ? (isMobile ? 45 * 45 : 75 * 75)
        : (isMobile ? 75 * 75 : 120 * 120);
    const contactShadowSq = isLow
      ? (isMobile ? 75 * 75 : 110 * 110)
      : isMed
        ? (isMobile ? 95 * 95 : 140 * 140)
        : (isMobile ? 120 * 120 : 170 * 170);
    const wheelAnimSq = isLow
      ? (isMobile ? 60 * 60 : 90 * 90)
      : isMed
        ? (isMobile ? 95 * 95 : 145 * 145)
        : (isMobile ? 140 * 140 : 210 * 210);
    const physicsRadiusSq = isLow
      ? (isMobile ? 180 * 180 : 260 * 260)
      : isMed
        ? (isMobile ? 200 * 200 : 300 * 300)
        : (isMobile ? 220 * 220 : 350 * 350);
    let shadowTogglesLeft = isLow ? 0 : isMobile ? 2 : 8;

    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      const handle = handles[i];

      // Dynamic Rapier rigid body physics for collision impacts
      if (handle && env) {
        if (u.impactState.active && u.impactState.mode === 'dynamic') {
          if (!handle.isDynamic) {
            handle.body.setBodyType(env.rapier.RigidBodyType.Dynamic, true);
            handle.body.setLinvel(
              {
                x: u.impactState.impactVel.x,
                y: u.impactState.impactVel.y,
                z: u.impactState.impactVel.z,
              },
              true,
            );
            handle.body.setAngvel(
              {
                x: 0,
                y: u.impactState.angularVel.y,
                z: 0,
              },
              true,
            );
            handle.body.setLinearDamping(4.5);
            handle.body.setAngularDamping(7.0);
            handle.isDynamic = true;
          }

          // Read translation & rotation directly from dynamic Rapier body
          const tr = handle.body.translation();
          const rot = handle.body.rotation();
          const hy = u.spec.halfExtents[1] + 0.24;
          const lv = handle.body.linvel();
          const speed = Math.hypot(lv.x, lv.z);

          const shouldRecover = trafficManager.syncDynamicPose(
            i,
            tr.x,
            tr.y - hy,
            tr.z,
            rot.x,
            rot.y,
            rot.z,
            rot.w,
            speed,
            rawDelta,
          );

          if (shouldRecover) {
            handle.body.setBodyType(env.rapier.RigidBodyType.KinematicPositionBased, true);
            handle.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
            handle.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
            handle.isDynamic = false;
          }
        } else if (handle.isDynamic) {
          // Reset back to kinematic if dynamic state ended
          handle.body.setBodyType(env.rapier.RigidBodyType.KinematicPositionBased, true);
          handle.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
          handle.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
          handle.isDynamic = false;
        }
      }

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

        const cShadow = contactShadowRefs.current[i];
        if (cShadow) {
          cShadow.visible = distSq < contactShadowSq;
        }

        const bodyGrp = bodyRefs.current[i];
        if (bodyGrp) {
          bodyGrp.rotation.x = u.visualPitch;
          bodyGrp.rotation.z = u.visualRoll + u.roadRoll;
        }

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
            const spinVal = u.wheelSpin * WHEEL_SPIN_FACTOR[u.spec.kind];
            for (let w = 0; w < spins.length; w++) {
              const sp = spins[w];
              if (sp) sp.rotation.x = spinVal;
            }
          }
        }

        const bMat = brakeMatRefs.current[i];
        if (bMat) {
          bMat.emissiveIntensity = 0.8 + u.brakeIntensity * 3.6;
        }
      }

      if (handle && !handle.isDynamic) {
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
