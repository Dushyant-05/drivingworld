'use client';

import { X } from 'lucide-react';
import type { GameSettings, GraphicsQuality, SpeedUnit } from '@/src/types/game';

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onClose: () => void;
}

const PAINT_FINISHES = [
  { name: 'Crimson Ember', hex: '#b91c1c' },
  { name: 'Alpine Silver', hex: '#cbd5e1' },
  { name: 'Cobalt Sapphire', hex: '#1d4ed8' },
  { name: 'Solar Amber', hex: '#d97706' },
  { name: 'Verdant Racing', hex: '#15803d' },
  { name: 'Obsidian Slate', hex: '#1e293b' },
];

export default function SettingsModal({
  settings,
  onChange,
  onClose,
}: SettingsModalProps) {
  const setField = <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/65">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="w-full max-w-lg max-h-[90dvh] overflow-y-auto touch-pan-y rounded-2xl bg-[#0E131D] border border-white/12 p-5 sm:p-7 shadow-2xl text-slate-100"
      >
        <div className="flex items-center justify-between pb-4 border-b border-white/10">
          <h2
            id="settings-title"
            className="font-[family-name:var(--font-display)] text-xl font-bold tracking-wide text-white"
          >
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Close Settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-5 space-y-6">
          {/* Vehicle Exterior Paint */}
          <div>
            <div className="text-xs font-medium text-slate-400 mb-2.5">
              APEX GT-R Exterior Paint
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
              {PAINT_FINISHES.map((finish) => {
                const selected = settings.paintColor === finish.hex;
                return (
                  <button
                    key={finish.hex}
                    type="button"
                    onClick={() => setField('paintColor', finish.hex)}
                    title={finish.name}
                    className={`flex flex-col items-center gap-1.5 p-2 rounded-xl border transition-colors cursor-pointer ${
                      selected
                        ? 'border-amber-400 bg-white/10'
                        : 'border-white/10 hover:border-white/25 bg-white/[0.02]'
                    }`}
                  >
                    <span
                      className="w-6 h-6 rounded-full border border-white/25"
                      style={{ backgroundColor: finish.hex }}
                    />
                    <span className="text-[10px] text-slate-300 truncate max-w-full">
                      {finish.name.split(' ')[0]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Graphics Quality & Speed Unit */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="text-xs font-medium text-slate-400 mb-2">
                Graphics Quality
              </div>
              <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#090C12] border border-white/10">
                {(['low', 'medium', 'high', 'ultra'] as GraphicsQuality[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setField('graphicsQuality', mode)}
                    className={`py-2 text-[11px] font-medium rounded-lg capitalize transition-colors cursor-pointer ${
                      settings.graphicsQuality === mode
                        ? 'bg-amber-500 text-[#090C12] font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-medium text-slate-400 mb-2">
                Speedometer Units
              </div>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#090C12] border border-white/10">
                {(['kmh', 'mph'] as SpeedUnit[]).map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => setField('speedUnit', unit)}
                    className={`py-2 text-xs font-medium rounded-lg uppercase transition-colors cursor-pointer ${
                      settings.speedUnit === unit
                        ? 'bg-amber-500 text-[#090C12] font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {unit === 'kmh' ? 'km/h' : 'mph'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Engine Audio & Volume */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-medium text-white">Engine &amp; Tire Audio</div>
                <div className="text-xs text-slate-400">
                  Procedural Web Audio exhaust and tire scrub synthesis
                </div>
              </div>
              <button
                type="button"
                onClick={() => setField('audioEnabled', !settings.audioEnabled)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  settings.audioEnabled
                    ? 'bg-amber-500 text-[#090C12]'
                    : 'bg-white/10 text-slate-300'
                }`}
              >
                {settings.audioEnabled ? 'Enabled' : 'Muted'}
              </button>
            </div>

            {settings.audioEnabled && (
              <div className="flex items-center gap-4">
                <span className="text-xs text-slate-400 w-24">Audio Level</span>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={settings.audioVolume}
                  onChange={(e) => setField('audioVolume', parseFloat(e.target.value))}
                  className="flex-1 accent-amber-500 cursor-pointer"
                />
                <span className="text-xs font-mono text-slate-300 w-10 text-right tabular-nums">
                  {Math.round(settings.audioVolume * 100)}%
                </span>
              </div>
            )}
          </div>

          {/* Camera Follow Sensitivity */}
          <div className="flex items-center gap-4">
            <span className="text-xs text-slate-400 w-32">Camera Response</span>
            <input
              type="range"
              min={0.6}
              max={1.6}
              step={0.1}
              value={settings.cameraSensitivity}
              onChange={(e) => setField('cameraSensitivity', parseFloat(e.target.value))}
              className="flex-1 accent-amber-500 cursor-pointer"
            />
            <span className="text-xs font-mono text-slate-300 w-10 text-right tabular-nums">
              {settings.cameraSensitivity.toFixed(1)}x
            </span>
          </div>
        </div>

        <div className="mt-7 pt-4 border-t border-white/10 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#090C12] text-xs font-semibold tracking-wider transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
