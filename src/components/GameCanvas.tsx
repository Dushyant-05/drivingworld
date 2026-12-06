'use client';

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { createPhysicsWorld, type PhysicsEnvironment } from '@/src/physics/rapierWorld';
import { RapierSportsCarController } from '@/src/physics/vehiclePhysics';
import { roadSpline } from '@/src/world/roadSpline';
import { queryRiver } from '@/src/world/riverMath';
import { ASSAM_PONDS } from '@/src/world/terrainMath';
import { getRenderProfile } from '@/src/systems/webglDetect';
import type { EngineAudioSystem } from '@/src/systems/audioEngine';
import type {
  CameraMode,
  ControlInputs,
  FrameRateLimit,
  GameMode,
  GameSettings,
  GearboxState,
  VehicleTelemetry,
} from '@/src/types/game';
import SkyAndLighting from './Environment/SkyAndLighting';
import TerrainMesh from './Environment/TerrainMesh';
import MountainRoad from './Environment/MountainRoad';
import FoliageInstanced from './Environment/FoliageInstanced';
import IndianStructures from './Environment/IndianStructures';
import HimalayanDetails from './Environment/HimalayanDetails';
import LivingWorldDetails from './Environment/LivingWorldDetails';
import IndianTraffic from './Environment/IndianTraffic';
import MahindraJeep from './Vehicle/MahindraJeep';
import CameraRig from './Camera/CameraRig';

interface PhysicsLoopProps {
  gameMode: GameMode;
  isMobile: boolean;
  settings: GameSettings;
  getControlInputs: () => ControlInputs;
  telemetryRef: React.MutableRefObject<VehicleTelemetry | null>;
  liveTelemetryRef?: React.MutableRefObject<VehicleTelemetry | null>;
  physicsEnvRef: React.MutableRefObject<PhysicsEnvironment | null>;
  onHudTick: (tel: VehicleTelemetry) => void;
  resetSignal: number;
  audioSystem: EngineAudioSystem;
  onReady: () => void;
}

interface HudSnapshot {
  speedKmh: number;
  rpm: number;
  gearMode: GearboxState;
  gear: number;
  isBraking: boolean;
  isReversing: boolean;
  handbrake: boolean;
  regionName: string;
}

function PhysicsSimulation({
  gameMode,
  isMobile,
  settings,
  getControlInputs,
  telemetryRef,
  liveTelemetryRef,
  physicsEnvRef,
  onHudTick,
  resetSignal,
  audioSystem,
  onReady,
}: PhysicsLoopProps) {
  const controllerRef = useRef<RapierSportsCarController | null>(null);
  const hudTimerRef = useRef(0);
  const lastResetRef = useRef(resetSignal);
  const lastHudSnapshotRef = useRef<HudSnapshot | null>(null);

  useEffect(() => {
    let cancelled = false;

    createPhysicsWorld(isMobile ? 48 : 72)
      .then((env) => {
        if (cancelled) {
          env.dispose();
          return;
        }
        const ctrl = new RapierSportsCarController(
          env.rapier,
          env.world,
          env.softObstacleHandles,
          env.groundHandles,
        );
        ctrl.setDrivingAssists({
          steeringSensitivity: settings.steeringSensitivity,
          stabilityControl: settings.stabilityControl,
          tractionControl: settings.tractionControl,
        });
        physicsEnvRef.current = env;
        controllerRef.current = ctrl;
        telemetryRef.current = ctrl.telemetry;
        if (liveTelemetryRef) liveTelemetryRef.current = ctrl.telemetry;
        onHudTick({ ...ctrl.telemetry });
        onReady();
      })
      .catch((err) => {
        console.error('Failed to initialize Rapier physics:', err);
      });

    return () => {
      cancelled = true;
      if (physicsEnvRef.current) {
        physicsEnvRef.current.dispose();
        physicsEnvRef.current = null;
      }
      controllerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    controllerRef.current?.setDrivingAssists({
      steeringSensitivity: settings.steeringSensitivity,
      stabilityControl: settings.stabilityControl,
      tractionControl: settings.tractionControl,
    });
  }, [settings.steeringSensitivity, settings.stabilityControl, settings.tractionControl]);

  // Trigger vehicle reset when R is pressed or requested from menu
  useEffect(() => {
    if (resetSignal !== lastResetRef.current) {
      lastResetRef.current = resetSignal;
      const ctrl = controllerRef.current;
      const env = physicsEnvRef.current;
      if (ctrl) {
        if (env) {
          const p = ctrl.chassisBody.translation();
          const nearest = roadSpline.queryXZ(p.x, p.z);
          env.syncTerrainChunks(nearest.point.x, nearest.point.z, true);
        }
        ctrl.resetToNearestRoad(false);
        if (env) {
          env.syncTerrainChunks(ctrl.telemetry.position[0], ctrl.telemetry.position[2], true);
        }
        telemetryRef.current = ctrl.telemetry;
        if (liveTelemetryRef) liveTelemetryRef.current = ctrl.telemetry;
        lastHudSnapshotRef.current = null;
        onHudTick({ ...ctrl.telemetry });
      }
    }
  }, [resetSignal, onHudTick, telemetryRef, liveTelemetryRef, physicsEnvRef]);

  useFrame((_, rawDelta) => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;

    const env = physicsEnvRef.current;
    if (env) {
      env.syncTerrainChunks(ctrl.telemetry.position[0], ctrl.telemetry.position[2]);
    }

    const inputs =
      gameMode === 'playing'
        ? getControlInputs()
        : {
            throttle: 0,
            brake: 0,
            steer: 0,
            handbrake: true,
            resetPressed: false,
          };

    ctrl.stepFrame(rawDelta, inputs);
    telemetryRef.current = ctrl.telemetry;
    if (liveTelemetryRef) liveTelemetryRef.current = ctrl.telemetry;

    const px = ctrl.telemetry.position[0];
    const pz = ctrl.telemetry.position[2];
    const riverQ = queryRiver(px, pz);
    let distToWater = Math.max(0, riverQ.distToCenter - riverQ.halfWidth);
    for (let i = 0; i < ASSAM_PONDS.length; i++) {
      const pond = ASSAM_PONDS[i];
      const pd = Math.max(0, Math.hypot(px - pond.x, pz - pond.z) - pond.radius);
      if (pd < distToWater) distToWater = pd;
    }

    audioSystem.update(
      ctrl.telemetry.rpm,
      ctrl.telemetry.throttle,
      ctrl.telemetry.driftFactor,
      ctrl.telemetry.speedKmh,
      ctrl.telemetry.isBraking,
      gameMode === 'playing',
      ctrl.telemetry.regionName,
      distToWater,
    );

    if (gameMode !== 'playing') return;

    hudTimerRef.current += rawDelta;
    if (hudTimerRef.current >= 0.05) {
      hudTimerRef.current = 0;
      const t = ctrl.telemetry;
      const prev = lastHudSnapshotRef.current;
      const changed =
        !prev ||
        prev.speedKmh !== t.speedKmh ||
        prev.gearMode !== t.gearMode ||
        prev.gear !== t.gear ||
        prev.isBraking !== t.isBraking ||
        prev.isReversing !== t.isReversing ||
        prev.handbrake !== t.handbrake ||
        prev.regionName !== t.regionName ||
        Math.abs(prev.rpm - t.rpm) >= 20;

      if (changed) {
        lastHudSnapshotRef.current = {
          speedKmh: t.speedKmh,
          rpm: t.rpm,
          gearMode: t.gearMode,
          gear: t.gear,
          isBraking: t.isBraking,
          isReversing: t.isReversing,
          handbrake: t.handbrake,
          regionName: t.regionName,
        };
        onHudTick({ ...t });
      }
    }
  }, -2);

  return null;
}

function ViewportResizeSync() {
  const { camera, setSize } = useThree();

  useEffect(() => {
    const syncSize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (w > 0 && h > 0) {
        setSize(w, h);
        if ('aspect' in camera) {
          const persp = camera as THREE.PerspectiveCamera;
          persp.aspect = w / h;
          persp.updateProjectionMatrix();
        }
      }
    };

    const handleDelayedSync = () => {
      syncSize();
      window.setTimeout(syncSize, 120);
      window.setTimeout(syncSize, 320);
    };

    window.addEventListener('orientationchange', handleDelayedSync);
    document.addEventListener('fullscreenchange', handleDelayedSync);

    return () => {
      window.removeEventListener('orientationchange', handleDelayedSync);
      document.removeEventListener('fullscreenchange', handleDelayedSync);
    };
  }, [camera, setSize]);

  return null;
}

function RenderConfigSync({
  targetDpr,
  frameRateLimit,
}: {
  targetDpr: number;
  frameRateLimit: FrameRateLimit;
}) {
  const { setDpr, invalidate } = useThree();

  useEffect(() => {
    setDpr(targetDpr);
    invalidate();
  }, [setDpr, invalidate, targetDpr]);

  useEffect(() => {
    if (frameRateLimit === 'native') {
      invalidate();
      return;
    }

    let rafId = 0;
    let lastTick = performance.now();
    const minInterval = 1000 / frameRateLimit - 1.5;

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (now - lastTick >= minInterval) {
        lastTick = now;
        invalidate();
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [frameRateLimit, invalidate]);

  return null;
}

function SceneShaderWarmup({ ready }: { ready: boolean }) {
  const { gl, scene, camera } = useThree();
  const warmedRef = useRef(false);

  useEffect(() => {
    if (!ready || warmedRef.current) return;
    warmedRef.current = true;
    // Compile visible material shader programs once during startup rather than mid-drive
    const timer = window.setTimeout(() => {
      try {
        gl.compile(scene, camera);
      } catch {
        // Ignore non-fatal warmup warnings on restricted drivers
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [ready, gl, scene, camera]);

  return null;
}

interface GameCanvasProps {
  gameMode: GameMode;
  cameraMode: CameraMode;
  settings: GameSettings;
  getControlInputs: () => ControlInputs;
  liveTelemetryRef?: React.MutableRefObject<VehicleTelemetry | null>;
  onHudTick: (tel: VehicleTelemetry) => void;
  resetSignal: number;
  audioSystem: EngineAudioSystem;
  onReady: () => void;
}

const GameCanvas = memo(function GameCanvas({
  gameMode,
  cameraMode,
  settings,
  getControlInputs,
  liveTelemetryRef,
  onHudTick,
  resetSignal,
  audioSystem,
  onReady,
}: GameCanvasProps) {
  const [contextLost, setContextLost] = useState(false);
  const [physicsReady, setPhysicsReady] = useState(false);
  const physicsEnvRef = useRef<PhysicsEnvironment | null>(null);

  // Initialize telemetryRef with spawn position immediately so menu camera & car are framed on frame 0
  const initialSpawn = useMemo(() => roadSpline.getSpawnTransform(0), []);
  const telemetryRef = useRef<VehicleTelemetry | null>({
    speedKmh: 0,
    speedMph: 0,
    rpm: 800,
    maxRpm: 5200,
    gearMode: 'P',
    gear: 0,
    throttle: 0,
    brake: 0,
    handbrake: false,
    steering: 0,
    steerAngle: 0,
    isReversing: false,
    isBraking: false,
    driftFactor: 0,
    regionName: 'Assam Countryside',
    position: [
      initialSpawn.position[0],
      initialSpawn.position[1] - 0.485,
      initialSpawn.position[2],
    ],
    quaternion: [...initialSpawn.quaternion],
    velocity: [0, 0, 0],
    longitudinalG: 0,
    lateralG: 0,
    impactIntensity: 0,
    wheels: [
      { suspensionOffset: -0.135, spinAngle: 0, steerAngle: 0, grounded: true, slip: 0 },
      { suspensionOffset: -0.135, spinAngle: 0, steerAngle: 0, grounded: true, slip: 0 },
      { suspensionOffset: -0.135, spinAngle: 0, steerAngle: 0, grounded: true, slip: 0 },
      { suspensionOffset: -0.135, spinAngle: 0, steerAngle: 0, grounded: true, slip: 0 },
    ],
  });

  const renderProfile = useMemo(() => getRenderProfile(), []);
  const isMobile = renderProfile.isCompactMobile;
  const shadowsEnabled =
    renderProfile.shadowsEnabled && settings.graphicsQuality !== 'low';
  const shadowMapSize = renderProfile.isSoftwareGl
    ? 512
    : isMobile
      ? settings.graphicsQuality === 'ultra'
        ? 2048
        : settings.graphicsQuality === 'high'
          ? 1024
          : 512
      : settings.graphicsQuality === 'ultra'
        ? 4096
        : settings.graphicsQuality === 'high'
          ? Math.max(2048, renderProfile.shadowMapSize)
          : settings.graphicsQuality === 'medium'
            ? 1024
            : 512;
  const baseMaxDpr =
    renderProfile.isSoftwareGl || settings.graphicsQuality === 'low'
      ? isMobile
        ? 0.9
        : 1
      : isMobile
        ? settings.graphicsQuality === 'ultra'
          ? Math.min(2, renderProfile.dpr[1] * 1.25)
          : settings.graphicsQuality === 'high'
            ? Math.min(1.35, renderProfile.dpr[1])
            : Math.min(1.15, renderProfile.dpr[1])
        : settings.graphicsQuality === 'ultra'
          ? Math.max(renderProfile.dpr[1], 2)
          : settings.graphicsQuality === 'high'
            ? renderProfile.dpr[1]
            : Math.min(renderProfile.dpr[1], 1.4);
  const effectiveMaxDpr = Math.max(
    0.5,
    Math.min(2.5, Number((baseMaxDpr * settings.resolutionScale).toFixed(2))),
  );
  const dpr: [number, number] = [Math.min(1, effectiveMaxDpr), effectiveMaxDpr];

  return (
    <div className="fixed inset-0 w-full h-full bg-[#090C12]">
      {contextLost && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#090C12] text-slate-200">
          <p className="text-lg font-medium">WebGL rendering context paused</p>
          <p className="text-sm text-slate-400 mt-1">Restoring 3D viewport…</p>
        </div>
      )}

      <Canvas
        frameloop={settings.frameRateLimit === 'native' ? 'always' : 'demand'}
        shadows={shadowsEnabled}
        dpr={dpr}
        camera={{ fov: 50, near: 0.15, far: 3800, position: [6, 15, 7] }}
        gl={{
          antialias:
            !renderProfile.isSoftwareGl &&
            settings.graphicsQuality !== 'low' &&
            (!isMobile || settings.graphicsQuality === 'ultra'),
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 0.95,
        }}
        onCreated={({ gl }) => {
          gl.outputColorSpace = THREE.SRGBColorSpace;
          gl.shadowMap.type = isMobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
          const canvas = gl.domElement;
          canvas.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            setContextLost(true);
          });
          canvas.addEventListener('webglcontextrestored', () => {
            setContextLost(false);
          });
        }}
      >
        <SkyAndLighting
          telemetryRef={telemetryRef}
          shadowsEnabled={shadowsEnabled}
          shadowMapSize={shadowMapSize}
          graphicsQuality={settings.graphicsQuality}
          isMobile={isMobile}
        />

        <TerrainMesh
          telemetryRef={telemetryRef}
          graphicsQuality={settings.graphicsQuality}
          isMobile={isMobile}
        />
        <MountainRoad isMobile={isMobile} />
        <FoliageInstanced
          telemetryRef={telemetryRef}
          graphicsQuality={settings.graphicsQuality}
          isMobile={isMobile}
        />
        <IndianStructures telemetryRef={telemetryRef} isMobile={isMobile} />
        <HimalayanDetails
          telemetryRef={telemetryRef}
          graphicsQuality={settings.graphicsQuality}
          isMobile={isMobile}
        />
        <LivingWorldDetails
          telemetryRef={telemetryRef}
          graphicsQuality={settings.graphicsQuality}
          isMobile={isMobile}
        />
        <IndianTraffic
          telemetryRef={telemetryRef}
          physicsEnvRef={physicsEnvRef}
          physicsReady={physicsReady}
          isMobile={isMobile}
        />

        <MahindraJeep
          telemetryRef={telemetryRef}
          paintColor={settings.paintColor}
          isMobile={isMobile}
          cameraMode={cameraMode}
        />

        <CameraRig
          telemetryRef={telemetryRef}
          gameMode={gameMode}
          cameraMode={cameraMode}
          sensitivity={settings.cameraSensitivity}
        />

        <ViewportResizeSync />
        <RenderConfigSync
          targetDpr={effectiveMaxDpr}
          frameRateLimit={settings.frameRateLimit}
        />
        <SceneShaderWarmup ready={physicsReady} />

        <PhysicsSimulation
          gameMode={gameMode}
          isMobile={isMobile}
          settings={settings}
          getControlInputs={getControlInputs}
          telemetryRef={telemetryRef}
          liveTelemetryRef={liveTelemetryRef}
          physicsEnvRef={physicsEnvRef}
          onHudTick={onHudTick}
          resetSignal={resetSignal}
          audioSystem={audioSystem}
          onReady={() => {
            setPhysicsReady(true);
            onReady();
          }}
        />
      </Canvas>
    </div>
  );
});

export default GameCanvas;
