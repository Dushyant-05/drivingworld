'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import type { GraphicsQuality, VehicleTelemetry } from '@/src/types/game';

interface SkyAndLightingProps {
  telemetryRef: React.MutableRefObject<VehicleTelemetry | null>;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  graphicsQuality: GraphicsQuality;
  isMobile?: boolean;
}

// Golden afternoon sun angle (lower on horizon for dramatic Assam valley shadows & rim highlights)
const SUN_OFFSET = new THREE.Vector3(110, 48, -94);
const SUN_DIR = SUN_OFFSET.clone().normalize();
const _sunRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUN_DIR).normalize();
const _sunUp = new THREE.Vector3().crossVectors(SUN_DIR, _sunRight).normalize();
const _targetPos = new THREE.Vector3();
const SHADOW_FRUSTUM_HALF_DESKTOP = 66;
const SHADOW_FRUSTUM_HALF_MOBILE = 50;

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

    // Crisp Eastern Himalayan Rayleigh zenith-to-horizon gradient with golden hour warmth
    vec3 zenithCol = vec3(0.10, 0.34, 0.68);
    vec3 midSkyCol = vec3(0.39, 0.64, 0.86);
    vec3 horizonCool = vec3(0.76, 0.85, 0.91);
    vec3 horizonWarm = vec3(0.99, 0.84, 0.65);

    vec3 sky = mix(horizonCool, midSkyCol, pow(elev, 0.40));
    sky = mix(sky, zenithCol, smoothstep(0.15, 0.84, elev));

    // Mie forward-scattering golden afternoon glow, crepuscular god-ray halo & solar disc
    float horizonGlow = pow(1.0 - elev, 3.2) * pow(sunDot, 2.2);
    sky = mix(sky, horizonWarm, clamp(horizonGlow * 0.84, 0.0, 0.72));

    float sunHalo = pow(sunDot, 12.0) * 0.42 + pow(sunDot, 110.0) * 0.85;
    sky += vec3(1.0, 0.88, 0.65) * sunHalo;
    float godRayShaft = pow(max(0.0, dot(dir, uSunDir)), 32.0) * 0.28;
    sky += vec3(0.98, 0.92, 0.80) * godRayShaft;

    float sunDisc = smoothstep(0.99952, 0.99986, sunDot);
    sky += vec3(2.2, 1.9, 1.5) * sunDisc;

    // Animated volumetric-style FBM cumulus cloud canopy with silver rims
    if (dir.y > 0.015) {
      vec2 cloudUV = dir.xz / (dir.y + 0.14);
      vec2 windOffset = vec2(uTime * 0.014, uTime * 0.006);

      float baseNoise = fbmClouds(cloudUV * 0.82 + windOffset);
      float detailNoise = uCloudDetail > 0.5
        ? vnoise(cloudUV * 3.4 + windOffset * 1.9) * 0.16
        : 0.0;
      float density = smoothstep(0.46, 0.78, baseNoise + detailNoise);

      float shadowNoise = fbmClouds(cloudUV * 0.82 + windOffset + uSunDir.xz * 0.12);
      float litFactor = clamp(0.65 + (baseNoise - shadowNoise) * 2.8 + pow(sunDot, 3.0) * 0.48, 0.0, 1.0);

      vec3 cloudDark = vec3(0.55, 0.64, 0.75);
      vec3 cloudLit = mix(vec3(0.98, 0.98, 0.97), vec3(1.0, 0.92, 0.76), pow(sunDot, 2.2) * 0.72);
      vec3 cloudCol = mix(cloudDark, cloudLit, litFactor);

      float horizonFade = smoothstep(0.015, 0.24, dir.y);
      sky = mix(sky, cloudCol, density * horizonFade * 0.88);
    }

    // Sub-horizon earth mist blend
    if (dir.y < 0.0) {
      sky = mix(horizonCool, vec3(0.62, 0.70, 0.70), smoothstep(0.0, -0.25, dir.y));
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

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const mat = skyMatRef.current;
    if (mat) {
      mat.uniforms.uTime.value += dt;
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

      targetObj.position.set(snappedX, snappedY, snappedZ);
      targetObj.updateMatrixWorld();
      sun.position.set(
        snappedX + SUN_OFFSET.x,
        snappedY + SUN_OFFSET.y,
        snappedZ + SUN_OFFSET.z,
      );
      sun.updateMatrixWorld();
    }
  }, 0);

  const fogDensity =
    graphicsQuality === 'low'
      ? 0.00062
      : graphicsQuality === 'ultra'
        ? 0.00035
        : 0.00042;

  return (
    <>
      <color attach="background" args={['#bce2f0']} />
      <fogExp2 attach="fog" args={['#c4dbe6', fogDensity]} />

      {/* Custom Procedural GLSL Atmospheric Sky & Volumetric-Style FBM Cloud Dome */}
      <mesh ref={domeRef} material={skyMaterial} renderOrder={-10} frustumCulled={false}>
        <sphereGeometry args={[2800, 48, 32]} />
      </mesh>

      {/* Warm golden-afternoon IBL reflection dome */}
      <Environment
        resolution={
          isMobile
            ? graphicsQuality === 'low' || graphicsQuality === 'medium'
              ? 64
              : 128
            : graphicsQuality === 'low'
              ? 128
              : graphicsQuality === 'ultra'
                ? 512
                : 256
        }
        frames={1}
        environmentIntensity={1.05}
      >
        <color attach="background" args={['#9fc4e8']} />
        <Lightformer
          form="circle"
          intensity={4.2}
          color="#fff3d6"
          position={[14, 7, -12]}
          rotation={[Math.PI / 3, -Math.PI / 4, 0]}
          scale={[12, 12, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.9}
          color="#c4e2ff"
          position={[0, 10, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[28, 28, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.5}
          color="#fae2cc"
          position={[-10, 3, -6]}
          rotation={[0, Math.PI / 2.5, 0]}
          scale={[22, 5, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.25}
          color="#b0d2f6"
          position={[10, 4, 6]}
          rotation={[0, -Math.PI / 2, 0]}
          scale={[20, 7, 1]}
        />
        <Lightformer
          form="ring"
          intensity={1.0}
          color="#52703c"
          position={[0, -5, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[30, 30, 1]}
        />
      </Environment>

      {/* Luminous Sky / Lush Subtropical Valley Ground Fill */}
      <hemisphereLight args={['#dceefb', '#566b3d', 1.05]} />

      {/* Subtle Cool Sky Bounce for Shaded Faces */}
      <directionalLight
        position={[-90, 38, 85]}
        color="#a8ccf2"
        intensity={0.48}
      />

      {/* Upward Diffuse Ground Bounce from Vast Green-Gold Valley Plains */}
      <directionalLight
        position={[-44, -38, 38]}
        color="#788f4e"
        intensity={0.32}
      />

      {/* Golden Afternoon Key Sunlight with Softened Penumbra Shadows */}
      <object3D ref={targetRef} />
      <directionalLight
        ref={sunRef}
        color="#fff4e0"
        intensity={3.15}
        castShadow={shadowsEnabled}
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-camera-near={8}
        shadow-camera-far={260}
        shadow-camera-left={-shadowFrustumHalf}
        shadow-camera-right={shadowFrustumHalf}
        shadow-camera-top={shadowFrustumHalf}
        shadow-camera-bottom={-shadowFrustumHalf}
        shadow-bias={-0.0003}
        shadow-normalBias={0.032}
        shadow-radius={isMobile ? 1.4 : 2.4}
      />
    </>
  );
}
