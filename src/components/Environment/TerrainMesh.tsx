'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import type { GraphicsQuality, VehicleTelemetry } from '@/src/types/game';
import {
  RIVER_WATER_Y,
  getMainRiverCenterZ,
  getMainRiverHalfWidth,
  getStreamCenterX,
  getStreamHalfWidth,
} from '@/src/world/riverMath';
import {
  WORLD_BOUNDS,
  type IncrementalTerrainChunkBuilder,
  buildTerrainChunkGeometry,
  createIncrementalTerrainChunkBuilder,
  stepIncrementalTerrainChunkBuilder,
} from '@/src/world/terrainGeometry';
import {
  ASSAM_PONDS,
  type PondDescriptor,
  fbm2D,
  getTerrainHeight,
} from '@/src/world/terrainMath';
import { getWorldPropsData } from '@/src/world/worldData';
import { createTerrainTextureSet } from '@/src/systems/proceduralTextures';
import { ATMOS_HAZE_GLSL_PARS } from '@/src/world/atmosphere';

interface TerrainMeshProps {
  telemetryRef: React.MutableRefObject<VehicleTelemetry | null>;
  graphicsQuality?: GraphicsQuality;
  isMobile?: boolean;
  adaptiveDetailRef?: React.MutableRefObject<0 | 1 | 2>;
}

const MAX_CACHED_CHUNKS = 30;

interface WaterObstacle {
  x: number;
  z: number;
  radius: number;
  strength: number;
}

function collectWaterObstacles(): WaterObstacle[] {
  const props = getWorldPropsData();
  const obs: WaterObstacle[] = [];

  for (let i = 0; i < props.rocks.length; i++) {
    const r = props.rocks[i];
    if (r.position[1] <= RIVER_WATER_Y + 0.9) {
      const rad = Math.max(r.scale[0], r.scale[2]) * 1.15;
      obs.push({
        x: r.position[0],
        z: r.position[2],
        radius: Math.max(1.2, rad),
        strength: 0.92,
      });
    }
  }

  for (let i = 0; i < props.bridgePiers.length; i++) {
    const p = props.bridgePiers[i];
    obs.push({
      x: p.position[0],
      z: p.position[2],
      radius: Math.max(2.8, p.width * 0.42),
      strength: 0.78,
    });
  }

  return obs;
}

function sampleObstacleTurbulence(x: number, z: number, obstacles: WaterObstacle[]): number {
  let maxWake = 0;
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    const dx = x - o.x;
    const dz = z - o.z;
    const reach = o.radius + 5.2;
    const dSq = dx * dx + dz * dz;
    if (dSq >= reach * reach) continue;
    const d = Math.sqrt(dSq);
    const t = Math.max(0, Math.min(1, 1 - (d - o.radius * 0.35) / (reach - o.radius * 0.35)));
    const wake = t * t * (3 - 2 * t) * o.strength;
    if (wake > maxWake) maxWake = wake;
  }
  return maxWake;
}

function buildRiverRibbonGeometry(): THREE.BufferGeometry {
  const vertices: number[] = [];
  const uvs: number[] = [];
  const meta: number[] = [];
  const indices: number[] = [];

  const obstacles = collectWaterObstacles();

  // 1. Main winding Assam River ribbon (West -> East across entire 3.2km valley)
  // uv.x = downstream arc-length flow coordinate, uv.y = cross-channel 0..1 (0 & 1 = banks, 0.5 = deep channel)
  // aWaterMeta = vec4(flowSpeed, turbulence, channelWidthNorm, depthNorm)
  const mainSteps = 220;
  const crossSegs = 4;
  const crossVerts = crossSegs + 1;
  const xMin = WORLD_BOUNDS.minX - 100;
  const xMax = WORLD_BOUNDS.maxX + 100;
  let accumMain = 0;
  let prevMainX = xMin;
  let prevMainZ = getMainRiverCenterZ(xMin);

  for (let i = 0; i <= mainSteps; i++) {
    const t = i / mainSteps;
    const x = xMin + t * (xMax - xMin);
    const zc = getMainRiverCenterZ(x);
    if (i > 0) {
      accumMain += Math.hypot(x - prevMainX, zc - prevMainZ);
    }
    prevMainX = x;
    prevMainZ = zc;

    const rawHw = getMainRiverHalfWidth(x);
    const hw = rawHw + 3.6;

    // Bend curvature & channel constriction increase local current speed and subtle riffles
    const zPrev = getMainRiverCenterZ(x - 16);
    const zNext = getMainRiverCenterZ(x + 16);
    const bend = Math.abs(zNext - 2 * zc + zPrev) * 0.45;
    const widthRatio = Math.max(0.72, Math.min(1.36, 28 / Math.max(18, rawHw)));
    const flowSpeed = Math.min(1.42, widthRatio * 0.92 + bend * 0.25);
    const pinchTurb = Math.max(0, (25.5 - rawHw) / 9.5) * 0.30 + Math.min(0.24, bend * 0.22);

    for (let j = 0; j <= crossSegs; j++) {
      const frac = j / crossSegs;
      const lat = (frac * 2 - 1) * hw;
      const vz = zc + lat;
      const bedY = getTerrainHeight(x, vz);
      const rawDepth = Math.max(0, RIVER_WATER_Y - bedY);
      const depthNorm = Math.min(1, rawDepth / 2.85);
      const obsWake = sampleObstacleTurbulence(x, vz, obstacles);
      const bankEdgeTurb =
        depthNorm > 0.02 && depthNorm < 0.34 ? (1 - depthNorm / 0.34) * 0.14 : 0;
      const turb = Math.min(1, obsWake * 0.88 + pinchTurb * (0.35 + 0.65 * depthNorm) + bankEdgeTurb);

      vertices.push(x, RIVER_WATER_Y, vz);
      uvs.push(accumMain / 52, frac);
      meta.push(flowSpeed, turb, Math.min(1, rawHw / 34), depthNorm);
    }
  }

  for (let i = 0; i < mainSteps; i++) {
    for (let j = 0; j < crossSegs; j++) {
      const a = i * crossVerts + j;
      const b = a + 1;
      const c = (i + 1) * crossVerts + j;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  // 2. Tributary stream ribbon flowing South from foothill spring (-410 -> main river confluence)
  const streamSteps = 72;
  const zMin = -412;
  const zMax = 336;
  const baseV = vertices.length / 3;
  let accumStream = 0;
  let prevStreamX = getStreamCenterX(zMin);
  let prevStreamZ = zMin;

  for (let i = 0; i <= streamSteps; i++) {
    const t = i / streamSteps;
    const z = zMin + t * (zMax - zMin);
    const xc = getStreamCenterX(z);
    if (i > 0) {
      accumStream += Math.hypot(xc - prevStreamX, z - prevStreamZ);
    }
    prevStreamX = xc;
    prevStreamZ = z;

    // Match spring source taper in riverMath.ts (-430..-380) so spring head meets terrain cleanly
    const springFade = z < -380 ? Math.max(0.08, Math.min(1, (z + 430) / 50)) : 1;
    const rawHw = getStreamHalfWidth(z) * springFade;
    const hw = rawHw + 2.3 * springFade;

    const xPrev = getStreamCenterX(z - 12);
    const xNext = getStreamCenterX(z + 12);
    const bend = Math.abs(xNext - 2 * xc + xPrev) * 0.55;
    const flowSpeed = Math.min(1.68, 1.24 + Math.max(0, (8.5 - rawHw) * 0.05) + bend * 0.35);
    const streamTurbBase = 0.20 + Math.min(0.30, bend * 0.28);

    // Taper stream water surface 1.5cm under main river at confluence to prevent coplanar z-fighting
    const confluenceDrop = z > 275 ? Math.min(1, (z - 275) / 60) * 0.018 : 0;
    const waterY = RIVER_WATER_Y - 0.008 - confluenceDrop;

    for (let j = 0; j <= crossSegs; j++) {
      const frac = j / crossSegs;
      const lat = (frac * 2 - 1) * hw;
      const vx = xc + lat;
      const bedY = getTerrainHeight(vx, z);
      const rawDepth = Math.max(0, waterY - bedY);
      const depthNorm = Math.min(1, rawDepth / 1.75);
      const obsWake = sampleObstacleTurbulence(vx, z, obstacles);
      const turb = Math.min(1, obsWake * 0.92 + streamTurbBase * (0.45 + 0.55 * depthNorm));

      vertices.push(vx, waterY, z);
      uvs.push(accumStream / 34, frac);
      meta.push(flowSpeed, turb, Math.min(1, rawHw / 34), depthNorm);
    }
  }

  for (let i = 0; i < streamSteps; i++) {
    for (let j = 0; j < crossSegs; j++) {
      const a = baseV + i * crossVerts + j;
      const b = a + 1;
      const c = baseV + (i + 1) * crossVerts + j;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aWaterMeta', new THREE.Float32BufferAttribute(meta, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildPondDiscGeometry(pond: PondDescriptor): THREE.BufferGeometry {
  const radialSegs = 40;
  const ringSegs = 6;
  const maxR = pond.radius + 1.65;

  const vertices: number[] = [];
  const uvs: number[] = [];
  const meta: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= ringSegs; r++) {
    const radFrac = r / ringSegs;
    const rad = radFrac * maxR;
    for (let a = 0; a <= radialSegs; a++) {
      const theta = (a / radialSegs) * Math.PI * 2;
      const lx = Math.cos(theta) * rad;
      const lz = Math.sin(theta) * rad;
      const terrainY = getTerrainHeight(pond.x + lx, pond.z + lz);
      const rawDepth = Math.max(0, pond.waterY - terrainY);
      const depthNorm = Math.min(1, rawDepth / 1.55);

      vertices.push(lx, 0, lz);
      uvs.push(0.5 + (lx / (maxR * 2)), 0.5 + (lz / (maxR * 2)));
      meta.push(0.06, 0.0, Math.min(1, pond.radius / 30), depthNorm);
    }
  }

  const stride = radialSegs + 1;
  for (let r = 0; r < ringSegs; r++) {
    for (let a = 0; a < radialSegs; a++) {
      const i0 = r * stride + a;
      const i1 = i0 + 1;
      const i2 = (r + 1) * stride + a;
      const i3 = i2 + 1;
      // Top-facing (+Y) winding
      indices.push(i0, i1, i2, i1, i3, i2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aWaterMeta', new THREE.Float32BufferAttribute(meta, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildDistantMountainRing(): THREE.BufferGeometry {
  const radialSegs = 180;
  const ringSegs = 12;
  const innerRadius = 1920;
  const outerRadius = 4250;
  const centerX = 300;
  const centerZ = -150;

  const verts: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const valleyColor = new THREE.Color('#345236');
  const mistMidColor = new THREE.Color('#5a746c');
  const ridgeRockColor = new THREE.Color('#6f7b84');
  const peakMistColor = new THREE.Color('#9fb1bc');
  const tmp = new THREE.Color();

  for (let r = 0; r <= ringSegs; r++) {
    const t = r / ringSegs;
    const rad = innerRadius + t * (outerRadius - innerRadius);
    for (let a = 0; a <= radialSegs; a++) {
      const theta = (a / radialSegs) * Math.PI * 2;
      const x = centerX + Math.cos(theta) * rad;
      const z = centerZ + Math.sin(theta) * rad;

      const northBias = Math.max(0.38, 0.78 - Math.sin(theta) * 0.45);
      const ridgeMacro = fbm2D(x * 0.00055 + 1.8, z * 0.00055 - 2.4, 4) * 0.5 + 0.5;
      const ridgeMid = fbm2D(x * 0.0014 - 3.1, z * 0.0014 + 4.2, 3);
      const softCrest = Math.max(0, 1 - Math.sqrt(ridgeMid * ridgeMid + 0.08));
      const envelope =
        t < 0.08 ? -0.15 + (t / 0.08) * 0.35 : Math.sin(Math.min(1, t * 1.05) * Math.PI * 0.88);
      const peakSpan = (ridgeMacro * 185 + softCrest * 135) * northBias;
      const y = 14 + peakSpan * envelope * (0.45 + t * 0.9);

      verts.push(x, y, z);

      if (y > 230) {
        tmp.lerpColors(ridgeRockColor, peakMistColor, Math.min(1, (y - 230) / 120));
      } else if (y > 130) {
        tmp.lerpColors(mistMidColor, ridgeRockColor, Math.min(1, (y - 130) / 100));
      } else {
        tmp.lerpColors(valleyColor, mistMidColor, Math.min(1, Math.max(0, (y - 30) / 100)));
      }
      colors.push(tmp.r, tmp.g, tmp.b);
    }
  }

  const cols = radialSegs + 1;
  for (let r = 0; r < ringSegs; r++) {
    for (let a = 0; a < radialSegs; a++) {
      const i0 = r * cols + a;
      const i1 = i0 + 1;
      const i2 = (r + 1) * cols + a;
      const i3 = i2 + 1;
      indices.push(i0, i1, i2);
      indices.push(i1, i3, i2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colors), 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function getChunkCoords(x: number, z: number): [number, number] {
  const maxC = WORLD_BOUNDS.chunksPerAxis - 1;
  const cx = Math.max(
    0,
    Math.min(maxC, Math.floor((x - WORLD_BOUNDS.minX) / WORLD_BOUNDS.chunkSize)),
  );
  const cz = Math.max(
    0,
    Math.min(maxC, Math.floor((z - WORLD_BOUNDS.minZ) / WORLD_BOUNDS.chunkSize)),
  );
  return [cx, cz];
}

function applyWaterShader(
  mat: THREE.MeshStandardMaterial,
  waterTimeUniform: { value: number },
  isPond: boolean,
) {
  mat.customProgramCacheKey = () => (isPond ? 'drivingworld_pond_v6' : 'drivingworld_river_v6');
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterTime = waterTimeUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWaterTime;
         attribute vec4 aWaterMeta;
         varying vec3 vWaterWorldPos;
         varying vec2 vWaterUv;
         varying vec4 vWaterMeta;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         ${
           isPond
             ? ''
             : `float vSwellMask = smoothstep(0.08, 0.55, aWaterMeta.w);
                float vSwell = sin(uv.x * 8.0 - uWaterTime * aWaterMeta.x * 1.9 + uv.y * 5.0) * 0.014
                             + cos(uv.x * 15.0 - uWaterTime * aWaterMeta.x * 2.7 - uv.y * 7.0) * 0.008;
                transformed.y += vSwell * vSwellMask * (1.0 + aWaterMeta.y * 0.75);`
         }`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vWaterUv = uv;
         vWaterMeta = aWaterMeta;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWaterTime;
         varying vec3 vWaterWorldPos;
         varying vec2 vWaterUv;
         varying vec4 vWaterMeta;
         ${ATMOS_HAZE_GLSL_PARS}
         float wHash(vec2 p) {
           p = fract(p * vec2(127.1, 311.7));
           p += dot(p, p + 34.5);
           return fract(p.x * p.y);
         }
         float wNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           vec2 u = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x),
             mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x),
             u.y
           );
         }
         float wFbm(vec2 p) {
           float v = 0.0;
           v += 0.58 * wNoise(p);
           v += 0.28 * wNoise(p * 2.13 + vec2(3.7, -2.1));
           v += 0.14 * wNoise(p * 4.41 - vec2(1.9, 4.3));
           return v;
         }`,
      )
      .replace(
        '#include <normalmap_pars_fragment>',
        `#include <normalmap_pars_fragment>
         vec3 sampleWaterPerturbedNormal(vec2 wUv, vec3 wPos, vec4 meta, float t) {
           #ifdef USE_NORMALMAP
           ${
             isPond
               ? `vec2 pUv1 = wPos.xz * 0.095 + vec2(t * 0.012, -t * 0.009);
                  vec2 pUv2 = mat2(0.80, -0.60, 0.60, 0.80) * (wPos.xz * 0.175) + vec2(-t * 0.010, t * 0.014);
                  vec3 n1 = texture2D(normalMap, pUv1).xyz * 2.0 - 1.0;
                  vec3 n2 = texture2D(normalMap, pUv2).xyz * 2.0 - 1.0;
                  vec3 m = vec3((n1.xy + n2.xy) * 0.30 * normalScale, 1.0);
                  return normalize(m);`
               : `float speed = meta.x;
                  float turb = meta.y;
                  float depth = meta.w;
                  float adv = t * speed * 0.26;
                  float crossMeander = sin(wUv.x * 3.4 - adv * 1.4) * 0.08;
                  vec2 fUv1 = vec2(wUv.x * 5.2 - adv * 1.15, (wUv.y + crossMeander) * 2.2);
                  vec2 fUv2 = vec2(wUv.x * 11.4 - adv * 1.85, (wUv.y - crossMeander * 0.7) * 4.6 + t * 0.045);
                  vec2 fUv3 = mat2(0.82, -0.57, 0.57, 0.82) * (wPos.xz * 0.22) - vec2(adv * 1.4, -t * 0.03);
                  vec3 n1 = texture2D(normalMap, fUv1).xyz * 2.0 - 1.0;
                  vec3 n2 = texture2D(normalMap, fUv2).xyz * 2.0 - 1.0;
                  vec3 n3 = texture2D(normalMap, fUv3).xyz * 2.0 - 1.0;
                  float amp = (0.36 + depth * 0.24 + turb * 0.36);
                  vec2 sumXY = (n1.xy * 0.44 + n2.xy * 0.36 + n3.xy * (0.20 + turb * 0.24)) * amp * normalScale;
                  return normalize(vec3(sumXY, 1.0));`
           }
           #else
           return vec3(0.0, 0.0, 1.0);
           #endif
         }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float wDepth = vWaterMeta.w;
         float wSpeed = vWaterMeta.x;
         float wTurb = vWaterMeta.y;
         ${
           isPond
             ? `float rippleVar = wFbm(vWaterWorldPos.xz * 0.14 + vec2(uWaterTime * 0.04, -uWaterTime * 0.03));
                float radial = length((vWaterUv - vec2(0.5)) * 2.0);
                float edgeBlend = clamp(wDepth + (rippleVar - 0.5) * 0.08, 0.0, 1.0);
                vec3 deepCol = vec3(0.06, 0.17, 0.15);
                vec3 midCol = vec3(0.11, 0.26, 0.21);
                vec3 shallowCol = vec3(0.22, 0.32, 0.22);
                vec3 waterCol = mix(shallowCol, midCol, smoothstep(0.08, 0.48, edgeBlend));
                waterCol = mix(waterCol, deepCol, smoothstep(0.45, 0.92, edgeBlend));
                // Subtle natural leaf-litter/tannin warmth near sheltered pond banks
                float pondShore = smoothstep(0.76, 0.98, radial) * smoothstep(0.02, 0.25, wDepth);
                waterCol = mix(waterCol, vec3(0.19, 0.26, 0.17), pondShore * 0.35);
                diffuseColor.rgb = waterCol * (0.94 + rippleVar * 0.12);
                float waterAlpha = smoothstep(0.0, 0.14, wDepth) * mix(0.40, 0.90, smoothstep(0.05, 0.78, wDepth));
                diffuseColor.a = waterAlpha;
                float foamMask = 0.0;`
             : `float flowAdv = uWaterTime * wSpeed;
                vec2 flowCoords = vec2(vWaterUv.x * 4.5 - flowAdv * 0.22, vWaterUv.y * 3.2);
                float currentStreak = wFbm(flowCoords * vec2(1.4, 2.8));
                float fineNoise = wNoise(vWaterWorldPos.xz * 0.85 - vec2(flowAdv * 0.35, 0.0));
                float depthOrganic = clamp(wDepth + (currentStreak - 0.5) * 0.12, 0.0, 1.0);

                // Himalayan mineral-glacial river palette: warm silt-emerald shallows -> deep slate-jade channel
                vec3 deepCol = vec3(0.05, 0.17, 0.18);
                vec3 midCol = vec3(0.10, 0.28, 0.26);
                vec3 shallowCol = vec3(0.23, 0.34, 0.26);
                vec3 waterCol = mix(shallowCol, midCol, smoothstep(0.08, 0.45, depthOrganic));
                waterCol = mix(waterCol, deepCol, smoothstep(0.42, 0.90, depthOrganic));
                // Subtle current-ribbon tone variation without hard striping
                waterCol *= (0.92 + currentStreak * 0.16);

                // Restrained foam & whitewater:
                // 1) Obstacle & narrow-bend turbulence lace (rocks, piers, stream riffles)
                float foamTex = wFbm(vec2(vWaterUv.x * 11.0 - flowAdv * 0.48, vWaterUv.y * 7.5 + fineNoise * 0.35));
                float wakeFoam = smoothstep(0.46, 0.84, foamTex + wTurb * 0.52) * smoothstep(0.12, 0.65, wTurb);
                // 2) Delicate broken shoreline lapping wisps right along wet banks (never uniform thick white bands)
                float shoreZone = smoothstep(0.02, 0.14, wDepth) * (1.0 - smoothstep(0.15, 0.34, wDepth));
                float shoreFoam = shoreZone * smoothstep(0.56, 0.82, foamTex * 0.72 + fineNoise * 0.28 + wSpeed * 0.08);
                float foamMask = clamp(wakeFoam * 0.72 + shoreFoam * 0.46, 0.0, 0.78);

                vec3 foamTint = vec3(0.79, 0.85, 0.83);
                diffuseColor.rgb = mix(waterCol, foamTint, foamMask * 0.72);
                float waterAlpha = smoothstep(0.0, 0.12, wDepth) * mix(0.42, 0.94, smoothstep(0.04, 0.76, wDepth));
                diffuseColor.a = clamp(waterAlpha + foamMask * 0.22, 0.0, 0.97);`
         }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `vec3 tangentWaterN = sampleWaterPerturbedNormal(vWaterUv, vWaterWorldPos, vWaterMeta, uWaterTime);
         #ifdef USE_NORMALMAP_TANGENTSPACE
           normal = normalize( tbn * tangentWaterN );
         #endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         vec3 wViewDir = normalize(cameraPosition - vWaterWorldPos);
         vec3 wTangentN = sampleWaterPerturbedNormal(vWaterUv, vWaterWorldPos, vWaterMeta, uWaterTime);
         // Convert tangent normal (up = +Z in tangent space -> +Y in flat world) to world-space surface normal
         vec3 wWorldNorm = normalize(vec3(wTangentN.x, 1.0, wTangentN.y));
         vec3 wRefl = reflect(-wViewDir, wWorldNorm);

         // Synchronized SkyAndLighting sky dome & sun reflection
         float reflElev = clamp(wRefl.y, 0.0, 1.0);
         float reflSunDot = max(0.0, dot(normalize(wRefl), ATMOS_SUN_DIR));
         vec3 reflHorizon = mix(vec3(0.56, 0.70, 0.80), vec3(0.95, 0.83, 0.67), pow(reflSunDot, 2.0) * 0.65);
         vec3 reflZenith = vec3(0.20, 0.46, 0.76);
         vec3 skyReflCol = mix(reflHorizon, reflZenith, smoothstep(0.04, 0.65, reflElev));
         // Grazing banks/valley trees soften sky reflection slightly near shallow edges
         skyReflCol = mix(vec3(0.18, 0.27, 0.21), skyReflCol, smoothstep(0.0, 0.26, reflElev + 0.08));

         // Physical Schlick Fresnel (water IOR ~ 1.333 => F0 = 0.02)
         float nDotV = max(0.0, dot(wViewDir, wWorldNorm));
         float fresnel = 0.02 + 0.98 * pow(1.0 - nDotV, 4.8);
         float reflMask = (1.0 - foamMask * 0.78) * smoothstep(0.0, 0.14, vWaterMeta.w);

         float sunCore = pow(reflSunDot, 130.0) * 0.72;
         float sunSheen = pow(reflSunDot, 24.0) * 0.16;
         totalEmissiveRadiance += skyReflCol * fresnel * reflMask * ${isPond ? '0.68' : '0.56'};
         totalEmissiveRadiance += vec3(1.0, 0.89, 0.68) * (sunCore + sunSheen) * reflMask;`,
      )
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
           #ifdef FOG_EXP2
             gl_FragColor.rgb = applyAtmosphericHaze(gl_FragColor.rgb, vWaterWorldPos, fogDensity, 0.0);
           #else
             float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
             gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
           #endif
         #endif`,
      );
  };
  mat.needsUpdate = true;
}

export default function TerrainMesh({
  telemetryRef,
  graphicsQuality = 'high',
  isMobile = false,
  adaptiveDetailRef,
}: TerrainMeshProps) {
  const { gl } = useThree();
  const distantMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const terrainTimeRef = useRef<{ value: number } | null>(null);
  const waterTimeRef = useRef<{ value: number } | null>(null);
  const chunksGroupRef = useRef<THREE.Group>(null);
  const playerChunkRef = useRef<[number, number] | null>(null);
  const hasPendingChunksRef = useRef(false);
  const chunkCacheRef = useRef<Map<string, THREE.Mesh>>(new Map());
  const activeBuilderRef = useRef<IncrementalTerrainChunkBuilder | null>(null);

  const activeChunkRadius =
    graphicsQuality === 'low'
      ? 1
      : graphicsQuality === 'medium' && isMobile
        ? 1
        : 2;
  const chunkSegs =
    graphicsQuality === 'low'
      ? (isMobile ? 36 : 48)
      : graphicsQuality === 'medium'
        ? (isMobile ? 48 : 60)
        : (isMobile ? 56 : 72);

  const {
    distantGeo,
    riverGeo,
    pondGeos,
    texSet,
    terrainMaterial,
    riverMaterial,
    pondMaterial,
    terrainTimeUniform,
    waterTimeUniform,
  } = useMemo(() => {
    const dGeo = buildDistantMountainRing();
    const rGeo = buildRiverRibbonGeometry();
    const pGeos = ASSAM_PONDS.map((pond) => buildPondDiscGeometry(pond));
    const maxAniso = Math.min(isMobile ? 4 : 16, gl.capabilities.getMaxAnisotropy());
    const tSet = createTerrainTextureSet(maxAniso);
    tSet.grassDetailMap.repeat.set(220, 220);
    tSet.terrainNormalMap.repeat.set(180, 180);

    const tTimeUniform = { value: 0 };
    const wTimeUniform = { value: 0 };

    const tMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: tSet.grassDetailMap,
      normalMap: tSet.terrainNormalMap,
      normalScale: new THREE.Vector2(1.02, 1.02),
      roughness: 0.91,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: 3,
      polygonOffsetUnits: 3,
    });
    tMat.customProgramCacheKey = () => 'drivingworld_terrain_v6';
    tMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTerrainTime = tTimeUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           attribute float aShoreWet;
           varying vec3 vWorldPos;
           varying vec3 vWorldNorm;
           varying float vShoreWet;`,
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
           vec4 wp = modelMatrix * vec4(transformed, 1.0);
           vWorldPos = wp.xyz;
           vWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
           vShoreWet = aShoreWet;`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uTerrainTime;
           varying vec3 vWorldPos;
           varying vec3 vWorldNorm;
           varying float vShoreWet;
           ${ATMOS_HAZE_GLSL_PARS}
           float tHash(vec2 p) {
             p = fract(p * vec2(127.1, 311.7));
             p += dot(p, p + 34.5);
             return fract(p.x * p.y);
           }
           float tNoise(vec2 p) {
             vec2 i = floor(p);
             vec2 f = fract(p);
             vec2 u = f * f * (3.0 - 2.0 * f);
             return mix(
               mix(tHash(i), tHash(i + vec2(1.0, 0.0)), u.x),
               mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), u.x),
               u.y
             );
           }`,
        )
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
             // Domain-warped 3-octave UV lookup eliminates visible grid tiling across hills & plains
             vec2 uvWarp = vec2(
               tNoise(vWorldPos.xz * 0.025 + vec2(3.1, -1.7)),
               tNoise(vWorldPos.xz * 0.025 + vec2(-2.4, 4.3))
             ) - 0.5;
             vec2 uvPrimary = vMapUv + uvWarp * 0.018;
             vec2 uvRot = mat2(0.8, 0.6, -0.6, 0.8) * (vMapUv * 0.43) + vec2(0.37, 0.71) - uvWarp * 0.012;
             vec2 uvFar = mat2(-0.65, 0.76, -0.76, -0.65) * (vMapUv * 0.19) + vec2(0.11, 0.53);
             vec4 texA = texture2D( map, uvPrimary );
             vec4 texB = texture2D( map, uvRot );
             vec4 texC = texture2D( map, uvFar );
             float tileBlend = smoothstep(0.20, 0.80, tNoise(vWorldPos.xz * 0.013));
             float macroBlend = smoothstep(0.28, 0.74, tNoise(vWorldPos.xz * 0.0042 + vec2(2.7, -3.4)));
             diffuseColor *= mix(mix(texA, texB, tileBlend), texC, macroBlend * 0.42);
           #endif`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#ifdef USE_NORMALMAP_TANGENTSPACE
             vec2 nWarp = vec2(
               tNoise(vWorldPos.xz * 0.028),
               tNoise(vWorldPos.xz * 0.028 + vec2(5.2, 1.3))
             ) - 0.5;
             vec2 normUvA = vNormalMapUv + nWarp * 0.016;
             vec2 normUvRot = mat2(0.8, 0.6, -0.6, 0.8) * (vNormalMapUv * 0.41) + vec2(0.19, 0.63);
             vec3 nA = texture2D( normalMap, normUvA ).xyz * 2.0 - 1.0;
             vec3 nB = texture2D( normalMap, normUvRot ).xyz * 2.0 - 1.0;
             vec3 mapN = normalize(mix(nA, nB, 0.46));
             float rockNormBoost = smoothstep(0.11, 0.30, 1.0 - clamp(vWorldNorm.y, 0.0, 1.0));
             mapN.xy *= normalScale * (1.0 + rockNormBoost * 0.45);
             normal = normalize( tbn * mapN );
           #endif`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           float nMacro = tNoise(vWorldPos.xz * 0.014);
           float nMid = tNoise(vWorldPos.xz * 0.072);
           float nFine = tNoise(vWorldPos.xz * 0.38);
           float nMicro = tNoise(vWorldPos.xz * 1.45);
           float organicVar = nMacro * 0.42 + nMid * 0.28 + nFine * 0.20 + nMicro * 0.10;
           diffuseColor.rgb *= (0.80 + organicVar * 0.36);

           // Warm sun-cured meadow grass vs cool olive-moss and woodland leaf-litter / needle humus
           float patchMask = smoothstep(0.52, 0.86, nMacro);
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06, 0.96, 0.78), patchMask * 0.34);

           float groveFloor = smoothstep(0.36, 0.72, tNoise(vWorldPos.xz * 0.0046 + vec2(1.4, -2.2)));
           float flatEnough = 1.0 - smoothstep(0.24, 0.52, 1.0 - clamp(vWorldNorm.y, 0.0, 1.0));
           vec3 humusCol = mix(vec3(0.21, 0.18, 0.13), vec3(0.17, 0.23, 0.14), nMid);
           diffuseColor.rgb = mix(diffuseColor.rgb, humusCol, groveFloor * flatEnough * (0.28 + nFine * 0.22));

           // Exposed dry soil / earth patches breaking up uniform turf
           float soilPatch = smoothstep(0.66, 0.88, nMid * 0.65 + nMacro * 0.35) * flatEnough;
           vec3 soilCol = mix(vec3(0.34, 0.26, 0.19), vec3(0.28, 0.23, 0.17), nMicro);
           diffuseColor.rgb = mix(diffuseColor.rgb, soilCol, soilPatch * 0.34);

           // Natural shoreline wet-to-dry transition (darkened wet soil, pebbles & bank moss along river, stream & ponds)
           float wetNoise = (nFine * 0.62 + nMicro * 0.38) - 0.5;
           float wetOrganic = clamp(vShoreWet + wetNoise * 0.24 * step(0.015, vShoreWet), 0.0, 1.0);
           float dampSilt = smoothstep(0.04, 0.74, wetOrganic);
           float dampMoss = smoothstep(0.08, 0.36, wetOrganic) * (1.0 - smoothstep(0.42, 0.84, wetOrganic));
           float pebbleBed = smoothstep(0.55, 0.95, wetOrganic) * smoothstep(0.36, 0.82, nMicro);
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.49, 0.47, 0.42), dampSilt * 0.72);
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.14, 0.22, 0.11), dampMoss * (0.24 + nMid * 0.20));
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.27, 0.25, 0.21), pebbleBed * 0.32);

           float slope = 1.0 - clamp(vWorldNorm.y, 0.0, 1.0);
           // Natural gravel & earth talus bridging grassy slopes & rocky outcrops
           float screeMask = smoothstep(0.055, 0.145, slope) * (1.0 - smoothstep(0.16, 0.30, slope));
           vec3 gravelCol = mix(vec3(0.35, 0.30, 0.24), vec3(0.28, 0.28, 0.25), nFine);
           diffuseColor.rgb = mix(diffuseColor.rgb, gravelCol, screeMask * (0.38 + nMicro * 0.28));

           float mossMask = smoothstep(0.045, 0.135, slope) * (1.0 - smoothstep(0.18, 0.30, slope));
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.14, 0.23, 0.12), mossMask * (0.28 + nMid * 0.20));

           float cliffMask = smoothstep(0.135, 0.31, slope + (nMid - 0.5) * 0.045);
           float strata = 0.76 + 0.26 * sin(vWorldPos.y * 1.75 + nMid * 4.8 + vWorldPos.x * 0.045);
           float cragGrain = 0.84 + 0.30 * (nFine * 0.6 + nMicro * 0.4);
           vec3 graniteCol = vec3(0.33, 0.32, 0.30) * strata * cragGrain;
           vec3 slateCol = vec3(0.24, 0.25, 0.26) * strata * cragGrain;
           vec3 lateriteCol = vec3(0.40, 0.28, 0.20) * strata * cragGrain;
           vec3 highlandRock = mix(graniteCol, slateCol, smoothstep(0.45, 0.75, nMacro));
           vec3 cliffCol = mix(lateriteCol, highlandRock, smoothstep(14.0, 44.0, vWorldPos.y));
           diffuseColor.rgb = mix(diffuseColor.rgb, cliffCol, cliffMask * 0.92);

           // Contact shadow ambient occlusion for terrain gullies and slopes
           float terrainAo = clamp(0.70 + 0.30 * vWorldNorm.y - (1.0 - flatEnough) * 0.14, 0.54, 1.0);
           diffuseColor.rgb *= terrainAo;

           // Synchronized drifting cloud & canopy dappled sunlight across forests, valleys, and hills
           vec2 tCloudShift = vec2(uTerrainTime * 1.4, uTerrainTime * 0.6);
           float tCloud = tNoise((vWorldPos.xz + tCloudShift) * 0.0055);
           float tCanopyDapple = tNoise(vWorldPos.xz * 0.092);
           float sunMottle = mix(0.84, 1.04, smoothstep(0.24, 0.76, tCloud * 0.72 + tCanopyDapple * 0.28));
           diffuseColor.rgb *= sunMottle;

           // Subtle sun-facing warmth vs cool shaded hillside sky bounce for crisp terrain separation
           float tSunFace = clamp(dot(normalize(vWorldNorm), ATMOS_SUN_DIR) * 0.5 + 0.5, 0.0, 1.0);
           vec3 tSkyCoolBounce = mix(vec3(0.90, 0.94, 1.03), vec3(1.04, 1.00, 0.93), tSunFace);
           diffuseColor.rgb *= mix(vec3(1.0), tSkyCoolBounce, 0.34);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           float rBankDamp = clamp(vShoreWet + (tNoise(vWorldPos.xz * 0.42) - 0.5) * 0.20 * step(0.015, vShoreWet), 0.0, 1.0);
           float rSlope = 1.0 - clamp(vWorldNorm.y, 0.0, 1.0);
           float rRock = smoothstep(0.14, 0.32, rSlope);
           float rRockVar = tNoise(vWorldPos.xz * 0.35);
           roughnessFactor = mix(roughnessFactor, 0.76 + rRockVar * 0.16, rRock * 0.65);
           roughnessFactor = mix(roughnessFactor, 0.28, smoothstep(0.12, 0.82, rBankDamp) * 0.84);`,
        )
        .replace(
          '#include <fog_fragment>',
          `#ifdef USE_FOG
             #ifdef FOG_EXP2
               gl_FragColor.rgb = applyAtmosphericHaze(gl_FragColor.rgb, vWorldPos, fogDensity, 0.0);
             #else
               float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
               gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
             #endif
           #endif`,
        );
    };

    const rMat = isMobile
      ? new THREE.MeshStandardMaterial({
          color: '#183d3b',
          normalMap: tSet.waterNormalMap,
          normalScale: new THREE.Vector2(0.72, 0.72),
          roughness: 0.12,
          metalness: 0.22,
          envMapIntensity: 1.55,
          transparent: true,
          depthWrite: false,
        })
      : new THREE.MeshPhysicalMaterial({
          color: '#183d3b',
          normalMap: tSet.waterNormalMap,
          normalScale: new THREE.Vector2(0.72, 0.72),
          roughness: 0.07,
          metalness: 0.10,
          clearcoat: 0.94,
          clearcoatRoughness: 0.04,
          envMapIntensity: 1.75,
          transparent: true,
          depthWrite: false,
        });
    applyWaterShader(rMat, wTimeUniform, false);

    const pMat = isMobile
      ? new THREE.MeshStandardMaterial({
          color: '#1a3b34',
          normalMap: tSet.waterNormalMap,
          normalScale: new THREE.Vector2(0.45, 0.45),
          roughness: 0.09,
          metalness: 0.22,
          envMapIntensity: 1.65,
          transparent: true,
          depthWrite: false,
        })
      : new THREE.MeshPhysicalMaterial({
          color: '#1a3b34',
          normalMap: tSet.waterNormalMap,
          normalScale: new THREE.Vector2(0.45, 0.45),
          roughness: 0.04,
          metalness: 0.10,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
          envMapIntensity: 1.85,
          transparent: true,
          depthWrite: false,
        });
    applyWaterShader(pMat, wTimeUniform, true);

    return {
      distantGeo: dGeo,
      riverGeo: rGeo,
      pondGeos: pGeos,
      texSet: tSet,
      terrainMaterial: tMat,
      riverMaterial: rMat,
      pondMaterial: pMat,
      terrainTimeUniform: tTimeUniform,
      waterTimeUniform: wTimeUniform,
    };
  }, [gl, isMobile]);

  // Helper to attach/evict active terrain chunk meshes imperatively with time-sliced incremental streaming
  const syncTerrainChunks = useMemo(
    () => (pcx: number, pcz: number, immediateCoreOnly = false) => {
      const group = chunksGroupRef.current;
      if (!group) return;
      const cache = chunkCacheRef.current;
      const maxC = WORLD_BOUNDS.chunksPerAxis - 1;
      const activeSet = new Set<string>();
      const missing: { cx: number; cz: number; distSq: number; key: string }[] = [];

      for (let dz = -activeChunkRadius; dz <= activeChunkRadius; dz++) {
        for (let dx = -activeChunkRadius; dx <= activeChunkRadius; dx++) {
          const cx = pcx + dx;
          const cz = pcz + dz;
          if (cx < 0 || cx > maxC || cz < 0 || cz > maxC) continue;
          const key = `${cx}_${cz}`;
          activeSet.add(key);

          const mesh = cache.get(key);
          if (mesh) {
            cache.delete(key);
            cache.set(key, mesh);
            if (mesh.material !== terrainMaterial) {
              mesh.material = terrainMaterial;
            }
            if (mesh.parent !== group) {
              group.add(mesh);
            }
            mesh.visible = true;
          } else {
            missing.push({ cx, cz, distSq: dx * dx + dz * dz, key });
          }
        }
      }

      // Drop stale incremental builder if it moved outside active window or wrong detail
      if (
        activeBuilderRef.current &&
        (!activeSet.has(activeBuilderRef.current.key) ||
          activeBuilderRef.current.segsPerChunk !== chunkSegs ||
          cache.has(activeBuilderRef.current.key))
      ) {
        activeBuilderRef.current = null;
      }

      if (missing.length > 0) {
        missing.sort((a, b) => a.distSq - b.distSq);
        if (immediateCoreOnly) {
          let built = 0;
          for (let i = 0; i < missing.length; i++) {
            const item = missing[i];
            if (item.distSq > 0) continue;
            const geo = buildTerrainChunkGeometry(item.cx, item.cz, chunkSegs);
            const mesh = new THREE.Mesh(geo, terrainMaterial);
            mesh.receiveShadow = true;
            mesh.name = `terrain_chunk_${item.key}`;
            cache.set(item.key, mesh);
            if (mesh.parent !== group) {
              group.add(mesh);
            }
            mesh.visible = true;
            built++;
          }
          hasPendingChunksRef.current = built < missing.length;
        } else {
          if (!activeBuilderRef.current) {
            const next = missing[0];
            activeBuilderRef.current = createIncrementalTerrainChunkBuilder(
              next.cx,
              next.cz,
              chunkSegs,
            );
          }
          const builder = activeBuilderRef.current;
          const geo = stepIncrementalTerrainChunkBuilder(
            builder,
            isMobile ? 1.8 : 2.6,
          );
          if (geo) {
            const mesh = new THREE.Mesh(geo, terrainMaterial);
            mesh.receiveShadow = true;
            mesh.name = `terrain_chunk_${builder.key}`;
            cache.set(builder.key, mesh);
            if (mesh.parent !== group) {
              group.add(mesh);
            }
            mesh.visible = true;
            activeBuilderRef.current = null;
            hasPendingChunksRef.current = missing.length > 1;
          } else {
            hasPendingChunksRef.current = true;
          }
        }
      } else {
        activeBuilderRef.current = null;
        hasPendingChunksRef.current = false;
      }

      // Hide cached off-window chunks without destroying them immediately
      for (const [key, mesh] of cache.entries()) {
        if (!activeSet.has(key)) {
          mesh.visible = false;
        }
      }

      // Evict LRU geometries beyond MAX_CACHED_CHUNKS
      while (cache.size > MAX_CACHED_CHUNKS) {
        const oldestKey = cache.keys().next().value;
        if (!oldestKey || activeSet.has(oldestKey)) break;
        const oldMesh = cache.get(oldestKey);
        if (oldMesh) {
          group.remove(oldMesh);
          oldMesh.geometry.dispose();
        }
        cache.delete(oldestKey);
      }
    },
    [terrainMaterial, activeChunkRadius, chunkSegs, isMobile],
  );

  // Initialize core chunks immediately on mount & stream outer ring 1-per-frame
  useEffect(() => {
    const tel = telemetryRef.current;
    const [icx, icz] = tel ? getChunkCoords(tel.position[0], tel.position[2]) : getChunkCoords(0, 0);
    playerChunkRef.current = [icx, icz];
    syncTerrainChunks(icx, icz, true);
  }, [syncTerrainChunks, telemetryRef]);

  useEffect(() => {
    terrainTimeRef.current = terrainTimeUniform;
    waterTimeRef.current = waterTimeUniform;
    return () => {
      terrainTimeRef.current = null;
      waterTimeRef.current = null;
    };
  }, [terrainTimeUniform, waterTimeUniform]);

  useEffect(() => {
    const cache = chunkCacheRef.current;
    const group = chunksGroupRef.current;
    return () => {
      cache.forEach((mesh) => {
        if (group) group.remove(mesh);
        mesh.geometry.dispose();
      });
      cache.clear();
    };
  }, []);

  useEffect(() => {
    const dMat = distantMatRef.current;
    if (dMat) {
      dMat.customProgramCacheKey = () =>
        isMobile ? 'drivingworld_distant_m_v2' : 'drivingworld_distant_v2';
      dMat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
             varying vec3 vMountPos;
             varying vec3 vMountNorm;`,
          )
          .replace(
            '#include <project_vertex>',
            `#include <project_vertex>
             vec4 mp = modelMatrix * vec4(transformed, 1.0);
             vMountPos = mp.xyz;
             vMountNorm = normalize(mat3(modelMatrix) * objectNormal);`,
          );

        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
             varying vec3 vMountPos;
             varying vec3 vMountNorm;
             ${ATMOS_HAZE_GLSL_PARS}
             float mHash(vec2 p) {
               p = fract(p * vec2(127.1, 311.7));
               p += dot(p, p + 34.5);
               return fract(p.x * p.y);
             }
             float mNoise(vec2 p) {
               vec2 i = floor(p);
               vec2 f = fract(p);
               vec2 u = f * f * (3.0 - 2.0 * f);
               return mix(
                 mix(mHash(i), mHash(i + vec2(1.0, 0.0)), u.x),
                 mix(mHash(i + vec2(0.0, 1.0)), mHash(i + vec2(1.0, 1.0)), u.x),
                 u.y
               );
             }
             float ridgeHeight(vec2 xz) {
               float r1 = 1.0 - abs(mNoise(xz * 0.0038) * 2.0 - 1.0);
               float r2 = 1.0 - abs(mNoise(xz * 0.0095 + vec2(4.2, -3.1)) * 2.0 - 1.0);
               float r3 = mNoise(xz * 0.024);
               return r1 * 0.56 + r2 * 0.30 + r3 * 0.14;
             }`,
          )
          .replace(
            '#include <normal_fragment_maps>',
            isMobile
              ? `normal = normalize(viewMatrix * vec4(vMountNorm, 0.0)).xyz;`
              : `// Procedural 3D ridge normal relief so distant Himalayan ridges sculpt in afternoon sun
             float eps = 9.0;
             float hC = ridgeHeight(vMountPos.xz);
             float hX = ridgeHeight(vMountPos.xz + vec2(eps, 0.0));
             float hZ = ridgeHeight(vMountPos.xz + vec2(0.0, eps));
             vec3 worldBump = normalize(vec3((hC - hX) * 0.85, 1.0, (hC - hZ) * 0.85));
             vec3 sculptedWorldN = normalize(mix(vMountNorm, worldBump, 0.52));
             normal = normalize(viewMatrix * vec4(sculptedWorldN, 0.0)).xyz;`,
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
             float rDetail = ridgeHeight(vMountPos.xz);
             float forestCanopy = mNoise(vMountPos.xz * 0.032);
             float crag = sin(vMountPos.x * 0.042 + vMountPos.y * 0.13) * cos(vMountPos.z * 0.042);

             // Deep Arunachal-Sikkim pine & rhododendron lower slopes fading into exposed granite ridges
             vec3 foothillForest = mix(vec3(0.14, 0.26, 0.18), vec3(0.20, 0.34, 0.23), forestCanopy);
             float forestMask = (1.0 - smoothstep(105.0, 210.0, vMountPos.y)) * smoothstep(0.30, 0.64, vMountNorm.y);
             diffuseColor.rgb = mix(diffuseColor.rgb, foothillForest, forestMask * 0.66);
             diffuseColor.rgb *= (0.84 + rDetail * 0.26 + 0.09 * crag);

             // Prominent snow-dusted Eastern Himalayan ridges & Kangchenjunga-inspired horizon peaks
             vec3 toCam = normalize(cameraPosition - vMountPos);
             float sunScattering = max(0.0, dot(-toCam, ATMOS_SUN_DIR));
             float snowCap = smoothstep(184.0, 258.0, vMountPos.y + crag * 18.0 + rDetail * 26.0) * smoothstep(0.36, 0.80, vMountNorm.y);
             vec3 snowCol = mix(vec3(0.84, 0.90, 0.96), vec3(1.0, 0.93, 0.83), pow(sunScattering, 1.8) * 0.52);
             diffuseColor.rgb = mix(diffuseColor.rgb, snowCol, snowCap * 0.86);

             // Layered cool gorge mist rising from low valleys between foothills
             float valleyMist = clamp(1.0 - (vMountPos.y - 12.0) / 118.0, 0.0, 1.0);
             float gorgeMistBand = exp(-pow((vMountPos.y - 62.0) / 24.0, 2.0)) * 0.22;
             vec3 valleyMistCol = mix(vec3(0.46, 0.61, 0.74), vec3(0.84, 0.74, 0.60), pow(sunScattering, 2.2) * 0.50);
             diffuseColor.rgb = mix(diffuseColor.rgb, valleyMistCol, clamp(valleyMist * 0.42 + gorgeMistBand, 0.0, 0.55));`,
          )
          .replace(
            '#include <fog_fragment>',
            `#ifdef USE_FOG
               #ifdef FOG_EXP2
                 vec3 mBaseHaze = applyAtmosphericHaze(gl_FragColor.rgb, vMountPos, fogDensity, 0.28);
                 vec3 mViewVec = vMountPos - cameraPosition;
                 float mDist = length(mViewVec);
                 vec3 mViewDir = mViewVec / max(mDist, 0.001);
                 float mSunAlign = max(0.0, dot(mViewDir, ATMOS_SUN_DIR));
                 vec3 mSkyHorizon = mix(vec3(0.69, 0.80, 0.88), vec3(0.95, 0.83, 0.67), pow(mSunAlign, 2.0) * 0.68);
                 vec3 mMidRangeBlue = mix(vec3(0.54, 0.69, 0.81), vec3(0.84, 0.78, 0.68), pow(mSunAlign, 2.0) * 0.45);
                 // Mid-range foothill ridge separation before outer Himalayan horizon blend
                 float midRangeVeil = smoothstep(1940.0, 2950.0, mDist) * (1.0 - smoothstep(130.0, 265.0, vMountPos.y)) * 0.26;
                 vec3 mLayered = mix(mBaseHaze, mMidRangeBlue, midRangeVeil);
                 // Progressive aerial perspective blends outer mountain rings seamlessly into sky horizon
                 float ridgeFade = smoothstep(2100.0, 4180.0, mDist) * mix(0.66, 0.96, 1.0 - smoothstep(55.0, 245.0, vMountPos.y));
                 gl_FragColor.rgb = mix(mLayered, mSkyHorizon, ridgeFade);
               #else
                 float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
                 gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
               #endif
             #endif`,
          );
      };
      dMat.needsUpdate = true;
    }
  }, [isMobile]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const tt = terrainTimeRef.current;
    if (tt) {
      tt.value += dt;
    }
    const wt = waterTimeRef.current;
    if (wt) {
      wt.value += dt;
    }

    const tel = telemetryRef.current;
    if (tel) {
      const [cx, cz] = getChunkCoords(tel.position[0], tel.position[2]);
      const prev = playerChunkRef.current;
      if (hasPendingChunksRef.current || !prev || cx !== prev[0] || cz !== prev[1]) {
        playerChunkRef.current = [cx, cz];
        syncTerrainChunks(cx, cz, false);
      }
    }
  });

  useEffect(() => {
    return () => {
      distantGeo.dispose();
      riverGeo.dispose();
      pondGeos.forEach((g) => g.dispose());
      terrainMaterial.dispose();
      riverMaterial.dispose();
      pondMaterial.dispose();
      texSet.grassDetailMap.dispose();
      texSet.terrainNormalMap.dispose();
      texSet.waterNormalMap.dispose();
    };
  }, [distantGeo, riverGeo, pondGeos, terrainMaterial, riverMaterial, pondMaterial, texSet]);

  return (
    <group>
      {/* Active Seamless Streamed Terrain Chunks */}
      <group ref={chunksGroupRef} />

      {/* Winding Assam River & Tea-Valley Tributary Water Surface */}
      <mesh
        geometry={riverGeo}
        material={riverMaterial}
        receiveShadow={!isMobile}
        renderOrder={-1}
      />

      {/* Reflective Rippling Assamese Village Ponds (Pukhuri) */}
      {ASSAM_PONDS.map((pond, i) => (
        <mesh
          key={i}
          geometry={pondGeos[i]}
          position={[pond.x, pond.waterY, pond.z]}
          material={pondMaterial}
          receiveShadow={!isMobile}
          renderOrder={-1}
        />
      ))}

      {/* Distant Eastern Himalayan & Khasi Mountain Silhouettes */}
      <mesh geometry={distantGeo}>
        <meshStandardMaterial
          ref={distantMatRef}
          vertexColors
          roughness={0.95}
          metalness={0.0}
        />
      </mesh>
    </group>
  );
}
