'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Eye, EyeOff, MapPin, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { roadSpline } from '@/src/world/roadSpline';
import type { TouchControlAction } from '@/src/hooks/useControls';
import type { CameraMode, SpeedUnit, TouchControlScale, VehicleTelemetry } from '@/src/types/game';
import TouchControls from './TouchControls';

interface DrivingHUDProps {
  telemetry: VehicleTelemetry;
  liveTelemetryRef: React.MutableRefObject<VehicleTelemetry | null>;
  cameraMode: CameraMode;
  speedUnit: SpeedUnit;
  hudHidden: boolean;
  isTouchDevice: boolean;
  touchControlScale?: TouchControlScale;
  touchControlOpacity?: number;
  controlsDisabled?: boolean;
  onTouchControlChange: (action: TouchControlAction, active: boolean) => void;
  onTouchSteerChange: (steer: number | null) => void;
  onToggleCamera: () => void;
  onResetVehicle: () => void;
  onOpenMenu: () => void;
  onToggleHud: () => void;
}

const MINIMAP_SIZE = 132;
const MINIMAP_SCALE = 0.092;

const MINIMAP_OFFSCREEN_SCALE = 0.25;
const MINIMAP_WORLD_MIN_X = -1300;
const MINIMAP_WORLD_MIN_Z = -1750;
const MINIMAP_WORLD_SIZE = 3200;

function MinimapCanvas({
  liveTelemetryRef,
  regionName,
  compact = false,
}: {
  liveTelemetryRef: React.MutableRefObject<VehicleTelemetry | null>;
  regionName: string;
  compact?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const regionLabelRef = useRef<HTMLSpanElement | null>(null);
  const mapData = useMemo(() => roadSpline.getMapData(), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = MINIMAP_SIZE * dpr;
    canvas.height = MINIMAP_SIZE * dpr;

    // Pre-render static river & road network once onto an offscreen canvas
    const offscreen = document.createElement('canvas');
    const offPx = Math.ceil(MINIMAP_WORLD_SIZE * MINIMAP_OFFSCREEN_SCALE);
    offscreen.width = offPx;
    offscreen.height = offPx;
    const offCtx = offscreen.getContext('2d');
    if (offCtx) {
      const toOffX = (wx: number) => (wx - MINIMAP_WORLD_MIN_X) * MINIMAP_OFFSCREEN_SCALE;
      const toOffY = (wz: number) => (wz - MINIMAP_WORLD_MIN_Z) * MINIMAP_OFFSCREEN_SCALE;

      if (mapData.riverPoints.length > 1) {
        offCtx.save();
        offCtx.lineCap = 'round';
        offCtx.lineJoin = 'round';
        offCtx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
        offCtx.lineWidth = Math.max(4, 32 * MINIMAP_OFFSCREEN_SCALE);
        offCtx.beginPath();
        for (let i = 0; i < mapData.riverPoints.length; i++) {
          const rp = mapData.riverPoints[i];
          const cx = toOffX(rp.x);
          const cy = toOffY(rp.z);
          if (i === 0) offCtx.moveTo(cx, cy);
          else offCtx.lineTo(cx, cy);
        }
        offCtx.stroke();
        offCtx.restore();
      }

      offCtx.save();
      offCtx.lineCap = 'round';
      offCtx.lineJoin = 'round';
      const scaleRatio = MINIMAP_OFFSCREEN_SCALE / MINIMAP_SCALE;
      for (let r = 0; r < mapData.roads.length; r++) {
        const road = mapData.roads[r];
        if (road.points.length < 2) continue;
        const isMain = road.id === 'main';
        offCtx.strokeStyle = isMain ? 'rgba(255, 255, 255, 0.72)' : 'rgba(255, 255, 255, 0.38)';
        offCtx.lineWidth = (isMain ? 2.8 : 1.7) * scaleRatio;

        offCtx.beginPath();
        for (let i = 0; i < road.points.length; i++) {
          const [rx, rz] = road.points[i];
          const cx = toOffX(rx);
          const cy = toOffY(rz);
          if (i === 0) offCtx.moveTo(cx, cy);
          else offCtx.lineTo(cx, cy);
        }
        if (road.closed) offCtx.closePath();
        offCtx.stroke();
      }
      offCtx.restore();
    }

    let rafId = 0;
    let lastDraw = 0;
    const blitScale = MINIMAP_SCALE / MINIMAP_OFFSCREEN_SCALE;
    const offOriginX = MINIMAP_WORLD_MIN_X * MINIMAP_OFFSCREEN_SCALE;
    const offOriginY = MINIMAP_WORLD_MIN_Z * MINIMAP_OFFSCREEN_SCALE;

    const draw = (now: number) => {
      rafId = window.requestAnimationFrame(draw);
      if (now - lastDraw < 36) return;
      lastDraw = now;

      const tel = liveTelemetryRef.current;
      const px = tel?.position[0] ?? 0;
      const pz = tel?.position[2] ?? 0;
      const qx = tel?.quaternion[0] ?? 0;
      const qy = tel?.quaternion[1] ?? 0;
      const qz = tel?.quaternion[2] ?? 0;
      const qw = tel?.quaternion[3] ?? 1;

      if (tel?.regionName && regionLabelRef.current && regionLabelRef.current.textContent !== tel.regionName) {
        regionLabelRef.current.textContent = tel.regionName;
      }

      const fx = -2 * (qx * qz + qw * qy);
      const fz = 2 * (qx * qx + qy * qy) - 1;
      const heading = Math.atan2(fx, -fz);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, MINIMAP_SIZE, MINIMAP_SIZE);

      const half = MINIMAP_SIZE * 0.5;

      ctx.fillStyle = 'rgba(10, 14, 22, 0.85)';
      ctx.fillRect(0, 0, MINIMAP_SIZE, MINIMAP_SIZE);

      if (offCtx) {
        ctx.save();
        ctx.translate(half - px * MINIMAP_SCALE, half - pz * MINIMAP_SCALE);
        ctx.scale(blitScale, blitScale);
        ctx.drawImage(offscreen, offOriginX, offOriginY);
        ctx.restore();
      }

      ctx.save();
      ctx.translate(half, half);
      ctx.rotate(heading);

      ctx.fillStyle = 'rgba(251, 191, 36, 0.32)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-8, -18);
      ctx.lineTo(8, -18);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(4.5, 4.5);
      ctx.lineTo(0, 2);
      ctx.lineTo(-4.5, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [liveTelemetryRef, mapData]);

  return (
    <div
      className={`${
        compact ? 'w-[90px] sm:w-[108px] md:w-[126px]' : 'w-[140px]'
      } rounded-2xl bg-slate-950/90 border border-white/[0.16] p-1 shadow-[0_8px_32px_rgba(0,0,0,0.4)] overflow-hidden`}
    >
      <div className="relative rounded-xl overflow-hidden border border-white/10">
        <canvas
          ref={canvasRef}
          className="block w-full aspect-square"
        />
      </div>
      <div
        className={`flex items-center justify-center gap-1 px-1 py-0.5 sm:py-1 font-medium tracking-wide text-slate-200 truncate ${
          compact ? 'text-[8.5px] sm:text-[9.5px]' : 'text-[9.5px]'
        }`}
      >
        <MapPin className="w-2.5 h-2.5 text-amber-400 shrink-0" />
        <span ref={regionLabelRef} className="truncate">{regionName}</span>
      </div>
    </div>
  );
}

function InstrumentPod({
  liveTelemetryRef,
  speedUnit,
  compact = false,
}: {
  liveTelemetryRef: React.MutableRefObject<VehicleTelemetry | null>;
  speedUnit: SpeedUnit;
  compact?: boolean;
}) {
  const speedValRef = useRef<HTMLSpanElement | null>(null);
  const gearModeRef = useRef<HTMLSpanElement | null>(null);
  const gearSubRef = useRef<HTMLSpanElement | null>(null);
  const rpmBarRef = useRef<HTMLDivElement | null>(null);
  const rpmTextRef = useRef<HTMLSpanElement | null>(null);
  const hbBadgeRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    let rafId = 0;
    let lastSpeed = -1;
    let lastGearMode = '';
    let lastGearSub = '';
    let lastRpm = -1;
    let lastHb = false;
    let lastRpmTier = '';

    const update = () => {
      rafId = window.requestAnimationFrame(update);
      const tel = liveTelemetryRef.current;
      if (!tel) return;

      // 1. Precise Speedometer Numerical Display
      const speedVal = speedUnit === 'kmh' ? tel.speedKmh : tel.speedMph;
      if (speedVal !== lastSpeed && speedValRef.current) {
        speedValRef.current.textContent = String(speedVal);
        lastSpeed = speedVal;
      }

      // 2. Transmission Gear Mode
      if (tel.gearMode !== lastGearMode && gearModeRef.current) {
        gearModeRef.current.textContent = tel.gearMode;
        if (tel.gearMode === 'R') {
          gearModeRef.current.className = `font-[family-name:var(--font-display)] ${
            compact ? 'text-xl sm:text-2xl md:text-3xl' : 'text-3xl'
          } font-bold leading-none tabular-nums drop-shadow-sm text-sky-400`;
        } else if (tel.gearMode === 'P' || tel.gearMode === 'N') {
          gearModeRef.current.className = `font-[family-name:var(--font-display)] ${
            compact ? 'text-xl sm:text-2xl md:text-3xl' : 'text-3xl'
          } font-bold leading-none tabular-nums drop-shadow-sm text-slate-100`;
        } else {
          gearModeRef.current.className = `font-[family-name:var(--font-display)] ${
            compact ? 'text-xl sm:text-2xl md:text-3xl' : 'text-3xl'
          } font-bold leading-none tabular-nums drop-shadow-sm text-amber-400`;
        }
        lastGearMode = tel.gearMode;
      }

      // 3. Gear Sub-Number (1, 2, 3...)
      const gearSub = tel.gearMode === 'D' && tel.gear > 0 ? String(tel.gear) : '';
      if (gearSub !== lastGearSub && gearSubRef.current) {
        gearSubRef.current.textContent = gearSub;
        lastGearSub = gearSub;
      }

      // 4. Smooth RPM Progress Bar & Color Tier
      const rpmRatio = Math.max(0, Math.min(1, tel.rpm / (tel.maxRpm || 5200)));
      if (rpmBarRef.current) {
        rpmBarRef.current.style.width = `${(rpmRatio * 100).toFixed(1)}%`;
        const tier = rpmRatio > 0.85 ? 'red' : rpmRatio > 0.7 ? 'amber' : 'white';
        if (tier !== lastRpmTier) {
          if (tier === 'red') {
            rpmBarRef.current.className =
              'h-full rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)]';
          } else if (tier === 'amber') {
            rpmBarRef.current.className =
              'h-full rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.6)]';
          } else {
            rpmBarRef.current.className = 'h-full rounded-full bg-white';
          }
          lastRpmTier = tier;
        }
      }

      // 5. Numerical RPM Text
      if (Math.abs(tel.rpm - lastRpm) >= 4 && rpmTextRef.current) {
        rpmTextRef.current.textContent = compact ? String(tel.rpm) : `${tel.rpm} RPM`;
        lastRpm = tel.rpm;
      }

      // 6. Handbrake Badge
      if (tel.handbrake !== lastHb && hbBadgeRef.current) {
        hbBadgeRef.current.style.display = tel.handbrake ? 'inline' : 'none';
        lastHb = tel.handbrake;
      }
    };

    rafId = window.requestAnimationFrame(update);
    return () => window.cancelAnimationFrame(rafId);
  }, [liveTelemetryRef, speedUnit, compact]);

  if (compact) {
    return (
      <div className="pointer-events-auto flex items-center gap-2.5 sm:gap-3.5 px-3 py-1.5 sm:px-4 sm:py-2 rounded-2xl bg-slate-950/90 border border-white/20 shadow-[0_8px_32px_rgba(0,0,0,0.45)] shrink-0">
        <div className="flex items-baseline gap-1">
          <span
            ref={speedValRef}
            className="font-[family-name:var(--font-display)] text-2xl sm:text-4xl md:text-5xl font-bold leading-none tracking-tight text-white tabular-nums drop-shadow-md"
          >
            0
          </span>
          <span className="text-[9px] sm:text-[10px] font-bold tracking-widest text-amber-300/90">
            {speedUnit === 'kmh' ? 'KM/H' : 'MPH'}
          </span>
        </div>

        <div className="w-px h-6 sm:h-7 bg-white/20" />

        <div className="flex flex-col items-center justify-center min-w-[22px] sm:min-w-[28px]">
          <span
            ref={gearModeRef}
            className="font-[family-name:var(--font-display)] text-xl sm:text-2xl md:text-3xl font-bold leading-none tabular-nums drop-shadow-sm text-slate-100"
          >
            P
          </span>
          <span
            ref={gearSubRef}
            className="text-[9px] sm:text-[10px] font-bold text-slate-200 tabular-nums -mt-0.5"
          />
        </div>

        <div className="w-px h-6 sm:h-7 bg-white/20" />

        <div className="w-16 sm:w-22 md:w-24 flex flex-col justify-center gap-1">
          <div className="w-full h-1.5 sm:h-2 rounded-full bg-white/12 overflow-hidden shadow-inner">
            <div
              ref={rpmBarRef}
              className="h-full rounded-full bg-white"
              style={{ width: '15%' }}
            />
          </div>
          <div className="flex items-center justify-between text-[8.5px] sm:text-[9.5px] font-mono text-slate-300 font-semibold tracking-wide uppercase tabular-nums">
            <span ref={rpmTextRef}>800</span>
            <span
              ref={hbBadgeRef}
              className="text-amber-400 font-bold"
              style={{ display: 'none' }}
            >
              HB
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-auto flex items-center gap-4 px-5 py-3 rounded-2xl bg-slate-950/90 border border-white/20 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
      {/* Speed & Unit */}
      <div className="flex items-baseline gap-1.5">
        <span
          ref={speedValRef}
          className="font-[family-name:var(--font-display)] text-5xl sm:text-6xl font-bold leading-none tracking-tight text-white tabular-nums drop-shadow-md"
        >
          0
        </span>
        <span className="text-[11px] font-bold tracking-widest text-amber-300/90">
          {speedUnit === 'kmh' ? 'KM/H' : 'MPH'}
        </span>
      </div>

      <div className="w-px h-8 bg-white/20" />

      {/* Gear Indicator */}
      <div className="flex flex-col items-center justify-center min-w-[32px]">
        <span
          ref={gearModeRef}
          className="font-[family-name:var(--font-display)] text-3xl font-bold leading-none tabular-nums drop-shadow-sm text-slate-100"
        >
          P
        </span>
        <span
          ref={gearSubRef}
          className="text-[11px] font-bold text-slate-200 tabular-nums -mt-0.5"
        />
      </div>

      <div className="w-px h-8 bg-white/20" />

      {/* Sharp RPM Indicator */}
      <div className="w-24 sm:w-28 flex flex-col justify-center gap-1.5">
        <div className="w-full h-2 rounded-full bg-white/12 overflow-hidden shadow-inner">
          <div
            ref={rpmBarRef}
            className="h-full rounded-full bg-white"
            style={{ width: '15%' }}
          />
        </div>
        <div className="flex items-center justify-between text-[10px] font-mono text-slate-300 font-semibold tracking-wide uppercase tabular-nums">
          <span ref={rpmTextRef}>800 RPM</span>
          <span
            ref={hbBadgeRef}
            className="text-amber-400 font-bold"
            style={{ display: 'none' }}
          >
            HB
          </span>
        </div>
      </div>
    </div>
  );
}

export default function DrivingHUD({
  telemetry,
  liveTelemetryRef,
  cameraMode,
  speedUnit,
  hudHidden,
  isTouchDevice,
  touchControlScale = 'standard',
  touchControlOpacity = 1,
  controlsDisabled = false,
  onTouchControlChange,
  onTouchSteerChange,
  onToggleCamera,
  onResetVehicle,
  onOpenMenu,
  onToggleHud,
}: DrivingHUDProps) {
  const [isReversing, setIsReversing] = useState(telemetry.isReversing);

  useEffect(() => {
    let rafId = 0;
    let prevRev = telemetry.isReversing;
    const checkRev = () => {
      rafId = window.requestAnimationFrame(checkRev);
      const tel = liveTelemetryRef.current;
      if (tel && tel.isReversing !== prevRev) {
        prevRev = tel.isReversing;
        setIsReversing(prevRev);
      }
    };
    rafId = window.requestAnimationFrame(checkRev);
    return () => window.cancelAnimationFrame(rafId);
  }, [liveTelemetryRef, telemetry.isReversing]);

  if (hudHidden) {
    return (
      <>
        <div
          className="pointer-events-none fixed inset-0 z-20 p-3 sm:p-5 flex items-start justify-end"
          style={{
            paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
            paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
          }}
        >
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleHud();
            }}
            className="pointer-events-auto flex items-center justify-center w-10 h-10 rounded-full bg-slate-950/90 border border-white/20 text-slate-100 hover:bg-slate-900 transition-all cursor-pointer shadow-xl"
            title="Show HUD (H)"
            aria-label="Show HUD"
          >
            <Eye className="w-4 h-4 text-amber-400" />
          </button>
        </div>

        {isTouchDevice && (
          <TouchControls
            onTouchControlChange={onTouchControlChange}
            onTouchSteerChange={onTouchSteerChange}
            disabled={controlsDisabled}
            isReversing={isReversing}
            scale={touchControlScale}
            opacity={touchControlOpacity}
          />
        )}
      </>
    );
  }

  const actionButtonClass = isTouchDevice
    ? 'touch-manipulation select-none flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-slate-950/90 border border-white/18 text-slate-100 active:scale-95 transition-all cursor-pointer shadow-xl'
    : 'flex items-center justify-center w-10 h-10 rounded-full bg-slate-950/90 border border-white/18 text-slate-100 hover:bg-slate-900 hover:border-white/30 transition-all cursor-pointer shadow-xl';

  const actionButtons = (
    <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.currentTarget.blur();
          onToggleCamera();
        }}
        className={actionButtonClass}
        title="Switch Camera (C)"
        aria-label={`Switch Camera (Current: ${cameraMode === 'chase' ? 'Third Person' : 'Driver Perspective'})`}
      >
        <Camera className="w-4 h-4 text-amber-400" />
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.currentTarget.blur();
          onResetVehicle();
        }}
        className={actionButtonClass}
        title="Reset to Road (R)"
        aria-label="Reset Vehicle"
      >
        <RotateCcw className="w-4 h-4 text-slate-200" />
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.currentTarget.blur();
          onToggleHud();
        }}
        className={actionButtonClass}
        title="Hide HUD (H)"
        aria-label="Hide HUD"
      >
        <EyeOff className="w-4 h-4 text-slate-200" />
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.currentTarget.blur();
          onOpenMenu();
        }}
        className={actionButtonClass}
        title="Settings Menu"
        aria-label="Settings Menu"
      >
        <SlidersHorizontal className="w-4 h-4 text-amber-400" />
      </button>
    </div>
  );

  // Touch / Mobile & Tablet Layout: Minimap top-left, Speedometer top-center, Actions top-right,
  // leaving bottom-left and bottom-right completely clear for ergonomic thumb steering & pedals.
  if (isTouchDevice) {
    return (
      <>
        <div
          className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-2 select-none"
          style={{
            paddingTop: 'max(0.625rem, env(safe-area-inset-top))',
            paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
            paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
          }}
        >
          {/* Top-Left: Compact Minimap */}
          <div className="shrink-0">
            <MinimapCanvas
              liveTelemetryRef={liveTelemetryRef}
              regionName={telemetry.regionName}
              compact
            />
          </div>

          {/* Top-Center: Compact High-Contrast Speedometer Pod */}
          <InstrumentPod
            liveTelemetryRef={liveTelemetryRef}
            speedUnit={speedUnit}
            compact
          />

          {/* Top-Right: Compact Action Buttons */}
          {actionButtons}
        </div>

        <TouchControls
          onTouchControlChange={onTouchControlChange}
          onTouchSteerChange={onTouchSteerChange}
          disabled={controlsDisabled}
          isReversing={isReversing}
          scale={touchControlScale}
          opacity={touchControlOpacity}
        />
      </>
    );
  }

  // Desktop Layout (Preserved 100%)
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 select-none">
      {/* Top Row: Empty left corner + Icon-only top-right Liquid Glass controls */}
      <div className="flex items-center justify-between gap-4">
        <div />
        {actionButtons}
      </div>

      {/* Bottom Row: Minimap (Left) + High-Contrast Liquid Glass Speedometer (Right) */}
      <div className="flex items-end justify-between gap-4">
        <div>
          <MinimapCanvas
            liveTelemetryRef={liveTelemetryRef}
            regionName={telemetry.regionName}
          />
        </div>

        {/* High-Contrast Instrument Pod */}
        <InstrumentPod
          liveTelemetryRef={liveTelemetryRef}
          speedUnit={speedUnit}
        />
      </div>
    </div>
  );
}
