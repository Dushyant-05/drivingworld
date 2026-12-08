'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  Gamepad2,
  Monitor,
  RotateCcw,
  Sliders,
  Volume2,
} from 'lucide-react';
import type {
  CameraMode,
  FrameRateLimit,
  GameSettings,
  GraphicsQuality,
  ResolutionScale,
  SpeedUnit,
  TouchControlScale,
} from '@/src/types/game';

export type SettingsCategory = 'display' | 'audio' | 'controls' | 'gameplay';

interface SettingsModalProps {
  settings: GameSettings;
  cameraMode: CameraMode;
  isTouchDevice: boolean;
  isSimulatedLandscape?: boolean;
  onChange: (next: GameSettings) => void;
  onCameraModeChange: (mode: CameraMode) => void;
  onResetDefaults: () => void;
  onClose: () => void;
}

const CATEGORIES: {
  id: SettingsCategory;
  label: string;
  summary: string;
  icon: typeof Monitor;
}[] = [
  {
    id: 'display',
    label: 'Display',
    summary: 'Quality, resolution & frame rate',
    icon: Monitor,
  },
  {
    id: 'audio',
    label: 'Audio',
    summary: 'Master, engine & environment levels',
    icon: Volume2,
  },
  {
    id: 'controls',
    label: 'Controls',
    summary: 'Steering, touch pads & bindings',
    icon: Gamepad2,
  },
  {
    id: 'gameplay',
    label: 'Gameplay',
    summary: 'Camera, assists & vehicle finish',
    icon: Sliders,
  },
];

const PAINT_FINISHES = [
  { name: 'Ivory Cream', hex: '#efe8d8' },
  { name: 'Desert Sand', hex: '#d8c5a0' },
  { name: 'Army Olive', hex: '#4b553b' },
  { name: 'Deep Maroon', hex: '#7f1d1d' },
  { name: 'Charcoal Slate', hex: '#282d35' },
  { name: 'Heritage Blue', hex: '#3a5d7c' },
];

const KEYBOARD_BINDINGS = [
  { action: 'Accelerate', keys: 'W / Up Arrow' },
  { action: 'Brake & Reverse', keys: 'S / Down Arrow' },
  { action: 'Steer Left / Right', keys: 'A / D or Left / Right' },
  { action: 'Handbrake', keys: 'Space' },
  { action: 'Switch Camera', keys: 'C' },
  { action: 'Reset to Highway', keys: 'R' },
  { action: 'Toggle HUD', keys: 'H' },
  { action: 'Menu / Back', keys: 'Esc' },
];

function SettingRow({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="py-5 sm:py-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 lg:gap-8">
      <div className="min-w-0 max-w-lg">
        <div className="text-sm sm:text-[15px] font-medium text-slate-100 tracking-wide">
          {title}
        </div>
        <p className="mt-1 text-xs sm:text-[13px] text-slate-400 leading-relaxed">
          {description}
        </p>
      </div>
      <div className="shrink-0 flex items-center lg:justify-end w-full lg:w-auto overflow-x-auto pb-1 lg:pb-0">{children}</div>
    </div>
  );
}

function SegmentedOption<T extends string | number>({
  options,
  value,
  onSelect,
}: {
  options: { value: T; label: string }[];
  value: T;
  onSelect: (val: T) => void;
}) {
  return (
    <div
      className="inline-flex max-w-full overflow-x-auto items-center bg-[#0C1018] border border-white/12 rounded-xl p-1 gap-1 shadow-inner"
      role="group"
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            onClick={() => onSelect(opt.value)}
            aria-pressed={active}
            className={`min-h-[40px] px-3.5 sm:px-4 text-xs font-medium tracking-wider transition-all cursor-pointer whitespace-nowrap shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
              active
                ? 'bg-amber-500 text-[#090C12] font-semibold shadow-sm'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function ToggleSwitch({
  checked,
  labelOn = 'On',
  labelOff = 'Off',
  disabled = false,
  onToggle,
}: {
  checked: boolean;
  labelOn?: string;
  labelOff?: string;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={onToggle}
      className={`min-h-[44px] min-w-[110px] px-4 rounded-xl inline-flex items-center justify-between gap-3 border text-xs font-semibold tracking-wider uppercase transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
        checked
          ? 'bg-amber-500/15 border-amber-400/60 text-amber-300'
          : 'bg-[#0C1018] border-white/12 text-slate-400 hover:text-slate-200 hover:border-white/25'
      }`}
    >
      <span>{checked ? labelOn : labelOff}</span>
      <span
        aria-hidden="true"
        className={`w-7 h-3.5 p-0.5 flex items-center rounded-full transition-colors ${
          checked ? 'bg-amber-500 justify-end' : 'bg-white/15 justify-start'
        }`}
      >
        <span className="w-2.5 h-2.5 rounded-full bg-[#090C12] block" />
      </span>
    </button>
  );
}

function RangeSlider({
  value,
  min,
  max,
  step,
  disabled = false,
  displayValue,
  ariaLabel,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  displayValue: string;
  ariaLabel: string;
  onChange: (next: number) => void;
}) {
  return (
    <div className="flex items-center gap-4 w-full sm:w-64 shrink-0">
      <input
        type="range"
        aria-label={ariaLabel}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="flex-1 h-2 bg-white/15 appearance-none cursor-pointer accent-amber-500 rounded-full touch-auto disabled:opacity-40 disabled:cursor-not-allowed"
      />
      <span className="w-14 text-right font-mono text-xs sm:text-sm text-slate-200 tabular-nums shrink-0">
        {displayValue}
      </span>
    </div>
  );
}

function readViewportState() {
  if (typeof window === 'undefined') {
    return {
      width: 1440,
      height: 900,
      nativeDpr: 1,
      fullscreenSupported: false,
      isFullscreen: false,
    };
  }
  const doc = document as Document & {
    webkitFullscreenElement?: Element;
    webkitFullscreenEnabled?: boolean;
  };
  const docEl = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  const hasMethod =
    typeof docEl.requestFullscreen === 'function' ||
    typeof docEl.webkitRequestFullscreen === 'function';
  const policyEnabled =
    typeof document.fullscreenEnabled === 'boolean'
      ? document.fullscreenEnabled
      : typeof doc.webkitFullscreenEnabled === 'boolean'
        ? doc.webkitFullscreenEnabled
        : true;
  const supported = Boolean(hasMethod && policyEnabled);
  const active = Boolean(document.fullscreenElement || doc.webkitFullscreenElement);

  return {
    width: window.innerWidth,
    height: window.innerHeight,
    nativeDpr: Number((window.devicePixelRatio || 1).toFixed(2)),
    fullscreenSupported: supported,
    isFullscreen: active,
  };
}

export default function SettingsModal({
  settings,
  cameraMode,
  isTouchDevice,
  isSimulatedLandscape = false,
  onChange,
  onCameraModeChange,
  onResetDefaults,
  onClose,
}: SettingsModalProps) {
  const [activeCategory, setActiveCategory] = useState<SettingsCategory>('display');
  const backButtonRef = useRef<HTMLButtonElement | null>(null);
  const [viewportInfo, setViewportInfo] = useState(readViewportState);

  const syncViewportState = useCallback(() => {
    setViewportInfo(readViewportState());
  }, []);

  useEffect(() => {
    window.addEventListener('resize', syncViewportState);
    document.addEventListener('fullscreenchange', syncViewportState);
    document.addEventListener('webkitfullscreenchange', syncViewportState);
    return () => {
      window.removeEventListener('resize', syncViewportState);
      document.removeEventListener('fullscreenchange', syncViewportState);
      document.removeEventListener('webkitfullscreenchange', syncViewportState);
    };
  }, [syncViewportState]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    const previousFocus =
      typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    backButtonRef.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (previousFocus && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [onClose]);

  const handleToggleFullscreen = async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };

    try {
      if (document.fullscreenElement || doc.webkitFullscreenElement) {
        if (typeof document.exitFullscreen === 'function') {
          await document.exitFullscreen();
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          await Promise.resolve(doc.webkitExitFullscreen());
        }
      } else {
        if (typeof docEl.requestFullscreen === 'function') {
          await docEl.requestFullscreen();
        } else if (typeof docEl.webkitRequestFullscreen === 'function') {
          await Promise.resolve(docEl.webkitRequestFullscreen());
        }
      }
    } catch (error: unknown) {
      console.warn('[DrivingWorld] Fullscreen unavailable:', error);
    } finally {
      syncViewportState();
    }
  };

  const setField = <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  const selectedPaint =
    PAINT_FINISHES.find((p) => p.hex === settings.paintColor)?.name ?? 'Custom';

  const effectiveViewportWidth = isSimulatedLandscape
    ? Math.max(viewportInfo.width, viewportInfo.height)
    : viewportInfo.width;
  const effectiveViewportHeight = isSimulatedLandscape
    ? Math.min(viewportInfo.width, viewportInfo.height)
    : viewportInfo.height;

  const activeCategoryMeta = CATEGORIES.find((c) => c.id === activeCategory)!;

  return (
    <motion.section
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-heading"
      initial={{ opacity: 0.01 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.14, ease: 'easeOut' }}
      className="absolute inset-0 z-40 w-full h-full overflow-hidden flex flex-col bg-[#080A0F]/[0.98] text-slate-100 select-none touch-manipulation"
      style={
        isSimulatedLandscape
          ? {
              paddingLeft: 'env(safe-area-inset-bottom)',
              paddingRight: 'env(safe-area-inset-top)',
              paddingTop: 'env(safe-area-inset-left)',
              paddingBottom: 'env(safe-area-inset-right)',
            }
          : {
              paddingTop: 'env(safe-area-inset-top)',
              paddingBottom: 'env(safe-area-inset-bottom)',
              paddingLeft: 'env(safe-area-inset-left)',
              paddingRight: 'env(safe-area-inset-right)',
            }
      }
    >
      {/* Top Bar */}
      <header
        className={`shrink-0 flex items-center justify-between gap-4 border-b border-white/[0.08] bg-[#080A0F] ${
          isSimulatedLandscape ? 'px-5 h-14' : 'px-5 sm:px-8 lg:px-12 h-16 sm:h-20'
        }`}
      >
        <div className="flex items-center gap-4 sm:gap-6 min-w-0">
          <button
            ref={backButtonRef}
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-3 sm:px-4 -ml-2 inline-flex items-center gap-2.5 text-xs sm:text-sm font-medium tracking-wider text-slate-200 hover:text-amber-400 hover:bg-white/[0.04] transition-colors cursor-pointer touch-manipulation whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <span className="h-5 w-px bg-white/12 hidden sm:block" aria-hidden="true" />

          <h2
            id="settings-heading"
            className="font-[family-name:var(--font-display)] text-xl sm:text-2xl font-semibold tracking-wider text-white uppercase truncate"
          >
            Settings
          </h2>
        </div>

        <div className="flex items-center gap-3 sm:gap-5 shrink-0">
          <button
            type="button"
            onClick={onResetDefaults}
            className="min-h-[40px] px-3 sm:px-4 inline-flex items-center gap-2 border border-white/12 bg-white/[0.02] hover:bg-white/[0.06] hover:border-white/25 text-xs font-medium tracking-wider text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
            <span className={isSimulatedLandscape ? 'inline' : 'hidden sm:inline'}>
              Reset Defaults
            </span>
            <span className={isSimulatedLandscape ? 'hidden' : 'sm:hidden'}>Reset</span>
          </button>

          {!isTouchDevice && (
            <span className="hidden lg:inline-block text-xs font-mono text-slate-500">
              ESC to close
            </span>
          )}
        </div>
      </header>

      {/* Mobile / Narrow Portrait Horizontal Category Tabs */}
      {!isSimulatedLandscape && (
        <nav
          aria-label="Settings categories"
          className="md:hidden shrink-0 flex items-center overflow-x-auto border-b border-white/[0.08] bg-[#0B0E15]/80 px-4 gap-1"
        >
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`min-h-[48px] px-4 inline-flex items-center gap-2 text-xs font-semibold tracking-wider uppercase border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-amber-400 text-amber-400'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Main Split Body */}
      <div
        className={`flex-1 min-h-0 grid ${
          isSimulatedLandscape
            ? 'grid-cols-[205px_minmax(0,1fr)]'
            : 'grid-cols-1 md:grid-cols-[260px_minmax(0,1fr)] lg:grid-cols-[300px_minmax(0,1fr)]'
        }`}
      >
        {/* Desktop / Tablet / Landscape Sidebar Navigation */}
        <aside
          className={`${
            isSimulatedLandscape
              ? 'flex flex-col justify-between border-r border-white/[0.08] bg-[#0A0D14]/70 p-3.5 overflow-y-auto overscroll-contain touch-auto'
              : 'hidden md:flex flex-col justify-between border-r border-white/[0.08] bg-[#0A0D14]/70 p-5 lg:p-7'
          }`}
        >
          <nav aria-label="Settings categories" className="space-y-1">
            {CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              const active = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className={`w-full text-left flex items-start gap-3 border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    isSimulatedLandscape ? 'px-3 py-2.5' : 'px-4 py-3.5 gap-3.5'
                  } ${
                    active
                      ? 'bg-white/[0.06] border-white/15 text-white'
                      : 'bg-transparent border-transparent text-slate-400 hover:text-slate-200 hover:bg-white/[0.025]'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      active ? 'text-amber-400' : 'text-slate-500'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold tracking-wide">
                      {cat.label}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400 leading-snug">
                      {cat.summary}
                    </div>
                  </div>
                </button>
              );
            })}
          </nav>

          <div
            className={`border-t border-white/[0.08] text-xs text-slate-500 space-y-1.5 ${
              isSimulatedLandscape ? 'pt-3 mt-3' : 'pt-5'
            }`}
          >
            <div className="flex items-center justify-between">
              <span>Viewport</span>
              <span className="font-mono text-slate-300 tabular-nums">
                {effectiveViewportWidth} × {effectiveViewportHeight}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Display Scale</span>
              <span className="font-mono text-slate-300 tabular-nums">
                {viewportInfo.nativeDpr}x DPR
              </span>
            </div>
          </div>
        </aside>

        {/* Scrollable Content Pane */}
        <div className="min-h-0 overflow-y-auto overscroll-contain touch-auto">
          <div
            className={`max-w-4xl ${
              isSimulatedLandscape
                ? 'px-6 py-5'
                : 'px-5 sm:px-8 lg:px-14 py-6 sm:py-10'
            }`}
          >
            <div className="pb-5 border-b border-white/[0.08]">
              <h2 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-semibold tracking-wide text-white">
                {activeCategoryMeta.label}
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-slate-400">
                {activeCategoryMeta.summary}
              </p>
            </div>

            {activeCategory === 'display' && (
              <div className="divide-y divide-white/[0.07]">
                <SettingRow
                  title="Graphics Quality"
                  description="Low (lightweight for entry-level mobile), Medium (balanced 60 FPS), High (standard fidelity), Ultra (maximum visuals)."
                >
                  <SegmentedOption<GraphicsQuality>
                    value={settings.graphicsQuality}
                    onSelect={(val) => setField('graphicsQuality', val)}
                    options={[
                      { value: 'low', label: 'Low' },
                      { value: 'medium', label: 'Medium' },
                      { value: 'high', label: 'High' },
                      { value: 'ultra', label: 'Ultra' },
                    ]}
                  />
                </SettingRow>

                <SettingRow
                  title="Render Resolution Scale"
                  description={`Scales WebGL pixel density relative to your display (${effectiveViewportWidth} × ${effectiveViewportHeight} viewport).`}
                >
                  <SegmentedOption<ResolutionScale>
                    value={settings.resolutionScale}
                    onSelect={(val) => setField('resolutionScale', val)}
                    options={[
                      { value: 0.75, label: '0.75x' },
                      { value: 1, label: '1.0x' },
                      { value: 1.25, label: '1.25x' },
                      { value: 1.5, label: '1.5x' },
                    ]}
                  />
                </SettingRow>

                <SettingRow
                  title="Fullscreen Mode"
                  description={
                    viewportInfo.fullscreenSupported
                      ? 'Expand the simulation viewport across the entire display.'
                      : 'Fullscreen API is restricted by the current browser environment.'
                  }
                >
                  <ToggleSwitch
                    checked={viewportInfo.isFullscreen}
                    disabled={!viewportInfo.fullscreenSupported}
                    labelOn="Fullscreen"
                    labelOff="Windowed"
                    onToggle={() => {
                      void handleToggleFullscreen();
                    }}
                  />
                </SettingRow>

                <SettingRow
                  title="Frame-Rate Limit"
                  description="Match native display refresh rate or cap frame pacing to reduce thermal load."
                >
                  <SegmentedOption<FrameRateLimit>
                    value={settings.frameRateLimit}
                    onSelect={(val) => setField('frameRateLimit', val)}
                    options={[
                      { value: 'native', label: 'Native' },
                      { value: 60, label: '60 FPS' },
                      { value: 30, label: '30 FPS' },
                    ]}
                  />
                </SettingRow>
              </div>
            )}

            {activeCategory === 'audio' && (
              <div className="divide-y divide-white/[0.07]">
                <SettingRow
                  title="Audio Output"
                  description="Enable or mute procedural Web Audio engine synthesis and world ambience."
                >
                  <ToggleSwitch
                    checked={settings.audioEnabled}
                    labelOn="Enabled"
                    labelOff="Muted"
                    onToggle={() => setField('audioEnabled', !settings.audioEnabled)}
                  />
                </SettingRow>

                <SettingRow
                  title="Master Volume"
                  description="Global output level across vehicle synthesis, tires, wind, and roadside ambience."
                >
                  <RangeSlider
                    ariaLabel="Master Volume"
                    min={0.05}
                    max={1}
                    step={0.05}
                    disabled={!settings.audioEnabled}
                    value={settings.audioVolume}
                    displayValue={`${Math.round(settings.audioVolume * 100)}%`}
                    onChange={(val) => setField('audioVolume', val)}
                  />
                </SettingRow>

                <SettingRow
                  title="Engine & Exhaust Volume"
                  description="Balance harmonic intake and exhaust synthesis relative to external sounds."
                >
                  <RangeSlider
                    ariaLabel="Engine Volume"
                    min={0}
                    max={1}
                    step={0.05}
                    disabled={!settings.audioEnabled}
                    value={settings.engineVolume}
                    displayValue={`${Math.round(settings.engineVolume * 100)}%`}
                    onChange={(val) => setField('engineVolume', val)}
                  />
                </SettingRow>

                <SettingRow
                  title="Environment & Tire Volume"
                  description="Adjust aerodynamic wind rush, tire scrub, river flow, and regional birdsong."
                >
                  <RangeSlider
                    ariaLabel="Environment Volume"
                    min={0}
                    max={1}
                    step={0.05}
                    disabled={!settings.audioEnabled}
                    value={settings.environmentVolume}
                    displayValue={`${Math.round(settings.environmentVolume * 100)}%`}
                    onChange={(val) => setField('environmentVolume', val)}
                  />
                </SettingRow>
              </div>
            )}

            {activeCategory === 'controls' && (
              <div className="divide-y divide-white/[0.07]">
                <SettingRow
                  title="Steering Sensitivity"
                  description="Adjust steering rack response speed and turn-in quickness across all speeds."
                >
                  <RangeSlider
                    ariaLabel="Steering Sensitivity"
                    min={0.6}
                    max={1.5}
                    step={0.05}
                    value={settings.steeringSensitivity}
                    displayValue={`${settings.steeringSensitivity.toFixed(2)}x`}
                    onChange={(val) => setField('steeringSensitivity', val)}
                  />
                </SettingRow>

                <SettingRow
                  title="Touch Control Size"
                  description={
                    isTouchDevice
                      ? 'Resize the on-screen steering pads and pedal cluster.'
                      : 'Configure touch pedal sizing used when playing on touch-capable screens.'
                  }
                >
                  <SegmentedOption<TouchControlScale>
                    value={settings.touchControlScale}
                    onSelect={(val) => setField('touchControlScale', val)}
                    options={[
                      { value: 'compact', label: 'Compact' },
                      { value: 'standard', label: 'Standard' },
                      { value: 'large', label: 'Large' },
                    ]}
                  />
                </SettingRow>

                <SettingRow
                  title="Touch Control Opacity"
                  description="Adjust transparency of on-screen steering and pedal controls."
                >
                  <RangeSlider
                    ariaLabel="Touch Control Opacity"
                    min={0.5}
                    max={1}
                    step={0.05}
                    value={settings.touchControlOpacity}
                    displayValue={`${Math.round(settings.touchControlOpacity * 100)}%`}
                    onChange={(val) => setField('touchControlOpacity', val)}
                  />
                </SettingRow>

                <div className="py-6">
                  <div className="text-sm sm:text-[15px] font-medium text-slate-100 tracking-wide">
                    Keyboard Reference
                  </div>
                  <p className="mt-1 text-xs sm:text-[13px] text-slate-400">
                    Standard desktop driving and camera inputs.
                  </p>

                  <div
                    className={`mt-4 grid border-t border-l border-white/[0.08] ${
                      isSimulatedLandscape ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'
                    }`}
                  >
                    {KEYBOARD_BINDINGS.map((item) => (
                      <div
                        key={item.action}
                        className="flex items-center justify-between gap-4 px-4 py-3 border-r border-b border-white/[0.08] bg-white/[0.015]"
                      >
                        <span className="text-xs sm:text-[13px] text-slate-300">
                          {item.action}
                        </span>
                        <span className="font-mono text-xs text-amber-300 whitespace-nowrap">
                          {item.keys}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeCategory === 'gameplay' && (
              <div className="divide-y divide-white/[0.07]">
                <SettingRow
                  title="Camera Perspective"
                  description="Switch between third-person chase camera and first-person driver cockpit view."
                >
                  <SegmentedOption<CameraMode>
                    value={cameraMode}
                    onSelect={onCameraModeChange}
                    options={[
                      { value: 'chase', label: 'Chase' },
                      { value: 'driver', label: 'Driver' },
                    ]}
                  />
                </SettingRow>

                <SettingRow
                  title="Camera Follow Response"
                  description="Control how tightly the chase camera tracks rapid direction changes and drifts."
                >
                  <RangeSlider
                    ariaLabel="Camera Follow Response"
                    min={0.6}
                    max={1.6}
                    step={0.1}
                    value={settings.cameraSensitivity}
                    displayValue={`${settings.cameraSensitivity.toFixed(1)}x`}
                    onChange={(val) => setField('cameraSensitivity', val)}
                  />
                </SettingRow>

                <SettingRow
                  title="Speedometer Units"
                  description="Choose metric kilometers per hour or imperial miles per hour on the HUD."
                >
                  <SegmentedOption<SpeedUnit>
                    value={settings.speedUnit}
                    onSelect={(val) => setField('speedUnit', val)}
                    options={[
                      { value: 'kmh', label: 'km/h' },
                      { value: 'mph', label: 'mph' },
                    ]}
                  />
                </SettingRow>

                <SettingRow
                  title="Stability Control (ESC)"
                  description="Applies corrective yaw damping during high-speed cornering. Disable for raw drift angles."
                >
                  <ToggleSwitch
                    checked={settings.stabilityControl}
                    onToggle={() => setField('stabilityControl', !settings.stabilityControl)}
                  />
                </SettingRow>

                <SettingRow
                  title="Traction Control (TCS)"
                  description="Modulates throttle delivery when rear tire slip exceeds grip limits."
                >
                  <ToggleSwitch
                    checked={settings.tractionControl}
                    onToggle={() => setField('tractionControl', !settings.tractionControl)}
                  />
                </SettingRow>

                <div className="py-6">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm sm:text-[15px] font-medium text-slate-100 tracking-wide">
                        Vehicle Exterior Finish
                      </div>
                      <p className="mt-1 text-xs sm:text-[13px] text-slate-400">
                        Active finish: <span className="text-slate-200">{selectedPaint}</span>
                      </p>
                    </div>
                  </div>

                  <div
                    className={`mt-4 grid gap-2.5 ${
                      isSimulatedLandscape ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'
                    }`}
                  >
                    {PAINT_FINISHES.map((finish) => {
                      const selected = settings.paintColor === finish.hex;
                      return (
                        <button
                          key={finish.hex}
                          type="button"
                          onClick={() => setField('paintColor', finish.hex)}
                          aria-pressed={selected}
                          className={`min-h-[56px] px-3 py-2.5 flex items-center gap-3 border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                            selected
                              ? 'border-amber-400 bg-white/[0.08] text-white'
                              : 'border-white/10 bg-[#0C1018] text-slate-300 hover:border-white/25'
                          }`}
                        >
                          <span
                            className="w-5 h-5 shrink-0 border border-white/25"
                            style={{ backgroundColor: finish.hex }}
                          />
                          <span className="text-xs font-medium truncate">
                            {finish.name.split(' ')[0]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </motion.section>
  );
}
