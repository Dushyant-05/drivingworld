'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useControls } from '@/src/hooks/useControls';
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
  rpm: 900,
  maxRpm: 8000,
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
    { suspensionOffset: -0.11, spinAngle: 0, steerAngle: 0, grounded: true, slip: 0 },
    { suspensionOffset: -0.11, spinAngle: 0, steerAngle: 0, grounded: true, slip: 0 },
    { suspensionOffset: -0.11, spinAngle: 0, steerAngle: 0, grounded: true, slip: 0 },
    { suspensionOffset: -0.11, spinAngle: 0, steerAngle: 0, grounded: true, slip: 0 },
  ],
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

  const [settings, setSettings] = useState<GameSettings>({
    graphicsQuality: 'high',
    audioEnabled: true,
    audioVolume: 0.35,
    cameraSensitivity: 1.0,
    speedUnit: 'kmh',
    paintColor: '#b91c1c',
  });

  const [audioSystem] = useState(() => new EngineAudioSystem());

  useEffect(() => {
    audioSystem.setConfig(settings.audioEnabled, settings.audioVolume);
  }, [audioSystem, settings.audioEnabled, settings.audioVolume]);

  useEffect(() => {
    return () => {
      audioSystem.dispose();
    };
  }, [audioSystem]);

  const handleToggleCamera = useCallback(() => {
    setCameraMode((prev) => (prev === 'chase' ? 'hood' : 'chase'));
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
    audioSystem.start();
    audioSystem.setConfig(settings.audioEnabled, settings.audioVolume);
    setActiveModal('none');
    setGameMode('playing');
  }, [audioSystem, settings.audioEnabled, settings.audioVolume]);

  const { getControlInputs } = useControls({
    enabled: gameMode === 'playing' && activeModal === 'none',
    onToggleCamera: handleToggleCamera,
    onResetVehicle: handleResetVehicle,
    onToggleMenu: handleToggleMenu,
    onToggleHud: handleToggleHud,
  });

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#090C12]">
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
          onToggleCamera={handleToggleCamera}
          onResetVehicle={handleResetVehicle}
          onOpenMenu={() => setGameMode('menu')}
          onToggleHud={handleToggleHud}
        />
      )}

      {activeModal === 'settings' && (
        <SettingsModal
          settings={settings}
          onChange={setSettings}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'about' && (
        <AboutModal onClose={() => setActiveModal('none')} />
      )}
    </main>
  );
}
