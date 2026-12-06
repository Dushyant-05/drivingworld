'use client';

import { useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { getTerrainHeight } from '@/src/world/terrainMath';
import { createRoadQueryResult, roadSpline } from '@/src/world/roadSpline';
import type { CameraMode, GameMode, VehicleTelemetry } from '@/src/types/game';

interface CameraRigProps {
  telemetryRef: React.MutableRefObject<VehicleTelemetry | null>;
  gameMode: GameMode;
  cameraMode: CameraMode;
  sensitivity: number;
}

// Reusable scratch math objects (zero GC in render loop)
const _carPos = new THREE.Vector3();
const _carQuat = new THREE.Quaternion();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _desiredPos = new THREE.Vector3();
const _desiredLook = new THREE.Vector3();
const _horizForward = new THREE.Vector3();
const _velDir = new THREE.Vector3();
const _chaseDir = new THREE.Vector3();
const _driverForward = new THREE.Vector3();
const _driverRight = new THREE.Vector3();
const _driverUp = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _roadQueryScratch = createRoadQueryResult();

const EQ_SUSP_OFFSET = -0.135;

export default function CameraRig({
  telemetryRef,
  gameMode,
  cameraMode,
  sensitivity,
}: CameraRigProps) {
  const initializedRef = useRef(false);
  const prevCarPosRef = useRef(new THREE.Vector3(2.6, 12.6, 0));
  const menuAngleRef = useRef(0.65);
  const currentPosRef = useRef(new THREE.Vector3(6, 15, 7));
  const currentLookRef = useRef(new THREE.Vector3(0, 12.6, 0));
  const smoothedDirRef = useRef(new THREE.Vector3(0, 0, -1));
  const smoothedCamYRef = useRef(14.6);
  const smoothedDriverQuatRef = useRef(new THREE.Quaternion());
  const smoothedDriverHeaveRef = useRef(0);
  const smoothedDriverSwayRef = useRef(0);
  const smoothedDriverSurgeRef = useRef(0);
  const smoothedDriverSteerLookRef = useRef(0);
  const smoothedCamGRef = useRef(0);
  const smoothedTurnLeadRef = useRef(0);
  const smoothedImpactRef = useRef(0);
  const impactShakePhaseRef = useRef(0);
  const impactGuardTimerRef = useRef(0);
  const currentFovRef = useRef(50);
  const prevCameraModeRef = useRef<CameraMode>(cameraMode);
  const prevGameModeRef = useRef<GameMode>(gameMode);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    if (dt <= 0) return;

    const tel = telemetryRef.current;
    if (!tel) return;

    _carPos.set(tel.position[0], tel.position[1], tel.position[2]);
    _carQuat.set(
      tel.quaternion[0],
      tel.quaternion[1],
      tel.quaternion[2],
      tel.quaternion[3],
    );

    // Car local frame (-Z forward, +X right, +Y up)
    _forward.set(0, 0, -1).applyQuaternion(_carQuat).normalize();
    _right.set(1, 0, 0).applyQuaternion(_carQuat).normalize();
    _up.set(0, 1, 0).applyQuaternion(_carQuat).normalize();

    const perspCam = state.camera as THREE.PerspectiveCamera;

    // Reset smooth chase/driver heading cleanly when switching modes or resetting far away
    const distJump = _carPos.distanceTo(prevCarPosRef.current);
    if (
      prevGameModeRef.current !== gameMode ||
      prevCameraModeRef.current !== cameraMode ||
      distJump > 12
    ) {
      _horizForward.set(_forward.x, 0, _forward.z).normalize();
      if (_horizForward.lengthSq() > 0.01) {
        smoothedDirRef.current.copy(_horizForward);
      }
      smoothedCamYRef.current = _carPos.y + 2.15;
      smoothedDriverQuatRef.current.copy(_carQuat);
      smoothedDriverHeaveRef.current = 0;
      smoothedDriverSwayRef.current = 0;
      smoothedDriverSurgeRef.current = 0;
      smoothedDriverSteerLookRef.current = 0;
      smoothedCamGRef.current = 0;
      smoothedTurnLeadRef.current = 0;
      smoothedImpactRef.current = 0;
      impactGuardTimerRef.current = 0;
      prevGameModeRef.current = gameMode;
      prevCameraModeRef.current = cameraMode;
    }

    if (gameMode === 'menu') {
      menuAngleRef.current += dt * 0.14;
      const orbitDist = 6.2;
      const a = menuAngleRef.current;

      _desiredPos.set(
        _carPos.x + Math.sin(a) * orbitDist,
        _carPos.y + 1.45 + Math.sin(a * 0.6) * 0.25,
        _carPos.z + Math.cos(a) * orbitDist,
      );

      _desiredLook
        .copy(_carPos)
        .addScaledVector(_right, -0.75)
        .addScaledVector(_up, 0.55);

      const terrainFloor = Math.max(
        getTerrainHeight(_desiredPos.x, _desiredPos.z),
        roadSpline.queryXZInto(_desiredPos.x, _desiredPos.z, _roadQueryScratch).roadY,
      );
      _desiredPos.y = Math.max(_desiredPos.y, terrainFloor + 0.9);

      if (!initializedRef.current) {
        currentPosRef.current.copy(_desiredPos);
        currentLookRef.current.copy(_desiredLook);
        initializedRef.current = true;
      } else {
        currentPosRef.current.x = THREE.MathUtils.damp(currentPosRef.current.x, _desiredPos.x, 3.2, dt);
        currentPosRef.current.y = THREE.MathUtils.damp(currentPosRef.current.y, _desiredPos.y, 3.2, dt);
        currentPosRef.current.z = THREE.MathUtils.damp(currentPosRef.current.z, _desiredPos.z, 3.2, dt);

        currentLookRef.current.x = THREE.MathUtils.damp(currentLookRef.current.x, _desiredLook.x, 4.0, dt);
        currentLookRef.current.y = THREE.MathUtils.damp(currentLookRef.current.y, _desiredLook.y, 4.0, dt);
        currentLookRef.current.z = THREE.MathUtils.damp(currentLookRef.current.z, _desiredLook.z, 4.0, dt);
      }

      perspCam.up.copy(_worldUp);
      perspCam.position.copy(currentPosRef.current);
      perspCam.lookAt(currentLookRef.current);

      currentFovRef.current = THREE.MathUtils.damp(currentFovRef.current, 46, 4.0, dt);
      if (Math.abs(perspCam.fov - currentFovRef.current) > 0.05) {
        perspCam.fov = currentFovRef.current;
        perspCam.updateProjectionMatrix();
      }
      prevCarPosRef.current.copy(_carPos);
      return;
    }

    const speedRatio = THREE.MathUtils.clamp(tel.speedKmh / 140, 0, 1);

    // Restrained damped-sinusoid impact response + collision composure guard
    if (tel.impactIntensity > 0.16) {
      impactGuardTimerRef.current = Math.max(impactGuardTimerRef.current, 0.26);
    } else {
      impactGuardTimerRef.current = Math.max(0, impactGuardTimerRef.current - dt);
    }
    const targetImpact = THREE.MathUtils.clamp(tel.impactIntensity, 0, 1);
    smoothedImpactRef.current = THREE.MathUtils.damp(
      smoothedImpactRef.current,
      targetImpact,
      targetImpact > smoothedImpactRef.current ? 24.0 : 8.5,
      dt,
    );
    impactShakePhaseRef.current += dt * 42;

    if (cameraMode === 'driver') {
      // First-Person RHD Driver-Eye Camera (frames steering wheel, gauges, bonnet edge & road ahead)
      // Smoothly follow chassis orientation so high-frequency suspension chatter never vibrates the horizon
      const rotAlpha = 1 - Math.exp(-16.0 * dt);
      smoothedDriverQuatRef.current.slerp(_carQuat, rotAlpha);

      _driverForward.set(0, 0, -1).applyQuaternion(smoothedDriverQuatRef.current).normalize();
      _driverRight.set(1, 0, 0).applyQuaternion(smoothedDriverQuatRef.current).normalize();
      _driverUp
        .set(0, 1, 0)
        .applyQuaternion(smoothedDriverQuatRef.current)
        .lerp(_worldUp, 0.16)
        .normalize();

      // Subtle damped vertical suspension compliance + gentle G-force head lean
      let avgSuspDelta = 0;
      for (let i = 0; i < 4; i++) {
        avgSuspDelta += tel.wheels[i].suspensionOffset - EQ_SUSP_OFFSET;
      }
      avgSuspDelta *= 0.25;

      const targetHeave = THREE.MathUtils.clamp(avgSuspDelta * 0.24, -0.024, 0.024);
      const targetSway = THREE.MathUtils.clamp(-tel.lateralG * 0.016, -0.022, 0.022);
      const targetSurge = THREE.MathUtils.clamp(tel.longitudinalG * 0.016, -0.02, 0.02);
      const targetSteerLook = tel.steering * (0.024 + speedRatio * 0.022);

      smoothedDriverHeaveRef.current = THREE.MathUtils.damp(
        smoothedDriverHeaveRef.current,
        targetHeave,
        10.0,
        dt,
      );
      smoothedDriverSwayRef.current = THREE.MathUtils.damp(
        smoothedDriverSwayRef.current,
        targetSway,
        7.5,
        dt,
      );
      smoothedDriverSurgeRef.current = THREE.MathUtils.damp(
        smoothedDriverSurgeRef.current,
        targetSurge,
        8.5,
        dt,
      );
      smoothedDriverSteerLookRef.current = THREE.MathUtils.damp(
        smoothedDriverSteerLookRef.current,
        targetSteerLook,
        6.5 * sensitivity,
        dt,
      );

      const shakeAmp = smoothedImpactRef.current * 0.014;
      const shakeX = Math.sin(impactShakePhaseRef.current) * shakeAmp;
      const shakeY = Math.cos(impactShakePhaseRef.current * 1.25) * shakeAmp * 0.7;

      // Exact RHD driver eye coordinates in Jeep frame: x=+0.35, y=1.20, z=+0.35 (-0.35 * forward)
      _desiredPos
        .copy(_carPos)
        .addScaledVector(_right, 0.35 + smoothedDriverSwayRef.current + shakeX)
        .addScaledVector(_up, 1.20 + smoothedDriverHeaveRef.current + shakeY)
        .addScaledVector(_forward, -0.35 + smoothedDriverSurgeRef.current);

      // Look forward with -8.0 deg downward pitch so road horizon, bonnet crest, gauges & wheel align naturally
      _desiredLook
        .copy(_desiredPos)
        .addScaledVector(_driverForward, 22.0)
        .addScaledVector(_driverUp, -3.10)
        .addScaledVector(_driverRight, -smoothedDriverSteerLookRef.current * 18.0);

      perspCam.up.copy(_driverUp);
      perspCam.position.copy(_desiredPos);
      perspCam.lookAt(_desiredLook);

      // Natural ~62 deg automotive FOV without wide-angle edge distortion
      const targetFov = 61.5 + speedRatio * 4.5 + tel.throttle * 0.8;
      currentFovRef.current = THREE.MathUtils.damp(currentFovRef.current, targetFov, 5.5, dt);
      if (Math.abs(perspCam.fov - currentFovRef.current) > 0.04) {
        perspCam.fov = currentFovRef.current;
        perspCam.updateProjectionMatrix();
      }
      prevCarPosRef.current.copy(_carPos);
      return;
    }

    // Third-person Chase Camera:
    // Blend car heading with actual physics velocity vector during drifts for zero-jitter tracking
    _horizForward.set(_forward.x, 0, _forward.z);
    if (_horizForward.lengthSq() > 0.0001) {
      _horizForward.normalize();
    } else {
      _horizForward.set(0, 0, -1);
    }

    _velDir.set(tel.velocity[0], 0, tel.velocity[2]);
    const horizSpeed = _velDir.length();

    if (horizSpeed > 3.5 && !tel.isReversing) {
      _velDir.multiplyScalar(1 / horizSpeed);
      const forwardDot = _velDir.dot(_horizForward);
      if (forwardDot > 0.25) {
        _chaseDir.copy(_horizForward).lerp(_velDir, 0.38).normalize();
      } else {
        _chaseDir.copy(_horizForward);
      }
    } else {
      _chaseDir.copy(_horizForward);
    }

    // Soften camera rotation during collision recovery so sudden knocks never whip the view
    const impactDampScale = impactGuardTimerRef.current > 0 ? 0.42 : 1.0;
    const dirLambda = (4.0 + speedRatio * 2.5) * sensitivity * impactDampScale;
    smoothedDirRef.current.x = THREE.MathUtils.damp(smoothedDirRef.current.x, _chaseDir.x, dirLambda, dt);
    smoothedDirRef.current.z = THREE.MathUtils.damp(smoothedDirRef.current.z, _chaseDir.z, dirLambda, dt);
    smoothedDirRef.current.y = 0;
    if (smoothedDirRef.current.lengthSq() > 0.0001) {
      smoothedDirRef.current.normalize();
    }

    smoothedCamGRef.current = THREE.MathUtils.damp(
      smoothedCamGRef.current,
      tel.longitudinalG,
      5.8,
      dt,
    );

    const targetTurnLead =
      tel.steering * (0.28 + speedRatio * 0.32) * (tel.isReversing ? -0.4 : 1.0);
    smoothedTurnLeadRef.current = THREE.MathUtils.damp(
      smoothedTurnLeadRef.current,
      targetTurnLead,
      4.2,
      dt,
    );

    const followDist =
      5.45 +
      speedRatio * 0.85 +
      THREE.MathUtils.clamp(smoothedCamGRef.current * 0.28, -0.22, 0.34);
    const slopeOffset = THREE.MathUtils.clamp(-_forward.y * 1.35, -0.52, 0.72);
    const brakeLift = THREE.MathUtils.clamp(-smoothedCamGRef.current * 0.085, -0.05, 0.12);
    const targetCamY = _carPos.y + 1.94 + speedRatio * 0.16 + slopeOffset + brakeLift;

    // Gentle vertical damping isolates camera horizon from small road bumps
    smoothedCamYRef.current = THREE.MathUtils.damp(
      smoothedCamYRef.current,
      targetCamY,
      4.6,
      dt,
    );

    const shakeAmp = smoothedImpactRef.current * 0.048;
    const shakeX = Math.sin(impactShakePhaseRef.current) * shakeAmp;
    const shakeY = Math.cos(impactShakePhaseRef.current * 1.3) * shakeAmp * 0.7;

    _desiredPos.set(
      _carPos.x - smoothedDirRef.current.x * followDist + _right.x * shakeX,
      smoothedCamYRef.current + shakeY,
      _carPos.z - smoothedDirRef.current.z * followDist + _right.z * shakeX,
    );

    // Anti-clipping terrain clamp
    const groundAtCam = Math.max(
      getTerrainHeight(_desiredPos.x, _desiredPos.z),
      roadSpline.queryXZInto(_desiredPos.x, _desiredPos.z, _roadQueryScratch).roadY,
    );
    if (_desiredPos.y < groundAtCam + 0.95) {
      _desiredPos.y = groundAtCam + 0.95;
      smoothedCamYRef.current = _desiredPos.y;
    }

    // Smooth camera position follow (eliminates rigid shake while keeping car framed)
    const posLambda = (11.2 + speedRatio * 4.2) * sensitivity;
    currentPosRef.current.x = THREE.MathUtils.damp(currentPosRef.current.x, _desiredPos.x, posLambda, dt);
    currentPosRef.current.y = THREE.MathUtils.damp(currentPosRef.current.y, _desiredPos.y, posLambda * 0.62, dt);
    currentPosRef.current.z = THREE.MathUtils.damp(currentPosRef.current.z, _desiredPos.z, posLambda, dt);

    // Subtle corner apex lead into turns (+steering = left = -_right)
    _desiredLook.set(
      _carPos.x + smoothedDirRef.current.x * 4.7 - _right.x * smoothedTurnLeadRef.current,
      _carPos.y + 0.88 + shakeY * 0.35,
      _carPos.z + smoothedDirRef.current.z * 4.7 - _right.z * smoothedTurnLeadRef.current,
    );

    const lookLambda = (13.5 + speedRatio * 4.2) * sensitivity;
    currentLookRef.current.x = THREE.MathUtils.damp(currentLookRef.current.x, _desiredLook.x, lookLambda, dt);
    currentLookRef.current.y = THREE.MathUtils.damp(currentLookRef.current.y, _desiredLook.y, lookLambda * 0.52, dt);
    currentLookRef.current.z = THREE.MathUtils.damp(currentLookRef.current.z, _desiredLook.z, lookLambda, dt);

    perspCam.up.copy(_worldUp);
    perspCam.position.copy(currentPosRef.current);
    perspCam.lookAt(currentLookRef.current);

    // Speed-dependent FOV expansion
    const targetFov = 52 + speedRatio * 8 + tel.throttle * 1.2;
    currentFovRef.current = THREE.MathUtils.damp(currentFovRef.current, targetFov, 4.5, dt);
    if (Math.abs(perspCam.fov - currentFovRef.current) > 0.04) {
      perspCam.fov = currentFovRef.current;
      perspCam.updateProjectionMatrix();
    }

    prevCarPosRef.current.copy(_carPos);
  }, 0);

  return null;
}
