'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import {
  acquireContactShadowTexture,
  createBannerTexture,
} from '@/src/systems/proceduralTextures';
import {
  JEEP_EQ_SUSP_OFFSET,
  JEEP_TIRE_RADIUS,
  JEEP_TIRE_WIDTH,
  JEEP_WHEEL_MOUNTS,
  createAllTerrainTireTextures,
  createBrakeRotorTexture,
  createCabinTrimTextures,
  createChassisAndMechanicalsGeometry,
  createCompoundBonnetGeometry,
  createCowlPanelGeometry,
  createDashboardClusterTexture,
  createDeepDishRimGeometry,
  createDoorPanelGeometry,
  createFrontFenderFlareGeometry,
  createFrontWingDeckGeometry,
  createGearPatternTexture,
  createHeadlampLensBump,
  createHeadrestGeometry,
  createJeepPaintTextures,
  createLatheTireGeometry,
  createRearBenchGeometry,
  createRearFenderFlareGeometry,
  createSculptedDashboardGeometries,
  createSeatProfileGeometry,
  createSevenSlotGrilleGeometry,
  createShiftBootGeometry,
  createSideTubGeometry,
  createSteeringWheelGeometries,
  createSteeringWheelLeatherTexture,
  createStitchedLeatherTextures,
  createTailgateGeometry,
  createWindshieldFrameGeometry,
} from './jeepAssets';
import type { CameraMode, GraphicsQuality, VehicleTelemetry } from '@/src/types/game';

interface MahindraJeepProps {
  telemetryRef: React.MutableRefObject<VehicleTelemetry | null>;
  paintColor?: string;
  isMobile?: boolean;
  cameraMode?: CameraMode;
  graphicsQuality?: GraphicsQuality;
}

const _shadowInvQuat = new THREE.Quaternion();
const _shadowLocalUp = new THREE.Vector3();
const _planeNormalZ = new THREE.Vector3(0, 0, 1);
const _shadowRotQuat = new THREE.Quaternion();
const _shadowSteerQuat = new THREE.Quaternion();
const _targetPos = new THREE.Vector3();
const _targetQuat = new THREE.Quaternion();

function drawGearLcd(
  ctx: CanvasRenderingContext2D,
  label: string,
  accentColor: string,
) {
  ctx.fillStyle = '#070a0f';
  ctx.fillRect(0, 0, 128, 64);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, 124, 60);
  ctx.fillStyle = accentColor;
  ctx.font = 'bold 38px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 64, 33);
}

export default function MahindraJeep({
  telemetryRef,
  paintColor = '#efe8d8',
  isMobile = false,
  cameraMode = 'chase',
  graphicsQuality = 'high',
}: MahindraJeepProps) {
  const gl = useThree((s) => s.gl);
  const maxAnisotropy = Math.min(isMobile ? 4 : 8, gl.capabilities.getMaxAnisotropy());

  const rootRef = useRef<THREE.Group>(null);
  const engineVibrRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Mesh>(null);
  const shadowMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const wheelShadowRefs = useRef<(THREE.Mesh | null)[]>([null, null, null, null]);
  const wheelShadowMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([null, null, null, null]);
  const wheelMountRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const wheelSteerRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const wheelSpinRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const frontAxleRef = useRef<THREE.Group>(null);
  const rearAxleRef = useRef<THREE.Group>(null);
  const steeringWheelRef = useRef<THREE.Group>(null);
  const speedNeedleRef = useRef<THREE.Group>(null);
  const rpmNeedleRef = useRef<THREE.Group>(null);
  const headlightSpotRef = useRef<THREE.SpotLight>(null);
  const headlightTargetRef = useRef<THREE.Object3D>(null);
  const visualPosRef = useRef(new THREE.Vector3());
  const visualQuatRef = useRef(new THREE.Quaternion());
  const visualWheelOffsetsRef = useRef<[number, number, number, number]>([
    JEEP_EQ_SUSP_OFFSET,
    JEEP_EQ_SUSP_OFFSET,
    JEEP_EQ_SUSP_OFFSET,
    JEEP_EQ_SUSP_OFFSET,
  ]);
  const visualInitializedRef = useRef(false);
  const lastGearLabelRef = useRef<string>('');
  const liveTargetsRef = useRef<{
    brakeLampMat: THREE.MeshStandardMaterial;
    reverseLampMat: THREE.MeshStandardMaterial;
    leftIndicatorMat: THREE.MeshStandardMaterial;
    rightIndicatorMat: THREE.MeshStandardMaterial;
    clusterParkMat: THREE.MeshBasicMaterial;
    clusterRevMat: THREE.MeshBasicMaterial;
    clusterLeftTurnMat: THREE.MeshBasicMaterial;
    clusterRightTurnMat: THREE.MeshBasicMaterial;
    gearLcdTex: THREE.CanvasTexture;
    gearCtx: CanvasRenderingContext2D;
  } | null>(null);

  const showCockpitMicroDetails = cameraMode === 'driver' || !isMobile;

  const assets = useMemo(() => {
    const paintTex = createJeepPaintTextures(maxAnisotropy);
    const tireTex = createAllTerrainTireTextures(maxAnisotropy);
    const rotorTex = createBrakeRotorTexture(maxAnisotropy);
    const leatherTex = createStitchedLeatherTextures(maxAnisotropy);
    const wheelLeatherTex = createSteeringWheelLeatherTexture(maxAnisotropy);
    const cabinTex = createCabinTrimTextures(maxAnisotropy);
    const dashTex = createDashboardClusterTexture(maxAnisotropy);
    const lensBump = createHeadlampLensBump(maxAnisotropy);
    const gearTex = createGearPatternTexture(maxAnisotropy);
    const shadowHandle = acquireContactShadowTexture();
    const shadowTex = shadowHandle.texture;
    const plateTex = createBannerTexture(
      'AS 01 · MM 540',
      'CLASSIC 4X4',
      '#f8fafc',
      '#0f172a',
      '#1e293b',
    );

    const gearCanvas = document.createElement('canvas');
    gearCanvas.width = 128;
    gearCanvas.height = 64;
    const gearCtx = gearCanvas.getContext('2d')!;
    drawGearLcd(gearCtx, 'P', '#f87171');
    const gearLcdTex = new THREE.CanvasTexture(gearCanvas);
    gearLcdTex.colorSpace = THREE.SRGBColorSpace;
    gearLcdTex.anisotropy = maxAnisotropy;

    const { dishGeo, chromeTrimGeo, brakeDiscGeo, caliperGeo } = createDeepDishRimGeometry();
    const { frameGeo: windshieldFrameGeo, gasketGeo: windshieldGasketGeo } =
      createWindshieldFrameGeometry();
    const { dashSteelGeo, dashPadVinylGeo, cabinFloorAndTunnelGeo } =
      createSculptedDashboardGeometries();
    const { powderSteelGeo, shockBodyGeo, chromeHardwareGeo } =
      createChassisAndMechanicalsGeometry();
    const { rimLeatherGeo, hornPadVinylGeo, spokesBrushedGeo } =
      createSteeringWheelGeometries();

    const geos = {
      sideTubGeo: createSideTubGeometry(),
      doorPanelGeo: createDoorPanelGeometry(),
      bonnetGeo: createCompoundBonnetGeometry(),
      frontWingDeckGeo: createFrontWingDeckGeometry(),
      cowlPanelGeo: createCowlPanelGeometry(),
      tailgateGeo: createTailgateGeometry(),
      grilleGeo: createSevenSlotGrilleGeometry(),
      windshieldFrameGeo,
      windshieldGasketGeo,
      frontFenderGeo: createFrontFenderFlareGeometry(),
      rearFenderGeo: createRearFenderFlareGeometry(),
      seatGeo: createSeatProfileGeometry(),
      headrestGeo: createHeadrestGeometry(),
      rearBenchGeo: createRearBenchGeometry(),
      shiftBootMainGeo: createShiftBootGeometry(0.11, 0.048),
      shiftBootAuxGeo: createShiftBootGeometry(0.085, 0.038),
      dashSteelGeo,
      dashPadVinylGeo,
      cabinFloorAndTunnelGeo,
      powderSteelGeo,
      shockBodyGeo,
      chromeHardwareGeo,
      steeringRimGeo: rimLeatherGeo,
      steeringHornPadGeo: hornPadVinylGeo,
      steeringSpokesGeo: spokesBrushedGeo,
      tireCarcassGeo: createLatheTireGeometry(
        JEEP_TIRE_RADIUS,
        JEEP_TIRE_WIDTH,
        isMobile ? 28 : 36,
      ),
      spareTireGeo: createLatheTireGeometry(0.365, 0.225, 28),
      rimDishGeo: dishGeo,
      rimChromeGeo: chromeTrimGeo,
      brakeDiscGeo,
      caliperGeo,
    };

    const mats = {
      chromeMat: new THREE.MeshStandardMaterial({
        color: '#eef2f8',
        metalness: 0.94,
        roughness: 0.14,
        envMapIntensity: 1.45,
      }),
      brushedMetalMat: new THREE.MeshStandardMaterial({
        color: '#9aa3b0',
        metalness: 0.84,
        roughness: 0.32,
        envMapIntensity: 1.15,
      }),
      powderSteelMat: new THREE.MeshStandardMaterial({
        color: '#181b21',
        metalness: 0.56,
        roughness: 0.48,
        envMapIntensity: 1.0,
      }),
      shockYellowMat: new THREE.MeshStandardMaterial({
        color: '#ca8a04',
        metalness: 0.35,
        roughness: 0.38,
      }),
      vinylTrimMat: new THREE.MeshStandardMaterial({
        color: '#171a20',
        metalness: 0.04,
        roughness: 0.86,
        roughnessMap: cabinTex.vinylRoughness,
        bumpMap: cabinTex.vinylBump,
        bumpScale: 0.0045,
      }),
      steeringWheelMat: new THREE.MeshStandardMaterial({
        map: wheelLeatherTex.map,
        bumpMap: wheelLeatherTex.bumpMap,
        bumpScale: 0.006,
        roughnessMap: wheelLeatherTex.roughnessMap,
        color: '#ffffff',
        metalness: 0.04,
        roughness: 0.68,
      }),
      matteRubberMat: new THREE.MeshStandardMaterial({
        color: '#14171c',
        metalness: 0.03,
        roughness: 0.88,
      }),
      floorMat: new THREE.MeshStandardMaterial({
        map: cabinTex.floorMatMap,
        bumpMap: cabinTex.floorMatBump,
        bumpScale: 0.012,
        color: '#ffffff',
        roughness: 0.93,
        metalness: 0.03,
      }),
      tireMat: new THREE.MeshStandardMaterial({
        map: tireTex.map,
        bumpMap: tireTex.bump,
        bumpScale: 0.025,
        roughnessMap: tireTex.roughnessMap,
        color: '#ffffff',
        roughness: 0.92,
        metalness: 0.03,
      }),
      rimDishMat: new THREE.MeshStandardMaterial({
        color: '#2d333d',
        metalness: 0.74,
        roughness: 0.30,
        envMapIntensity: 1.22,
      }),
      brakeDiscMat: new THREE.MeshStandardMaterial({
        map: rotorTex.map,
        bumpMap: rotorTex.bumpMap,
        bumpScale: 0.004,
        color: '#ffffff',
        metalness: 0.86,
        roughness: 0.34,
      }),
      caliperMat: new THREE.MeshStandardMaterial({
        color: '#7f1d1d',
        metalness: 0.45,
        roughness: 0.42,
      }),
      leatherMat: new THREE.MeshStandardMaterial({
        map: leatherTex.map,
        bumpMap: leatherTex.bumpMap,
        bumpScale: 0.0085,
        roughnessMap: leatherTex.roughnessMap,
        color: '#ffffff',
        roughness: 0.76,
        metalness: 0.03,
      }),
      glassMat: new THREE.MeshPhysicalMaterial({
        color: '#bdd4e3',
        transparent: true,
        opacity: 0.14,
        roughness: 0.04,
        metalness: 0.1,
        reflectivity: 0.92,
        envMapIntensity: 1.55,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      sunBandMat: new THREE.MeshBasicMaterial({
        color: '#0f172a',
        transparent: true,
        opacity: 0.30,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      headlampGlassMat: new THREE.MeshPhysicalMaterial({
        color: '#f8fafc',
        transparent: true,
        opacity: 0.32,
        roughness: 0.07,
        metalness: 0.08,
        bumpMap: lensBump,
        bumpScale: 0.009,
        reflectivity: 0.95,
        envMapIntensity: 1.7,
        depthWrite: false,
      }),
      mirrorGlassMat: new THREE.MeshStandardMaterial({
        color: '#dce6ef',
        metalness: 0.98,
        roughness: 0.03,
        envMapIntensity: 1.8,
      }),
      dashClusterMat: new THREE.MeshStandardMaterial({
        map: dashTex.map,
        emissiveMap: dashTex.emissiveMap,
        emissive: new THREE.Color('#fff2d6'),
        emissiveIntensity: 0.58,
        roughness: 0.34,
        metalness: 0.1,
      }),
      gearLcdMat: new THREE.MeshBasicMaterial({
        map: gearLcdTex,
        toneMapped: false,
      }),
      gearKnobMat: new THREE.MeshStandardMaterial({
        map: gearTex,
        roughness: 0.35,
        metalness: 0.12,
      }),
      brakeLampMat: new THREE.MeshStandardMaterial({
        color: '#dc2626',
        emissive: '#ef4444',
        emissiveIntensity: 0.72,
        roughness: 0.18,
        toneMapped: false,
      }),
      reverseLampMat: new THREE.MeshStandardMaterial({
        color: '#f8fafc',
        emissive: '#ffffff',
        emissiveIntensity: 0.08,
        roughness: 0.2,
        toneMapped: false,
      }),
      leftIndicatorMat: new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        emissive: '#f59e0b',
        emissiveIntensity: 0.32,
        roughness: 0.2,
        toneMapped: false,
      }),
      rightIndicatorMat: new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        emissive: '#f59e0b',
        emissiveIntensity: 0.32,
        roughness: 0.2,
        toneMapped: false,
      }),
      clusterParkMat: new THREE.MeshBasicMaterial({
        color: '#ef4444',
        toneMapped: false,
      }),
      clusterRevMat: new THREE.MeshBasicMaterial({
        color: '#fbbf24',
        toneMapped: false,
      }),
      clusterLeftTurnMat: new THREE.MeshBasicMaterial({
        color: '#22c55e',
        toneMapped: false,
      }),
      clusterRightTurnMat: new THREE.MeshBasicMaterial({
        color: '#22c55e',
        toneMapped: false,
      }),
    };

    return {
      paintTex,
      tireTex,
      rotorTex,
      leatherTex,
      wheelLeatherTex,
      cabinTex,
      dashTex,
      lensBump,
      gearTex,
      gearCanvas,
      gearCtx,
      gearLcdTex,
      shadowHandle,
      shadowTex,
      plateTex,
      geos,
      mats,
    };
  }, [isMobile, maxAnisotropy]);

  const paintMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#efe8d8',
        metalness: 0.10,
        roughness: 0.30,
        roughnessMap: assets.paintTex.roughnessMap,
        bumpMap: assets.paintTex.bumpMap,
        bumpScale: 0.0014,
        clearcoat: isMobile ? 0.55 : 0.82,
        clearcoatRoughness: 0.11,
        envMapIntensity: 1.25,
      }),
    [isMobile, assets],
  );

  useEffect(() => {
    paintMat.color.set(paintColor);
  }, [paintMat, paintColor]);

  useEffect(() => {
    const spot = headlightSpotRef.current;
    const tgt = headlightTargetRef.current;
    if (spot && tgt) {
      spot.target = tgt;
    }
  }, [isMobile, graphicsQuality]);

  useEffect(() => {
    return () => {
      paintMat.dispose();
    };
  }, [paintMat]);

  useEffect(() => {
    return () => {
      assets.paintTex.bumpMap.dispose();
      assets.paintTex.roughnessMap.dispose();
      assets.tireTex.map.dispose();
      assets.tireTex.bump.dispose();
      assets.tireTex.roughnessMap.dispose();
      assets.rotorTex.map.dispose();
      assets.rotorTex.bumpMap.dispose();
      assets.leatherTex.map.dispose();
      assets.leatherTex.bumpMap.dispose();
      assets.leatherTex.roughnessMap.dispose();
      assets.wheelLeatherTex.map.dispose();
      assets.wheelLeatherTex.bumpMap.dispose();
      assets.wheelLeatherTex.roughnessMap.dispose();
      assets.cabinTex.vinylBump.dispose();
      assets.cabinTex.vinylRoughness.dispose();
      assets.cabinTex.floorMatMap.dispose();
      assets.cabinTex.floorMatBump.dispose();
      assets.dashTex.map.dispose();
      assets.dashTex.emissiveMap.dispose();
      assets.lensBump.dispose();
      assets.gearTex.dispose();
      assets.gearLcdTex.dispose();
      assets.shadowHandle.release();
      assets.plateTex.dispose();
      Object.values(assets.geos).forEach((g) => g.dispose());
      Object.values(assets.mats).forEach((m) => m.dispose());
    };
  }, [assets]);

  useEffect(() => {
    liveTargetsRef.current = {
      brakeLampMat: assets.mats.brakeLampMat,
      reverseLampMat: assets.mats.reverseLampMat,
      leftIndicatorMat: assets.mats.leftIndicatorMat,
      rightIndicatorMat: assets.mats.rightIndicatorMat,
      clusterParkMat: assets.mats.clusterParkMat,
      clusterRevMat: assets.mats.clusterRevMat,
      clusterLeftTurnMat: assets.mats.clusterLeftTurnMat,
      clusterRightTurnMat: assets.mats.clusterRightTurnMat,
      gearLcdTex: assets.gearLcdTex,
      gearCtx: assets.gearCtx,
    };
    return () => {
      liveTargetsRef.current = null;
    };
  }, [assets]);

  useFrame((state, rawDelta) => {
    const tel = telemetryRef.current;
    const root = rootRef.current;
    if (!tel || !root) return;

    const dt = Math.min(rawDelta, 0.05);
    if (dt <= 0) return;

    _targetPos.set(tel.position[0], tel.position[1], tel.position[2]);
    _targetQuat.set(
      tel.quaternion[0],
      tel.quaternion[1],
      tel.quaternion[2],
      tel.quaternion[3],
    );

    if (!visualInitializedRef.current) {
      visualPosRef.current.copy(_targetPos);
      visualQuatRef.current.copy(_targetQuat);
      for (let i = 0; i < 4; i++) {
        visualWheelOffsetsRef.current[i] = tel.wheels[i].suspensionOffset;
      }
      visualInitializedRef.current = true;
    } else {
      const posLambda = 48.0;
      const rotLambda = 52.0;
      visualPosRef.current.x = THREE.MathUtils.damp(visualPosRef.current.x, _targetPos.x, posLambda, dt);
      visualPosRef.current.y = THREE.MathUtils.damp(visualPosRef.current.y, _targetPos.y, posLambda, dt);
      visualPosRef.current.z = THREE.MathUtils.damp(visualPosRef.current.z, _targetPos.z, posLambda, dt);
      visualQuatRef.current.slerp(_targetQuat, 1 - Math.exp(-rotLambda * dt));

      for (let i = 0; i < 4; i++) {
        visualWheelOffsetsRef.current[i] = THREE.MathUtils.damp(
          visualWheelOffsetsRef.current[i],
          tel.wheels[i].suspensionOffset,
          45.0,
          dt,
        );
      }
    }

    root.position.copy(visualPosRef.current);
    root.quaternion.copy(visualQuatRef.current);

    if (engineVibrRef.current) {
      const idleFactor = Math.max(0, 1 - tel.speedKmh / 18) * 0.00038;
      engineVibrRef.current.position.y = Math.sin(state.clock.elapsedTime * 28) * idleFactor;
    }

    // Contact shadow orientation (shared across chassis & 4 tire patches)
    _shadowInvQuat.copy(root.quaternion).invert();
    _shadowLocalUp.set(0, 1, 0).applyQuaternion(_shadowInvQuat).normalize();
    _shadowRotQuat.setFromUnitVectors(_planeNormalZ, _shadowLocalUp);

    let groundedCount = 0;
    for (let i = 0; i < 4; i++) {
      if (tel.wheels[i].grounded) groundedCount++;
    }

    if (shadowRef.current && shadowMatRef.current) {
      shadowRef.current.quaternion.copy(_shadowRotQuat);
      shadowRef.current.position.y = -0.14;
      shadowMatRef.current.opacity = 0.24 + (groundedCount / 4) * 0.36;
    }

    let flY = JEEP_WHEEL_MOUNTS[0][1] + JEEP_EQ_SUSP_OFFSET;
    let frY = JEEP_WHEEL_MOUNTS[1][1] + JEEP_EQ_SUSP_OFFSET;
    let rlY = JEEP_WHEEL_MOUNTS[2][1] + JEEP_EQ_SUSP_OFFSET;
    let rrY = JEEP_WHEEL_MOUNTS[3][1] + JEEP_EQ_SUSP_OFFSET;

    for (let i = 0; i < 4; i++) {
      const w = tel.wheels[i];
      const smoothSusp = visualWheelOffsetsRef.current[i];
      const mount = wheelMountRefs.current[i];
      const steer = wheelSteerRefs.current[i];
      const spin = wheelSpinRefs.current[i];
      const wShadow = wheelShadowRefs.current[i];
      const wShadowMat = wheelShadowMatRefs.current[i];
      const hubY = JEEP_WHEEL_MOUNTS[i][1] + smoothSusp;

      if (i === 0) flY = hubY;
      else if (i === 1) frY = hubY;
      else if (i === 2) rlY = hubY;
      else rrY = hubY;

      if (mount) mount.position.y = hubY;
      if (steer && i < 2) steer.rotation.y = w.steerAngle;
      // Local forward is -Z: rolling forward decreases rotation.x (negative w.spinAngle)
      if (spin) spin.rotation.x = w.spinAngle;

      if (wShadow && wShadowMat) {
        wShadow.quaternion.copy(_shadowRotQuat);
        if (i < 2) {
          _shadowSteerQuat.setFromAxisAngle(_shadowLocalUp, w.steerAngle * 0.65);
          wShadow.quaternion.premultiply(_shadowSteerQuat);
        }
        wShadow.position.y = hubY - JEEP_TIRE_RADIUS + 0.025;
        const suspCompression = smoothSusp - JEEP_EQ_SUSP_OFFSET;
        wShadowMat.opacity = w.grounded
          ? THREE.MathUtils.clamp(0.46 + suspCompression * 0.65, 0.26, 0.58)
          : 0.04;
      }
    }

    if (frontAxleRef.current) {
      frontAxleRef.current.position.y = (flY + frY) * 0.5;
      frontAxleRef.current.rotation.z = Math.atan2(frY - flY, 1.52);
    }
    if (rearAxleRef.current) {
      rearAxleRef.current.position.y = (rlY + rrY) * 0.5;
      rearAxleRef.current.rotation.z = Math.atan2(rrY - rlY, 1.52);
    }

    // Articulating steering wheel (RHD driver side)
    if (steeringWheelRef.current) {
      steeringWheelRef.current.rotation.z = tel.steerAngle * 2.15;
    }

    // Live analog speedometer needle (0..140 km/h mapped from +135° to -135°)
    if (speedNeedleRef.current) {
      const speedFrac = Math.max(0, Math.min(1, tel.speedKmh / 140));
      speedNeedleRef.current.rotation.z = 2.356 - speedFrac * 4.712;
    }

    // Live analog tachometer needle (0..6000 RPM mapped from +135° to -135°)
    if (rpmNeedleRef.current) {
      const rpmFrac = Math.max(0, Math.min(1, tel.rpm / 6000));
      rpmNeedleRef.current.rotation.z = 2.356 - rpmFrac * 4.712;
    }

    // Reactive exterior brake, reverse & steering-synced turn indicators
    const live = liveTargetsRef.current;
    if (!live) return;

    const isBrakingNow = tel.isBraking || tel.handbrake;
    live.brakeLampMat.emissiveIntensity = isBrakingNow ? 3.4 : 0.72;
    live.reverseLampMat.emissiveIntensity = tel.isReversing ? 3.2 : 0.06;

    const blinkPulse = Math.sin(state.clock.elapsedTime * 10.5) > 0 ? 1 : 0;
    const leftSignalActive = tel.steering > 0.28 && blinkPulse > 0;
    const rightSignalActive = tel.steering < -0.28 && blinkPulse > 0;

    live.leftIndicatorMat.emissiveIntensity = leftSignalActive ? 3.0 : 0.28;
    live.rightIndicatorMat.emissiveIntensity = rightSignalActive ? 3.0 : 0.28;

    // Live cockpit cluster telltales & gear indicator (canvas redraws ONLY on gear change)
    live.clusterParkMat.color.setHex(
      tel.handbrake || tel.gearMode === 'P' ? 0xef4444 : 0x261214,
    );
    live.clusterRevMat.color.setHex(tel.isReversing ? 0xfbbf24 : 0x241d10);
    live.clusterLeftTurnMat.color.setHex(leftSignalActive ? 0x22c55e : 0x102216);
    live.clusterRightTurnMat.color.setHex(rightSignalActive ? 0x22c55e : 0x102216);

    const gearLabel =
      tel.gearMode === 'D' && tel.gear > 0 ? String(tel.gear) : tel.gearMode;
    if (lastGearLabelRef.current !== gearLabel) {
      lastGearLabelRef.current = gearLabel;
      const accent =
        gearLabel === 'P'
          ? '#f87171'
          : gearLabel === 'R'
            ? '#fbbf24'
            : gearLabel === 'N'
              ? '#94a3b8'
              : '#4ade80';
      drawGearLcd(live.gearCtx, gearLabel, accent);
      live.gearLcdTex.needsUpdate = true;
    }
  });

  const { geos, mats, shadowTex, plateTex } = assets;

  return (
    <group ref={rootRef}>
      {/* Main chassis contact shadow */}
      <mesh ref={shadowRef} position={[0, -0.14, 0.02]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[2.34, 4.25]} />
        <meshBasicMaterial
          ref={shadowMatRef}
          map={shadowTex}
          transparent
          opacity={0.58}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-1}
        />
      </mesh>

      {/* Four per-wheel tire contact shadow patches grounded cleanly under each tire */}
      {JEEP_WHEEL_MOUNTS.map((pos, idx) => (
        <mesh
          key={`ws-${idx}`}
          ref={(el) => {
            wheelShadowRefs.current[idx] = el;
          }}
          position={[pos[0], pos[1] + JEEP_EQ_SUSP_OFFSET - JEEP_TIRE_RADIUS + 0.025, pos[2]]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[0.54, 0.94]} />
          <meshBasicMaterial
            ref={(el) => {
              wheelShadowMatRefs.current[idx] = el;
            }}
            map={shadowTex}
            transparent
            opacity={0.46}
            depthWrite={false}
            polygonOffset
            polygonOffsetFactor={-2}
          />
        </mesh>
      ))}

      {/* Non-shadow warm halogen forward road beam for grounded lighting depth */}
      {!(isMobile && (graphicsQuality === 'low' || graphicsQuality === 'medium')) && (
        <>
          <object3D ref={headlightTargetRef} position={[0, -0.35, -18]} />
          <spotLight
            ref={headlightSpotRef}
            position={[0, 0.72, -1.86]}
            color="#fff2cc"
            intensity={isMobile ? 1.4 : 2.2}
            distance={38}
            angle={0.52}
            penumbra={0.75}
            decay={1.7}
          />
        </>
      )}

      <group ref={engineVibrRef}>
        {/* Merged Steel Chassis Frame, Wheel-Well Arch Liners, Bumpers, A-Bar, Roll Cage, Coil Springs & Hinges */}
        <mesh geometry={geos.powderSteelGeo} material={mats.powderSteelMat} castShadow receiveShadow />
        <mesh geometry={geos.shockBodyGeo} material={mats.shockYellowMat} />
        <mesh geometry={geos.chromeHardwareGeo} material={mats.chromeMat} />

        {/* Ribbed Cabin Floor, Rounded Transmission Tunnel & Firewall */}
        <mesh
          geometry={geos.cabinFloorAndTunnelGeo}
          material={mats.floorMat}
          castShadow
          receiveShadow
        />

        {/* Left & Right Beveled Body Tub Panels + Flush-Set Stamped Door Skins */}
        <mesh
          position={[-0.645, 0, 0]}
          geometry={geos.sideTubGeo}
          material={paintMat}
          castShadow
          receiveShadow
        />
        <mesh
          position={[0.73, 0, 0]}
          geometry={geos.sideTubGeo}
          material={paintMat}
          castShadow
          receiveShadow
        />
        <mesh
          position={[-0.728, 0, 0]}
          geometry={geos.doorPanelGeo}
          material={paintMat}
          castShadow
          receiveShadow
        />
        <mesh
          position={[0.744, 0, 0]}
          geometry={geos.doorPanelGeo}
          material={paintMat}
          castShadow
          receiveShadow
        />

        {/* Compound-Curved Clamshell Bonnet & Sculpted Cowl */}
        <mesh geometry={geos.bonnetGeo} material={paintMat} castShadow receiveShadow />
        <mesh geometry={geos.cowlPanelGeo} material={paintMat} castShadow receiveShadow />

        {/* Stamped Cowl Fresh-Air Vent Grille & Rubber Gasket */}
        <mesh position={[0, 0.96, -0.355]} material={mats.matteRubberMat}>
          <boxGeometry args={[0.46, 0.014, 0.072]} />
        </mesh>
        {[-0.18, -0.09, 0, 0.09, 0.18].map((vx, i) => (
          <mesh key={`cv-${i}`} position={[vx, 0.967, -0.355]} material={mats.powderSteelMat}>
            <boxGeometry args={[0.042, 0.005, 0.056]} />
          </mesh>
        ))}

        {/* Windshield Fold-Down Bonnet Rubber Buffers */}
        {[-0.36, 0.36].map((bx, i) => (
          <mesh key={`bb-${i}`} position={[bx, 0.955, -0.78]} material={mats.matteRubberMat}>
            <boxGeometry args={[0.036, 0.018, 0.085]} />
          </mesh>
        ))}

        {/* Curved Front Fender Wing Decks, Side Repeaters, Louvers, Latches, Arch Flares & Mudflaps */}
        {[-1, 1].map((side) => (
          <group key={side}>
            <mesh
              position={[side === -1 ? -0.46 : 0.685, 0, 0]}
              geometry={geos.frontWingDeckGeo}
              material={paintMat}
              castShadow
              receiveShadow
            />
            {/* Front fender amber side-repeater indicator */}
            <mesh
              position={[side * 0.742, 0.75, -0.76]}
              material={side < 0 ? mats.leftIndicatorMat : mats.rightIndicatorMat}
            >
              <boxGeometry args={[0.014, 0.022, 0.052]} />
            </mesh>
            {/* Rubber hood hold-down T-latches */}
            <mesh position={[side * 0.455, 0.88, -1.56]} material={mats.matteRubberMat}>
              <boxGeometry args={[0.028, 0.095, 0.038]} />
            </mesh>
            {/* Flushed cooling louvers along bonnet flank */}
            {[-1.30, -1.23, -1.16, -1.09, -1.02].map((lz) => (
              <mesh
                key={lz}
                position={[side * 0.47, 0.878, lz]}
                rotation={[0, 0, side * 0.25]}
                material={mats.powderSteelMat}
              >
                <boxGeometry args={[0.02, 0.048, 0.022]} />
              </mesh>
            ))}
            {/* Front & Rear Sculpted Wheel Arch Flares */}
            <mesh
              position={[side === -1 ? -0.71 : 0.92, 0, 0]}
              geometry={geos.frontFenderGeo}
              material={mats.matteRubberMat}
              castShadow
              receiveShadow
            />
            <mesh
              position={[side === -1 ? -0.705 : 0.84, 0, 0]}
              geometry={geos.rearFenderGeo}
              material={mats.matteRubberMat}
              castShadow
              receiveShadow
            />
            {/* Rear mudflaps with brushed steel retention bracket */}
            <mesh
              position={[side * 0.76, 0.21, 1.66]}
              rotation={[0.08, 0, 0]}
              material={mats.matteRubberMat}
            >
              <boxGeometry args={[0.23, 0.24, 0.016]} />
            </mesh>
            <mesh
              position={[side * 0.76, 0.31, 1.652]}
              rotation={[0.08, 0, 0]}
              material={mats.brushedMetalMat}
            >
              <boxGeometry args={[0.21, 0.022, 0.022]} />
            </mesh>
            {/* Subtle door shut-line seam & chrome key lock cylinder */}
            <mesh position={[side * 0.746, 0.505, 0.402]} material={mats.matteRubberMat}>
              <boxGeometry args={[0.008, 0.38, 0.01]} />
            </mesh>
            <mesh position={[side * 0.746, 0.585, -0.302]} material={mats.matteRubberMat}>
              <boxGeometry args={[0.008, 0.54, 0.01]} />
            </mesh>
            <mesh
              position={[side * 0.75, 0.58, 0.32]}
              rotation={[0, 0, Math.PI / 2]}
              material={mats.chromeMat}
            >
              <cylinderGeometry args={[0.011, 0.011, 0.014, 12]} />
            </mesh>
          </group>
        ))}

        {/* Left-quarter recessed locking fuel cap */}
        <mesh
          position={[-0.748, 0.74, 1.56]}
          rotation={[0, 0, Math.PI / 2]}
          material={mats.chromeMat}
        >
          <cylinderGeometry args={[0.038, 0.044, 0.024, 16]} />
        </mesh>

        {/* ICONIC 7-SLOT STAMPED FRONT GRILLE, RADIATOR CORE, PARABOLIC HEADLAMPS & FOG LAMPS */}
        <group position={[0, 0.70, -1.78]}>
          <mesh geometry={geos.grilleGeo} material={paintMat} castShadow receiveShadow />

          {/* Dark radiator fin core + vertical cooling slats visible behind 7 slots */}
          <mesh position={[0, -0.01, 0.036]}>
            <boxGeometry args={[0.64, 0.26, 0.022]} />
            <meshStandardMaterial color="#0b0d11" roughness={0.88} metalness={0.3} />
          </mesh>
          {[-0.24, -0.16, -0.08, 0, 0.08, 0.16, 0.24].map((sx, idx) => (
            <mesh key={`rs-${idx}`} position={[sx, -0.01, 0.022]} material={mats.powderSteelMat}>
              <boxGeometry args={[0.01, 0.24, 0.01]} />
            </mesh>
          ))}

          {/* Chrome vintage nose badge */}
          <mesh position={[0, 0.17, -0.034]} material={mats.chromeMat}>
            <boxGeometry args={[0.165, 0.024, 0.012]} />
          </mesh>

          {/* Left & Right Parabolic Chrome Headlamps with DRL Ring, H4 Bulb & Fluted Glass Lens */}
          {[-0.45, 0.45].map((hx, idx) => (
            <group key={idx} position={[hx, 0.035, -0.015]}>
              <mesh position={[0, 0, -0.015]} material={mats.chromeMat}>
                <torusGeometry args={[0.098, 0.013, 14, 30]} />
              </mesh>
              <mesh position={[0, 0, 0.006]} rotation={[-Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.094, 0.052, 0.042, 26]} />
                <meshStandardMaterial
                  color="#eef2f6"
                  metalness={0.94}
                  roughness={0.08}
                  envMapIntensity={1.6}
                  side={THREE.DoubleSide}
                />
              </mesh>
              {/* Warm DRL / park light halo ring */}
              <mesh position={[0, 0, -0.004]}>
                <torusGeometry args={[0.072, 0.0045, 8, 26]} />
                <meshStandardMaterial
                  color="#fef9c3"
                  emissive="#fde68a"
                  emissiveIntensity={1.3}
                  roughness={0.15}
                />
              </mesh>
              {/* Warm H4 halogen bulb & diffuser cap */}
              <mesh position={[0, 0, -0.008]}>
                <sphereGeometry args={[0.022, 12, 10]} />
                <meshStandardMaterial
                  color="#fffbeb"
                  emissive="#fef08a"
                  emissiveIntensity={2.8}
                  roughness={0.12}
                />
              </mesh>
              {/* Convex fluted Fresnel glass lens */}
              <mesh
                position={[0, 0, 0.02]}
                rotation={[-Math.PI / 2, 0, 0]}
                material={mats.headlampGlassMat}
                renderOrder={4}
              >
                <sphereGeometry args={[0.092, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.4]} />
              </mesh>
              {/* Round amber turn indicator with chrome trim ring */}
              <group position={[hx > 0 ? 0.05 : -0.05, -0.145, -0.016]}>
                <mesh
                  rotation={[Math.PI / 2, 0, 0]}
                  material={hx < 0 ? mats.leftIndicatorMat : mats.rightIndicatorMat}
                >
                  <cylinderGeometry args={[0.031, 0.033, 0.024, 16]} />
                </mesh>
                <mesh position={[0, 0, -0.01]} material={mats.chromeMat}>
                  <torusGeometry args={[0.032, 0.004, 8, 18]} />
                </mesh>
              </group>
            </group>
          ))}
        </group>

        {/* Auxiliary Round Off-Road Fog Lamps on Bumper */}
        {[-0.21, 0.21].map((fx, idx) => (
          <group key={`fog-${idx}`} position={[fx, 0.495, -1.915]}>
            <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.powderSteelMat}>
              <cylinderGeometry args={[0.056, 0.052, 0.044, 18]} />
            </mesh>
            <mesh position={[0, 0, -0.022]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.048, 0.048, 0.008, 18]} />
              <meshStandardMaterial
                color="#fef08a"
                emissive="#f59e0b"
                emissiveIntensity={0.85}
                roughness={0.18}
              />
            </mesh>
            <mesh position={[0, 0, -0.023]} material={mats.chromeMat}>
              <torusGeometry args={[0.05, 0.005, 8, 20]} />
            </mesh>
          </group>
        ))}

        {/* Forged Red Front Tow Shackles + Front Registration Plate */}
        {[-0.42, 0.42].map((sx, idx) => (
          <mesh key={idx} position={[sx, 0.38, -1.99]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.03, 0.009, 8, 16]} />
            <meshStandardMaterial color="#991b1b" metalness={0.45} roughness={0.4} />
          </mesh>
        ))}
        <mesh position={[0, 0.39, -1.978]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[0.38, 0.085]} />
          <meshStandardMaterial map={plateTex} roughness={0.32} />
        </mesh>

        {/* STAMPED WINDSHIELD FRAME, RUBBER SEAL, LAMINATED GLASS, WIPERS & VINTAGE MIRRORS */}
        <group position={[0, 1.21, -0.34]} rotation={[-0.14, 0, 0]}>
          <mesh geometry={geos.windshieldFrameGeo} material={mats.powderSteelMat} castShadow />
          <mesh geometry={geos.windshieldGasketGeo} material={mats.matteRubberMat} />
          {/* Thin center defroster divider strip */}
          <mesh position={[0, 0, 0]} material={mats.powderSteelMat}>
            <boxGeometry args={[0.014, 0.44, 0.02]} />
          </mesh>
          {/* Clear laminated glass + subtle top tint strip */}
          <mesh position={[0, 0, 0.002]} material={mats.glassMat} renderOrder={5}>
            <planeGeometry args={[1.31, 0.43]} />
          </mesh>
          <mesh position={[0, 0.185, 0.003]} material={mats.sunBandMat} renderOrder={5}>
            <planeGeometry args={[1.29, 0.055]} />
          </mesh>

          {/* Interior rear-view mirror on swivel stem + overhead dome light */}
          <mesh position={[0, 0.195, 0.035]} material={mats.powderSteelMat}>
            <cylinderGeometry args={[0.007, 0.007, 0.055, 8]} />
          </mesh>
          <mesh position={[0, 0.165, 0.068]} material={mats.vinylTrimMat}>
            <boxGeometry args={[0.165, 0.044, 0.02]} />
          </mesh>
          <mesh position={[0, 0.165, 0.079]} material={mats.mirrorGlassMat}>
            <planeGeometry args={[0.15, 0.034]} />
          </mesh>

          {/* Detailed twin-arm windshield wipers with pivot nuts & rubber blades */}
          {[-0.31, 0.25].map((wx, idx) => (
            <group key={idx} position={[wx, -0.19, -0.024]} rotation={[0, 0, 0.26]}>
              <mesh position={[0, 0, 0.004]} rotation={[Math.PI / 2, 0, 0]} material={mats.powderSteelMat}>
                <cylinderGeometry args={[0.011, 0.012, 0.016, 10]} />
              </mesh>
              <mesh position={[0, 0.105, 0]} material={mats.powderSteelMat}>
                <boxGeometry args={[0.009, 0.21, 0.007]} />
              </mesh>
              <mesh position={[0.038, 0.205, 0]} rotation={[0, 0, 0.38]} material={mats.matteRubberMat}>
                <boxGeometry args={[0.008, 0.24, 0.011]} />
              </mesh>
            </group>
          ))}

          {/* Dual-arm sculpted wing mirrors with body-colored caps & reflective mirror glass */}
          {[-1, 1].map((side) => (
            <group key={side} position={[side * 0.725, -0.08, -0.01]}>
              <mesh
                position={[side * 0.085, 0.045, 0]}
                rotation={[0, 0, side * -0.45]}
                material={mats.powderSteelMat}
              >
                <cylinderGeometry args={[0.007, 0.008, 0.19, 10]} />
              </mesh>
              <mesh
                position={[side * 0.072, -0.012, 0.008]}
                rotation={[0, 0, side * -0.95]}
                material={mats.powderSteelMat}
              >
                <cylinderGeometry args={[0.0055, 0.006, 0.145, 8]} />
              </mesh>
              <mesh
                position={[side * 0.152, 0.105, -0.005]}
                rotation={[Math.PI / 2, 0, 0]}
                material={mats.powderSteelMat}
              >
                <cylinderGeometry args={[0.068, 0.056, 0.026, 22]} />
              </mesh>
              <mesh
                position={[side * 0.152, 0.105, -0.019]}
                rotation={[Math.PI / 2, 0, 0]}
                material={paintMat}
              >
                <cylinderGeometry args={[0.052, 0.038, 0.008, 18]} />
              </mesh>
              <mesh position={[side * 0.152, 0.105, 0.010]} material={mats.mirrorGlassMat}>
                <circleGeometry args={[0.058, 22]} />
              </mesh>
            </group>
          ))}
        </group>

        {/* HIGH-FIDELITY FIRST-PERSON RHD DRIVER COCKPIT */}
        <group>
          <mesh geometry={geos.dashSteelGeo} material={paintMat} castShadow receiveShadow />
          <mesh geometry={geos.dashPadVinylGeo} material={mats.vinylTrimMat} castShadow receiveShadow />

          {/* Brushed Gauge Bezel Plate + 1024x512 Analog Instrument Cluster + Glass Cover */}
          <mesh position={[0.35, 0.875, -0.186]} material={mats.brushedMetalMat}>
            <boxGeometry args={[0.34, 0.168, 0.012]} />
          </mesh>
          <mesh position={[0.35, 0.875, -0.179]} material={mats.dashClusterMat}>
            <planeGeometry args={[0.32, 0.155]} />
          </mesh>
          {showCockpitMicroDetails && (
            <mesh position={[0.35, 0.875, -0.171]} material={mats.glassMat} renderOrder={3}>
              <planeGeometry args={[0.322, 0.157]} />
            </mesh>
          )}

          {/* Live Cluster Telltales: Left/Right Turn Pips, Park, Reverse & Gear LCD Readout */}
          <mesh position={[0.258, 0.941, -0.177]} material={mats.clusterLeftTurnMat}>
            <planeGeometry args={[0.014, 0.008]} />
          </mesh>
          <mesh position={[0.442, 0.941, -0.177]} material={mats.clusterRightTurnMat}>
            <planeGeometry args={[0.014, 0.008]} />
          </mesh>
          <mesh position={[0.382, 0.941, -0.177]} material={mats.clusterParkMat}>
            <planeGeometry args={[0.016, 0.007]} />
          </mesh>
          <mesh position={[0.402, 0.941, -0.177]} material={mats.clusterRevMat}>
            <planeGeometry args={[0.016, 0.007]} />
          </mesh>
          <mesh position={[0.312, 0.822, -0.177]} material={mats.gearLcdMat}>
            <planeGeometry args={[0.028, 0.014]} />
          </mesh>

          {/* Chrome Gauge Surround Rings (Speedo, Tachometer, Fuel, Temp) */}
          {[
            [0.3606, 0.875, 0.053],
            [0.2638, 0.8738, 0.048],
            [0.4544, 0.9022, 0.028],
            [0.4544, 0.8429, 0.028],
          ].map(([gx, gy, gr], idx) => (
            <mesh key={`gr-${idx}`} position={[gx, gy, -0.177]} material={mats.chromeMat}>
              <torusGeometry args={[gr, 0.004, 8, 26]} />
            </mesh>
          ))}

          {/* Live Speedometer Needle (rotates with tel.speedKmh) */}
          <group ref={speedNeedleRef} position={[0.3606, 0.875, -0.174]} rotation={[0, 0, 2.356]}>
            <mesh position={[0, 0.02, 0]}>
              <boxGeometry args={[0.0038, 0.043, 0.003]} />
              <meshBasicMaterial color="#f97316" />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.chromeMat}>
              <cylinderGeometry args={[0.0055, 0.0055, 0.004, 12]} />
            </mesh>
          </group>

          {/* Live Tachometer Needle (rotates with tel.rpm) */}
          <group ref={rpmNeedleRef} position={[0.2638, 0.8738, -0.174]} rotation={[0, 0, 2.356]}>
            <mesh position={[0, 0.018, 0]}>
              <boxGeometry args={[0.0035, 0.038, 0.003]} />
              <meshBasicMaterial color="#f97316" />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.chromeMat}>
              <cylinderGeometry args={[0.005, 0.005, 0.004, 12]} />
            </mesh>
          </group>

          {/* Center Stack: Slotted Heater/AC Vents, Vintage Radio Face, Toggle Switches & Rotary Dials */}
          <mesh position={[0.01, 0.825, -0.176]} material={mats.powderSteelMat}>
            <boxGeometry args={[0.22, 0.13, 0.014]} />
          </mesh>
          {[0.58, 0.01, -0.13].map((vx, idx) => (
            <group key={`vent-${idx}`} position={[vx, 0.875, -0.174]}>
              <mesh material={mats.matteRubberMat}>
                <boxGeometry args={[0.072, 0.036, 0.01]} />
              </mesh>
              {[-0.009, 0, 0.009].map((vy, j) => (
                <mesh key={j} position={[0, vy, 0.006]} material={mats.brushedMetalMat}>
                  <boxGeometry args={[0.062, 0.003, 0.004]} />
                </mesh>
              ))}
            </group>
          ))}

          {showCockpitMicroDetails && (
            <>
              {[-0.055, -0.015, 0.025, 0.065].map((tx, idx) => (
                <mesh
                  key={idx}
                  position={[tx, 0.825, -0.163]}
                  rotation={[Math.PI / 3, 0, 0]}
                  material={mats.chromeMat}
                >
                  <cylinderGeometry args={[0.0045, 0.0045, 0.022, 8]} />
                </mesh>
              ))}
              {[-0.035, 0.045].map((kx, idx) => (
                <mesh
                  key={`kn-${idx}`}
                  position={[kx, 0.782, -0.164]}
                  rotation={[Math.PI / 2, 0, 0]}
                  material={mats.brushedMetalMat}
                >
                  <cylinderGeometry args={[0.012, 0.013, 0.014, 14]} />
                </mesh>
              ))}
              <mesh position={[0.092, 0.782, -0.165]}>
                <boxGeometry args={[0.016, 0.014, 0.01]} />
                <meshStandardMaterial color="#dc2626" emissive="#991b1b" emissiveIntensity={0.4} />
              </mesh>
              <mesh position={[0.01, 0.735, -0.175]} material={mats.matteRubberMat}>
                <boxGeometry args={[0.175, 0.044, 0.014]} />
              </mesh>
              <mesh position={[0.01, 0.737, -0.166]}>
                <planeGeometry args={[0.085, 0.014]} />
                <meshStandardMaterial
                  color="#1e293b"
                  emissive="#f59e0b"
                  emissiveIntensity={0.45}
                />
              </mesh>
            </>
          )}

          {/* Chrome Passenger Grab Handle + Glovebox Lock Cylinder */}
          <mesh
            position={[-0.36, 0.832, -0.145]}
            rotation={[0, 0, Math.PI / 2]}
            material={mats.chromeMat}
          >
            <cylinderGeometry args={[0.011, 0.011, 0.36, 10]} />
          </mesh>
          {[-0.53, -0.19].map((gx, i) => (
            <mesh
              key={`gb-${i}`}
              position={[gx, 0.832, -0.166]}
              rotation={[Math.PI / 2, 0, 0]}
              material={mats.chromeMat}
            >
              <cylinderGeometry args={[0.014, 0.014, 0.042, 10]} />
            </mesh>
          ))}
          <mesh position={[-0.36, 0.805, -0.165]} material={mats.chromeMat}>
            <boxGeometry args={[0.044, 0.016, 0.012]} />
          </mesh>

          {/* RHD Steering Column, Nacelle Shroud, Stalks, Ignition Key */}
          <mesh
            position={[0.35, 0.855, -0.09]}
            rotation={[Math.PI / 2 - 0.38, 0, 0]}
            material={mats.powderSteelMat}
          >
            <cylinderGeometry args={[0.033, 0.04, 0.28, 16]} />
          </mesh>
          <mesh position={[0.415, 0.892, -0.048]} rotation={[0, 0, -0.25]} material={mats.matteRubberMat}>
            <cylinderGeometry args={[0.005, 0.006, 0.13, 8]} />
          </mesh>
          <mesh position={[0.285, 0.892, -0.048]} rotation={[0, 0, 0.25]} material={mats.matteRubberMat}>
            <cylinderGeometry args={[0.005, 0.006, 0.13, 8]} />
          </mesh>
          {showCockpitMicroDetails && (
            <group position={[0.395, 0.84, -0.078]} rotation={[0.2, 0, -0.5]}>
              <mesh material={mats.chromeMat}>
                <cylinderGeometry args={[0.012, 0.012, 0.025, 10]} />
              </mesh>
              <mesh position={[0.02, 0, 0]} material={mats.brushedMetalMat}>
                <boxGeometry args={[0.028, 0.014, 0.004]} />
              </mesh>
              <mesh position={[0.036, -0.022, 0]} material={mats.leatherMat}>
                <boxGeometry args={[0.014, 0.036, 0.005]} />
              </mesh>
            </group>
          )}

          {/* Sculpted Stitched-Leather 3-Spoke Steering Wheel with Center Horn Pad & Emblem */}
          <group ref={steeringWheelRef} position={[0.35, 0.95, -0.015]} rotation={[-0.38, 0, 0]}>
            <mesh geometry={geos.steeringRimGeo} material={mats.steeringWheelMat} />
            {/* Heritage tan 12-o'clock top-center leather alignment ring */}
            <mesh position={[0, 0.162, 0]} rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[0.0195, 0.003, 8, 16]} />
              <meshStandardMaterial color="#b45309" roughness={0.65} />
            </mesh>
            <mesh geometry={geos.steeringHornPadGeo} material={mats.vinylTrimMat} />
            <mesh geometry={geos.steeringSpokesGeo} material={mats.brushedMetalMat} />
            <mesh position={[0, 0.002, 0.024]} material={mats.chromeMat}>
              <torusGeometry args={[0.024, 0.0025, 8, 22]} />
            </mesh>
            <mesh position={[0, 0.002, 0.024]} rotation={[Math.PI / 2, 0, 0]} material={mats.chromeMat}>
              <cylinderGeometry args={[0.011, 0.011, 0.005, 16]} />
            </mesh>
          </group>

          {/* Hanging Footwell Clutch, Brake & Accelerator Pedals */}
          {showCockpitMicroDetails && (
            <group position={[0.33, 0.56, -0.35]}>
              {[
                { x: -0.10, w: 0.056, h: 0.048 },
                { x: 0.0, w: 0.062, h: 0.05 },
                { x: 0.095, w: 0.042, h: 0.088 },
              ].map((ped, idx) => (
                <group key={`ped-${idx}`} position={[ped.x, 0, 0]}>
                  <mesh position={[0, -0.06, 0.02]} rotation={[-0.28, 0, 0]} material={mats.powderSteelMat}>
                    <boxGeometry args={[0.014, 0.15, 0.01]} />
                  </mesh>
                  <mesh position={[0, -0.13, 0.042]} rotation={[-0.35, 0, 0]} material={mats.matteRubberMat}>
                    <boxGeometry args={[ped.w, ped.h, 0.014]} />
                  </mesh>
                </group>
              ))}
            </group>
          )}

          {/* Floor 5-Speed Gear Stick + 4x4 Transfer Lever + Handbrake Lever */}
          <group position={[0.01, 0.49, 0.01]}>
            <mesh position={[-0.035, 0, 0]} geometry={geos.shiftBootMainGeo} material={mats.matteRubberMat} />
            <mesh position={[-0.035, 0.19, 0.02]} rotation={[0.14, 0, 0]} material={mats.chromeMat}>
              <cylinderGeometry args={[0.008, 0.01, 0.32, 10]} />
            </mesh>
            <mesh
              position={[-0.035, 0.34, 0.042]}
              rotation={[-Math.PI / 2, 0, 0]}
              material={mats.gearKnobMat}
            >
              <sphereGeometry args={[0.023, 14, 14]} />
            </mesh>

            <mesh position={[0.065, 0, -0.07]} geometry={geos.shiftBootAuxGeo} material={mats.matteRubberMat} />
            <mesh position={[0.065, 0.13, -0.08]} rotation={[-0.12, 0, 0]} material={mats.powderSteelMat}>
              <cylinderGeometry args={[0.007, 0.009, 0.22, 10]} />
            </mesh>
            <mesh position={[0.065, 0.235, -0.094]}>
              <sphereGeometry args={[0.019, 12, 12]} />
              <meshStandardMaterial color="#7f1d1d" roughness={0.42} />
            </mesh>

            <group position={[0.02, -0.03, 0.24]}>
              <mesh position={[0, 0.04, 0.02]} rotation={[-0.36, 0, 0]} material={mats.powderSteelMat}>
                <boxGeometry args={[0.018, 0.16, 0.022]} />
              </mesh>
              <mesh position={[0, 0.12, 0.05]} rotation={[-0.36, 0, 0]} material={mats.matteRubberMat}>
                <cylinderGeometry args={[0.015, 0.014, 0.11, 10]} />
              </mesh>
              <mesh position={[0, 0.175, 0.07]} rotation={[-0.36, 0, 0]} material={mats.chromeMat}>
                <cylinderGeometry args={[0.007, 0.007, 0.018, 8]} />
              </mesh>
            </group>
          </group>

          {/* Bolstered Stitched Quilted Leatherette Bucket Seats + Contoured Headrests + Steel Runners */}
          {[-0.35, 0.35].map((sx, idx) => (
            <group key={idx} position={[sx, 0.46, 0.34]}>
              <mesh geometry={geos.seatGeo} material={mats.leatherMat} castShadow receiveShadow />
              <mesh position={[0, -0.055, 0.02]} material={mats.powderSteelMat}>
                <boxGeometry args={[0.38, 0.09, 0.36]} />
              </mesh>
              <mesh position={[-0.05, 0.65, 0.28]} material={mats.chromeMat}>
                <cylinderGeometry args={[0.007, 0.007, 0.11, 8]} />
              </mesh>
              <mesh position={[0.05, 0.65, 0.28]} material={mats.chromeMat}>
                <cylinderGeometry args={[0.007, 0.007, 0.11, 8]} />
              </mesh>
              <mesh
                position={[0, 0.72, 0.29]}
                rotation={[-0.08, 0, 0]}
                geometry={geos.headrestGeo}
                material={mats.leatherMat}
                castShadow
              />
            </group>
          ))}

          {/* Sculpted Stitched Rear Bench Seat */}
          <mesh
            position={[0, 0.52, 1.24]}
            geometry={geos.rearBenchGeo}
            material={mats.leatherMat}
            castShadow
            receiveShadow
          />
        </group>

        {/* REAR TAILGATE, CARRIER SPARE WHEEL, CHMSL, X-RIBBED JERRYCAN & MULTI-CHAMBER TAIL LAMPS */}
        <group>
          <mesh
            position={[0, 0.635, 1.725]}
            geometry={geos.tailgateGeo}
            material={paintMat}
            castShadow
            receiveShadow
          />
          <mesh position={[0.52, 0.80, 1.758]} material={mats.chromeMat}>
            <boxGeometry args={[0.08, 0.025, 0.018]} />
          </mesh>

          <mesh position={[-0.45, 0.52, 1.762]}>
            <planeGeometry args={[0.36, 0.085]} />
            <meshStandardMaterial map={plateTex} roughness={0.32} />
          </mesh>

          {/* Recessed Multi-Chamber Rear Tail Lamps (reactive brake + turn indicators on both sides) */}
          {[-0.64, 0.64].map((tx, idx) => (
            <group key={idx} position={[tx, 0.60, 1.758]}>
              <mesh material={mats.matteRubberMat}>
                <boxGeometry args={[0.098, 0.214, 0.026]} />
              </mesh>
              <mesh position={[0, 0.04, 0.015]} material={mats.brakeLampMat}>
                <boxGeometry args={[0.074, 0.10, 0.01]} />
              </mesh>
              <mesh
                position={[0, -0.055, 0.015]}
                material={tx < 0 ? mats.leftIndicatorMat : mats.rightIndicatorMat}
              >
                <boxGeometry args={[0.074, 0.055, 0.01]} />
              </mesh>
            </group>
          ))}

          {/* Dual Rear Reverse Lamps (left & right lower corners) */}
          {[-0.45, 0.45].map((rx, idx) => (
            <mesh key={`rev-${idx}`} position={[rx, 0.42, 1.758]} material={mats.reverseLampMat}>
              <boxGeometry args={[0.086, 0.046, 0.02]} />
            </mesh>
          ))}

          {/* Center High-Mount LED Stop Lamp (CHMSL) above spare carrier */}
          <mesh position={[0.14, 1.12, 1.85]} material={mats.powderSteelMat}>
            <boxGeometry args={[0.18, 0.032, 0.03]} />
          </mesh>
          <mesh position={[0.14, 1.12, 1.868]} material={mats.brakeLampMat}>
            <boxGeometry args={[0.155, 0.018, 0.008]} />
          </mesh>

          {/* Matching Lathe-Sculpted Full-Size Spare AT Wheel on Tailgate */}
          <group position={[0.14, 0.72, 1.88]} rotation={[0, -Math.PI / 2, 0]}>
            <mesh geometry={geos.spareTireGeo} material={mats.tireMat} castShadow />
            <mesh geometry={geos.rimDishGeo} material={mats.rimDishMat} scale={[0.92, 0.92, 0.92]} />
            <mesh geometry={geos.rimChromeGeo} material={mats.chromeMat} scale={[0.92, 0.92, 0.92]} />
          </group>

          {/* Pressed-Steel Olive Jerrycan with X-Ribbing, Retention Strap & Spout */}
          <group position={[-0.44, 0.72, 1.84]}>
            <mesh castShadow>
              <boxGeometry args={[0.24, 0.34, 0.14]} />
              <meshStandardMaterial color="#384333" metalness={0.44} roughness={0.52} />
            </mesh>
            <mesh position={[0, 0, 0]} material={mats.powderSteelMat}>
              <boxGeometry args={[0.252, 0.024, 0.152]} />
            </mesh>
            <mesh position={[0, 0.02, 0.072]} rotation={[0, 0, 0.68]}>
              <boxGeometry args={[0.18, 0.014, 0.012]} />
              <meshStandardMaterial color="#2c3628" metalness={0.45} roughness={0.5} />
            </mesh>
            <mesh position={[0, 0.02, 0.072]} rotation={[0, 0, -0.68]}>
              <boxGeometry args={[0.18, 0.014, 0.012]} />
              <meshStandardMaterial color="#2c3628" metalness={0.45} roughness={0.5} />
            </mesh>
            <mesh position={[0.05, 0.18, 0.02]} material={mats.powderSteelMat}>
              <cylinderGeometry args={[0.022, 0.022, 0.03, 10]} />
            </mesh>
          </group>
        </group>
      </group>

      {/* LIVE ARTICULATING SOLID FRONT & REAR AXLES + STEERING TIE-ROD */}
      <group ref={frontAxleRef} position={[0, JEEP_WHEEL_MOUNTS[0][1] + JEEP_EQ_SUSP_OFFSET, -1.19]}>
        <mesh rotation={[0, 0, Math.PI / 2]} material={mats.powderSteelMat}>
          <cylinderGeometry args={[0.035, 0.035, 1.38, 12]} />
        </mesh>
        <mesh position={[0.14, 0, 0]} material={mats.powderSteelMat}>
          <sphereGeometry args={[0.095, 14, 12]} />
        </mesh>
        <mesh position={[0, 0.028, 0.08]} rotation={[0, 0, Math.PI / 2]} material={mats.brushedMetalMat}>
          <cylinderGeometry args={[0.012, 0.012, 1.24, 8]} />
        </mesh>
      </group>

      <group ref={rearAxleRef} position={[0, JEEP_WHEEL_MOUNTS[2][1] + JEEP_EQ_SUSP_OFFSET, 1.19]}>
        <mesh rotation={[0, 0, Math.PI / 2]} material={mats.powderSteelMat}>
          <cylinderGeometry args={[0.037, 0.037, 1.38, 12]} />
        </mesh>
        <mesh position={[0.06, 0, 0]} material={mats.powderSteelMat}>
          <sphereGeometry args={[0.102, 14, 12]} />
        </mesh>
      </group>

      {/* FOUR ARTICULATED LATHE AT WHEELS, 5-SLOT DEEP-DISH RIMS, SLOTTED BRAKE DISCS & CALIPERS */}
      {JEEP_WHEEL_MOUNTS.map((pos, idx) => {
        const isLeft = idx % 2 === 0;
        const isFront = idx < 2;
        return (
          <group
            key={idx}
            ref={(el) => {
              wheelMountRefs.current[idx] = el;
            }}
            position={[pos[0], pos[1] + JEEP_EQ_SUSP_OFFSET, pos[2]]}
          >
            <group
              ref={(el) => {
                wheelSteerRefs.current[idx] = el;
              }}
            >
              <group rotation={[0, isLeft ? Math.PI : 0, 0]}>
                <mesh geometry={geos.caliperGeo} material={mats.caliperMat} />
              </group>

              <group
                ref={(el) => {
                  wheelSpinRefs.current[idx] = el;
                }}
              >
                <mesh
                  geometry={geos.tireCarcassGeo}
                  material={mats.tireMat}
                  castShadow
                  receiveShadow
                />

                <group rotation={[0, isLeft ? Math.PI : 0, 0]}>
                  <mesh geometry={geos.brakeDiscGeo} material={mats.brakeDiscMat} />
                  <mesh geometry={geos.rimDishGeo} material={mats.rimDishMat} />
                  <mesh geometry={geos.rimChromeGeo} material={mats.chromeMat} />
                  <mesh
                    position={[JEEP_TIRE_WIDTH * 0.44, 0, 0]}
                    rotation={[0, 0, Math.PI / 2]}
                    material={isFront ? mats.chromeMat : mats.powderSteelMat}
                  >
                    <cylinderGeometry args={[0.048, 0.056, isFront ? 0.062 : 0.036, 14]} />
                  </mesh>
                  {isFront && (
                    <mesh position={[JEEP_TIRE_WIDTH * 0.56, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                      <cylinderGeometry args={[0.034, 0.034, 0.02, 10]} />
                      <meshStandardMaterial color="#991b1b" metalness={0.5} roughness={0.35} />
                    </mesh>
                  )}
                </group>
              </group>
            </group>
          </group>
        );
      })}
    </group>
  );
}
