'use client';
/* eslint-disable react-hooks/immutability */

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { createPhysicsWorld, type PhysicsEnvironment } from '@/src/physics/rapierWorld';
import { RapierSportsCarController } from '@/src/physics/vehiclePhysics';
import { roadSpline } from '@/src/world/roadSpline';
import { queryRiver } from '@/src/world/riverMath';
import { ASSAM_PONDS } from '@/src/world/terrainMath';
import { getRenderProfile, type HardwareTier } from '@/src/systems/webglDetect';
import type { GraphicsQuality } from '@/src/types/game';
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
  const menuSettleFramesRef = useRef(0);
  const wasPlayingRef = useRef(false);
  const audioSilencedRef = useRef(false);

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
    if (gameMode === 'playing' && !paused) {
      wasPlayingRef.current = true;
      audioSilencedRef.current = false;
      return;
    }

    if (!audioSilencedRef.current) {
      audioSilencedRef.current = true;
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
    }
  }, [gameMode, paused, audioSystem, telemetryRef]);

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

    if (gameMode !== 'playing') {
      // Allow initial boot suspension settling & background collider streaming, then hold idle pose cleanly
      if (wasPlayingRef.current) return;
      if (backgroundCollidersDoneRef.current && menuSettleFramesRef.current >= 12) return;
      menuSettleFramesRef.current += 1;
      ctrl.stepFrame(Math.min(rawDelta, 1 / 60), MENU_CONTROL_INPUTS);
      telemetryRef.current = ctrl.telemetry;
      if (liveTelemetryRef) liveTelemetryRef.current = ctrl.telemetry;
      return;
    }

    const inputs = getControlInputs();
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
      true,
      ctrl.telemetry.regionName,
      distToWater,
    );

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

function AdaptivePerformanceController({
  baseMaxDpr,
  frameRateLimit,
  paused,
  gameMode,
  shadowsEnabled,
  graphicsQuality,
  hardwareTier,
  isMobile,
  isSoftwareGl,
  sceneStage,
  resetSignal,
  adaptiveDetailRef,
  telemetryRef,
}: {
  baseMaxDpr: number;
  frameRateLimit: FrameRateLimit;
  paused: boolean;
  gameMode: GameMode;
  shadowsEnabled: boolean;
  graphicsQuality: GraphicsQuality;
  hardwareTier: HardwareTier;
  isMobile: boolean;
  isSoftwareGl: boolean;
  sceneStage: number;
  resetSignal: number;
  adaptiveDetailRef: React.MutableRefObject<0 | 1 | 2>;
  telemetryRef: React.MutableRefObject<VehicleTelemetry | null>;
}) {
  const { gl, scene, camera, setDpr, invalidate } = useThree();
  const emaMsRef = useRef(16.67);
  const badElapsedRef = useRef(0);
  const goodElapsedRef = useRef(0);
  const lastSwitchTimeRef = useRef(0);
  const appliedDprRef = useRef(0);
  const frameCountRef = useRef(0);
  const shadowFrameCounterRef = useRef(0);
  const forceShadowFramesRef = useRef(20);
  const lastShadowPosRef = useRef<{ x: number; z: number } | null>(null);
  const prewarmedRef = useRef(false);

  // Force shadow refresh whenever world staging, mode, settings, or reset changes
  useEffect(() => {
    forceShadowFramesRef.current = Math.max(forceShadowFramesRef.current, 6);
    if (shadowsEnabled) {
      gl.shadowMap.autoUpdate = false;
      gl.shadowMap.needsUpdate = true;
    }
  }, [gl, shadowsEnabled, sceneStage, gameMode, resetSignal, graphicsQuality]);

  // Pre-compile WebGL shaders once all 5 stages have mounted on hardware WebGL to prevent mid-drive hitches
  useEffect(() => {
    if (sceneStage < 5 || prewarmedRef.current || isSoftwareGl) return;
    prewarmedRef.current = true;
    const raf = window.requestAnimationFrame(() => {
      try {
        const renderer = gl as THREE.WebGLRenderer & {
          compileAsync?: (s: THREE.Object3D, c: THREE.Camera) => Promise<void>;
        };
        if (typeof renderer.compileAsync === 'function') {
          void renderer.compileAsync(scene, camera).catch(() => {});
        } else {
          gl.compile(scene, camera);
        }
      } catch {
        // Ignore non-fatal compile prewarm errors on restricted drivers
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [gl, scene, camera, sceneStage, isSoftwareGl]);

  // Reset adaptive pressure if base DPR setting explicitly changes
  useEffect(() => {
    const mult =
      adaptiveDetailRef.current === 2 ? 0.75 : adaptiveDetailRef.current === 1 ? 0.86 : 1;
    const minFloor = isSoftwareGl ? 0.5 : isMobile ? 0.72 : 0.85;
    const nextDpr = Number(
      Math.max(minFloor, Math.min(2.5, baseMaxDpr * mult)).toFixed(2),
    );
    if (appliedDprRef.current !== nextDpr) {
      appliedDprRef.current = nextDpr;
      setDpr(nextDpr);
      if (!paused) invalidate();
    }
  }, [baseMaxDpr, isMobile, isSoftwareGl, setDpr, invalidate, paused, adaptiveDetailRef]);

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

  useFrame((_, rawDelta) => {
    if (paused) return;

    const dtMs = rawDelta * 1000;
    frameCountRef.current += 1;

    // 1. Controlled Shadow Map Cadence (drastically reduces redundant shadow passes)
    if (shadowsEnabled) {
      gl.shadowMap.autoUpdate = false;
      shadowFrameCounterRef.current += 1;

      let triggerShadow = false;
      if (forceShadowFramesRef.current > 0) {
        forceShadowFramesRef.current -= 1;
        triggerShadow = true;
      } else {
        const tel = telemetryRef.current;
        const px = tel ? tel.position[0] : 0;
        const pz = tel ? tel.position[2] : 0;
        const prevPos = lastShadowPosRef.current;
        const movedFar =
          prevPos !== null && Math.hypot(px - prevPos.x, pz - prevPos.z) > 12;

        if (movedFar) {
          triggerShadow = true;
        } else if (gameMode !== 'playing') {
          // Idle menu: static hero Jeep; occasional refresh keeps passing traffic shadows accurate
          if (shadowFrameCounterRef.current % 90 === 0) {
            triggerShadow = true;
          }
        } else {
          const level = adaptiveDetailRef.current;
          const cadence =
            level >= 2 || (isMobile && graphicsQuality === 'medium')
              ? 3
              : level === 1 || isMobile || hardwareTier === 'low' || graphicsQuality === 'medium'
                ? 2
                : 1;
          if (shadowFrameCounterRef.current % cadence === 0) {
            triggerShadow = true;
          }
        }

        if (triggerShadow || !prevPos) {
          lastShadowPosRef.current = { x: px, z: pz };
        }
      }

      if (triggerShadow) {
        gl.shadowMap.needsUpdate = true;
      }
    }

    // 2. Hysteresis-protected Rolling EMA Adaptive Regulator (hardware WebGL active gameplay)
    if (
      isSoftwareGl ||
      sceneStage < 5 ||
      frameCountRef.current < 30 ||
      dtMs <= 0 ||
      dtMs > 220
    ) {
      return;
    }

    emaMsRef.current = emaMsRef.current * 0.9 + dtMs * 0.1;
    const ema = emaMsRef.current;
    const nowSec = performance.now() * 0.001;
    const targetFrameBudget =
      typeof frameRateLimit === 'number' && frameRateLimit <= 30 ? 37 : 27;

    if (ema > targetFrameBudget) {
      badElapsedRef.current += rawDelta;
      goodElapsedRef.current = 0;
    } else if (ema < 17.5) {
      goodElapsedRef.current += rawDelta;
      badElapsedRef.current = Math.max(0, badElapsedRef.current - rawDelta * 0.5);
    } else {
      badElapsedRef.current = Math.max(0, badElapsedRef.current - rawDelta * 0.35);
      goodElapsedRef.current = Math.max(0, goodElapsedRef.current - rawDelta * 0.35);
    }

    const level = adaptiveDetailRef.current;
    if (
      badElapsedRef.current >= 1.8 &&
      level < 2 &&
      nowSec - lastSwitchTimeRef.current >= 2.8
    ) {
      const nextLevel = (level + 1) as 0 | 1 | 2;
      adaptiveDetailRef.current = nextLevel;
      badElapsedRef.current = 0;
      lastSwitchTimeRef.current = nowSec;
      const mult = nextLevel === 2 ? 0.75 : 0.86;
      const minFloor = isMobile ? 0.72 : 0.85;
      const nextDpr = Number(
        Math.max(minFloor, Math.min(2.5, baseMaxDpr * mult)).toFixed(2),
      );
      if (appliedDprRef.current !== nextDpr) {
        appliedDprRef.current = nextDpr;
        setDpr(nextDpr);
      }
    } else if (
      goodElapsedRef.current >= 4.2 &&
      level > 0 &&
      nowSec - lastSwitchTimeRef.current >= 4.0
    ) {
      const nextLevel = (level - 1) as 0 | 1 | 2;
      adaptiveDetailRef.current = nextLevel;
      goodElapsedRef.current = 0;
      lastSwitchTimeRef.current = nowSec;
      const mult = nextLevel === 1 ? 0.86 : 1;
      const minFloor = isMobile ? 0.72 : 0.85;
      const nextDpr = Number(
        Math.max(minFloor, Math.min(2.5, baseMaxDpr * mult)).toFixed(2),
      );
      if (appliedDprRef.current !== nextDpr) {
        appliedDprRef.current = nextDpr;
        setDpr(nextDpr);
      }
    }
  });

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
  const adaptiveDetailRef = useRef<0 | 1 | 2>(0);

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
        ? 1536
        : settings.graphicsQuality === 'high'
          ? renderProfile.hardwareTier === 'low'
            ? 512
            : 1024
          : 512
      : settings.graphicsQuality === 'ultra'
        ? 2048
        : settings.graphicsQuality === 'high'
          ? Math.min(2048, Math.max(1024, renderProfile.shadowMapSize))
          : settings.graphicsQuality === 'medium'
            ? 1024
            : 512;
  const baseMaxDpr =
    renderProfile.isSoftwareGl || settings.graphicsQuality === 'low'
      ? isMobile
        ? 0.82
        : 0.95
      : isMobile
        ? settings.graphicsQuality === 'ultra'
          ? Math.min(1.8, renderProfile.dpr[1] * 1.2)
          : settings.graphicsQuality === 'high'
            ? Math.min(1.3, renderProfile.dpr[1])
            : Math.min(1.05, renderProfile.dpr[1])
        : settings.graphicsQuality === 'ultra'
          ? Math.max(renderProfile.dpr[1], 2)
          : settings.graphicsQuality === 'high'
            ? renderProfile.dpr[1]
            : Math.min(renderProfile.dpr[1], 1.25);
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
          gl.shadowMap.autoUpdate = false;
          gl.shadowMap.needsUpdate = true;
          const canvas = gl.domElement;
          canvas.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            setContextLost(true);
          });
          canvas.addEventListener('webglcontextrestored', () => {
            setContextLost(false);
            gl.shadowMap.needsUpdate = true;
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
          adaptiveDetailRef={adaptiveDetailRef}
        />

        <TerrainMesh
          telemetryRef={telemetryRef}
          graphicsQuality={settings.graphicsQuality}
          isMobile={isMobile}
          adaptiveDetailRef={adaptiveDetailRef}
        />
        <MountainRoad isMobile={isMobile} />

        {/* Priority 2: Nearby Structures */}
        {sceneStage >= 2 && (
          <IndianStructures
            telemetryRef={telemetryRef}
            isMobile={isMobile}
            graphicsQuality={settings.graphicsQuality}
          />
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
            gameMode={gameMode}
            telemetryRef={telemetryRef}
            physicsEnvRef={physicsEnvRef}
            physicsReady={physicsReady}
            isMobile={isMobile}
            graphicsQuality={settings.graphicsQuality}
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
        <AdaptivePerformanceController
          baseMaxDpr={effectiveMaxDpr}
          frameRateLimit={settings.frameRateLimit}
          paused={paused}
          gameMode={gameMode}
          shadowsEnabled={shadowsEnabled}
          graphicsQuality={settings.graphicsQuality}
          hardwareTier={renderProfile.hardwareTier}
          isMobile={isMobile}
          isSoftwareGl={renderProfile.isSoftwareGl}
          sceneStage={sceneStage}
          resetSignal={resetSignal}
          adaptiveDetailRef={adaptiveDetailRef}
          telemetryRef={telemetryRef}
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
