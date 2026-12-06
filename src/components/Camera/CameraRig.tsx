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
const _driverPos = new THREE.Vector3();
const _driverLook = new THREE.Vector3();
const _chasePos = new THREE.Vector3();
const _chaseLook = new THREE.Vector3();
const _blendedPos = new THREE.Vector3();
const _blendedUp = new THREE.Vector3();
const _chaseQuat = new THREE.Quaternion();
const _driverQuat = new THREE.Quaternion();
const _blendedQuat = new THREE.Quaternion();
const _lookMat = new THREE.Matrix4();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _roadQueryScratch = createRoadQueryResult();

const EQ_SUSP_OFFSET = -0.135;
const MODE_TRANSITION_DURATION = 0.42;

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
  const modeBlendRef = useRef(cameraMode === 'driver' ? 1 : 0);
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

    // Snap cleanly on game mode switch or far teleport/reset; smoothly blend on chase <-> driver switch
    const distJump = _carPos.distanceTo(prevCarPosRef.current);
    const hardReset = prevGameModeRef.current !== gameMode || distJump > 12;
    if (hardReset) {
      _horizForward.set(_forward.x, 0, _forward.z).normalize();
      if (_horizForward.lengthSq() > 0.01) {
        smoothedDirRef.current.copy(_horizForward);
      }
      smoothedCamYRef.current = _carPos.y + 2.05;
      smoothedDriverQuatRef.current.copy(_carQuat);
      smoothedDriverHeaveRef.current = 0;
      smoothedDriverSwayRef.current = 0;
      smoothedDriverSurgeRef.current = 0;
      smoothedDriverSteerLookRef.current = 0;
      smoothedCamGRef.current = 0;
      smoothedTurnLeadRef.current = 0;
      smoothedImpactRef.current = 0;
      impactGuardTimerRef.current = 0;
      modeBlendRef.current = cameraMode === 'driver' ? 1 : 0;
      currentPosRef.current.set(
        _carPos.x - smoothedDirRef.current.x * 5.45,
        smoothedCamYRef.current,
        _carPos.z - smoothedDirRef.current.z * 5.45,
      );
      currentLookRef.current.set(
        _carPos.x + smoothedDirRef.current.x * 4.7,
        _carPos.y + 0.88,
        _carPos.z + smoothedDirRef.current.z * 4.7,
      );
      prevGameModeRef.current = gameMode;
      prevCameraModeRef.current = cameraMode;
    } else if (prevCameraModeRef.current !== cameraMode) {
      // Seed the target camera state before blending so perspective transition starts cleanly
      if (cameraMode === 'driver') {
        smoothedDriverQuatRef.current.copy(_carQuat);
      } else {
        _horizForward.set(_forward.x, 0, _forward.z);
        if (_horizForward.lengthSq() > 0.01) {
          smoothedDirRef.current.copy(_horizForward.normalize());
        }
        smoothedCamYRef.current = _carPos.y + 1.94;
        currentPosRef.current.set(
          _carPos.x - smoothedDirRef.current.x * 5.45,
          smoothedCamYRef.current,
          _carPos.z - smoothedDirRef.current.z * 5.45,
        );
        currentLookRef.current.set(
          _carPos.x + smoothedDirRef.current.x * 4.7,
          _carPos.y + 0.88,
          _carPos.z + smoothedDirRef.current.z * 4.7,
        );
      }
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

    // Smooth linear progress + cubic S-curve ease for chase <-> driver transitions
    const targetModeBlend = cameraMode === 'driver' ? 1 : 0;
    const blendStep = dt / MODE_TRANSITION_DURATION;
    if (modeBlendRef.current < targetModeBlend) {
      modeBlendRef.current = Math.min(1, modeBlendRef.current + blendStep);
    } else if (modeBlendRef.current > targetModeBlend) {
      modeBlendRef.current = Math.max(0, modeBlendRef.current - blendStep);
    }
    const rawBlend = modeBlendRef.current;
    const smoothBlend = rawBlend * rawBlend * (3 - 2 * rawBlend);
    const needsDriverPose = smoothBlend > 0.001;
    const needsChasePose = smoothBlend < 0.999;

    const speedRatio = THREE.MathUtils.clamp(tel.speedKmh / 145, 0, 1);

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
      targetImpact > smoothedImpactRef.current ? 22.0 : 8.5,
      dt,
    );
    impactShakePhaseRef.current += dt * 40;

    // 1. Compute First-Person RHD Driver-Eye Camera Pose when active or transitioning
    let driverTargetFov = 60.5;
    if (needsDriverPose) {
      // Smooth chassis rotation filter isolates horizon from high-frequency suspension chatter
      const rotAlpha = 1 - Math.exp(-15.5 * dt);
      smoothedDriverQuatRef.current.slerp(_carQuat, rotAlpha);

      _driverForward.set(0, 0, -1).applyQuaternion(smoothedDriverQuatRef.current).normalize();
      _driverRight.set(1, 0, 0).applyQuaternion(smoothedDriverQuatRef.current).normalize();
      _driverUp
        .set(0, 1, 0)
        .applyQuaternion(smoothedDriverQuatRef.current)
        .lerp(_worldUp, 0.22)
        .normalize();

      let avgSuspDelta = 0;
      for (let i = 0; i < 4; i++) {
        avgSuspDelta += tel.wheels[i].suspensionOffset - EQ_SUSP_OFFSET;
      }
      avgSuspDelta *= 0.25;

      const targetHeave = THREE.MathUtils.clamp(avgSuspDelta * 0.20, -0.020, 0.020);
      const targetSway = THREE.MathUtils.clamp(-tel.lateralG * 0.014, -0.018, 0.018);
      const targetSurge = THREE.MathUtils.clamp(tel.longitudinalG * 0.014, -0.018, 0.018);
      const targetSteerLook = tel.steering * (0.020 + speedRatio * 0.020);

      smoothedDriverHeaveRef.current = THREE.MathUtils.damp(
        smoothedDriverHeaveRef.current,
        targetHeave,
        9.5,
        dt,
      );
      smoothedDriverSwayRef.current = THREE.MathUtils.damp(
        smoothedDriverSwayRef.current,
        targetSway,
        7.2,
        dt,
      );
      smoothedDriverSurgeRef.current = THREE.MathUtils.damp(
        smoothedDriverSurgeRef.current,
        targetSurge,
        8.2,
        dt,
      );
      smoothedDriverSteerLookRef.current = THREE.MathUtils.damp(
        smoothedDriverSteerLookRef.current,
        targetSteerLook,
        6.2 * sensitivity,
        dt,
      );

      const shakeAmp = smoothedImpactRef.current * 0.011;
      const shakeX = Math.sin(impactShakePhaseRef.current) * shakeAmp;
      const shakeY = Math.cos(impactShakePhaseRef.current * 1.25) * shakeAmp * 0.7;

      // Exact RHD driver eye coordinates in Jeep frame: x=+0.35, y=1.21, z=+0.33 (clear of headrest, wheel & A-pillar)
      _driverPos
        .copy(_carPos)
        .addScaledVector(_right, 0.35 + smoothedDriverSwayRef.current + shakeX)
        .addScaledVector(_up, 1.21 + smoothedDriverHeaveRef.current + shakeY)
        .addScaledVector(_forward, -0.33 + smoothedDriverSurgeRef.current);

      _driverLook
        .copy(_driverPos)
        .addScaledVector(_driverForward, 22.0)
        .addScaledVector(_driverUp, -2.95)
        .addScaledVector(_driverRight, -smoothedDriverSteerLookRef.current * 16.0);

      driverTargetFov = 60.5 + speedRatio * 4.0 + tel.throttle * 0.7;
    }

    // 2. Compute Third-Person Chase Camera Pose when active or transitioning
    let chaseTargetFov = 52;
    if (needsChasePose) {
      _horizForward.set(_forward.x, 0, _forward.z);
      if (_horizForward.lengthSq() > 0.0001) {
        _horizForward.normalize();
      } else {
        _horizForward.set(0, 0, -1);
      }

      _velDir.set(tel.velocity[0], 0, tel.velocity[2]);
      const horizSpeed = _velDir.length();

      if (horizSpeed > 3.2 && !tel.isReversing) {
        _velDir.multiplyScalar(1 / horizSpeed);
        const forwardDot = _velDir.dot(_horizForward);
        if (forwardDot > 0.22) {
          _chaseDir.copy(_horizForward).lerp(_velDir, 0.40).normalize();
        } else {
          _chaseDir.copy(_horizForward);
        }
      } else {
        _chaseDir.copy(_horizForward);
      }

      const impactDampScale = impactGuardTimerRef.current > 0 ? 0.42 : 1.0;
      const dirLambda = (4.2 + speedRatio * 2.6) * sensitivity * impactDampScale;
      smoothedDirRef.current.x = THREE.MathUtils.damp(smoothedDirRef.current.x, _chaseDir.x, dirLambda, dt);
      smoothedDirRef.current.z = THREE.MathUtils.damp(smoothedDirRef.current.z, _chaseDir.z, dirLambda, dt);
      smoothedDirRef.current.y = 0;
      if (smoothedDirRef.current.lengthSq() > 0.0001) {
        smoothedDirRef.current.normalize();
      }

      smoothedCamGRef.current = THREE.MathUtils.damp(
        smoothedCamGRef.current,
        tel.longitudinalG,
        5.5,
        dt,
      );

      const targetTurnLead =
        tel.steering * (0.28 + speedRatio * 0.34) * (tel.isReversing ? -0.38 : 1.0);
      smoothedTurnLeadRef.current = THREE.MathUtils.damp(
        smoothedTurnLeadRef.current,
        targetTurnLead,
        4.4,
        dt,
      );

      const followDist =
        5.4 +
        speedRatio * 0.88 +
        THREE.MathUtils.clamp(smoothedCamGRef.current * 0.25, -0.20, 0.32);
      const slopeOffset = THREE.MathUtils.clamp(-_forward.y * 1.35, -0.52, 0.72);
      const brakeLift = THREE.MathUtils.clamp(-smoothedCamGRef.current * 0.075, -0.04, 0.11);
      const targetCamY = _carPos.y + 1.92 + speedRatio * 0.15 + slopeOffset + brakeLift;

      // Gentle vertical damping isolates camera horizon from small road bumps
      smoothedCamYRef.current = THREE.MathUtils.damp(
        smoothedCamYRef.current,
        targetCamY,
        4.3,
        dt,
      );

      const shakeAmp = smoothedImpactRef.current * 0.042;
      const shakeX = Math.sin(impactShakePhaseRef.current) * shakeAmp;
      const shakeY = Math.cos(impactShakePhaseRef.current * 1.3) * shakeAmp * 0.7;

      _desiredPos.set(
        _carPos.x - smoothedDirRef.current.x * followDist + _right.x * shakeX,
        smoothedCamYRef.current + shakeY,
        _carPos.z - smoothedDirRef.current.z * followDist + _right.z * shakeX,
      );

      const groundAtCam = Math.max(
        getTerrainHeight(_desiredPos.x, _desiredPos.z),
        roadSpline.queryXZInto(_desiredPos.x, _desiredPos.z, _roadQueryScratch).roadY,
      );
      if (_desiredPos.y < groundAtCam + 0.95) {
        _desiredPos.y = groundAtCam + 0.95;
        smoothedCamYRef.current = _desiredPos.y;
      }

      const posLambda = (12.0 + speedRatio * 4.5) * sensitivity;
      currentPosRef.current.x = THREE.MathUtils.damp(currentPosRef.current.x, _desiredPos.x, posLambda, dt);
      currentPosRef.current.y = THREE.MathUtils.damp(currentPosRef.current.y, _desiredPos.y, posLambda * 0.60, dt);
      currentPosRef.current.z = THREE.MathUtils.damp(currentPosRef.current.z, _desiredPos.z, posLambda, dt);

      _desiredLook.set(
        _carPos.x + smoothedDirRef.current.x * 4.7 - _right.x * smoothedTurnLeadRef.current,
        _carPos.y + 0.88 + shakeY * 0.35,
        _carPos.z + smoothedDirRef.current.z * 4.7 - _right.z * smoothedTurnLeadRef.current,
      );

      const lookLambda = (14.2 + speedRatio * 4.5) * sensitivity;
      currentLookRef.current.x = THREE.MathUtils.damp(currentLookRef.current.x, _desiredLook.x, lookLambda, dt);
      currentLookRef.current.y = THREE.MathUtils.damp(currentLookRef.current.y, _desiredLook.y, lookLambda * 0.52, dt);
      currentLookRef.current.z = THREE.MathUtils.damp(currentLookRef.current.z, _desiredLook.z, lookLambda, dt);

      _chasePos.copy(currentPosRef.current);
      _chaseLook.copy(currentLookRef.current);
      chaseTargetFov = 52 + speedRatio * 8 + tel.throttle * 1.1;
    }

    // 3. Apply Active Camera Pose or Smooth Chase <-> Driver Transition Blend
    if (smoothBlend >= 0.999) {
      perspCam.up.copy(_driverUp);
      perspCam.position.copy(_driverPos);
      perspCam.lookAt(_driverLook);
      currentFovRef.current = THREE.MathUtils.damp(currentFovRef.current, driverTargetFov, 6.0, dt);
    } else if (smoothBlend <= 0.001) {
      perspCam.up.copy(_worldUp);
      perspCam.position.copy(_chasePos);
      perspCam.lookAt(_chaseLook);
      currentFovRef.current = THREE.MathUtils.damp(currentFovRef.current, chaseTargetFov, 4.8, dt);
    } else {
      _lookMat.lookAt(_chasePos, _chaseLook, _worldUp);
      _chaseQuat.setFromRotationMatrix(_lookMat);

      _lookMat.lookAt(_driverPos, _driverLook, _driverUp);
      _driverQuat.setFromRotationMatrix(_lookMat);

      _blendedPos.lerpVectors(_chasePos, _driverPos, smoothBlend);
      _blendedQuat.slerpQuaternions(_chaseQuat, _driverQuat, smoothBlend);
      _blendedUp.copy(_worldUp).lerp(_driverUp, smoothBlend).normalize();

      perspCam.up.copy(_blendedUp);
      perspCam.position.copy(_blendedPos);
      perspCam.quaternion.copy(_blendedQuat);
      currentFovRef.current = THREE.MathUtils.lerp(chaseTargetFov, driverTargetFov, smoothBlend);
    }

    if (Math.abs(perspCam.fov - currentFovRef.current) > 0.04) {
      perspCam.fov = currentFovRef.current;
      perspCam.updateProjectionMatrix();
    }

    prevCarPosRef.current.copy(_carPos);
  }, 0);

  return null;
}
