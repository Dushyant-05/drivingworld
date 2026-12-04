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
}

// Golden afternoon sun angle (lower on horizon for dramatic Assam valley shadows & rim highlights)
const SUN_OFFSET = new THREE.Vector3(110, 48, -94);
const SUN_DIR = SUN_OFFSET.clone().normalize();
const _sunRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUN_DIR).normalize();
const _sunUp = new THREE.Vector3().crossVectors(SUN_DIR, _sunRight).normalize();
const _targetPos = new THREE.Vector3();
const SHADOW_FRUSTUM_HALF = 54;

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

    // Rayleigh zenith-to-horizon gradient
    vec3 zenithCol = vec3(0.16, 0.39, 0.69);
    vec3 midSkyCol = vec3(0.47, 0.67, 0.86);
    vec3 horizonCool = vec3(0.796, 0.859, 0.894);
    vec3 horizonWarm = vec3(0.97, 0.84, 0.68);

    vec3 sky = mix(horizonCool, midSkyCol, pow(elev, 0.42));
    sky = mix(sky, zenithCol, smoothstep(0.18, 0.88, elev));

    // Mie forward-scattering golden afternoon glow & solar disc
    float horizonGlow = pow(1.0 - elev, 3.2) * pow(sunDot, 2.0);
    sky = mix(sky, horizonWarm, clamp(horizonGlow * 0.85, 0.0, 0.72));

    float sunHalo = pow(sunDot, 10.0) * 0.38 + pow(sunDot, 96.0) * 0.75;
    sky += vec3(1.0, 0.87, 0.66) * sunHalo;
    float sunDisc = smoothstep(0.99945, 0.99982, sunDot);
    sky += vec3(2.2, 1.9, 1.45) * sunDisc;

    // Animated volumetric-style FBM cumulus cloud canopy
    if (dir.y > 0.015) {
      vec2 cloudUV = dir.xz / (dir.y + 0.14);
      vec2 windOffset = vec2(uTime * 0.014, uTime * 0.006);

      float baseNoise = fbmClouds(cloudUV * 0.82 + windOffset);
      float detailNoise = uCloudDetail > 0.5
        ? vnoise(cloudUV * 3.4 + windOffset * 1.9) * 0.16
        : 0.0;
      float density = smoothstep(0.47, 0.78, baseNoise + detailNoise);

      // Sunlit silver-gold rim vs shaded slate cloud base
      float shadowNoise = fbmClouds(cloudUV * 0.82 + windOffset + uSunDir.xz * 0.12);
      float litFactor = clamp(0.65 + (baseNoise - shadowNoise) * 2.6 + pow(sunDot, 3.0) * 0.45, 0.0, 1.0);

      vec3 cloudDark = vec3(0.56, 0.63, 0.72);
      vec3 cloudLit = mix(vec3(0.97, 0.96, 0.94), vec3(1.0, 0.90, 0.74), pow(sunDot, 2.2) * 0.75);
      vec3 cloudCol = mix(cloudDark, cloudLit, litFactor);

      float horizonFade = smoothstep(0.015, 0.24, dir.y);
      sky = mix(sky, cloudCol, density * horizonFade * 0.88);
    }

    // Sub-horizon earth mist blend
    if (dir.y < 0.0) {
      sky = mix(horizonCool, vec3(0.62, 0.69, 0.68), smoothstep(0.0, -0.25, dir.y));
    }

    gl_FragColor = vec4(sky, 1.0);
  }
`;

export default function SkyAndLighting({
  telemetryRef,
  shadowsEnabled,
  shadowMapSize,
  graphicsQuality,
}: SkyAndLightingProps) {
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
      mat.uniforms.uCloudDetail.value = graphicsQuality === 'low' ? 0 : 1;
    }
  }, [graphicsQuality]);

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
      const texelSize = (SHADOW_FRUSTUM_HALF * 2) / Math.max(256, shadowMapSize);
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

  const fogDensity = graphicsQuality === 'low' ? 0.00072 : 0.00052;

  return (
    <>
      <color attach="background" args={['#cbdbe4']} />
      <fogExp2 attach="fog" args={['#cbdbe4', fogDensity]} />

      {/* Custom Procedural GLSL Atmospheric Sky & Volumetric-Style FBM Cloud Dome */}
      <mesh ref={domeRef} material={skyMaterial} renderOrder={-10} frustumCulled={false}>
        <sphereGeometry args={[2800, 48, 32]} />
      </mesh>

      {/* Warm golden-afternoon Forza-inspired IBL reflection dome */}
      <Environment
        resolution={graphicsQuality === 'low' ? 128 : 256}
        frames={1}
        environmentIntensity={0.92}
      >
        <color attach="background" args={['#8fb6db']} />
        <Lightformer
          form="circle"
          intensity={3.6}
          color="#ffe3b3"
          position={[14, 7, -12]}
          rotation={[Math.PI / 3, -Math.PI / 4, 0]}
          scale={[10, 10, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.7}
          color="#b8d9f8"
          position={[0, 10, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[26, 26, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.35}
          color="#f7dec0"
          position={[-10, 3, -6]}
          rotation={[0, Math.PI / 2.5, 0]}
          scale={[20, 4, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.1}
          color="#9fc4e8"
          position={[10, 4, 6]}
          rotation={[0, -Math.PI / 2, 0]}
          scale={[18, 6, 1]}
        />
        <Lightformer
          form="ring"
          intensity={0.85}
          color="#466134"
          position={[0, -5, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[28, 28, 1]}
        />
      </Environment>

      {/* Luminous Sky / Lush Subtropical Valley Ground Fill */}
      <hemisphereLight args={['#b8dcfa', '#546636', 0.96]} />

      {/* Subtle Sky Bounce for Shaded Faces */}
      <directionalLight
        position={[-90, 38, 85]}
        color="#9ec2e8"
        intensity={0.38}
      />

      {/* Upward Diffuse Ground Bounce from Vast Green-Gold Valley Plains */}
      <directionalLight
        position={[-44, -38, 38]}
        color="#697a42"
        intensity={0.22}
      />

      {/* Golden Afternoon Key Sunlight with Softened Penumbra Shadows */}
      <object3D ref={targetRef} />
      <directionalLight
        ref={sunRef}
        color="#ffeed4"
        intensity={2.75}
        castShadow={shadowsEnabled}
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-camera-near={8}
        shadow-camera-far={260}
        shadow-camera-left={-SHADOW_FRUSTUM_HALF}
        shadow-camera-right={SHADOW_FRUSTUM_HALF}
        shadow-camera-top={SHADOW_FRUSTUM_HALF}
        shadow-camera-bottom={-SHADOW_FRUSTUM_HALF}
        shadow-bias={-0.00035}
        shadow-normalBias={0.038}
        shadow-radius={2.0}
      />
    </>
  );
}
