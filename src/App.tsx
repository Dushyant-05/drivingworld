'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { RotateCw, Smartphone } from 'lucide-react';
import { useControls } from '@/src/hooks/useControls';
import { useDeviceEnvironment } from '@/src/hooks/useDeviceEnvironment';
import { EngineAudioSystem } from '@/src/systems/audioEngine';
import { getRenderProfile } from '@/src/systems/webglDetect';
import type {
  CameraMode,
  GameMode,
  GameSettings,
  VehicleTelemetry,
} from '@/src/types/game';
import MainMenu from './components/Menu/MainMenu';
import SettingsModal from './components/Menu/SettingsModal';
import AboutModal from './components/Menu/AboutModal';
import DrivingHUD from './components/HUD/DrivingHUD';

function loadWithRetry<T>(importer: () => Promise<T>, retries = 2, delayMs = 350): Promise<T> {
  return importer().catch((err: unknown) => {
    if (retries <= 0) throw err;
    return new Promise<T>((resolve, reject) => {
      setTimeout(() => {
        loadWithRetry(importer, retries - 1, delayMs * 2).then(resolve, reject);
      }, delayMs);
    });
  });
}

const GameCanvas = dynamic(() => loadWithRetry(() => import('./components/GameCanvas')), {
  ssr: false,
});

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

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  mozFullScreenElement?: Element | null;
  msFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  mozFullScreenEnabled?: boolean;
  msFullscreenEnabled?: boolean;
};

type FullscreenRootElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
  mozRequestFullScreen?: () => Promise<void> | void;
  msRequestFullscreen?: () => Promise<void> | void;
};

function getActiveFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as FullscreenDocument;
  return (
    document.fullscreenElement ||
    doc.webkitFullscreenElement ||
    doc.mozFullScreenElement ||
    doc.msFullscreenElement ||
    null
  );
}

function tryLockLandscape(force = false) {
  if (typeof screen === 'undefined') return;
  try {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (mode: string) => Promise<void>;
    };
    if (orientation && typeof orientation.lock === 'function') {
      void orientation.lock('landscape').catch(() => {
        // Orientation lock unsupported or requires fullscreen
      });
    }
  } catch {
    // Orientation lock unsupported
  }
}

const SETTINGS_STORAGE_KEY = 'drivingworld_settings_v3';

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

function getInitialSettings(): GameSettings {
  if (typeof window === 'undefined') {
    return DEFAULT_SETTINGS;
  }
  try {
    const saved = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object') {
        return { ...DEFAULT_SETTINGS, ...parsed };
      }
    }
  } catch {
    // Ignore localStorage access errors
  }

  // Device-Adaptive Auto Default:
  // Low-end mobile / software WebGL gets 'low', mid-range gets 'medium', capable hardware gets 'high'
  const profile = getRenderProfile();
  let defaultQuality: GameSettings['graphicsQuality'] = 'high';
  let defaultFrameLimit: GameSettings['frameRateLimit'] = 'native';

  if (profile.isSoftwareGl || profile.hardwareTier === 'low') {
    defaultQuality = 'low';
    defaultFrameLimit = profile.isCompactMobile ? 30 : 60;
  } else if (profile.hardwareTier === 'mid' || profile.isCompactMobile) {
    defaultQuality = 'medium';
    defaultFrameLimit = profile.isCompactMobile ? 60 : 'native';
  } else {
    defaultQuality = 'high';
  }

  return {
    ...DEFAULT_SETTINGS,
    graphicsQuality: defaultQuality,
    frameRateLimit: defaultFrameLimit,
  };
}

export default function App() {
  const [gameMode, setGameMode] = useState<GameMode>('menu');
  const [cameraMode, setCameraMode] = useState<CameraMode>('chase');
  const [activeModal, setActiveModal] = useState<'none' | 'settings' | 'about'>('none');
  const [hudHidden, setHudHidden] = useState(false);
  const [physicsReady, setPhysicsReady] = useState(false);
  const [loadingStage, setLoadingStage] = useState('LOADING 3D ENGINE…');
  const [resetSignal, setResetSignal] = useState(0);
  const [telemetry, setTelemetry] = useState<VehicleTelemetry>(INITIAL_TELEMETRY);
  const liveTelemetryRef = useRef<VehicleTelemetry | null>(INITIAL_TELEMETRY);

  const { isTouchDevice, isPortrait } = useDeviceEnvironment();
  const showPortraitOverlay = gameMode === 'playing' && isTouchDevice && isPortrait;
  const isMobilePortraitMenu = gameMode === 'menu' && isTouchDevice && isPortrait;

  const [settings, setSettings] = useState<GameSettings>(() => getInitialSettings());
  const [committedSettings, setCommittedSettings] = useState<GameSettings>(() => getInitialSettings());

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

  const fullscreenInFlightRef = useRef(false);

  useEffect(() => {
    if (typeof document === 'undefined') return;

    const handleFullscreenChange = () => {
      fullscreenInFlightRef.current = false;
      if (getActiveFullscreenElement()) {
        tryLockLandscape(isTouchDevice);
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
    };
  }, [isTouchDevice]);

  const handleToggleCamera = useCallback(() => {
    setCameraMode((prev) => (prev === 'chase' ? 'driver' : 'chase'));
  }, []);

  const handleResetVehicle = useCallback(() => {
    setResetSignal((n) => n + 1);
  }, []);

  const persistSettings = useCallback((newSettings: GameSettings) => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(newSettings));
      }
    } catch {
      // Ignore localStorage write errors
    }
  }, []);

  const handleToggleMenu = useCallback(() => {
    if (activeModal !== 'none') {
      if (activeModal === 'settings') {
        setCommittedSettings(settings);
        persistSettings(settings);
      }
      setActiveModal('none');
      return;
    }
    setGameMode((prev) => (prev === 'playing' ? 'menu' : 'playing'));
  }, [activeModal, settings, persistSettings]);

  const handleToggleHud = useCallback(() => {
    setHudHidden((prev) => !prev);
  }, []);

  const handleOpenSettings = useCallback(() => {
    setActiveModal('settings');
  }, []);

  const handleOpenAbout = useCallback(() => {
    setActiveModal('about');
  }, []);

  const handleCloseModal = useCallback(() => {
    if (activeModal === 'settings') {
      setCommittedSettings(settings);
      persistSettings(settings);
    }
    setActiveModal('none');
  }, [activeModal, settings, persistSettings]);

  const handleResetDefaults = useCallback(() => {
    const profile = getRenderProfile();
    const defaultQuality: GameSettings['graphicsQuality'] =
      profile.isSoftwareGl || profile.hardwareTier === 'low'
        ? 'low'
        : profile.hardwareTier === 'mid' || profile.isCompactMobile
          ? 'medium'
          : 'high';
    const defaultFrameLimit: GameSettings['frameRateLimit'] =
      profile.isSoftwareGl || profile.hardwareTier === 'low'
        ? profile.isCompactMobile ? 30 : 60
        : profile.isCompactMobile ? 60 : 'native';
    const reset: GameSettings = {
      ...DEFAULT_SETTINGS,
      graphicsQuality: defaultQuality,
      frameRateLimit: defaultFrameLimit,
    };
    setSettings(reset);
    setCommittedSettings(reset);
    persistSettings(reset);
  }, [persistSettings]);

  const handleOpenMenu = useCallback(() => {
    setGameMode('menu');
  }, []);

  const handlePhysicsReady = useCallback(() => {
    setPhysicsReady(true);
  }, []);

  const handleStartDriving = useCallback(() => {
    tryLockLandscape(true);

    if (typeof document !== 'undefined') {
      const doc = document as FullscreenDocument;
      const docEl = document.documentElement as FullscreenRootElement;
      const activeFullscreen = getActiveFullscreenElement();

      if (activeFullscreen) {
        tryLockLandscape(true);
      } else if (!fullscreenInFlightRef.current) {
        const policyEnabled =
          typeof document.fullscreenEnabled === 'boolean'
            ? document.fullscreenEnabled
            : typeof doc.webkitFullscreenEnabled === 'boolean'
              ? doc.webkitFullscreenEnabled
              : typeof doc.mozFullScreenEnabled === 'boolean'
                ? doc.mozFullScreenEnabled
                : typeof doc.msFullscreenEnabled === 'boolean'
                  ? doc.msFullscreenEnabled
                  : true;

        if (!policyEnabled) {
          console.warn('[DrivingWorld] Fullscreen unavailable: blocked by browser or iframe permissions.');
        } else {
          try {
            let fsResult: Promise<void> | void = undefined;
            if (typeof docEl.requestFullscreen === 'function') {
              fsResult = docEl.requestFullscreen();
            } else if (typeof docEl.webkitRequestFullscreen === 'function') {
              fsResult = docEl.webkitRequestFullscreen();
            } else if (typeof docEl.mozRequestFullScreen === 'function') {
              fsResult = docEl.mozRequestFullScreen();
            } else if (typeof docEl.msRequestFullscreen === 'function') {
              fsResult = docEl.msRequestFullscreen();
            } else {
              console.warn('[DrivingWorld] Fullscreen unavailable: API not supported by this browser.');
            }

            if (fsResult instanceof Promise) {
              fullscreenInFlightRef.current = true;
              void fsResult
                .then(() => {
                  tryLockLandscape(true);
                })
                .catch((error: unknown) => {
                  console.warn('[DrivingWorld] Fullscreen unavailable:', error);
                })
                .finally(() => {
                  fullscreenInFlightRef.current = false;
                });
            } else {
              tryLockLandscape(true);
            }
          } catch (error: unknown) {
            fullscreenInFlightRef.current = false;
            console.warn('[DrivingWorld] Fullscreen unavailable:', error);
          }
        }
      }
    }

    audioSystem.start();
    audioSystem.setConfig(
      settings.audioEnabled,
      settings.audioVolume,
      settings.engineVolume,
      settings.environmentVolume,
    );
    setCommittedSettings(settings);
    persistSettings(settings);
    setActiveModal('none');
    setGameMode('playing');
  }, [
    audioSystem,
    settings,
    persistSettings,
  ]);

  const isModalOpen = activeModal !== 'none';

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const html = document.documentElement;
    const body = document.body;
    const shouldLock = gameMode === 'playing' || isModalOpen;

    if (shouldLock) {
      const scrollbarWidth = Math.max(0, window.innerWidth - html.clientWidth);
      html.style.overflow = 'hidden';
      body.style.overflow = 'hidden';
      html.style.touchAction = 'none';
      body.style.touchAction = 'none';
      body.style.paddingRight =
        gameMode === 'menu' && scrollbarWidth > 0 ? `${scrollbarWidth}px` : '';
    } else {
      html.style.overflow = '';
      body.style.overflow = '';
      html.style.touchAction = '';
      body.style.touchAction = '';
      body.style.paddingRight = '';
    }

    return () => {
      html.style.overflow = '';
      body.style.overflow = '';
      html.style.touchAction = '';
      body.style.touchAction = '';
      body.style.paddingRight = '';
    };
  }, [gameMode, isModalOpen]);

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
    <section
      id="simulator-viewport"
      aria-label="DrivingWorld 3D Simulator"
      className={
        gameMode === 'playing' || isMobilePortraitMenu
          ? 'fixed inset-0 z-40 w-full h-full overflow-hidden bg-[#090C12] select-none touch-none'
          : 'relative w-full h-dvh min-h-dvh overflow-hidden bg-[#090C12] select-none touch-pan-y'
      }
    >
      {/* Unified 3D Stage, Menu & Modals: Rotates 3D canvas, MainMenu, Settings & About together into landscape on mobile portrait */}
      <div
        id="canvas-stage-wrapper"
        className={
          isMobilePortraitMenu
            ? 'fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 origin-center rotate-90 overflow-hidden bg-[#090C12]'
            : 'absolute inset-0 w-full h-full overflow-hidden'
        }
        style={
          isMobilePortraitMenu
            ? {
                width: '100dvh',
                height: '100dvw',
              }
            : undefined
        }
      >
        <div
          className="contents"
          inert={isModalOpen}
          aria-hidden={isModalOpen}
        >
          <GameCanvas
            gameMode={gameMode}
            cameraMode={cameraMode}
            settings={committedSettings}
            paused={isModalOpen}
            getControlInputs={getControlInputs}
            liveTelemetryRef={liveTelemetryRef}
            onHudTick={setTelemetry}
            resetSignal={resetSignal}
            audioSystem={audioSystem}
            onReady={handlePhysicsReady}
            onStageChange={setLoadingStage}
          />

          {gameMode === 'menu' && (
            <MainMenu
              physicsReady={physicsReady}
              loadingStage={loadingStage}
              isTouchDevice={isTouchDevice}
              isPortrait={isPortrait}
              onStartDriving={handleStartDriving}
              onOpenSettings={handleOpenSettings}
              onOpenAbout={handleOpenAbout}
            />
          )}
        </div>

        {activeModal === 'settings' && (
          <SettingsModal
            key="settings-screen"
            settings={settings}
            cameraMode={cameraMode}
            isTouchDevice={isTouchDevice}
            isSimulatedLandscape={isMobilePortraitMenu}
            onChange={setSettings}
            onCameraModeChange={setCameraMode}
            onResetDefaults={handleResetDefaults}
            onClose={handleCloseModal}
          />
        )}

        {activeModal === 'about' && (
          <AboutModal
            key="about-screen"
            isTouchDevice={isTouchDevice}
            isSimulatedLandscape={isMobilePortraitMenu}
            onClose={handleCloseModal}
          />
        )}
      </div>

      <div
        className="contents"
        inert={isModalOpen}
        aria-hidden={isModalOpen}
      >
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
            onOpenMenu={handleOpenMenu}
            onToggleHud={handleToggleHud}
          />
        )}
      </div>

      {showPortraitOverlay && !isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Rotate device to landscape"
          className="fixed inset-0 z-50 flex flex-col items-center justify-center p-6 bg-[#090C12]/96 text-center text-slate-100 select-none touch-manipulation"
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
            onClick={handleOpenMenu}
            className="mt-6 px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold tracking-wider text-slate-200 uppercase transition-colors cursor-pointer touch-manipulation"
          >
            Back to Menu
          </button>
        </div>
      )}
    </section>
  );
}
