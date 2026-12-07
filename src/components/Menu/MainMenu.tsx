'use client';

import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { Play, Settings, Info } from 'lucide-react';

interface MainMenuProps {
  physicsReady: boolean;
  loadingStage?: string;
  isTouchDevice: boolean;
  onStartDriving: () => void;
  onOpenSettings: () => void;
  onOpenAbout: () => void;
}

export default function MainMenu({
  physicsReady,
  loadingStage,
  isTouchDevice,
  onStartDriving,
  onOpenSettings,
  onOpenAbout,
}: MainMenuProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.menu-reveal',
        { y: 20, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.75,
          stagger: 0.09,
          ease: 'power3.out',
        },
      );
    }, el);
    return () => ctx.revert();
  }, []);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 z-30 flex items-center pointer-events-none"
    >
      {/* Measured contrast scrim on the left leaving the 3D off-road Jeep crystal-clear on the right */}
      <div className="absolute inset-0 bg-gradient-to-r from-[#090C12]/95 via-[#090C12]/60 to-transparent" />

      <div
        className="relative z-10 w-full max-w-5xl max-h-full overflow-y-auto touch-pan-y px-5 sm:px-12 lg:px-20 py-6 sm:py-10 lg:py-12 pointer-events-auto"
        style={{
          paddingLeft: 'max(1.25rem, env(safe-area-inset-left))',
          paddingRight: 'max(1.25rem, env(safe-area-inset-right))',
        }}
      >
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6 sm:gap-10 lg:gap-16">
          {/* Logo & Title Section */}
          <div className="menu-reveal shrink-0">
            <div
              role="heading"
              aria-level={2}
              className="font-[family-name:var(--font-display)] text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white leading-[0.95]"
            >
              DRIVINGWORLD
            </div>
            <p className="mt-1.5 text-xs sm:text-sm font-medium tracking-[0.2em] text-amber-400 uppercase">
              Open-World Highway Simulator
            </p>
          </div>

          {/* Primary Menu Actions */}
          <div className="menu-reveal flex flex-col items-stretch md:items-end gap-3 w-full md:w-80 shrink-0">
            <button
              type="button"
              disabled={!physicsReady}
              onClick={onStartDriving}
              className="group w-full min-h-[48px] flex items-center justify-between px-5 sm:px-6 py-3.5 sm:py-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-400 text-[#090C12] font-semibold text-sm tracking-wider transition-colors cursor-pointer whitespace-nowrap shadow-lg"
            >
              <span>{physicsReady ? 'START DRIVING' : (loadingStage || 'INITIALIZING PHYSICS…')}</span>
              <Play className="w-4 h-4 fill-current transition-transform group-hover:translate-x-0.5" />
            </button>

            <div className="grid grid-cols-2 gap-3 w-full">
              <button
                type="button"
                onClick={onOpenSettings}
                className="min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 sm:py-3 rounded-xl bg-[#111622]/90 hover:bg-[#192030] border border-white/12 text-slate-200 text-xs font-semibold tracking-wider transition-colors cursor-pointer whitespace-nowrap shadow-sm"
              >
                <Settings className="w-3.5 h-3.5 text-slate-300" />
                <span>SETTINGS</span>
              </button>

              <button
                type="button"
                onClick={onOpenAbout}
                className="min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 sm:py-3 rounded-xl bg-[#111622]/90 hover:bg-[#192030] border border-white/12 text-slate-200 text-xs font-semibold tracking-wider transition-colors cursor-pointer whitespace-nowrap shadow-sm"
              >
                <Info className="w-3.5 h-3.5 text-slate-300" />
                <span>ABOUT</span>
              </button>
            </div>
          </div>
        </div>

        {/* Clean Unboxed Key Summary (hidden on touch devices) */}
        {!isTouchDevice && (
          <div className="menu-reveal mt-10 sm:mt-14 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-400">
            <span>W A S D / Arrows to Drive</span>
            <span aria-hidden="true">·</span>
            <span>Space Handbrake</span>
            <span aria-hidden="true">·</span>
            <span>C Camera</span>
            <span aria-hidden="true">·</span>
            <span>R Reset</span>
          </div>
        )}
      </div>
    </div>
  );
}
