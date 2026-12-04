'use client';

import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { Play, Settings, Info } from 'lucide-react';

interface MainMenuProps {
  physicsReady: boolean;
  isTouchDevice: boolean;
  onStartDriving: () => void;
  onOpenSettings: () => void;
  onOpenAbout: () => void;
}

export default function MainMenu({
  physicsReady,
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
      className="fixed inset-0 z-30 flex items-center pointer-events-none"
    >
      {/* Measured contrast scrim on the left leaving the 3D sports car crystal-clear on the right */}
      <div className="absolute inset-0 bg-gradient-to-r from-[#090C12]/90 via-[#090C12]/52 to-transparent" />

      <div
        className="relative z-10 w-full max-w-xl max-h-full overflow-y-auto touch-pan-y px-6 sm:px-14 lg:px-20 py-6 sm:py-10 lg:py-12 pointer-events-auto"
        style={{
          paddingLeft: 'max(1.5rem, env(safe-area-inset-left))',
        }}
      >
        <div className="menu-reveal">
          <p className="text-[11px] sm:text-xs font-medium tracking-[0.28em] text-amber-400">
            NH-37 · ASSAM &amp; NORTHEAST INDIA
          </p>
          <h1 className="mt-2 sm:mt-3 font-[family-name:var(--font-display)] text-4xl sm:text-6xl lg:text-7xl font-bold tracking-tight text-white leading-[0.95]">
            OPENROAD
          </h1>
          <p className="mt-2 sm:mt-3 text-xs sm:text-base font-medium tracking-[0.16em] text-slate-300">
            AN OPEN WORLD DRIVING EXPERIENCE
          </p>
        </div>

        <p className="menu-reveal mt-3.5 sm:mt-6 max-w-md text-xs sm:text-sm leading-relaxed text-slate-300/90">
          Drive the APEX GT-R across an interconnected Assam &amp; Northeast India
          road network—from paddy plains, river bridges, and tea gardens to
          mountain ghats, a four-lane NHAI expressway, and lively town bazaars.
        </p>

        {/* Primary Menu Actions */}
        <div className="menu-reveal mt-5 sm:mt-9 flex flex-col items-start gap-2.5 sm:gap-3 w-full max-w-xs">
          <button
            type="button"
            disabled={!physicsReady}
            onClick={onStartDriving}
            className="group w-full flex items-center justify-between px-5 sm:px-6 py-3.5 sm:py-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-400 text-[#090C12] font-semibold text-sm tracking-wider transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>{physicsReady ? 'START DRIVING' : 'INITIALIZING PHYSICS…'}</span>
            <Play className="w-4 h-4 fill-current transition-transform group-hover:translate-x-0.5" />
          </button>

          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 w-full">
            <button
              type="button"
              onClick={onOpenSettings}
              className="flex items-center justify-center gap-2 px-4 py-2.5 sm:py-3 rounded-xl bg-[#111622]/90 hover:bg-[#192030] border border-white/12 text-slate-200 text-xs font-semibold tracking-wider transition-colors cursor-pointer whitespace-nowrap"
            >
              <Settings className="w-3.5 h-3.5 text-slate-300" />
              <span>SETTINGS</span>
            </button>

            <button
              type="button"
              onClick={onOpenAbout}
              className="flex items-center justify-center gap-2 px-4 py-2.5 sm:py-3 rounded-xl bg-[#111622]/90 hover:bg-[#192030] border border-white/12 text-slate-200 text-xs font-semibold tracking-wider transition-colors cursor-pointer whitespace-nowrap"
            >
              <Info className="w-3.5 h-3.5 text-slate-300" />
              <span>ABOUT</span>
            </button>
          </div>
        </div>

        {/* Clean Unboxed Key Summary (hidden on touch devices) */}
        {!isTouchDevice && (
          <div className="menu-reveal mt-8 sm:mt-10 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-400">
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
