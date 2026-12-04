import { useCallback, useEffect, useRef } from 'react';
import type { ControlInputs } from '@/src/types/game';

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

  useEffect(() => {
    const keys = keysRef.current;

    if (!enabled) {
      keys.clear();
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      const code = e.code;

      if (code === 'Escape') {
        keys.clear();
        callbacksRef.current.onToggleMenu();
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

    const clearKeys = () => {
      keys.clear();
    };

    const handleVisibility = () => {
      if (document.hidden) keys.clear();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', clearKeys);
    window.addEventListener('contextmenu', clearKeys);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', clearKeys);
      window.removeEventListener('contextmenu', clearKeys);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [enabled]);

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
    const up = keys.has('KeyW') || keys.has('ArrowUp');
    const down = keys.has('KeyS') || keys.has('ArrowDown');
    const left = keys.has('KeyA') || keys.has('ArrowLeft');
    const right = keys.has('KeyD') || keys.has('ArrowRight');
    const space = keys.has('Space');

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

  return { getControlInputs };
}
