import { useCallback, useEffect, useRef } from 'react';
import type { ControlInputs } from '@/src/types/game';

export type TouchControlAction = 'left' | 'right' | 'throttle' | 'brake' | 'handbrake';

interface TouchInputState {
  left: boolean;
  right: boolean;
  steerAnalog: number | null;
  throttle: boolean;
  brake: boolean;
  handbrake: boolean;
}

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
  const enabledRef = useRef(enabled);
  const keysRef = useRef<Set<string>>(new Set());
  const touchStateRef = useRef<TouchInputState>({
    left: false,
    right: false,
    steerAnalog: null,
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
    t.steerAnalog = null;
    t.throttle = false;
    t.brake = false;
    t.handbrake = false;
  }, []);

  useEffect(() => {
    enabledRef.current = enabled;
    if (!enabled) {
      keysRef.current.clear();
      clearTouchControls();
    }
  }, [enabled, clearTouchControls]);

  const setTouchControl = useCallback((action: TouchControlAction, active: boolean) => {
    touchStateRef.current[action] = enabledRef.current ? active : false;
  }, []);

  const setTouchSteer = useCallback((steerValue: number | null) => {
    if (!enabledRef.current || steerValue === null) {
      touchStateRef.current.steerAnalog = null;
      return;
    }
    touchStateRef.current.steerAnalog = Math.max(-1, Math.min(1, steerValue));
  }, []);

  useEffect(() => {
    const keys = keysRef.current;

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

      if (!enabledRef.current) return;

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

    const handleContextMenu = (e: MouseEvent) => {
      if (enabledRef.current) {
        e.preventDefault();
        return;
      }
      clearAllInputs();
    };

    const handleVisibility = () => {
      if (document.hidden) clearAllInputs();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', clearAllInputs);
    window.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('orientationchange', clearAllInputs);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', clearAllInputs);
      window.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('orientationchange', clearAllInputs);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [clearTouchControls]);

  const getControlInputs = useCallback((): ControlInputs => {
    if (!enabledRef.current) {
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
    const keyLeft = keys.has('KeyA') || keys.has('ArrowLeft');
    const keyRight = keys.has('KeyD') || keys.has('ArrowRight');
    const space = keys.has('Space') || touch.handbrake;

    // Prevent conflicting longitudinal inputs: brake takes priority over throttle if both held
    const throttle = up && !down ? 1 : 0;
    const brake = down ? 1 : 0;

    // Combine keyboard steering and continuous/binary touch steering smoothly
    const keySteer = (keyLeft ? 1 : 0) - (keyRight ? 1 : 0);
    const touchSteer =
      touch.steerAnalog !== null
        ? touch.steerAnalog
        : (touch.left ? 1 : 0) - (touch.right ? 1 : 0);
    const steer = Math.max(-1, Math.min(1, keySteer !== 0 ? keySteer : touchSteer));

    return {
      throttle,
      brake,
      steer,
      handbrake: space,
      resetPressed: keys.has('KeyR'),
    };
  }, []);

  return { getControlInputs, setTouchControl, setTouchSteer, clearTouchControls };
}
