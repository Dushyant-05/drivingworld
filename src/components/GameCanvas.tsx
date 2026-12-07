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
  paused: boolean;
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
  onStageChange?: (stage: string) => void;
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

const MENU_CONTROL_INPUTS: ControlInputs = {
  throttle: 0,
  brake: 0,
  steer: 0,
  handbrake: true,
  resetPressed: false,
};

function PhysicsSimulation({
  gameMode,
  paused,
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
  onStageChange,
}: PhysicsLoopProps) {
  const controllerRef = useRef<RapierSportsCarController | null>(null);
  const hudTimerRef = useRef(0);
  const lastResetRef = useRef(resetSignal);
  const lastHudSnapshotRef = useRef<HudSnapshot | null>(null);
  const backgroundCollidersDoneRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    backgroundCollidersDoneRef.current = false;

    createPhysicsWorld(isMobile ? 48 : 72, (stage) => {
      if (!cancelled) onStageChange?.(stage);
    })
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
      backgroundCollidersDoneRef.current = false;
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

  useEffect(() => {
    if (!paused) return;
    const tel = telemetryRef.current;
    audioSystem.update(
      tel?.rpm ?? 800,
      0,
      0,
      0,
      false,
      false,
      tel?.regionName ?? 'Assam Countryside',
      999,
    );
  }, [paused, audioSystem, telemetryRef]);

  useFrame((_, rawDelta) => {
    if (paused) return;
    const ctrl = controllerRef.current;
    if (!ctrl) return;

    const env = physicsEnvRef.current;
    if (env) {
      env.syncTerrainChunks(ctrl.telemetry.position[0], ctrl.telemetry.position[2]);
      if (!backgroundCollidersDoneRef.current) {
        backgroundCollidersDoneRef.current = env.syncBackgroundColliders(120);
      }
    }

    const inputs =
      gameMode === 'playing'
        ? getControlInputs()
        : MENU_CONTROL_INPUTS;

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
    const t = ctrl.telemetry;
    const prev = lastHudSnapshotRef.current;
    const regionChanged = !prev || prev.regionName !== t.regionName;
    const reversingChanged = !prev || prev.isReversing !== t.isReversing;
    const heartbeat = hudTimerRef.current >= 2.0;

    if (regionChanged || reversingChanged || heartbeat) {
      hudTimerRef.current = 0;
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
  }, -2);

  return null;
}

function ViewportResizeSync({ paused }: { paused: boolean }) {
  const { gl, setSize, invalidate, size } = useThree();
  const sizeRef = useRef(size);
  const pausedRef = useRef(paused);

  useEffect(() => {
    sizeRef.current = size;
  }, [size]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    let timer1 = 0;
    let timer2 = 0;

    const syncSize = () => {
      const canvasEl = gl.domElement;
      const r3fParent = canvasEl.parentElement;
      const stageWrapper = r3fParent?.parentElement;

      // In rotated mobile landscape viewports, getBoundingClientRect() returns the transformed AABB
      // (swapped width/height in screen coordinates). clientWidth and clientHeight accurately provide
      // the untransformed layout box in CSS pixels (e.g. 844x390), ensuring the canvas buffer and
      // camera aspect ratio match the true landscape dimensions.
      let w = 0;
      let h = 0;

      if (stageWrapper && stageWrapper.clientWidth > 0 && stageWrapper.clientHeight > 0) {
        w = stageWrapper.clientWidth;
        h = stageWrapper.clientHeight;
      } else if (r3fParent && r3fParent.clientWidth > 0 && r3fParent.clientHeight > 0) {
        w = r3fParent.clientWidth;
        h = r3fParent.clientHeight;
      } else if (typeof window !== 'undefined') {
        w = window.innerWidth;
        h = window.innerHeight;
      }

      if (w <= 0 || h <= 0) return;

      const cur = sizeRef.current;
      if (cur.width !== w || cur.height !== h) {
        setSize(w, h);
        if (!pausedRef.current) {
          invalidate();
        }
      }
    };

    const handleDelayedSync = () => {
      window.clearTimeout(timer1);
      window.clearTimeout(timer2);
      syncSize();
      timer1 = window.setTimeout(syncSize, 120);
      timer2 = window.setTimeout(syncSize, 320);
    };

    syncSize();

    const canvasEl = gl.domElement;
    const targetElement = canvasEl.parentElement?.parentElement || canvasEl.parentElement;
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' && targetElement
        ? new ResizeObserver(() => {
            syncSize();
          })
        : null;

    if (resizeObserver && targetElement) {
      resizeObserver.observe(targetElement);
    }

    window.addEventListener('resize', handleDelayedSync);
    window.addEventListener('orientationchange', handleDelayedSync);
    document.addEventListener('fullscreenchange', handleDelayedSync);
    document.addEventListener('webkitfullscreenchange', handleDelayedSync);
    document.addEventListener('mozfullscreenchange', handleDelayedSync);

    return () => {
      window.clearTimeout(timer1);
      window.clearTimeout(timer2);
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      window.removeEventListener('resize', handleDelayedSync);
      window.removeEventListener('orientationchange', handleDelayedSync);
      document.removeEventListener('fullscreenchange', handleDelayedSync);
      document.removeEventListener('webkitfullscreenchange', handleDelayedSync);
      document.removeEventListener('mozfullscreenchange', handleDelayedSync);
    };
  }, [gl, setSize, invalidate]);

  return null;
}

function RenderConfigSync({
  targetDpr,
  frameRateLimit,
  paused,
}: {
  targetDpr: number;
  frameRateLimit: FrameRateLimit;
  paused: boolean;
}) {
  const { setDpr, invalidate } = useThree();

  useEffect(() => {
    setDpr(targetDpr);
    if (!paused) {
      invalidate();
    }
  }, [setDpr, invalidate, targetDpr, paused]);

  useEffect(() => {
    if (paused) return;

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
  }, [frameRateLimit, invalidate, paused]);

  return null;
}

interface GameCanvasProps {
  gameMode: GameMode;
  cameraMode: CameraMode;
  settings: GameSettings;
  paused?: boolean;
  getControlInputs: () => ControlInputs;
  liveTelemetryRef?: React.MutableRefObject<VehicleTelemetry | null>;
  onHudTick: (tel: VehicleTelemetry) => void;
  resetSignal: number;
  audioSystem: EngineAudioSystem;
  onReady: () => void;
  onStageChange?: (stage: string) => void;
}

const GameCanvas = memo(function GameCanvas({
  gameMode,
  cameraMode,
  settings,
  paused = false,
  getControlInputs,
  liveTelemetryRef,
  onHudTick,
  resetSignal,
  audioSystem,
  onReady,
  onStageChange,
}: GameCanvasProps) {
  const [contextLost, setContextLost] = useState(false);
  const [physicsReady, setPhysicsReady] = useState(false);
  const [canvasReady, setCanvasReady] = useState(false);
  const [sceneStage, setSceneStage] = useState<1 | 2 | 3 | 4 | 5>(1);
  const physicsEnvRef = useRef<PhysicsEnvironment | null>(null);

  useEffect(() => {
    if (!canvasReady) return;
    let cancelled = false;
    let rafId = 0;
    let current: 1 | 2 | 3 | 4 | 5 = 1;

    const advance = () => {
      if (cancelled) return;
      if (current < 5) {
        current = (current + 1) as 1 | 2 | 3 | 4 | 5;
        setSceneStage(current);
        rafId = window.requestAnimationFrame(advance);
      }
    };

    rafId = window.requestAnimationFrame(advance);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [canvasReady]);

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
  const rawMaxDpr = Math.max(
    0.5,
    Math.min(2.5, Number((baseMaxDpr * settings.resolutionScale).toFixed(2))),
  );
  const effectiveMaxDpr = renderProfile.isSoftwareGl
    ? Math.min(1, rawMaxDpr)
    : rawMaxDpr;
  const dpr: [number, number] = [Math.min(1, effectiveMaxDpr), effectiveMaxDpr];

  return (
    <div
      className={
        gameMode === 'menu'
          ? 'absolute inset-0 w-full h-full bg-[#090C12] pointer-events-none'
          : 'absolute inset-0 w-full h-full bg-[#090C12]'
      }
    >
      {contextLost && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#090C12] text-slate-200 pointer-events-auto">
          <p className="text-lg font-medium">WebGL rendering context paused</p>
          <p className="text-sm text-slate-400 mt-1">Restoring 3D viewport…</p>
        </div>
      )}

      <Canvas
        frameloop={paused ? 'demand' : settings.frameRateLimit === 'native' ? 'always' : 'demand'}
        shadows={renderProfile.shadowsEnabled}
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
          if (process.env.NODE_ENV === 'production') {
            gl.debug.checkShaderErrors = false;
          }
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
          setCanvasReady(true);
        }}
      >
        {/* Priority 1: Essential Gameplay Area (Sky, Starting Terrain, Roads, Player Jeep, Camera & Physics) */}
        <SkyAndLighting
          telemetryRef={telemetryRef}
          shadowsEnabled={shadowsEnabled}
          shadowMapSize={shadowMapSize}
          graphicsQuality={settings.graphicsQuality}
          isMobile={isMobile}
          isSoftwareGl={renderProfile.isSoftwareGl}
        />

        <TerrainMesh
          telemetryRef={telemetryRef}
          graphicsQuality={settings.graphicsQuality}
          isMobile={isMobile}
        />
        <MountainRoad isMobile={isMobile} />

        {/* Priority 2: Nearby Structures */}
        {sceneStage >= 2 && (
          <IndianStructures telemetryRef={telemetryRef} isMobile={isMobile} />
        )}

        {/* Priority 3: Foliage & Tea Shrubs */}
        {sceneStage >= 3 && (
          <FoliageInstanced
            telemetryRef={telemetryRef}
            graphicsQuality={settings.graphicsQuality}
            isMobile={isMobile}
          />
        )}

        {/* Priority 4: AI Highway Traffic */}
        {sceneStage >= 4 && (
          <IndianTraffic
            telemetryRef={telemetryRef}
            physicsEnvRef={physicsEnvRef}
            physicsReady={physicsReady}
            isMobile={isMobile}
          />
        )}

        {/* Priority 5: Ambient Living World & Distant Himalayan Landmarks */}
        {sceneStage >= 5 && (
          <>
            <LivingWorldDetails
              telemetryRef={telemetryRef}
              graphicsQuality={settings.graphicsQuality}
              isMobile={isMobile}
            />
            <HimalayanDetails
              telemetryRef={telemetryRef}
              graphicsQuality={settings.graphicsQuality}
              isMobile={isMobile}
            />
          </>
        )}

        <MahindraJeep
          telemetryRef={telemetryRef}
          paintColor={settings.paintColor}
          isMobile={isMobile}
          cameraMode={cameraMode}
          graphicsQuality={settings.graphicsQuality}
        />

        <CameraRig
          telemetryRef={telemetryRef}
          gameMode={gameMode}
          cameraMode={cameraMode}
          sensitivity={settings.cameraSensitivity}
        />

        <ViewportResizeSync paused={paused} />
        <RenderConfigSync
          targetDpr={effectiveMaxDpr}
          frameRateLimit={settings.frameRateLimit}
          paused={paused}
        />

        <PhysicsSimulation
          gameMode={gameMode}
          paused={paused}
          isMobile={isMobile}
          settings={settings}
          getControlInputs={getControlInputs}
          telemetryRef={telemetryRef}
          liveTelemetryRef={liveTelemetryRef}
          physicsEnvRef={physicsEnvRef}
          onHudTick={onHudTick}
          resetSignal={resetSignal}
          audioSystem={audioSystem}
          onStageChange={onStageChange}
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
