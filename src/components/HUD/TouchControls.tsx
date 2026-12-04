'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Disc } from 'lucide-react';
import type { TouchControlAction } from '@/src/hooks/useControls';

interface TouchControlsProps {
  onTouchControlChange: (action: TouchControlAction, active: boolean) => void;
  disabled?: boolean;
  isReversing?: boolean;
}

interface TouchPadButtonProps {
  action: TouchControlAction;
  disabled?: boolean;
  onChange: (action: TouchControlAction, active: boolean) => void;
  ariaLabel: string;
  className: string;
  activeClassName: string;
  idleClassName: string;
  children: React.ReactNode;
}

function TouchPadButton({
  action,
  disabled = false,
  onChange,
  ariaLabel,
  className,
  activeClassName,
  idleClassName,
  children,
}: TouchPadButtonProps) {
  const activePointersRef = useRef<Set<number>>(new Set());
  const [pressed, setPressed] = useState(false);

  useEffect(() => {
    if (disabled && activePointersRef.current.size > 0) {
      activePointersRef.current.clear();
      onChange(action, false);
    }
  }, [disabled, action, onChange]);

  useEffect(() => {
    const pointers = activePointersRef.current;
    return () => {
      if (pointers.size > 0) {
        pointers.clear();
        onChange(action, false);
      }
    };
  }, [action, onChange]);

  const releasePointer = (pointerId: number) => {
    const pointers = activePointersRef.current;
    if (!pointers.has(pointerId)) return;
    pointers.delete(pointerId);
    if (pointers.size === 0) {
      setPressed(false);
      onChange(action, false);
    }
  };

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      aria-pressed={pressed && !disabled}
      disabled={disabled}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (disabled) return;
        e.preventDefault();
        e.stopPropagation();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if pointer capture is unsupported
        }
        const pointers = activePointersRef.current;
        const wasEmpty = pointers.size === 0;
        pointers.add(e.pointerId);
        if (wasEmpty) {
          setPressed(true);
          onChange(action, true);
        }
      }}
      onPointerUp={(e) => {
        e.preventDefault();
        releasePointer(e.pointerId);
      }}
      onPointerCancel={(e) => {
        releasePointer(e.pointerId);
      }}
      onLostPointerCapture={(e) => {
        releasePointer(e.pointerId);
      }}
      className={`pointer-events-auto touch-none select-none flex flex-col items-center justify-center backdrop-blur-md border transition-transform duration-75 shadow-[0_8px_28px_rgba(0,0,0,0.45)] ${className} ${
        pressed && !disabled ? `scale-95 ${activeClassName}` : idleClassName
      }`}
    >
      {children}
    </button>
  );
}

export default function TouchControls({
  onTouchControlChange,
  disabled = false,
  isReversing = false,
}: TouchControlsProps) {
  useEffect(() => {
    const handleClearAll = () => {
      onTouchControlChange('left', false);
      onTouchControlChange('right', false);
      onTouchControlChange('throttle', false);
      onTouchControlChange('brake', false);
      onTouchControlChange('handbrake', false);
    };

    window.addEventListener('blur', handleClearAll);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) handleClearAll();
    });

    return () => {
      window.removeEventListener('blur', handleClearAll);
    };
  }, [onTouchControlChange]);

  if (disabled) return null;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-25 flex items-end justify-between gap-4 touch-none select-none"
      style={{
        paddingLeft: 'max(0.875rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.875rem, env(safe-area-inset-right))',
        paddingBottom: 'max(0.875rem, env(safe-area-inset-bottom))',
      }}
    >
      {/* Left Thumb Zone: Steering Controls */}
      <div className="flex items-end gap-3 sm:gap-4">
        <TouchPadButton
          action="left"
          disabled={disabled}
          onChange={onTouchControlChange}
          ariaLabel="Steer Left"
          className="w-16 h-16 sm:w-[74px] sm:h-[74px] md:w-20 md:h-20 rounded-2xl"
          idleClassName="bg-slate-950/70 border-white/20 text-slate-100"
          activeClassName="bg-amber-500/30 border-amber-400 text-amber-200 shadow-[0_0_24px_rgba(245,158,11,0.35)]"
        >
          <ChevronLeft className="w-8 h-8 sm:w-9 sm:h-9 stroke-[2.4]" />
        </TouchPadButton>

        <TouchPadButton
          action="right"
          disabled={disabled}
          onChange={onTouchControlChange}
          ariaLabel="Steer Right"
          className="w-16 h-16 sm:w-[74px] sm:h-[74px] md:w-20 md:h-20 rounded-2xl"
          idleClassName="bg-slate-950/70 border-white/20 text-slate-100"
          activeClassName="bg-amber-500/30 border-amber-400 text-amber-200 shadow-[0_0_24px_rgba(245,158,11,0.35)]"
        >
          <ChevronRight className="w-8 h-8 sm:w-9 sm:h-9 stroke-[2.4]" />
        </TouchPadButton>
      </div>

      {/* Right Thumb Zone: Handbrake + Brake/Reverse + Accelerator */}
      <div className="flex items-end gap-2.5 sm:gap-3.5">
        <TouchPadButton
          action="handbrake"
          disabled={disabled}
          onChange={onTouchControlChange}
          ariaLabel="Handbrake"
          className="w-12 h-12 sm:w-14 sm:h-14 md:w-16 md:h-16 rounded-2xl gap-0.5"
          idleClassName="bg-slate-950/70 border-white/18 text-slate-300"
          activeClassName="bg-amber-500/30 border-amber-400 text-amber-200 shadow-[0_0_20px_rgba(245,158,11,0.35)]"
        >
          <Disc className="w-4 h-4 sm:w-5 sm:h-5" />
          <span className="text-[9px] sm:text-[10px] font-bold tracking-wider uppercase">HB</span>
        </TouchPadButton>

        <TouchPadButton
          action="brake"
          disabled={disabled}
          onChange={onTouchControlChange}
          ariaLabel="Brake or Reverse"
          className="w-16 h-16 sm:w-[74px] sm:h-[74px] md:w-20 md:h-20 rounded-2xl gap-0.5"
          idleClassName={
            isReversing
              ? 'bg-slate-950/75 border-sky-400/50 text-sky-300'
              : 'bg-slate-950/70 border-white/20 text-slate-100'
          }
          activeClassName={
            isReversing
              ? 'bg-sky-500/30 border-sky-400 text-sky-200 shadow-[0_0_24px_rgba(56,189,248,0.35)]'
              : 'bg-red-500/30 border-red-400 text-red-200 shadow-[0_0_24px_rgba(239,68,68,0.35)]'
          }
        >
          <ChevronDown className="w-6 h-6 sm:w-7 sm:h-7 stroke-[2.5]" />
          <span className="text-[9px] sm:text-[10px] font-bold tracking-widest uppercase">
            {isReversing ? 'REV' : 'BRAKE'}
          </span>
        </TouchPadButton>

        <TouchPadButton
          action="throttle"
          disabled={disabled}
          onChange={onTouchControlChange}
          ariaLabel="Accelerate"
          className="w-[72px] h-20 sm:w-20 sm:h-24 md:w-[88px] md:h-[104px] rounded-2xl gap-1"
          idleClassName="bg-slate-950/75 border-amber-400/35 text-amber-300"
          activeClassName="bg-amber-500/35 border-amber-400 text-white shadow-[0_0_28px_rgba(245,158,11,0.45)]"
        >
          <ChevronUp className="w-7 h-7 sm:w-8 sm:h-8 stroke-[2.6]" />
          <span className="text-[10px] sm:text-[11px] font-bold tracking-widest uppercase">
            GAS
          </span>
        </TouchPadButton>
      </div>
    </div>
  );
}
