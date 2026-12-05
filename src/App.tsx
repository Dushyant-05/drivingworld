'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { RotateCw, Smartphone } from 'lucide-react';
import { useControls } from '@/src/hooks/useControls';
import { useDeviceEnvironment } from '@/src/hooks/useDeviceEnvironment';
import { EngineAudioSystem } from '@/src/systems/audioEngine';
import type {
  CameraMode,
  GameMode,
  GameSettings,
  VehicleTelemetry,
} from '@/src/types/game';
import GameCanvas from './components/GameCanvas';
import DrivingHUD from './components/HUD/DrivingHUD';
import MainMenu from './components/Menu/MainMenu';
import SettingsModal from './components/Menu/SettingsModal';
import AboutModal from './components/Menu/AboutModal';

const INITIAL_TELEMETRY: VehicleTelemetry = {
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
  position: [-2.6, 10.65, 0],
  quaternion: [0, 0, 0, 1],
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
};

async function requestImmersiveLandscape(lockLandscape: boolean) {
  try {
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const doc = document as Document & {
      webkitFullscreenElement?: Element;
    };

    if (!document.fullscreenElement && !doc.webkitFullscreenElement) {
      if (typeof docEl.requestFullscreen === 'function') {
        await docEl.requestFullscreen({ navigationUI: 'hide' });
      } else if (typeof docEl.webkitRequestFullscreen === 'function') {
        await Promise.resolve(docEl.webkitRequestFullscreen());
      }
    }
  } catch {
    // Fullscreen unavailable or denied — continue gameplay seamlessly
  }

  if (lockLandscape) {
    try {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (mode: string) => Promise<void>;
      };
      if (orientation && typeof orientation.lock === 'function') {
        await orientation.lock('landscape');
      }
    } catch {
      // Orientation lock unsupported (e.g. iOS Safari) — portrait prompt handles fallback
    }
  }
}

const DEFAULT_SETTINGS: GameSettings = {
  graphicsQuality: 'high',
  resolutionScale: 1,
  frameRateLimit: 'native',
  audioEnabled: true,
  audioVolume: 0.35,
  engineVolume: 1.0,
  environmentVolume: 1.0,
  cameraSensitivity: 1.0,
  steeringSensitivity: 1.0,
  touchControlScale: 'standard',
  touchControlOpacity: 0.95,
  speedUnit: 'kmh',
  stabilityControl: true,
  tractionControl: true,
  paintColor: '#efe8d8',
};

export default function App() {
  const [gameMode, setGameMode] = useState<GameMode>('menu');
  const [cameraMode, setCameraMode] = useState<CameraMode>('chase');
  const [activeModal, setActiveModal] = useState<'none' | 'settings' | 'about'>('none');
  const [hudHidden, setHudHidden] = useState(false);
  const [physicsReady, setPhysicsReady] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [telemetry, setTelemetry] = useState<VehicleTelemetry>(INITIAL_TELEMETRY);
  const liveTelemetryRef = useRef<VehicleTelemetry | null>(INITIAL_TELEMETRY);

  const { isTouchDevice, isPortrait } = useDeviceEnvironment();
  const showPortraitOverlay = gameMode === 'playing' && isTouchDevice && isPortrait;

  const [settings, setSettings] = useState<GameSettings>(DEFAULT_SETTINGS);

  const [audioSystem] = useState(() => new EngineAudioSystem());

  useEffect(() => {
    audioSystem.setConfig(
      settings.audioEnabled,
      settings.audioVolume,
      settings.engineVolume,
      settings.environmentVolume,
    );
  }, [
    audioSystem,
    settings.audioEnabled,
    settings.audioVolume,
    settings.engineVolume,
    settings.environmentVolume,
  ]);

  useEffect(() => {
    return () => {
      audioSystem.dispose();
    };
  }, [audioSystem]);

  const handleToggleCamera = useCallback(() => {
    setCameraMode((prev) => (prev === 'chase' ? 'driver' : 'chase'));
  }, []);

  const handleResetVehicle = useCallback(() => {
    setResetSignal((n) => n + 1);
  }, []);

  const handleToggleMenu = useCallback(() => {
    if (activeModal !== 'none') {
      setActiveModal('none');
      return;
    }
    setGameMode((prev) => (prev === 'playing' ? 'menu' : 'playing'));
  }, [activeModal]);

  const handleToggleHud = useCallback(() => {
    setHudHidden((prev) => !prev);
  }, []);

  const handlePhysicsReady = useCallback(() => {
    setPhysicsReady(true);
  }, []);

  const handleStartDriving = useCallback(() => {
    void requestImmersiveLandscape(isTouchDevice);
    audioSystem.start();
    audioSystem.setConfig(
      settings.audioEnabled,
      settings.audioVolume,
      settings.engineVolume,
      settings.environmentVolume,
    );
    setActiveModal('none');
    setGameMode('playing');
  }, [
    audioSystem,
    isTouchDevice,
    settings.audioEnabled,
    settings.audioVolume,
    settings.engineVolume,
    settings.environmentVolume,
  ]);

  const controlsEnabled =
    gameMode === 'playing' && activeModal === 'none' && !showPortraitOverlay;

  const { getControlInputs, setTouchControl, setTouchSteer } = useControls({
    enabled: controlsEnabled,
    onToggleCamera: handleToggleCamera,
    onResetVehicle: handleResetVehicle,
    onToggleMenu: handleToggleMenu,
    onToggleHud: handleToggleHud,
  });

  return (
    <MotionConfig reducedMotion="user">
      <main className="fixed inset-0 w-full h-full overflow-hidden bg-[#090C12] select-none touch-none">
      <GameCanvas
        gameMode={gameMode}
        cameraMode={cameraMode}
        settings={settings}
        getControlInputs={getControlInputs}
        liveTelemetryRef={liveTelemetryRef}
        onHudTick={setTelemetry}
        resetSignal={resetSignal}
        audioSystem={audioSystem}
        onReady={handlePhysicsReady}
      />

      {gameMode === 'menu' && (
        <MainMenu
          physicsReady={physicsReady}
          isTouchDevice={isTouchDevice}
          onStartDriving={handleStartDriving}
          onOpenSettings={() => setActiveModal('settings')}
          onOpenAbout={() => setActiveModal('about')}
        />
      )}

      {gameMode === 'playing' && (
        <DrivingHUD
          telemetry={telemetry}
          liveTelemetryRef={liveTelemetryRef}
          cameraMode={cameraMode}
          speedUnit={settings.speedUnit}
          hudHidden={hudHidden}
          isTouchDevice={isTouchDevice}
          touchControlScale={settings.touchControlScale}
          touchControlOpacity={settings.touchControlOpacity}
          controlsDisabled={!controlsEnabled}
          onTouchControlChange={setTouchControl}
          onTouchSteerChange={setTouchSteer}
          onToggleCamera={handleToggleCamera}
          onResetVehicle={handleResetVehicle}
          onOpenMenu={() => setGameMode('menu')}
          onToggleHud={handleToggleHud}
        />
      )}

      {showPortraitOverlay && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Rotate device to landscape"
          className="fixed inset-0 z-50 flex flex-col items-center justify-center p-6 bg-[#090C12]/92 backdrop-blur-md text-center text-slate-100 select-none"
        >
          <div className="relative flex items-center justify-center w-20 h-20 rounded-2xl bg-slate-900/90 border border-amber-400/35 shadow-[0_0_32px_rgba(245,158,11,0.2)] mb-5">
            <Smartphone className="w-9 h-9 text-amber-400 -rotate-90" />
            <RotateCw className="w-5 h-5 absolute -top-2 -right-2 bg-amber-500 text-[#090C12] rounded-full p-0.5" />
          </div>
          <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-wide text-white">
            Rotate Device to Landscape
          </h2>
          <p className="mt-2 max-w-xs text-sm text-slate-300 leading-relaxed">
            Turn your phone or tablet sideways to continue driving with full
            landscape controls.
          </p>
          <button
            type="button"
            onClick={() => setGameMode('menu')}
            className="mt-6 px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold tracking-wider text-slate-200 uppercase transition-colors cursor-pointer"
          >
            Back to Menu
          </button>
        </div>
      )}

      <AnimatePresence>
        {activeModal === 'settings' && (
          <SettingsModal
            key="settings-screen"
            settings={settings}
            cameraMode={cameraMode}
            isTouchDevice={isTouchDevice}
            onChange={setSettings}
            onCameraModeChange={setCameraMode}
            onResetDefaults={() => setSettings(DEFAULT_SETTINGS)}
            onClose={() => setActiveModal('none')}
          />
        )}

        {activeModal === 'about' && (
          <AboutModal
            key="about-screen"
            isTouchDevice={isTouchDevice}
            onClose={() => setActiveModal('none')}
          />
        )}
      </AnimatePresence>
      </main>
    </MotionConfig>
  );
}
