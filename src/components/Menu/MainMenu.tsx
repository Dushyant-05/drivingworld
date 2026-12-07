'use client';

import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { Play, Settings, Info } from 'lucide-react';

interface MainMenuProps {
  physicsReady: boolean;
  loadingStage?: string;
  isTouchDevice: boolean;
  isPortrait: boolean;
  onStartDriving: () => void;
  onOpenSettings: () => void;
  onOpenAbout: () => void;
}

export default function MainMenu({
  physicsReady,
  loadingStage,
  isTouchDevice,
  isPortrait,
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
        { y: 15, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.7,
          stagger: 0.08,
          ease: 'power3.out',
        },
      );
    }, el);
    return () => ctx.revert();
  }, []);

  const isMobilePortrait = isTouchDevice && isPortrait;

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 z-30 w-full h-full overflow-hidden pointer-events-none select-none bg-transparent"
    >
      {/* Subtle cinematic gradient overlay for text legibility over live 3D driving background */}
      <div className="absolute inset-0 bg-gradient-to-tr from-[#090C12]/80 via-[#090C12]/30 to-transparent pointer-events-none" />

      {/* Full-Screen Landscape Flex Container */}
      <div
        className="pointer-events-auto flex flex-col justify-between absolute inset-0 w-full h-full p-6 sm:p-10 lg:p-16"
        style={
          isMobilePortrait
            ? {
                paddingLeft: 'max(1.75rem, env(safe-area-inset-bottom))',
                paddingRight: 'max(2rem, env(safe-area-inset-top))',
                paddingTop: 'max(1.5rem, env(safe-area-inset-left))',
                paddingBottom: 'max(1.5rem, env(safe-area-inset-right))',
              }
            : {
                paddingLeft: 'max(1.5rem, env(safe-area-inset-left))',
                paddingRight: 'max(1.5rem, env(safe-area-inset-right))',
                paddingTop: 'max(1.5rem, env(safe-area-inset-top))',
                paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))',
              }
        }
      >
        {/* Top-Left: DrivingWorld Branding & Tagline */}
        <div className="menu-reveal flex flex-col items-start shrink-0">
          <div
            role="heading"
            aria-level={2}
            className="font-[family-name:var(--font-display)] text-4xl sm:text-6xl lg:text-7xl font-bold tracking-tight text-white leading-none drop-shadow-md"
          >
            DRIVINGWORLD
          </div>
          <p className="mt-2 text-xs sm:text-sm lg:text-base font-semibold tracking-[0.28em] text-amber-400/90 uppercase drop-shadow-sm">
            OPEN WORLD CAR SIMULATOR
          </p>
        </div>

        {/* Left-Middle: Settings & About Icon-Only Buttons (Border-free, slightly smaller) */}
        <div className="menu-reveal flex flex-col items-start gap-3 shrink-0 my-auto">
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Settings"
            title="Settings"
            className="w-12 h-12 sm:w-14 sm:h-14 flex items-center justify-center rounded-2xl bg-[#111622]/75 hover:bg-[#1a2234] border-0 text-slate-100 transition-all cursor-pointer shadow-md active:scale-95"
          >
            <Settings className="w-5 h-5 sm:w-6 sm:h-6 text-amber-400" />
          </button>

          <button
            type="button"
            onClick={onOpenAbout}
            aria-label="About"
            title="About"
            className="w-12 h-12 sm:w-14 sm:h-14 flex items-center justify-center rounded-2xl bg-[#111622]/75 hover:bg-[#1a2234] border-0 text-slate-100 transition-all cursor-pointer shadow-md active:scale-95"
          >
            <Info className="w-5 h-5 sm:w-6 sm:h-6 text-amber-400" />
          </button>
        </div>

        {/* Bottom-Right: START DRIVING Button */}
        <div className="menu-reveal self-end shrink-0">
          <button
            type="button"
            disabled={!physicsReady}
            onClick={onStartDriving}
            className="group min-h-[52px] sm:min-h-[62px] flex items-center justify-center gap-4 px-7 py-3.5 sm:py-4 rounded-2xl bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-[#090C12] font-semibold text-base sm:text-lg lg:text-xl tracking-wider transition-all cursor-pointer whitespace-nowrap active:scale-95 border-0"
          >
            <span>{physicsReady ? 'START DRIVING' : (loadingStage || 'INITIALIZING PHYSICS…')}</span>
            <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-current transition-transform group-hover:translate-x-1" />
          </button>
        </div>
      </div>
    </div>
  );
}
