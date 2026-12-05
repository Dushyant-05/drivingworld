'use client';

import { memo, useCallback, useEffect, useRef } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Disc } from 'lucide-react';
import type { TouchControlAction } from '@/src/hooks/useControls';
import type { TouchControlScale } from '@/src/types/game';

interface TouchControlsProps {
  onTouchControlChange: (action: TouchControlAction, active: boolean) => void;
  onTouchSteerChange: (steer: number | null) => void;
  disabled?: boolean;
  isReversing?: boolean;
  scale?: TouchControlScale;
  opacity?: number;
}

interface PedalPadProps {
  action: Exclude<TouchControlAction, 'left' | 'right'>;
  disabled?: boolean;
  onChange: (action: TouchControlAction, active: boolean) => void;
  registerReset: (fn: () => void) => () => void;
  ariaLabel: string;
  outerClassName: string;
  visualClassName: string;
  children: React.ReactNode;
}

const PedalPad = memo(function PedalPad({
  action,
  disabled = false,
  onChange,
  registerReset,
  ariaLabel,
  outerClassName,
  visualClassName,
  children,
}: PedalPadProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const visualRef = useRef<HTMLDivElement | null>(null);
  const activePointersRef = useRef<Set<number>>(new Set());
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  const setVisualPressed = useCallback((pressed: boolean) => {
    if (visualRef.current) {
      visualRef.current.dataset.pressed = pressed ? 'true' : 'false';
    }
  }, []);

  const resetPad = useCallback(() => {
    const pointers = activePointersRef.current;
    const hadPointers = pointers.size > 0;
    pointers.clear();
    setVisualPressed(false);
    if (hadPointers) {
      onChange(action, false);
    }
  }, [action, onChange, setVisualPressed]);

  useEffect(() => {
    return registerReset(resetPad);
  }, [registerReset, resetPad]);

  useEffect(() => {
    if (disabled) {
      resetPad();
    }
  }, [disabled, resetPad]);

  // Block native touch gestures/callout/zoom on iOS/Android & provide window-level pointer release safety
  useEffect(() => {
    const el = padRef.current;
    if (!el) return;

    const preventNativeTouch = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
    };

    const handleWindowRelease = (e: PointerEvent) => {
      const pointers = activePointersRef.current;
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      if (pointers.size === 0) {
        setVisualPressed(false);
        onChange(action, false);
      }
    };

    el.addEventListener('touchstart', preventNativeTouch, { passive: false });
    el.addEventListener('touchmove', preventNativeTouch, { passive: false });
    window.addEventListener('pointerup', handleWindowRelease);
    window.addEventListener('pointercancel', handleWindowRelease);

    return () => {
      el.removeEventListener('touchstart', preventNativeTouch);
      el.removeEventListener('touchmove', preventNativeTouch);
      window.removeEventListener('pointerup', handleWindowRelease);
      window.removeEventListener('pointercancel', handleWindowRelease);
      resetPad();
    };
  }, [action, onChange, resetPad, setVisualPressed]);

  const releasePointer = (pointerId: number, currentTarget: HTMLDivElement) => {
    const pointers = activePointersRef.current;
    if (!pointers.has(pointerId)) return;
    pointers.delete(pointerId);
    try {
      if (currentTarget.hasPointerCapture(pointerId)) {
        currentTarget.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore if pointer capture already released
    }
    if (pointers.size === 0) {
      setVisualPressed(false);
      onChange(action, false);
    }
  };

  return (
    <div
      ref={padRef}
      role="button"
      tabIndex={-1}
      aria-label={ariaLabel}
      aria-disabled={disabled}
      data-touch-control="true"
      draggable={false}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onDragStart={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (disabledRef.current) return;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Fallback window pointerup/pointercancel handles release if capture is unsupported
        }
        const pointers = activePointersRef.current;
        const wasEmpty = pointers.size === 0;
        pointers.add(e.pointerId);
        if (wasEmpty) {
          setVisualPressed(true);
          onChange(action, true);
        }
      }}
      onPointerUp={(e) => {
        e.preventDefault();
        e.stopPropagation();
        releasePointer(e.pointerId, e.currentTarget);
      }}
      onPointerCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        releasePointer(e.pointerId, e.currentTarget);
      }}
      onLostPointerCapture={(e) => {
        releasePointer(e.pointerId, e.currentTarget);
      }}
      style={{
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        touchAction: 'none',
      }}
      className={`relative pointer-events-auto touch-none select-none flex items-center justify-center p-1.5 -m-1.5 ${outerClassName}`}
    >
      <div
        ref={visualRef}
        data-pressed="false"
        className={`pointer-events-none w-full h-full flex flex-col items-center justify-center border transition-transform duration-75 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_10px_28px_rgba(0,0,0,0.48)] data-[pressed=true]:scale-[0.94] ${visualClassName}`}
      >
        {children}
      </div>
    </div>
  );
});

interface SteeringPadZoneProps {
  disabled?: boolean;
  scaleClass: string;
  onSteerChange: (steer: number | null) => void;
  registerReset: (fn: () => void) => () => void;
}

const SteeringPadZone = memo(function SteeringPadZone({
  disabled = false,
  scaleClass,
  onSteerChange,
  registerReset,
}: SteeringPadZoneProps) {
  const zoneRef = useRef<HTMLDivElement | null>(null);
  const leftPadRef = useRef<HTMLDivElement | null>(null);
  const rightPadRef = useRef<HTMLDivElement | null>(null);
  const activePointerRef = useRef<number | null>(null);
  const boundsRef = useRef<{ leftEdge: number; rightEdge: number }>({
    leftEdge: 0,
    rightEdge: 0,
  });
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  const applySteerVisual = useCallback((steer: number | null) => {
    if (leftPadRef.current) {
      leftPadRef.current.dataset.pressed = steer !== null && steer > 0.12 ? 'true' : 'false';
    }
    if (rightPadRef.current) {
      rightPadRef.current.dataset.pressed = steer !== null && steer < -0.12 ? 'true' : 'false';
    }
  }, []);

  const resetSteer = useCallback(() => {
    const hadPointer = activePointerRef.current !== null;
    activePointerRef.current = null;
    applySteerVisual(null);
    if (hadPointer) {
      onSteerChange(null);
    }
  }, [applySteerVisual, onSteerChange]);

  useEffect(() => {
    return registerReset(resetSteer);
  }, [registerReset, resetSteer]);

  useEffect(() => {
    if (disabled) {
      resetSteer();
    }
  }, [disabled, resetSteer]);

  useEffect(() => {
    const el = zoneRef.current;
    if (!el) return;

    const preventNativeTouch = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
    };

    const handleWindowRelease = (e: PointerEvent) => {
      if (activePointerRef.current !== e.pointerId) return;
      activePointerRef.current = null;
      applySteerVisual(null);
      onSteerChange(null);
    };

    el.addEventListener('touchstart', preventNativeTouch, { passive: false });
    el.addEventListener('touchmove', preventNativeTouch, { passive: false });
    window.addEventListener('pointerup', handleWindowRelease);
    window.addEventListener('pointercancel', handleWindowRelease);

    return () => {
      el.removeEventListener('touchstart', preventNativeTouch);
      el.removeEventListener('touchmove', preventNativeTouch);
      window.removeEventListener('pointerup', handleWindowRelease);
      window.removeEventListener('pointercancel', handleWindowRelease);
      resetSteer();
    };
  }, [applySteerVisual, onSteerChange, resetSteer]);

  const computeBounds = () => {
    const leftEl = leftPadRef.current;
    const rightEl = rightPadRef.current;
    if (!leftEl || !rightEl) return;
    const lRect = leftEl.getBoundingClientRect();
    const rRect = rightEl.getBoundingClientRect();
    boundsRef.current = {
      leftEdge: lRect.right,
      rightEdge: rRect.left,
    };
  };

  const evaluateSteerFromX = (clientX: number, isInitialTouch: boolean): number => {
    const { leftEdge, rightEdge } = boundsRef.current;
    if (isInitialTouch) {
      const midX = (leftEdge + rightEdge) * 0.5;
      return clientX <= midX ? 1 : -1;
    }
    if (clientX <= leftEdge) return 1;
    if (clientX >= rightEdge) return -1;
    const span = Math.max(1, rightEdge - leftEdge);
    const t = (clientX - leftEdge) / span;
    return 1 - 2 * t;
  };

  const releaseSteerPointer = (pointerId: number, target: HTMLDivElement) => {
    if (activePointerRef.current !== pointerId) return;
    activePointerRef.current = null;
    try {
      if (target.hasPointerCapture(pointerId)) {
        target.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore if pointer capture already released
    }
    applySteerVisual(null);
    onSteerChange(null);
  };

  return (
    <div
      ref={zoneRef}
      role="group"
      aria-label="Steering Controls"
      data-touch-control="true"
      draggable={false}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onDragStart={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (disabledRef.current) return;
        computeBounds();
        activePointerRef.current = e.pointerId;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Fallback window pointerup/pointercancel handles release if capture is unsupported
        }
        const steer = evaluateSteerFromX(e.clientX, true);
        applySteerVisual(steer);
        onSteerChange(steer);
      }}
      onPointerMove={(e) => {
        if (disabledRef.current || activePointerRef.current !== e.pointerId) return;
        e.preventDefault();
        const steer = evaluateSteerFromX(e.clientX, false);
        applySteerVisual(steer);
        onSteerChange(steer);
      }}
      onPointerUp={(e) => {
        e.preventDefault();
        e.stopPropagation();
        releaseSteerPointer(e.pointerId, e.currentTarget);
      }}
      onPointerCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        releaseSteerPointer(e.pointerId, e.currentTarget);
      }}
      onLostPointerCapture={(e) => {
        releaseSteerPointer(e.pointerId, e.currentTarget);
      }}
      style={{
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        touchAction: 'none',
      }}
      className={`pointer-events-auto touch-none select-none flex items-end gap-3.5 sm:gap-4 p-2 -m-2 origin-bottom-left transition-transform ${scaleClass}`}
    >
      <div
        ref={leftPadRef}
        role="button"
        aria-label="Steer Left"
        data-pressed="false"
        className="pointer-events-none w-[70px] h-[70px] sm:w-[78px] sm:h-[78px] md:w-[84px] md:h-[84px] rounded-2xl flex items-center justify-center border bg-slate-950/82 border-white/22 text-slate-100 transition-transform duration-75 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_10px_28px_rgba(0,0,0,0.48)] data-[pressed=true]:scale-[0.94] data-[pressed=true]:bg-amber-500/32 data-[pressed=true]:border-amber-400 data-[pressed=true]:text-amber-200 data-[pressed=true]:shadow-[0_0_24px_rgba(245,158,11,0.38)]"
      >
        <ChevronLeft className="w-8 h-8 sm:w-9 sm:h-9 stroke-[2.5]" />
      </div>

      <div
        ref={rightPadRef}
        role="button"
        aria-label="Steer Right"
        data-pressed="false"
        className="pointer-events-none w-[70px] h-[70px] sm:w-[78px] sm:h-[78px] md:w-[84px] md:h-[84px] rounded-2xl flex items-center justify-center border bg-slate-950/82 border-white/22 text-slate-100 transition-transform duration-75 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_10px_28px_rgba(0,0,0,0.48)] data-[pressed=true]:scale-[0.94] data-[pressed=true]:bg-amber-500/32 data-[pressed=true]:border-amber-400 data-[pressed=true]:text-amber-200 data-[pressed=true]:shadow-[0_0_24px_rgba(245,158,11,0.38)]"
      >
        <ChevronRight className="w-8 h-8 sm:w-9 sm:h-9 stroke-[2.5]" />
      </div>
    </div>
  );
});

const TouchControls = memo(function TouchControls({
  onTouchControlChange,
  onTouchSteerChange,
  disabled = false,
  isReversing = false,
  scale = 'standard',
  opacity = 1,
}: TouchControlsProps) {
  const resetListenersRef = useRef<Set<() => void>>(new Set());

  const registerReset = useCallback((fn: () => void) => {
    resetListenersRef.current.add(fn);
    return () => {
      resetListenersRef.current.delete(fn);
    };
  }, []);

  useEffect(() => {
    const clearAll = () => {
      resetListenersRef.current.forEach((fn) => fn());
      onTouchControlChange('left', false);
      onTouchControlChange('right', false);
      onTouchControlChange('throttle', false);
      onTouchControlChange('brake', false);
      onTouchControlChange('handbrake', false);
      onTouchSteerChange(null);
    };

    const handleVisibility = () => {
      if (document.hidden) clearAll();
    };

    window.addEventListener('blur', clearAll);
    window.addEventListener('orientationchange', clearAll);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('blur', clearAll);
      window.removeEventListener('orientationchange', clearAll);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [onTouchControlChange, onTouchSteerChange]);

  if (disabled) return null;

  const zoneScaleClass =
    scale === 'compact' ? 'scale-90' : scale === 'large' ? 'scale-110' : 'scale-100';

  return (
    <div
      data-touch-control="true"
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      style={{
        opacity,
        paddingLeft: 'max(1rem, env(safe-area-inset-left))',
        paddingRight: 'max(1rem, env(safe-area-inset-right))',
        paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        touchAction: 'none',
      }}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-25 flex items-end justify-between gap-4 touch-none select-none"
    >
      {/* Left Thumb Zone: Continuous Multi-Touch Steering Pad */}
      <SteeringPadZone
        disabled={disabled}
        scaleClass={zoneScaleClass}
        onSteerChange={onTouchSteerChange}
        registerReset={registerReset}
      />

      {/* Right Thumb Zone: Handbrake + Brake/Reverse + Accelerator */}
      <div
        className={`flex items-end gap-3 sm:gap-4 origin-bottom-right transition-transform ${zoneScaleClass}`}
      >
        <PedalPad
          action="handbrake"
          disabled={disabled}
          onChange={onTouchControlChange}
          registerReset={registerReset}
          ariaLabel="Handbrake"
          outerClassName="w-[66px] h-[66px] sm:w-[72px] sm:h-[72px] md:w-[76px] md:h-[76px]"
          visualClassName="rounded-2xl gap-0.5 bg-slate-950/82 border-white/20 text-slate-300 data-[pressed=true]:bg-amber-500/32 data-[pressed=true]:border-amber-400 data-[pressed=true]:text-amber-200 data-[pressed=true]:shadow-[0_0_20px_rgba(245,158,11,0.38)]"
        >
          <Disc className="w-4 h-4 sm:w-5 sm:h-5 pointer-events-none" />
          <span className="text-[9px] sm:text-[10px] font-bold tracking-wider uppercase pointer-events-none">
            HB
          </span>
        </PedalPad>

        <PedalPad
          action="brake"
          disabled={disabled}
          onChange={onTouchControlChange}
          registerReset={registerReset}
          ariaLabel="Brake or Reverse"
          outerClassName="w-[82px] h-[82px] sm:w-[90px] sm:h-[90px] md:w-[96px] md:h-[96px]"
          visualClassName={`rounded-2xl gap-0.5 ${
            isReversing
              ? 'bg-slate-950/84 border-sky-400/55 text-sky-300 data-[pressed=true]:bg-sky-500/32 data-[pressed=true]:border-sky-400 data-[pressed=true]:text-sky-100 data-[pressed=true]:shadow-[0_0_24px_rgba(56,189,248,0.4)]'
              : 'bg-slate-950/82 border-white/22 text-slate-100 data-[pressed=true]:bg-red-500/32 data-[pressed=true]:border-red-400 data-[pressed=true]:text-red-100 data-[pressed=true]:shadow-[0_0_24px_rgba(239,68,68,0.4)]'
          }`}
        >
          <ChevronDown className="w-6 h-6 sm:w-7 sm:h-7 stroke-[2.5] pointer-events-none" />
          <span className="text-[9px] sm:text-[10px] font-bold tracking-widest uppercase pointer-events-none">
            {isReversing ? 'REV' : 'BRAKE'}
          </span>
        </PedalPad>

        <PedalPad
          action="throttle"
          disabled={disabled}
          onChange={onTouchControlChange}
          registerReset={registerReset}
          ariaLabel="Accelerate"
          outerClassName="w-[88px] h-[98px] sm:w-[96px] sm:h-[112px] md:w-[104px] md:h-[120px]"
          visualClassName="rounded-2xl gap-1 bg-slate-950/84 border-amber-400/40 text-amber-300 data-[pressed=true]:bg-amber-500/38 data-[pressed=true]:border-amber-400 data-[pressed=true]:text-white data-[pressed=true]:shadow-[0_0_28px_rgba(245,158,11,0.48)]"
        >
          <ChevronUp className="w-7 h-7 sm:w-8 sm:h-8 stroke-[2.6] pointer-events-none" />
          <span className="text-[10px] sm:text-[11px] font-bold tracking-widest uppercase pointer-events-none">
            GAS
          </span>
        </PedalPad>
      </div>
    </div>
  );
});

export default TouchControls;
