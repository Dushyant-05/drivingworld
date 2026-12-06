'use client';

import { useEffect, useState } from 'react';

export interface DeviceEnvironment {
  isTouchDevice: boolean;
  isPortrait: boolean;
}

function detectTouchCapable(): boolean {
  if (typeof window === 'undefined') return false;
  const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
  const anyCoarseOnly =
    window.matchMedia('(any-pointer: coarse)').matches &&
    !window.matchMedia('(pointer: fine)').matches;
  const touchPoints =
    ('ontouchstart' in window || navigator.maxTouchPoints > 0) &&
    window.innerWidth <= 1280 &&
    !window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  return coarsePointer || anyCoarseOnly || touchPoints;
}

function detectPortrait(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerHeight > window.innerWidth;
}

export function useDeviceEnvironment(): DeviceEnvironment {
  const [env, setEnv] = useState<DeviceEnvironment>({
    isTouchDevice: false,
    isPortrait: false,
  });

  useEffect(() => {
    let touchDetectedByPointer = false;

    const sync = () => {
      const nextTouch = touchDetectedByPointer || detectTouchCapable();
      const nextPortrait = detectPortrait();
      setEnv((prev) =>
        prev.isTouchDevice === nextTouch && prev.isPortrait === nextPortrait
          ? prev
          : { isTouchDevice: nextTouch, isPortrait: nextPortrait },
      );
    };

    const rafId = window.requestAnimationFrame(sync);

    const handlePointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch' && !touchDetectedByPointer) {
        touchDetectedByPointer = true;
        sync();
      }
    };

    let delayTimer = 0;

    const handleDelayedSync = () => {
      sync();
      window.clearTimeout(delayTimer);
      delayTimer = window.setTimeout(sync, 100);
    };

    const pointerMedia = window.matchMedia('(pointer: coarse)');
    const orientMedia = window.matchMedia('(orientation: portrait)');

    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', handleDelayedSync);
    document.addEventListener('fullscreenchange', handleDelayedSync);
    document.addEventListener('webkitfullscreenchange', handleDelayedSync);
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    pointerMedia.addEventListener?.('change', sync);
    orientMedia.addEventListener?.('change', handleDelayedSync);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(delayTimer);
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', handleDelayedSync);
      document.removeEventListener('fullscreenchange', handleDelayedSync);
      document.removeEventListener('webkitfullscreenchange', handleDelayedSync);
      window.removeEventListener('pointerdown', handlePointerDown);
      pointerMedia.removeEventListener?.('change', sync);
      orientMedia.removeEventListener?.('change', handleDelayedSync);
    };
  }, []);

  return env;
}
