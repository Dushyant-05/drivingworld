'use client';

import { useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import Image from 'next/image';
import { ArrowLeft, Instagram } from 'lucide-react';

interface AboutModalProps {
  isTouchDevice: boolean;
  isSimulatedLandscape?: boolean;
  onClose: () => void;
}

const BUILD_SPECS = [
  { label: 'Version', value: '0.1.0' },
  { label: 'Physics Engine', value: 'Rapier3D Multi-Body' },
  { label: 'Graphics', value: 'Three.js · React Three Fiber' },
  { label: 'Audio', value: 'Web Audio Procedural Synth' },
  { label: 'Road Rules', value: 'Left-Hand Traffic' },
];

const CREDITS = [
  {
    role: 'Creator & Lead Developer',
    name: 'Dushyant',
    detail: 'Dushyant-05',
  },
  {
    role: 'World & Road Network',
    name: 'Procedural Environment Systems',
    detail: 'Assam plains, tea estates, river bridges, mountain ghats & town streets',
  },
  {
    role: 'Vehicle Dynamics',
    name: 'Suspension & Tire Simulation',
    detail: 'Four-wheel raycast suspension, 5-speed 4x4 gearbox & all-terrain tire grip',
  },
  {
    role: 'Traffic & Atmosphere',
    name: 'Autonomous Traffic & Lighting',
    detail: 'Regional vehicle fleet, dynamic sky shader & Web Audio synthesis',
  },
];

export default function AboutModal({
  isTouchDevice,
  isSimulatedLandscape = false,
  onClose,
}: AboutModalProps) {
  const backButtonRef = useRef<HTMLButtonElement | null>(null);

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

  return (
    <motion.section
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-heading"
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

          <span className="font-[family-name:var(--font-display)] text-xl sm:text-2xl font-semibold tracking-wider text-white uppercase truncate">
            About
          </span>
        </div>

        {!isTouchDevice && (
          <span className="hidden sm:inline-block text-xs font-mono text-slate-500">
            ESC to close
          </span>
        )}
      </header>

      {/* Full-Screen Scrollable Editorial Body */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-auto">
        <div
          className={`min-h-full max-w-6xl mx-auto flex flex-col justify-between ${
            isSimulatedLandscape
              ? 'px-6 py-5 gap-8'
              : 'px-5 sm:px-8 lg:px-14 py-8 sm:py-12 lg:py-16 gap-12'
          }`}
        >
          <div
            className={`grid items-start ${
              isSimulatedLandscape
                ? 'grid-cols-12 gap-8'
                : 'grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16'
            }`}
          >
            {/* Left Column: Title, Description & Version Information */}
            <div className={isSimulatedLandscape ? 'col-span-6 space-y-5' : 'lg:col-span-6 space-y-8'}>
              <div>
                <div className="flex items-center gap-3 mb-3">
                  <div className="relative w-12 h-12 rounded-2xl bg-[#10141D] border border-white/12 shrink-0 overflow-hidden">
                    <Image
                      src="/assets/aistudio/Minimal_Racing_Steering_Wheel_Icon__1__8f3e4268.png"
                      alt="DrivingWorld Logo"
                      fill
                      sizes="48px"
                      className="object-contain p-1.5"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <p className="text-xs font-medium tracking-[0.24em] text-amber-400 uppercase">
                    Open World Driving Simulator
                  </p>
                </div>
                <h2
                  id="about-heading"
                  className="mt-3 font-[family-name:var(--font-display)] text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white leading-none"
                >
                  DrivingWorld
                </h2>
                <p className="mt-5 text-sm sm:text-base leading-relaxed text-slate-300 max-w-xl">
                  DrivingWorld is a real-time 3D driving simulator set across an
                  interconnected Assam and Northeast India highway network. Navigate
                  valley plains, river bridges, tea estates, mountain ghats, a
                  four-lane expressway, and town roads with multi-body suspension
                  physics and live traffic.
                </p>
              </div>

              <div className="border-t border-white/[0.08]">
                {BUILD_SPECS.map((spec) => (
                  <div
                    key={spec.label}
                    className="py-3.5 flex items-center justify-between gap-6 border-b border-white/[0.06] text-xs sm:text-sm"
                  >
                    <span className="text-slate-400">{spec.label}</span>
                    <span className="font-mono text-slate-100 text-right tabular-nums">
                      {spec.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Right Column: Developer Credits */}
            <div className={isSimulatedLandscape ? 'col-span-6' : 'lg:col-span-6'}>
              <div className="pb-4 border-b border-white/[0.08]">
                <h2 className="font-[family-name:var(--font-display)] text-lg sm:text-xl font-semibold tracking-wider text-white uppercase">
                  Credits
                </h2>
              </div>

              <div className="divide-y divide-white/[0.07]">
                {CREDITS.map((credit) => (
                  <div key={credit.role} className="py-5">
                    <div className="text-[11px] font-medium tracking-[0.18em] text-amber-400/90 uppercase">
                      {credit.role}
                    </div>
                    <div className="mt-1.5 text-base sm:text-lg font-semibold text-white">
                      {credit.name}
                    </div>
                    <div className="mt-1 text-xs sm:text-sm text-slate-400 leading-relaxed">
                      {credit.detail}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Footer Action & Social Link */}
          <div className="space-y-4 pt-4">
            <div className="pt-6 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-slate-500">
              <span>DrivingWorld · Build 0.1.0</span>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-6 rounded-xl inline-flex items-center justify-center gap-2 border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] text-xs font-semibold tracking-wider text-white uppercase transition-colors cursor-pointer self-stretch sm:self-auto shadow-sm"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Return to Menu</span>
              </button>
            </div>

            <div className="pt-3 border-t border-white/[0.06] flex items-center text-xs text-slate-400">
              <a
                href="https://www.instagram.com/drivingworldofficial?gwpx=MWRueGtsamg1Nm5veg=="
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-2 -ml-2 rounded-lg inline-flex items-center gap-2 text-slate-300 hover:text-amber-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                <Instagram className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                <span className="font-medium tracking-wider">@drivingworldofficial</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </motion.section>
  );
}
