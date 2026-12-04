import { useCallback, useEffect, useRef } from 'react';
import type { ControlInputs } from '@/src/types/game';

export type TouchControlAction = 'left' | 'right' | 'throttle' | 'brake' | 'handbrake';

interface UseControlsOptions {
  enabled: boolean;
  onToggleCamera: () => void;
  onResetVehicle: () => void;
  onToggleMenu: () => void;
  onToggleHud: () => void;
}

export function useControls({
  enabled,
  onToggleCamera,
  onResetVehicle,
  onToggleMenu,
  onToggleHud,
}: UseControlsOptions) {
  const keysRef = useRef<Set<string>>(new Set());
  const touchStateRef = useRef<Record<TouchControlAction, boolean>>({
    left: false,
    right: false,
    throttle: false,
    brake: false,
    handbrake: false,
  });
  const callbacksRef = useRef({
    onToggleCamera,
    onResetVehicle,
    onToggleMenu,
    onToggleHud,
  });

  useEffect(() => {
    callbacksRef.current = {
      onToggleCamera,
      onResetVehicle,
      onToggleMenu,
      onToggleHud,
    };
  }, [onToggleCamera, onResetVehicle, onToggleMenu, onToggleHud]);

  const clearTouchControls = useCallback(() => {
    const t = touchStateRef.current;
    t.left = false;
    t.right = false;
    t.throttle = false;
    t.brake = false;
    t.handbrake = false;
  }, []);

  const setTouchControl = useCallback(
    (action: TouchControlAction, active: boolean) => {
      touchStateRef.current[action] = enabled ? active : false;
    },
    [enabled],
  );

  useEffect(() => {
    const keys = keysRef.current;

    if (!enabled) {
      keys.clear();
      clearTouchControls();
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      const code = e.code;

      if (code === 'Escape') {
        keys.clear();
        clearTouchControls();
        if (!e.repeat) {
          callbacksRef.current.onToggleMenu();
        }
        return;
      }

      if (!enabled) return;

      if (
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space'
      ) {
        e.preventDefault();
      }

      if (!e.repeat) {
        if (code === 'KeyC') callbacksRef.current.onToggleCamera();
        if (code === 'KeyR') callbacksRef.current.onResetVehicle();
        if (code === 'KeyH') callbacksRef.current.onToggleHud();
      }

      keys.add(code);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
    };

    const clearAllInputs = () => {
      keys.clear();
      clearTouchControls();
    };

    const handleVisibility = () => {
      if (document.hidden) clearAllInputs();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', clearAllInputs);
    window.addEventListener('contextmenu', clearAllInputs);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', clearAllInputs);
      window.removeEventListener('contextmenu', clearAllInputs);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [enabled, clearTouchControls]);

  const getControlInputs = useCallback((): ControlInputs => {
    if (!enabled) {
      return {
        throttle: 0,
        brake: 0,
        steer: 0,
        handbrake: false,
        resetPressed: false,
      };
    }

    const keys = keysRef.current;
    const touch = touchStateRef.current;
    const up = keys.has('KeyW') || keys.has('ArrowUp') || touch.throttle;
    const down = keys.has('KeyS') || keys.has('ArrowDown') || touch.brake;
    const left = keys.has('KeyA') || keys.has('ArrowLeft') || touch.left;
    const right = keys.has('KeyD') || keys.has('ArrowRight') || touch.right;
    const space = keys.has('Space') || touch.handbrake;

    // Prevent conflicting longitudinal inputs: brake takes priority over throttle if both held
    const throttle = up && !down ? 1 : 0;
    const brake = down ? 1 : 0;
    // Left (+1) and Right (-1) cancel cleanly to 0 if both held simultaneously
    const steer = (left ? 1 : 0) - (right ? 1 : 0);

    return {
      throttle,
      brake,
      steer,
      handbrake: space,
      resetPressed: keys.has('KeyR'),
    };
  }, [enabled]);

  return { getControlInputs, setTouchControl, clearTouchControls };
}
