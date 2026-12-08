'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import type { GraphicsQuality, VehicleTelemetry } from '@/src/types/game';
import {
  FOG_BASE_COLOR,
  SKY_BG_COLOR,
  SUN_DIR,
  SUN_OFFSET,
} from '@/src/world/atmosphere';

interface SkyAndLightingProps {
  telemetryRef: React.MutableRefObject<VehicleTelemetry | null>;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  graphicsQuality: GraphicsQuality;
  isMobile?: boolean;
  isSoftwareGl?: boolean;
  adaptiveDetailRef?: React.MutableRefObject<0 | 1 | 2>;
}

const _sunRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUN_DIR).normalize();
const _sunUp = new THREE.Vector3().crossVectors(SUN_DIR, _sunRight).normalize();
const _targetPos = new THREE.Vector3();
const SHADOW_FRUSTUM_HALF_DESKTOP = 62;
const SHADOW_FRUSTUM_HALF_MOBILE = 46;

const SKY_VERT = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vWorldDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uSunDir;
  uniform float uTime;
  uniform float uCloudDetail;
  varying vec3 vWorldDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbmClouds(vec2 p) {
    float val = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      val += amp * vnoise(p);
      p = rot * p * 2.04 + vec2(11.3, 7.1);
      amp *= 0.5;
    }
    return val;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float elev = clamp(dir.y, 0.0, 1.0);
    float sunDot = max(dot(dir, uSunDir), 0.0);

    // 4-stop Himalayan Rayleigh zenith-to-horizon gradient
    vec3 zenithCol = vec3(0.08, 0.27, 0.59);
    vec3 upperMidCol = vec3(0.24, 0.52, 0.81);
    vec3 lowerSkyCol = vec3(0.55, 0.75, 0.90);
    vec3 horizonCool = vec3(0.69, 0.80, 0.88);
    vec3 horizonWarm = vec3(0.95, 0.83, 0.67);

    vec3 sky = mix(horizonCool, lowerSkyCol, smoothstep(0.0, 0.14, elev));
    sky = mix(sky, upperMidCol, smoothstep(0.09, 0.44, elev));
    sky = mix(sky, zenithCol, smoothstep(0.34, 0.92, elev));

    // Synchronized horizon atmospheric Mie glow & solar halo
    float sunAzimuthGlow = pow(sunDot, 2.0) * pow(1.0 - elev, 2.6);
    sky = mix(sky, horizonWarm, clamp(sunAzimuthGlow * 0.72, 0.0, 0.68));

    float sunHalo = pow(sunDot, 10.0) * 0.24 + pow(sunDot, 84.0) * 0.62;
    sky += vec3(1.0, 0.86, 0.62) * sunHalo;
    float godRayShaft = pow(sunDot, 28.0) * (1.0 - elev * 0.55) * 0.16;
    sky += vec3(0.98, 0.90, 0.76) * godRayShaft;

    float sunDisc = smoothstep(0.99945, 0.99985, sunDot);
    sky += vec3(1.85, 1.58, 1.24) * sunDisc;

    // 1. High-altitude wispy cirrus streaks (sheared upper-troposphere wind layer)
    if (dir.y > 0.025) {
      vec2 cirrusUV = dir.xz / (dir.y + 0.24);
      vec2 cirrusShear = mat2(0.88, -0.47, 0.47, 0.88) * (cirrusUV * vec2(0.42, 1.48));
      vec2 cirrusDrift = vec2(uTime * 0.005, uTime * 0.002);
      float cWarp = vnoise(cirrusShear * 0.9 + cirrusDrift) * 0.55;
      float cirrusNoise = vnoise(cirrusShear * 1.8 + cirrusDrift + vec2(cWarp, -cWarp * 0.6));
      float cirrusMask = smoothstep(0.56, 0.86, cirrusNoise) * smoothstep(0.025, 0.26, dir.y);
      vec3 cirrusCol = mix(vec3(0.92, 0.94, 0.97), vec3(1.0, 0.91, 0.78), pow(sunDot, 2.2) * 0.55);
      sky = mix(sky, cirrusCol, cirrusMask * 0.26);
    }

    // 2. Sculpted mid-altitude cumulus formations with warm tops, cool undersides & silver linings
    if (dir.y > 0.012) {
      vec2 cloudUV = dir.xz / (dir.y + 0.14);
      vec2 windOffset = vec2(uTime * 0.012, uTime * 0.005);

      float warp = uCloudDetail > 0.5 ? (vnoise(cloudUV * 0.45 + windOffset * 0.6) - 0.5) * 0.35 : 0.0;
      vec2 pCloud = cloudUV * 0.78 + windOffset + vec2(warp, -warp * 0.7);
      float baseNoise = fbmClouds(pCloud);
      float detailNoise = uCloudDetail > 0.5
        ? vnoise(cloudUV * 3.1 + windOffset * 1.8) * 0.14
        : 0.0;
      float rawDensity = baseNoise + detailNoise;
      float density = smoothstep(0.47, 0.79, rawDensity);

      float shadowNoise = fbmClouds(pCloud + uSunDir.xz * 0.13);
      float selfShadow = clamp(0.62 + (baseNoise - shadowNoise) * 2.9, 0.0, 1.0);
      float sunForward = pow(sunDot, 2.4);

      vec3 cloudShadowCol = mix(vec3(0.46, 0.57, 0.70), vec3(0.60, 0.65, 0.72), sunForward * 0.45);
      vec3 cloudLitCol = mix(vec3(0.97, 0.97, 0.96), vec3(1.0, 0.89, 0.71), sunForward * 0.68);
      vec3 cloudCol = mix(cloudShadowCol, cloudLitCol, selfShadow);

      // Subtle silver-lining rim glow on thin cloud edges near the sun
      float edgeRim = smoothstep(0.42, 0.58, rawDensity) * (1.0 - smoothstep(0.58, 0.82, rawDensity));
      cloudCol += vec3(1.0, 0.91, 0.75) * edgeRim * pow(sunDot, 3.8) * 0.45;

      // Perspective horizon fade blends distant clouds softly into horizon haze
      float horizonFade = smoothstep(0.012, 0.21, dir.y);
      vec3 distantCloudTarget = mix(horizonCool, horizonWarm, pow(sunDot, 2.0) * 0.68);
      cloudCol = mix(distantCloudTarget, cloudCol, smoothstep(0.012, 0.16, dir.y));
      sky = mix(sky, cloudCol, density * horizonFade * 0.86);
    }

    // Subtle luminous haze band right along horizon line for seamless mountain-to-sky blending
    float horizonBand = exp(-abs(dir.y) * 24.0);
    vec3 horizonHaze = mix(horizonCool, horizonWarm, pow(sunDot, 2.0) * 0.66);
    sky = mix(sky, horizonHaze, horizonBand * 0.46);

    // Sub-horizon valley mist blend
    if (dir.y < 0.0) {
      sky = mix(horizonHaze, vec3(0.56, 0.67, 0.72), smoothstep(0.0, -0.26, dir.y));
    }

    gl_FragColor = vec4(sky, 1.0);
  }
`;

export default function SkyAndLighting({
  telemetryRef,
  shadowsEnabled,
  shadowMapSize,
  graphicsQuality,
  isMobile = false,
  isSoftwareGl = false,
  adaptiveDetailRef,
}: SkyAndLightingProps) {
  const shadowFrustumHalf = isMobile
    ? SHADOW_FRUSTUM_HALF_MOBILE
    : SHADOW_FRUSTUM_HALF_DESKTOP;
  const domeRef = useRef<THREE.Mesh>(null);
  const sunRef = useRef<THREE.DirectionalLight>(null);
  const targetRef = useRef<THREE.Object3D>(null);
  const skyMatRef = useRef<THREE.ShaderMaterial | null>(null);

  const skyMaterial = useMemo(() => {
    return new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: {
        uSunDir: { value: SUN_DIR.clone() },
        uTime: { value: 0 },
        uCloudDetail: { value: 1 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
    });
  }, []);

  useEffect(() => {
    skyMatRef.current = skyMaterial;
    return () => {
      skyMatRef.current = null;
      skyMaterial.dispose();
    };
  }, [skyMaterial]);

  useEffect(() => {
    const mat = skyMatRef.current;
    if (mat) {
      mat.uniforms.uCloudDetail.value =
        graphicsQuality === 'low' || (isMobile && graphicsQuality !== 'ultra') ? 0 : 1;
    }
  }, [graphicsQuality, isMobile]);

  useEffect(() => {
    const sun = sunRef.current;
    const targetObj = targetRef.current;
    if (sun && targetObj) {
      sun.target = targetObj;
    }
  }, []);

  const lastSnapRef = useRef<{ x: number; y: number; z: number } | null>(null);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const mat = skyMatRef.current;
    if (mat) {
      mat.uniforms.uTime.value += dt;
      const adaptiveLevel = adaptiveDetailRef ? adaptiveDetailRef.current : 0;
      const wantDetail =
        graphicsQuality === 'low' ||
        (isMobile && graphicsQuality !== 'ultra') ||
        adaptiveLevel >= 1
          ? 0
          : 1;
      if (mat.uniforms.uCloudDetail.value !== wantDetail) {
        mat.uniforms.uCloudDetail.value = wantDetail;
      }
    }

    const tel = telemetryRef.current;
    const cx = tel ? tel.position[0] : 0;
    const cy = tel ? tel.position[1] : 10;
    const cz = tel ? tel.position[2] : 0;

    if (domeRef.current) {
      domeRef.current.position.set(cx, 0, cz);
    }

    const sun = sunRef.current;
    const targetObj = targetRef.current;
    if (sun && targetObj) {
      // Texel-snap the orthographic shadow frustum in light view space to eliminate foliage/edge shadow swimming
      const texelSize = (shadowFrustumHalf * 2) / Math.max(256, shadowMapSize);
      _targetPos.set(cx, cy, cz);
      const projR = Math.round(_targetPos.dot(_sunRight) / texelSize) * texelSize;
      const projU = Math.round(_targetPos.dot(_sunUp) / texelSize) * texelSize;
      const projD = _targetPos.dot(SUN_DIR);

      const snappedX =
        _sunRight.x * projR + _sunUp.x * projU + SUN_DIR.x * projD;
      const snappedY =
        _sunRight.y * projR + _sunUp.y * projU + SUN_DIR.y * projD;
      const snappedZ =
        _sunRight.z * projR + _sunUp.z * projU + SUN_DIR.z * projD;

      const prev = lastSnapRef.current;
      if (
        !prev ||
        Math.abs(prev.x - snappedX) > 1e-4 ||
        Math.abs(prev.y - snappedY) > 1e-4 ||
        Math.abs(prev.z - snappedZ) > 1e-4
      ) {
        lastSnapRef.current = { x: snappedX, y: snappedY, z: snappedZ };
        targetObj.position.set(snappedX, snappedY, snappedZ);
        targetObj.updateMatrixWorld();
        sun.position.set(
          snappedX + SUN_OFFSET.x,
          snappedY + SUN_OFFSET.y,
          snappedZ + SUN_OFFSET.z,
        );
        sun.updateMatrixWorld();
      }
    }
  }, 0);

  const fogDensity =
    graphicsQuality === 'low'
      ? 0.00046
      : graphicsQuality === 'ultra'
        ? 0.00028
        : 0.00034;

  return (
    <>
      <color attach="background" args={[SKY_BG_COLOR]} />
      <fogExp2 attach="fog" args={[FOG_BASE_COLOR, fogDensity]} />

      {/* Custom Procedural GLSL Atmospheric Sky & Two-Layer Cloud Dome */}
      <mesh ref={domeRef} material={skyMaterial} renderOrder={-10} frustumCulled={false}>
        <sphereGeometry
          args={[
            2800,
            isMobile || graphicsQuality === 'low' ? 24 : 48,
            isMobile || graphicsQuality === 'low' ? 16 : 32,
          ]}
        />
      </mesh>

      {/* Balanced Late-Afternoon Sky & Sun IBL Reflection Dome */}
      <Environment
        resolution={
          isSoftwareGl || graphicsQuality === 'low'
            ? 64
            : isMobile || graphicsQuality === 'medium'
              ? 128
              : 256
        }
        frames={1}
        environmentIntensity={0.92}
      >
        <color attach="background" args={['#91bae0']} />
        <Lightformer
          form="circle"
          intensity={3.65}
          color="#ffeac7"
          position={[14, 7, -11]}
          rotation={[Math.PI / 3, -Math.PI / 4, 0]}
          scale={[11, 11, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.7}
          color="#b5d9fb"
          position={[0, 10, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[28, 28, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.38}
          color="#f7dfc4"
          position={[-10, 3, -6]}
          rotation={[0, Math.PI / 2.5, 0]}
          scale={[22, 5, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.18}
          color="#9cc5ef"
          position={[10, 4, 6]}
          rotation={[0, -Math.PI / 2, 0]}
          scale={[20, 7, 1]}
        />
        <Lightformer
          form="ring"
          intensity={0.78}
          color="#465c34"
          position={[0, -5, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[30, 30, 1]}
        />
      </Environment>

      {/* Cool Himalayan Sky / Deep Forest Valley Ground Ambient Balance */}
      <hemisphereLight args={['#bcdcf7', '#445432', 0.82]} />

      {/* Cool Sky Fill for Shaded Terrain Faces, Trunks & Boulders */}
      <directionalLight
        position={[-96, 44, 82]}
        color="#84b7eb"
        intensity={0.47}
      />

      {/* Restrained Valley Ground Bounce */}
      <directionalLight
        position={[-40, -34, 34]}
        color="#677740"
        intensity={0.20}
      />

      {/* Warm Late-Afternoon Key Sunlight with Softened Consistent Shadows */}
      <object3D ref={targetRef} />
      <directionalLight
        ref={sunRef}
        color="#ffe8c6"
        intensity={2.80}
        castShadow={shadowsEnabled}
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-camera-near={8}
        shadow-camera-far={280}
        shadow-camera-left={-shadowFrustumHalf}
        shadow-camera-right={shadowFrustumHalf}
        shadow-camera-top={shadowFrustumHalf}
        shadow-camera-bottom={-shadowFrustumHalf}
        shadow-bias={-0.00024}
        shadow-normalBias={0.024}
        shadow-radius={isMobile ? 1.8 : 2.5}
      />
    </>
  );
}
