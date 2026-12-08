'use client';

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import {
  LANDMARK_T,
  SPEED_BREAKER_T_LIST,
  roadSpline,
} from '@/src/world/roadSpline';
import {
  getSpeedBreakerPlacements,
  shouldHaveGuardrailOnRoad,
} from '@/src/world/terrainGeometry';
import {
  buildRoadMeshData,
  buildRoadVergeGeometry,
  getWorldPropsData,
  type ElectricPolePlacement,
  type IndianSignKind,
} from '@/src/world/worldData';
import {
  acquireConcreteNormalTexture,
  acquireConcreteTexture,
  acquireStoneMasonryTexture,
  createCrosswalkTexture,
  createFenceWoodTexture,
  createMilestoneAtlasTexture,
  createRoadTextures,
  createSignTexture,
  createVergeNormalTexture,
} from '@/src/systems/proceduralTextures';
import { ATMOS_HAZE_GLSL_PARS } from '@/src/world/atmosphere';
import { RIVER_WATER_Y } from '@/src/world/riverMath';
import { getTerrainHeight } from '@/src/world/terrainMath';

function mergeSimpleGeos(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIdx = parts.map((g) => {
    const out = g.index ? g.toNonIndexed() : g.clone();
    if (!out.attributes.normal) out.computeVertexNormals();
    if (!out.attributes.uv) {
      out.setAttribute(
        'uv',
        new THREE.BufferAttribute(new Float32Array(out.attributes.position.count * 2), 2),
      );
    }
    return out;
  });

  let total = 0;
  for (const g of nonIdx) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3);
  const norm = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);

  let offset = 0;
  for (const g of nonIdx) {
    pos.set(g.attributes.position.array as Float32Array, offset * 3);
    norm.set(g.attributes.normal.array as Float32Array, offset * 3);
    uv.set(g.attributes.uv.array as Float32Array, offset * 2);
    offset += g.attributes.position.count;
    g.dispose();
  }
  for (const g of parts) g.dispose();

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return merged;
}

function applyRoadSurfaceShader(
  mat: THREE.MeshStandardMaterial,
  cloudTimeUniform: { value: number },
  sheenContrast = 1.0,
) {
  const sheenContrastUniform = { value: sheenContrast };
  mat.customProgramCacheKey = () => 'road-surface-v5';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRoadCloudTime = cloudTimeUniform;
    shader.uniforms.uSheenContrast = sheenContrastUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vRoadWorldPos;
         varying vec2 vRoadSurfaceUv;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         vRoadWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         #ifdef USE_UV
           vRoadSurfaceUv = uv;
         #else
           vRoadSurfaceUv = vec2(0.5);
         #endif`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uRoadCloudTime;
         uniform float uSheenContrast;
         varying vec3 vRoadWorldPos;
         varying vec2 vRoadSurfaceUv;
         ${ATMOS_HAZE_GLSL_PARS}
         float rHash(vec2 p) {
           p = fract(p * vec2(127.1, 311.7));
           p += dot(p, p + 34.5);
           return fract(p.x * p.y);
         }
         float rNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           vec2 u = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(rHash(i), rHash(i + vec2(1.0, 0.0)), u.x),
             mix(rHash(i + vec2(0.0, 1.0)), rHash(i + vec2(1.0, 1.0)), u.x),
             u.y
           );
         }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         // Multi-scale world-space bitumen batch differences, subtle patches & mineral aggregate
         float rBatch = rNoise(vRoadWorldPos.xz * 0.0085 + vec2(4.2, -1.9));
         float rMacro = rNoise(vRoadWorldPos.xz * 0.028);
         float rMid = rNoise(vRoadWorldPos.xz * 0.12 + vec2(7.3, -4.1));
         float rPatch = smoothstep(0.67, 0.77, rNoise(vRoadWorldPos.xz * 0.064 + vec2(-3.2, 9.4)));
         float rFine = rNoise(vRoadWorldPos.xz * 0.78);
         float rMicro = rNoise(vRoadWorldPos.xz * 2.4);

         vec3 batchTint = mix(vec3(0.96, 0.97, 1.00), vec3(1.04, 1.01, 0.97), rBatch);
         diffuseColor.rgb *= batchTint * (0.89 + rMacro * 0.14 + rMid * 0.06);
         diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.84, 0.85, 0.89), rPatch * 0.34);

         // Fine sun-baked stone chip grain & regional edge shoulder character
         diffuseColor.rgb *= (0.95 + rFine * 0.07 + rMicro * 0.04);
         float hillFactor = smoothstep(18.0, 34.0, vRoadWorldPos.y);
         float edgeDist = abs(vRoadSurfaceUv.x - 0.5);
         float edgeDust = smoothstep(0.41, 0.495, edgeDist);
         vec3 valleyEdgeTint = vec3(0.36, 0.30, 0.24);
         vec3 hillEdgeTint = vec3(0.24, 0.26, 0.22);
         diffuseColor.rgb = mix(
           diffuseColor.rgb,
           mix(valleyEdgeTint, hillEdgeTint, hillFactor),
           edgeDust * 0.22 * (0.65 + rMid * 0.35)
         );

         // Synchronized drifting cloud & canopy dappled sunlight across valley roads
         vec2 cloudShift = vec2(uRoadCloudTime * 1.4, uRoadCloudTime * 0.6);
         float rCloud = rNoise((vRoadWorldPos.xz + cloudShift) * 0.0055);
         float rCanopy = rNoise(vRoadWorldPos.xz * 0.095);
         float lightVar = mix(0.85, 1.04, smoothstep(0.24, 0.76, rCloud * 0.72 + rCanopy * 0.28));
         diffuseColor.rgb *= lightVar;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         float rSheen = rNoise(vRoadWorldPos.xz * 0.046 + vec2(2.1, 5.7));
         float rPatchRough = smoothstep(0.67, 0.77, rNoise(vRoadWorldPos.xz * 0.064 + vec2(-3.2, 9.4)));
         float rWheelPolish = 1.0 - smoothstep(0.06, 0.14, abs(abs(vRoadSurfaceUv.x - 0.5) - 0.24));
         float rTrackMod = mix(0.82, 1.07, rSheen) - rWheelPolish * 0.05;
         roughnessFactor = clamp(roughnessFactor * mix(1.0, rTrackMod, uSheenContrast) + rPatchRough * 0.06, 0.56, 0.98);`,
      )
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
           #ifdef FOG_EXP2
             gl_FragColor.rgb = applyAtmosphericHaze(gl_FragColor.rgb, vRoadWorldPos, fogDensity, 0.0);
           #else
             float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
             gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
           #endif
         #endif`,
      );
  };
  mat.needsUpdate = true;
}

function applyVergeShader(
  mat: THREE.MeshStandardMaterial,
  cloudTimeUniform: { value: number },
) {
  mat.customProgramCacheKey = () => 'verge-surface-p4';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRoadCloudTime = cloudTimeUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vVergeWorldPos;
         varying vec2 vVergeUv;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         vVergeWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         #ifdef USE_UV
           vVergeUv = uv;
         #else
           vVergeUv = vec2(0.5);
         #endif`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uRoadCloudTime;
         varying vec3 vVergeWorldPos;
         varying vec2 vVergeUv;
         ${ATMOS_HAZE_GLSL_PARS}
         float vHash(vec2 p) {
           p = fract(p * vec2(127.1, 311.7));
           p += dot(p, p + 34.5);
           return fract(p.x * p.y);
         }
         float vNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           vec2 u = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(vHash(i), vHash(i + vec2(1.0, 0.0)), u.x),
             mix(vHash(i + vec2(0.0, 1.0)), vHash(i + vec2(1.0, 1.0)), u.x),
             u.y
           );
         }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float vMacro = vNoise(vVergeWorldPos.xz * 0.052);
         float vGravel = vNoise(vVergeWorldPos.xz * 1.45);
         float vGrassPatch = smoothstep(0.36, 0.78, vNoise(vVergeWorldPos.xz * 0.15 + vec2(3.7, -6.2)) + vVergeUv.x * 0.35);
         diffuseColor.rgb *= (0.84 + vMacro * 0.24 + vGravel * 0.12);
         float hillBlend = smoothstep(18.0, 38.0, vVergeWorldPos.y);
         vec3 outerTone = mix(vec3(0.22, 0.32, 0.14), vec3(0.34, 0.31, 0.24), hillBlend);
         diffuseColor.rgb = mix(diffuseColor.rgb, outerTone, vGrassPatch * smoothstep(0.32, 0.98, vVergeUv.x) * 0.56);
         vec2 vCloudShift = vec2(uRoadCloudTime * 1.4, uRoadCloudTime * 0.6);
         float vCloud = vNoise((vVergeWorldPos.xz + vCloudShift) * 0.0055);
         diffuseColor.rgb *= mix(0.85, 1.04, smoothstep(0.24, 0.76, vCloud));`,
      )
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
           #ifdef FOG_EXP2
             gl_FragColor.rgb = applyAtmosphericHaze(gl_FragColor.rgb, vVergeWorldPos, fogDensity, 0.0);
           #else
             float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
             gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
           #endif
         #endif`,
      );
  };
  mat.needsUpdate = true;
}

function applyRoadMarkingShader(mat: THREE.MeshStandardMaterial) {
  mat.customProgramCacheKey = () => 'road-marking-wear-v1';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vMarkWorldPos;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         vMarkWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vMarkWorldPos;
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
         }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float mWear = mNoise(vMarkWorldPos.xz * 2.4);
         float mDust = mNoise(vMarkWorldPos.xz * 0.25);
         diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.58, 0.56, 0.54), diffuseColor.rgb, 0.72 + mWear * 0.28);
         diffuseColor.rgb *= (0.90 + mDust * 0.12);`,
      )
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
           #ifdef FOG_EXP2
             gl_FragColor.rgb = applyAtmosphericHaze(gl_FragColor.rgb, vMarkWorldPos, fogDensity, 0.0);
           #else
             float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
             gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
           #endif
         #endif`,
      );
  };
  mat.needsUpdate = true;
}

function applyMilestoneAtlasShader(mat: THREE.MeshStandardMaterial) {
  mat.customProgramCacheKey = () => 'milestone-atlas-v1';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         attribute vec2 aTileUv;
         varying vec2 vAtlasUv;
         varying vec3 vMsWorldPos;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
         vAtlasUv = uv * vec2(0.125, 0.125) + aTileUv;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         vec4 msWp = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           msWp = instanceMatrix * msWp;
         #endif
         vMsWorldPos = (modelMatrix * msWp).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec2 vAtlasUv;
         varying vec3 vMsWorldPos;
         ${ATMOS_HAZE_GLSL_PARS}`,
      )
      .replace('#include <map_fragment>', `#ifdef USE_MAP\n  vec4 sampledDiffuseColor = texture2D( map, vAtlasUv );\n  diffuseColor *= sampledDiffuseColor;\n#endif`)
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
           #ifdef FOG_EXP2
             gl_FragColor.rgb = applyAtmosphericHaze(gl_FragColor.rgb, vMsWorldPos, fogDensity, 0.0);
           #else
             float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
             gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
           #endif
         #endif`,
      );
  };
  mat.needsUpdate = true;
}

function applyConcreteWeatheringShader(
  mat: THREE.MeshStandardMaterial,
  waterlineWeathered = false,
) {
  const waterStainUniform = {
    value: new THREE.Vector3(
      waterlineWeathered ? 1.0 : 0.0,
      RIVER_WATER_Y - 0.1,
      RIVER_WATER_Y + 1.45,
    ),
  };
  mat.customProgramCacheKey = () => 'concrete-weather-v4';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uConcreteWaterStain = waterStainUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vConcWorldPos;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         vec4 concWp = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           concWp = instanceMatrix * concWp;
         #endif
         vConcWorldPos = (modelMatrix * concWp).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform vec3 uConcreteWaterStain;
         varying vec3 vConcWorldPos;
         ${ATMOS_HAZE_GLSL_PARS}
         float cHash(vec2 p) {
           p = fract(p * vec2(127.1, 311.7));
           p += dot(p, p + 34.5);
           return fract(p.x * p.y);
         }
         float cNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           vec2 u = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(cHash(i), cHash(i + vec2(1.0, 0.0)), u.x),
             mix(cHash(i + vec2(0.0, 1.0)), cHash(i + vec2(1.0, 1.0)), u.x),
             u.y
           );
         }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float cMottle = cNoise(vConcWorldPos.xz * 0.22 + vec2(vConcWorldPos.y * 0.14));
         float cStreak = cNoise(vec2(vConcWorldPos.x * 0.85 + vConcWorldPos.z * 0.85, vConcWorldPos.y * 0.18));
         diffuseColor.rgb *= (0.86 + cMottle * 0.22) * (0.91 + cStreak * 0.14);
         if (uConcreteWaterStain.x > 0.5) {
           float waterStain = 1.0 - smoothstep(uConcreteWaterStain.y, uConcreteWaterStain.z, vConcWorldPos.y);
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.27, 0.21), waterStain * 0.62);
         }`,
      )
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
           #ifdef FOG_EXP2
             gl_FragColor.rgb = applyAtmosphericHaze(gl_FragColor.rgb, vConcWorldPos, fogDensity, 0.0);
           #else
             float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
             gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
           #endif
         #endif`,
      );
  };
  mat.needsUpdate = true;
}

function buildGuardrailBeams(): THREE.BufferGeometry {
  const vertices: number[] = [];
  const indices: number[] = [];

  const profile = [
    { y: 0.42, inShift: 0.0 },
    { y: 0.52, inShift: 0.065 },
    { y: 0.58, inShift: 0.015 },
    { y: 0.65, inShift: 0.065 },
    { y: 0.74, inShift: 0.0 },
  ];
  const pLen = profile.length;

  for (const road of roadSpline.roads) {
    const count = road.samples.length;
    const vertSteps = road.closed ? count + 1 : count;
    const segCount = road.closed ? count : count - 1;

    for (const side of [-1, 1] as const) {
      const base = vertices.length / 3;
      for (let i = 0; i < vertSteps; i++) {
        const s = road.samples[i % count];
        const railOffset = s.halfWidth + 0.68;
        for (let p = 0; p < pLen; p++) {
          const lat = side * (railOffset - profile[p].inShift);
          const cx = s.point.x + s.right.x * lat;
          const cz = s.point.z + s.right.z * lat;
          vertices.push(cx, s.point.y + profile[p].y, cz);
        }
      }

      for (let i = 0; i < segCount; i++) {
        if (!shouldHaveGuardrailOnRoad(road, i, side)) continue;
        for (let p = 0; p < pLen - 1; p++) {
          const a = base + i * pLen + p;
          const b = base + i * pLen + p + 1;
          const c = base + (i + 1) * pLen + p;
          const d = base + (i + 1) * pLen + p + 1;
          if (side === 1) {
            indices.push(a, c, b, b, c, d);
          } else {
            indices.push(a, b, c, b, d, c);
          }
        }

        // Flared outward turned-down terminal wings at guardrail start/end openings (matching physics colliders)
        const prevIdx = road.closed ? (i - 1 + count) % count : Math.max(0, i - 1);
        const nextIdx = road.closed ? (i + 1) % count : Math.min(segCount - 1, i + 1);
        const hasPrev =
          (road.closed || i > 0) && shouldHaveGuardrailOnRoad(road, prevIdx, side);
        const hasNext =
          (road.closed || i < segCount - 1) &&
          shouldHaveGuardrailOnRoad(road, nextIdx, side);

        if (!hasPrev) {
          const s0 = road.samples[i];
          const flareOff = s0.halfWidth + 1.48;
          const fBase = vertices.length / 3;
          for (let p = 0; p < pLen; p++) {
            const lat = side * (flareOff - profile[p].inShift * 0.6);
            const fx = s0.point.x + s0.right.x * lat - s0.tangent.x * 1.15;
            const fz = s0.point.z + s0.right.z * lat - s0.tangent.z * 1.15;
            vertices.push(fx, s0.point.y + profile[p].y * 0.72 - 0.04, fz);
          }
          for (let p = 0; p < pLen - 1; p++) {
            const a = fBase + p;
            const b = fBase + p + 1;
            const c = base + i * pLen + p;
            const d = base + i * pLen + p + 1;
            if (side === 1) {
              indices.push(a, c, b, b, c, d);
            } else {
              indices.push(a, b, c, b, d, c);
            }
          }
        }
        if (!hasNext) {
          const s1 = road.samples[(i + 1) % count];
          const flareOff = s1.halfWidth + 1.48;
          const fBase = vertices.length / 3;
          for (let p = 0; p < pLen; p++) {
            const lat = side * (flareOff - profile[p].inShift * 0.6);
            const fx = s1.point.x + s1.right.x * lat + s1.tangent.x * 1.15;
            const fz = s1.point.z + s1.right.z * lat + s1.tangent.z * 1.15;
            vertices.push(fx, s1.point.y + profile[p].y * 0.72 - 0.04, fz);
          }
          for (let p = 0; p < pLen - 1; p++) {
            const a = base + (i + 1) * pLen + p;
            const b = base + (i + 1) * pLen + p + 1;
            const c = fBase + p;
            const d = fBase + p + 1;
            if (side === 1) {
              indices.push(a, c, b, b, c, d);
            } else {
              indices.push(a, b, c, b, d, c);
            }
          }
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertices), 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildRoadsideDrainCurbs(): THREE.BufferGeometry {
  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const mainSamples = roadSpline.roads[0].samples;

  for (const road of roadSpline.roads) {
    const count = road.samples.length;
    const vertSteps = road.closed ? count + 1 : count;
    const segCount = road.closed ? count : count - 1;

    for (const side of [-1, 1] as const) {
      const base = vertices.length / 3;
      let roadDist = 0;
      for (let i = 0; i < vertSteps; i++) {
        const s = road.samples[i % count];
        if (i > 0) {
          const sPrev = road.samples[(i - 1) % count];
          roadDist += Math.hypot(s.point.x - sPrev.point.x, s.point.z - sPrev.point.z);
        }
        const lipOff = s.halfWidth + 0.02;
        const innerOff = s.halfWidth + 0.16;
        const midOff = s.halfWidth + 0.52;
        const outerOff = s.halfWidth + 0.96;
        const lx = s.point.x + s.right.x * side * lipOff;
        const lz = s.point.z + s.right.z * side * lipOff;
        const ix = s.point.x + s.right.x * side * innerOff;
        const iz = s.point.z + s.right.z * side * innerOff;
        const mx = s.point.x + s.right.x * side * midOff;
        const mz = s.point.z + s.right.z * side * midOff;
        const ox = s.point.x + s.right.x * side * outerOff;
        const oz = s.point.z + s.right.z * side * outerOff;
        vertices.push(lx, s.point.y + 0.025, lz);
        vertices.push(ix, s.point.y - 0.01, iz);
        vertices.push(mx, s.point.y - 0.16, mz);
        vertices.push(ox, s.point.y - 0.01, oz);
        const vCoord = roadDist * 0.22;
        uvs.push(0.0, vCoord, 0.22, vCoord, 0.62, vCoord, 1.0, vCoord);
      }

      for (let i = 0; i < segCount; i++) {
        const s = road.samples[i];
        if (s.isBridge) continue;
        let active =
          s.regionId === 'northeast-mountains' || s.regionId === 'indian-town';
        if (!active && s.regionId === 'tea-gardens') {
          const checkLat = s.halfWidth + 5.2;
          const cutY = getTerrainHeight(
            s.point.x + s.right.x * side * checkLat,
            s.point.z + s.right.z * side * checkLat,
          );
          if (cutY - s.point.y >= 1.15) active = true;
        }
        if (!active) continue;

        if (road.id === 'main') {
          let skipJunc = false;
          for (let j = 0; j < roadSpline.junctions.length; j++) {
            const junc = roadSpline.junctions[j];
            if (junc.side !== side) continue;
            const dx = s.point.x - junc.x;
            const dz = s.point.z - junc.z;
            if (dx * dx + dz * dz < 18 * 18) {
              skipJunc = true;
              break;
            }
          }
          if (skipJunc) continue;
          if (
            Math.abs(s.t - LANDMARK_T.TOWN_INTERSECTION_1) < 0.003 ||
            Math.abs(s.t - LANDMARK_T.TOWN_INTERSECTION_2) < 0.003
          ) {
            continue;
          }
        } else {
          // Skip branch gutter segments inside main road corridor
          const sNext = road.samples[i + 1];
          const midX = (s.point.x + sNext.point.x) * 0.5;
          const midZ = (s.point.z + sNext.point.z) * 0.5;
          let nearMain = false;
          for (let m = 0; m < mainSamples.length; m += 8) {
            const mp = mainSamples[m].point;
            if ((midX - mp.x) ** 2 + (midZ - mp.z) ** 2 < 24 * 24) {
              nearMain = true;
              break;
            }
          }
          if (nearMain && (i < 10 || i > segCount - 11)) continue;
        }

        const a = base + i * 4;
        const b = a + 1;
        const c = a + 2;
        const g = a + 3;
        const d = base + (i + 1) * 4;
        const e = d + 1;
        const f = d + 2;
        const h = d + 3;
        if (side === 1) {
          indices.push(a, b, d, b, e, d, b, c, e, c, f, e, c, g, f, g, h, f);
        } else {
          indices.push(a, d, b, b, d, e, b, e, c, c, e, f, c, f, g, g, f, h);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertices), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildOverheadWiresGeometry(
  poles: ElectricPolePlacement[],
): THREE.BufferGeometry {
  const positions: number[] = [];
  const wireSubSteps = 5;

  for (let i = 0; i < poles.length - 1; i++) {
    const a = poles[i];
    const b = poles[i + 1];
    if (a.roadId !== b.roadId) continue;
    if (Math.cos(a.rotationY - b.rotationY) < 0.35) continue;
    const dx = b.topPos[0] - a.topPos[0];
    const dy = b.topPos[1] - a.topPos[1];
    const dz = b.topPos[2] - a.topPos[2];
    const dist = Math.hypot(dx, dy, dz);
    if (dist > 66 || dist < 1) continue;

    const lenXZ = Math.hypot(dx, dz) || 1;
    const dirX = dx / lenXZ;
    const dirZ = dz / lenXZ;
    const sagAmp = Math.min(0.84, Math.max(0.22, dist * 0.015));

    // Align 3-phase lines exactly with ceramic pin insulators ([-0.52, 0, 0.52] at y = base + 6.86)
    const pinY0 = a.topPos[1] + 0.06;
    const pinY1 = b.topPos[1] + 0.06;
    for (const wireShift of [-0.52, 0.0, 0.52]) {
      const perpX = -dirZ * wireShift;
      const perpZ = dirX * wireShift;

      for (let s = 0; s < wireSubSteps; s++) {
        const u0 = s / wireSubSteps;
        const u1 = (s + 1) / wireSubSteps;
        const sag0 = Math.sin(u0 * Math.PI) * sagAmp;
        const sag1 = Math.sin(u1 * Math.PI) * sagAmp;

        positions.push(
          a.topPos[0] + dx * u0 + perpX,
          pinY0 + dy * u0 - sag0,
          a.topPos[2] + dz * u0 + perpZ,
          a.topPos[0] + dx * u1 + perpX,
          pinY0 + (pinY1 - pinY0) * u1 - sag1,
          a.topPos[2] + dz * u1 + perpZ,
        );
      }
    }

    // Lower neutral/earth conductor aligned with spool insulator (y = base + 6.22, offset +0.17)
    const neutY0 = a.topPos[1] - 0.58;
    const neutY1 = b.topPos[1] - 0.58;
    const nPerpX = -dirZ * 0.17;
    const nPerpZ = dirX * 0.17;
    for (let s = 0; s < wireSubSteps; s++) {
      const u0 = s / wireSubSteps;
      const u1 = (s + 1) / wireSubSteps;
      const sag0 = Math.sin(u0 * Math.PI) * (sagAmp * 0.85);
      const sag1 = Math.sin(u1 * Math.PI) * (sagAmp * 0.85);
      positions.push(
        a.topPos[0] + dx * u0 + nPerpX,
        neutY0 + (neutY1 - neutY0) * u0 - sag0,
        a.topPos[2] + dz * u0 + nPerpZ,
        a.topPos[0] + dx * u1 + nPerpX,
        neutY0 + (neutY1 - neutY0) * u1 - sag1,
        a.topPos[2] + dz * u1 + nPerpZ,
      );
    }

    // Angled ground stay/guy wire on noticeable line bends
    if (i > 0 && poles[i - 1].roadId === a.roadId) {
      const p = poles[i - 1];
      const pdx = a.topPos[0] - p.topPos[0];
      const pdz = a.topPos[2] - p.topPos[2];
      const pLen = Math.hypot(pdx, pdz);
      if (pLen > 1 && pLen < 66) {
        const dot = (pdx / pLen) * dirX + (pdz / pLen) * dirZ;
        if (dot < 0.94 && dot > 0.25) {
          const outX = Math.sin(a.rotationY + Math.PI * 0.5);
          const outZ = Math.cos(a.rotationY + Math.PI * 0.5);
          const anchorX = a.position[0] + outX * 2.1;
          const anchorZ = a.position[2] + outZ * 2.1;
          const anchorY = getTerrainHeight(anchorX, anchorZ) - 0.05;
          positions.push(
            a.position[0] + outX * 0.1,
            a.position[1] + 5.75,
            a.position[2] + outZ * 0.1,
            anchorX,
            anchorY,
            anchorZ,
          );
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geo;
}

function createSpeedBreakerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#18181b';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#facc15';
  for (let x = -32; x < 288; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 16, 0);
    ctx.lineTo(x + 32, 64);
    ctx.lineTo(x + 16, 64);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(5, 1);
  return tex;
}

function createVergeGravelTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

  // Smooth inner bitumen-dust fringe -> Assam laterite gravel -> organic turf embankment
  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0.0, '#3a342f');
  grad.addColorStop(0.10, '#5a4635');
  grad.addColorStop(0.38, '#72563d');
  grad.addColorStop(0.68, '#66543d');
  grad.addColorStop(0.84, '#4e5b31');
  grad.addColorStop(1.0, '#3d572a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  let s = 1419;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  // Subtle longitudinal rain-wash silt channels & wheel-edge scuffing
  for (let w = 0; w < 14; w++) {
    const wx = size * (0.08 + rand() * 0.48);
    ctx.fillStyle = 'rgba(42,36,30,0.16)';
    ctx.fillRect(wx, 0, 5 + rand() * 14, size);
  }
  // Multi-scale river shingle pebbles, crushed stone & organic grass blades creeping inward
  const vImgData = ctx.getImageData(0, 0, size, size);
  const vPixels = vImgData.data;
  const stampV = (
    x: number,
    y: number,
    wPx: number,
    hPx: number,
    r: number,
    g: number,
    b: number,
    alpha: number,
  ) => {
    const x0 = x < 0 ? 0 : x | 0;
    const y0 = y < 0 ? 0 : y | 0;
    const xEnd = Math.min(size, x0 + wPx);
    const yEnd = Math.min(size, y0 + hPx);
    const invA = 1 - alpha;
    const rA = r * alpha;
    const gA = g * alpha;
    const bA = b * alpha;
    for (let py = y0; py < yEnd; py++) {
      let idx = (py * size + x0) * 4;
      for (let px = x0; px < xEnd; px++) {
        vPixels[idx] = (rA + vPixels[idx] * invA + 0.5) | 0;
        vPixels[idx + 1] = (gA + vPixels[idx + 1] * invA + 0.5) | 0;
        vPixels[idx + 2] = (bA + vPixels[idx + 2] * invA + 0.5) | 0;
        vPixels[idx + 3] = 255;
        idx += 4;
      }
    }
  };

  for (let i = 0; i < 38000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const xNorm = x / size;
    const edgeGrass = xNorm > 0.56 && rand() > 0.92 - xNorm * 0.62;
    if (edgeGrass) {
      const g = (62 + rand() * 48) | 0;
      stampV(x, y, 2, 5, g - 10, g + 13, g - 24, 0.48);
    } else {
      const roll = rand();
      const shade = (50 + rand() * 88) | 0;
      const warm = roll > 0.65 ? 24 : 14;
      const sz = roll > 0.88 ? 4 : roll > 0.62 ? 2 : 1;
      const hPx = (sz * (0.8 + rand() * 0.4) + 0.5) | 0 || 1;
      stampV(x, y, sz, hPx, shade + warm, shade + 4, shade - 12, 0.40);
    }
  }
  ctx.putImageData(vImgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function buildTriangleSignGeometry(): THREE.BufferGeometry {
  // Equilateral triangle centered cleanly with UVs matching createSignTexture triangular border
  const h = 0.88;
  const hw = 0.50;
  const yTop = h * 0.52;
  const yBot = -h * 0.44;
  const positions = new Float32Array([
    0, yTop, 0.018,
    -hw, yBot, 0.018,
    hw, yBot, 0.018,
  ]);
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const uvs = new Float32Array([
    0.5, 1.0 - 16 / 256,
    16 / 256, 16 / 256,
    1.0 - 16 / 256, 16 / 256,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

function buildTriangleBackingGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.48);
  shape.lineTo(-0.53, -0.41);
  shape.lineTo(0.53, -0.41);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.025,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -0.012);
  geo.computeVertexNormals();
  return geo;
}

function buildJerseyMedianGeometry(): THREE.BufferGeometry {
  // Authentic tapered Jersey concrete barrier cross-section (wide base toe -> sloped lower face -> narrow top wall)
  const shape = new THREE.Shape();
  shape.moveTo(-0.39, 0.0);
  shape.lineTo(0.39, 0.0);
  shape.lineTo(0.39, 0.14);
  shape.lineTo(0.24, 0.34);
  shape.lineTo(0.18, 0.72);
  shape.lineTo(-0.18, 0.72);
  shape.lineTo(-0.24, 0.34);
  shape.lineTo(-0.39, 0.14);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 3.6,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -1.8);
  geo.computeVertexNormals();
  return geo;
}

function buildMedianNoseGeometry(): THREE.BufferGeometry {
  // Tapered concrete bullnose end-cap matching buildMedianColliderData terminal wedges
  const shape = new THREE.Shape();
  shape.moveTo(-0.38, 0.0);
  shape.lineTo(0.38, 0.0);
  shape.lineTo(0.18, 0.95);
  shape.lineTo(-0.18, 0.95);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.72,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 1,
  });
  geo.rotateX(-Math.PI * 0.5);
  geo.translate(0, 0.02, 0);
  geo.computeVertexNormals();
  return geo;
}

function buildRoadMarkingsGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    r: number,
    g: number,
    b: number,
  ) => {
    const base = positions.length / 3;
    positions.push(
      p0[0], p0[1], p0[2],
      p1[0], p1[1], p1[2],
      p2[0], p2[1], p2[2],
      p3[0], p3[1], p3[2],
    );
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    colors.push(r, g, b, r, g, b, r, g, b, r, g, b);
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  };

  const nearJunction = (x: number, z: number, padSq: number) => {
    for (let j = 0; j < roadSpline.junctions.length; j++) {
      const junc = roadSpline.junctions[j];
      const dx = x - junc.x;
      const dz = z - junc.z;
      if (dx * dx + dz * dz < padSq) return true;
    }
    return false;
  };

  // 1. Solid Yellow No-Overtaking Centerlines on sharp mountain curves, bridges & steep approaches
  for (const road of roadSpline.roads) {
    const count = road.samples.length;
    const segCount = road.closed ? count : count - 1;
    for (let i = 0; i < segCount; i++) {
      const s = road.samples[i];
      if (s.roadKind === 'highway-4lane') continue;
      if (nearJunction(s.point.x, s.point.z, 17 * 17)) continue;

      let bridgeVicinity = s.isBridge;
      if (!bridgeVicinity) {
        for (let k = -3; k <= 3; k++) {
          const idx = road.closed ? (i + k + count) % count : Math.max(0, Math.min(count - 1, i + k));
          if (road.samples[idx].isBridge) {
            bridgeVicinity = true;
            break;
          }
        }
      }

      const isMountainNoOvertake =
        s.regionId === 'northeast-mountains' && Math.abs(s.curvature) > 0.025;
      if (!bridgeVicinity && !isMountainNoOvertake) continue;

      const sNext = road.samples[(i + 1) % count];
      const hw = s.roadKind === 'rural' ? 0.10 : 0.13;
      const y0 = s.point.y + 0.015;
      const y1 = sNext.point.y + 0.015;
      pushQuad(
        [s.point.x - s.right.x * hw, y0, s.point.z - s.right.z * hw],
        [s.point.x + s.right.x * hw, y0, s.point.z + s.right.z * hw],
        [sNext.point.x - sNext.right.x * hw, y1, sNext.point.z - sNext.right.z * hw],
        [sNext.point.x + sNext.right.x * hw, y1, sNext.point.z + sNext.right.z * hw],
        0.92,
        0.72,
        0.08,
      );
    }

    // 2. Branch-Road Stop Bars at T-Junction Mouths (left-hand-drive exit lane)
    if (!road.closed && road.samples.length > 16) {
      for (const endIdx of [5, road.samples.length - 6]) {
        const s = road.samples[endIdx];
        const dirSign = endIdx === 5 ? -1 : 1; // Facing toward main highway junction
        const fx = s.tangent.x * dirSign;
        const fz = s.tangent.z * dirSign;
        const latMin = dirSign === 1 ? -s.halfWidth + 0.35 : 0.18;
        const latMax = dirSign === 1 ? -0.18 : s.halfWidth - 0.35;
        const barHalfDepth = 0.22;
        const y = s.point.y + 0.016;
        pushQuad(
          [s.point.x + s.right.x * latMin - fx * barHalfDepth, y, s.point.z + s.right.z * latMin - fz * barHalfDepth],
          [s.point.x + s.right.x * latMax - fx * barHalfDepth, y, s.point.z + s.right.z * latMax - fz * barHalfDepth],
          [s.point.x + s.right.x * latMin + fx * barHalfDepth, y, s.point.z + s.right.z * latMin + fz * barHalfDepth],
          [s.point.x + s.right.x * latMax + fx * barHalfDepth, y, s.point.z + s.right.z * latMax + fz * barHalfDepth],
          0.93,
          0.94,
          0.96,
        );
      }
    }
  }

  // 3. Speed-Breaker Approach Warning Transverse Rumble Stripes (both approach directions)
  const breakerSpecs: { roadId: 'main' | 'rural-tea-link'; t: number }[] = [
    ...SPEED_BREAKER_T_LIST.map((t) => ({ roadId: 'main' as const, t })),
    { roadId: 'rural-tea-link', t: 0.45 },
  ];
  for (const spec of breakerSpecs) {
    const s = roadSpline.getSampleAtT(spec.t, spec.roadId);
    const barW = s.halfWidth - 0.45;
    for (const dirSign of [-1, 1] as const) {
      for (const distBack of [4.2, 6.2, 8.2]) {
        const cx = s.point.x + s.tangent.x * dirSign * distBack;
        const cz = s.point.z + s.tangent.z * dirSign * distBack;
        const cy = s.point.y + 0.015;
        const latStart = dirSign === -1 ? -barW : 0.22;
        const latEnd = dirSign === -1 ? -0.22 : barW;
        const halfD = 0.14;
        pushQuad(
          [cx + s.right.x * latStart - s.tangent.x * halfD, cy, cz + s.right.z * latStart - s.tangent.z * halfD],
          [cx + s.right.x * latEnd - s.tangent.x * halfD, cy, cz + s.right.z * latEnd - s.tangent.z * halfD],
          [cx + s.right.x * latStart + s.tangent.x * halfD, cy, cz + s.right.z * latStart + s.tangent.z * halfD],
          [cx + s.right.x * latEnd + s.tangent.x * halfD, cy, cz + s.right.z * latEnd + s.tangent.z * halfD],
          0.94,
          0.95,
          0.96,
        );
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colors), 3));
  geo.setIndex(indices);
  return geo;
}

function buildTownKerbsGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const mainRoad = roadSpline.getRoad('main');
  const count = mainRoad.samples.length;

  for (const side of [-1, 1] as const) {
    for (let i = 0; i < count; i++) {
      const s = mainRoad.samples[i];
      if (s.regionId !== 'indian-town' || s.isBridge) continue;
      if (
        Math.abs(s.t - LANDMARK_T.TOWN_INTERSECTION_1) < 0.004 ||
        Math.abs(s.t - LANDMARK_T.TOWN_INTERSECTION_2) < 0.004
      ) {
        continue;
      }
      let nearJunc = false;
      for (let j = 0; j < roadSpline.junctions.length; j++) {
        const junc = roadSpline.junctions[j];
        if (junc.side !== side) continue;
        const dx = s.point.x - junc.x;
        const dz = s.point.z - junc.z;
        if (dx * dx + dz * dz < 18 * 18) {
          nearJunc = true;
          break;
        }
      }
      if (nearJunc) continue;

      const sNext = mainRoad.samples[(i + 1) % count];
      const inOff0 = s.halfWidth - 0.02;
      const outOff0 = s.halfWidth + 0.22;
      const inOff1 = sNext.halfWidth - 0.02;
      const outOff1 = sNext.halfWidth + 0.22;
      const y0B = s.point.y - 0.02;
      const y0T = s.point.y + 0.13;
      const y1B = sNext.point.y - 0.02;
      const y1T = sNext.point.y + 0.13;

      const base = positions.length / 3;
      positions.push(
        s.point.x + s.right.x * side * inOff0, y0B, s.point.z + s.right.z * side * inOff0,
        s.point.x + s.right.x * side * inOff0, y0T, s.point.z + s.right.z * side * inOff0,
        s.point.x + s.right.x * side * outOff0, y0T, s.point.z + s.right.z * side * outOff0,
        s.point.x + s.right.x * side * outOff0, y0B, s.point.z + s.right.z * side * outOff0,
        sNext.point.x + sNext.right.x * side * inOff1, y1B, sNext.point.z + sNext.right.z * side * inOff1,
        sNext.point.x + sNext.right.x * side * inOff1, y1T, sNext.point.z + sNext.right.z * side * inOff1,
        sNext.point.x + sNext.right.x * side * outOff1, y1T, sNext.point.z + sNext.right.z * side * outOff1,
        sNext.point.x + sNext.right.x * side * outOff1, y1B, sNext.point.z + sNext.right.z * side * outOff1,
      );

      // Authentic Indian municipal alternating weathered white & charcoal kerb paint
      const isWhite = i % 2 === 0;
      const r = isWhite ? 0.86 : 0.18;
      const g = isWhite ? 0.87 : 0.19;
      const b = isWhite ? 0.89 : 0.22;
      for (let v = 0; v < 8; v++) colors.push(r, g, b);

      if (side === 1) {
        indices.push(
          base + 1, base + 2, base + 5, base + 2, base + 6, base + 5,
          base + 0, base + 1, base + 4, base + 1, base + 5, base + 4,
          base + 2, base + 3, base + 6, base + 3, base + 7, base + 6,
        );
      } else {
        indices.push(
          base + 1, base + 5, base + 2, base + 2, base + 5, base + 6,
          base + 0, base + 4, base + 1, base + 1, base + 4, base + 5,
          base + 2, base + 6, base + 3, base + 3, base + 6, base + 7,
        );
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colors), 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export default function MountainRoad({ isMobile = false }: { isMobile?: boolean }) {
  const { gl } = useThree();
  const postsRef = useRef<THREE.InstancedMesh>(null);
  const delineatorRef = useRef<THREE.InstancedMesh>(null);
  const guardrailTermRef = useRef<THREE.InstancedMesh>(null);
  const guardrailTermBandRef = useRef<THREE.InstancedMesh>(null);
  const roadStudBodyRef = useRef<THREE.InstancedMesh>(null);
  const roadStudLensRef = useRef<THREE.InstancedMesh>(null);
  const drainGrateRef = useRef<THREE.InstancedMesh>(null);
  const medianBaseRef = useRef<THREE.InstancedMesh>(null);
  const medianCapRef = useRef<THREE.InstancedMesh>(null);
  const medianNoseRef = useRef<THREE.InstancedMesh>(null);
  const retainingWallRef = useRef<THREE.InstancedMesh>(null);
  const retainingCapRef = useRef<THREE.InstancedMesh>(null);
  const retainingButtressRef = useRef<THREE.InstancedMesh>(null);
  const edgeMarkerRef = useRef<THREE.InstancedMesh>(null);
  const edgeMarkerBandRef = useRef<THREE.InstancedMesh>(null);
  const milestoneBaseRef = useRef<THREE.InstancedMesh>(null);
  const milestoneCapRef = useRef<THREE.InstancedMesh>(null);
  const milestonePlaqueRef = useRef<THREE.InstancedMesh>(null);
  const hectometreBaseRef = useRef<THREE.InstancedMesh>(null);
  const hectometreBandRef = useRef<THREE.InstancedMesh>(null);
  const concretePoleMastRef = useRef<THREE.InstancedMesh>(null);
  const concretePoleArmRef = useRef<THREE.InstancedMesh>(null);
  const woodPoleMastRef = useRef<THREE.InstancedMesh>(null);
  const woodPoleArmRef = useRef<THREE.InstancedMesh>(null);
  const poleInsulatorRef = useRef<THREE.InstancedMesh>(null);
  const lampBracketRef = useRef<THREE.InstancedMesh>(null);
  const lampBulbRef = useRef<THREE.InstancedMesh>(null);
  const transformerRef = useRef<THREE.InstancedMesh>(null);
  const crosswalkRef = useRef<THREE.InstancedMesh>(null);
  const jointPlateRef = useRef<THREE.InstancedMesh>(null);
  const jointGapRef = useRef<THREE.InstancedMesh>(null);
  const abutmentBoxRef = useRef<THREE.InstancedMesh>(null);
  const pierCylRef = useRef<THREE.InstancedMesh>(null);
  const pierFootingRef = useRef<THREE.InstancedMesh>(null);
  const pierCapRef = useRef<THREE.InstancedMesh>(null);
  const culvertWallRef = useRef<THREE.InstancedMesh>(null);
  const culvertCopingRef = useRef<THREE.InstancedMesh>(null);
  const culvertBoreRef = useRef<THREE.InstancedMesh>(null);
  const culvertApronRef = useRef<THREE.InstancedMesh>(null);
  const speedBreakerRef = useRef<THREE.InstancedMesh>(null);
  const signFootingInstRef = useRef<THREE.InstancedMesh>(null);
  const signPostInstRef = useRef<THREE.InstancedMesh>(null);
  const signBackCircleInstRef = useRef<THREE.InstancedMesh>(null);
  const signBackTriInstRef = useRef<THREE.InstancedMesh>(null);
  const signBackSquareInstRef = useRef<THREE.InstancedMesh>(null);
  const signFaceInstRefs = useRef<Record<string, THREE.InstancedMesh | null>>({});
  const cloudTimeRef = useRef<{ value: number } | null>(null);

  const worldProps = useMemo(() => getWorldPropsData(), []);
  const speedBreakers = useMemo(() => getSpeedBreakerPlacements(), []);
  const retainingButtresses = useMemo(
    () =>
      worldProps.retainingWalls.filter((rw, idx) => idx % 3 === 0 && rw.height >= 1.95),
    [worldProps.retainingWalls],
  );
  const concretePoles = useMemo(
    () => worldProps.electricPoles.filter((p) => p.poleType === 'concrete'),
    [worldProps.electricPoles],
  );
  const woodPoles = useMemo(
    () => worldProps.electricPoles.filter((p) => p.poleType === 'wood'),
    [worldProps.electricPoles],
  );
  const lampPoles = useMemo(
    () => worldProps.electricPoles.filter((p) => p.hasStreetLamp),
    [worldProps.electricPoles],
  );
  const transformerPoles = useMemo(
    () => worldProps.electricPoles.filter((p) => p.hasTransformer),
    [worldProps.electricPoles],
  );
  const {
    gantrySigns,
    nonGantrySigns,
    circleSigns,
    triSigns,
    squareSigns,
    signFaceGroups,
  } = useMemo(() => {
    const gSigns = worldProps.signs.filter((s) => s.isGantry);
    const stdSigns = worldProps.signs.filter((s) => !s.isGantry);
    const cSigns: typeof stdSigns = [];
    const tSigns: typeof stdSigns = [];
    const sqSigns: typeof stdSigns = [];
    const byKind = new Map<
      IndianSignKind,
      { kind: IndianSignKind; shape: 'circle' | 'tri' | 'square'; signs: typeof stdSigns }
    >();

    for (const sign of stdSigns) {
      const isCircle = sign.kind.startsWith('speed-') || sign.kind === 'no-overtake';
      const isTri =
        sign.kind === 'breaker-warn' ||
        sign.kind === 'narrow-bridge' ||
        sign.kind === 'steep-climb' ||
        sign.kind === 'steep-descent' ||
        sign.kind === 'hairpin-left' ||
        sign.kind === 'hairpin-right' ||
        sign.kind === 'pedestrian-warn';
      const shape: 'circle' | 'tri' | 'square' = isCircle
        ? 'circle'
        : isTri
          ? 'tri'
          : 'square';
      if (shape === 'circle') cSigns.push(sign);
      else if (shape === 'tri') tSigns.push(sign);
      else sqSigns.push(sign);

      let entry = byKind.get(sign.kind);
      if (!entry) {
        entry = { kind: sign.kind, shape, signs: [] };
        byKind.set(sign.kind, entry);
      }
      entry.signs.push(sign);
    }

    return {
      gantrySigns: gSigns,
      nonGantrySigns: stdSigns,
      circleSigns: cSigns,
      triSigns: tSigns,
      squareSigns: sqSigns,
      signFaceGroups: Array.from(byKind.values()),
    };
  }, [worldProps.signs]);

  const {
    road2LaneGeo,
    road4LaneGeo,
    roadTownGeo,
    roadRuralGeo,
    junctionApronGeo,
    bridgeDeckGeo,
    bridgeCurbGeo,
    vergeGeo,
    markingsGeo,
    townKerbsGeo,
    vergeTex,
    vergeNormal,
    concreteTexHandle,
    concreteNormalHandle,
    masonryTexHandle,
    fenceWoodTex,
    crosswalkTex,
    milestoneAtlasTex,
    crosswalkSlabs,
    bridgeJoints,
    railBeamGeo,
    drainCurbGeo,
    wireGeo,
    spurGeos,
    roadTextures,
    signTextures,
    breakerTex,
    postGeo,
    delineatorGeo,
    guardrailTermGeo,
    guardrailTermBandGeo,
    roadStudBodyGeo,
    roadStudLensGeo,
    drainGrateGeo,
    medianBaseGeo,
    medianCapGeo,
    medianNoseGeo,
    retainingWallGeo,
    retainingCapGeo,
    retainingButtressGeo,
    edgeMarkerGeo,
    edgeMarkerBandGeo,
    signCircleFrontGeo,
    signCircleBackGeo,
    signTriFrontGeo,
    signTriBackGeo,
    signSquareFrontGeo,
    signSquareBackGeo,
    signFootingGeo,
    signPostGeo,
    unitBoxGeo,
    unitPlaneGeo,
    pierCylGeo,
    culvertBoreGeo,
    gantryFootGeo,
    gantryPoleGeo,
    gantryBeamGeo,
    gantryBoardGeo,
    milestoneBaseGeo,
    milestoneCapGeo,
    milestonePlaqueGeo,
    hectometreBaseGeo,
    hectometreBandGeo,
    concPoleMastGeo,
    concPoleArmGeo,
    woodPoleMastGeo,
    woodPoleArmGeo,
    poleInsulatorGeo,
    lampBracketGeo,
    lampBulbGeo,
    transformerGeo,
    roadMaterials,
    signFaceMats,
    cloudTimeUniform,
  } = useMemo(() => {
    const roadMesh = buildRoadMeshData();
    const vGeo = buildRoadVergeGeometry();
    const mGeo = buildRoadMarkingsGeometry();
    const tkGeo = buildTownKerbsGeometry();
    const beamGeo = buildGuardrailBeams();
    const drainGeo = buildRoadsideDrainCurbs();
    const wires = buildOverheadWiresGeometry(worldProps.electricPoles);

    const sGeos = worldProps.spurRoads.map((slab) => {
      const geo = new THREE.PlaneGeometry(slab.width, slab.length);
      const uv = geo.attributes.uv;
      const uScale = slab.kind === 'forecourt' ? slab.width / 10 : 1;
      const vScale = slab.kind === 'forecourt' ? slab.length / 10 : slab.length / 12;
      for (let k = 0; k < uv.count; k++) {
        uv.setXY(k, uv.getX(k) * uScale, uv.getY(k) * vScale);
      }
      uv.needsUpdate = true;
      return geo;
    });

    const maxAniso = Math.min(isMobile ? 4 : 16, gl.capabilities.getMaxAnisotropy());
    const rTex = createRoadTextures(maxAniso);
    const vTex = createVergeGravelTexture(maxAniso);
    const vNorm = createVergeNormalTexture(maxAniso);
    const cTexHandle = acquireConcreteTexture(maxAniso);
    const cNormHandle = acquireConcreteNormalTexture(maxAniso);
    const mTexHandle = acquireStoneMasonryTexture(maxAniso);
    const fWoodTex = createFenceWoodTexture(Math.min(8, maxAniso));
    const cTex = cTexHandle.texture;
    const cNorm = cNormHandle.texture;
    const mTex = mTexHandle;
    const cwTex = createCrosswalkTexture(maxAniso);
    const msAtlasTex = createMilestoneAtlasTexture(Math.min(8, maxAniso));

    const cTimeUniform = { value: 0 };

    const makeAsphaltMat = (
      map: THREE.CanvasTexture,
      normalScale: number,
      roughness: number,
      envMapIntensity: number,
      polyFactor: number,
      sheenContrast = 1.0,
    ) => {
      const mat = new THREE.MeshStandardMaterial({
        map,
        normalMap: rTex.asphaltNormal,
        normalScale: new THREE.Vector2(normalScale, normalScale),
        roughnessMap: rTex.asphaltRoughness,
        roughness,
        metalness: 0.0,
        envMapIntensity,
        polygonOffset: true,
        polygonOffsetFactor: polyFactor,
        polygonOffsetUnits: polyFactor,
      });
      applyRoadSurfaceShader(mat, cTimeUniform, sheenContrast);
      return mat;
    };

    const road2LaneMat = makeAsphaltMat(rTex.asphalt2LaneMap, 0.78, 0.94, 0.42, -4, 1.0);
    const road4LaneMat = makeAsphaltMat(rTex.asphalt4LaneMap, 0.76, 0.92, 0.46, -4, 1.12);
    const roadTownMat = makeAsphaltMat(rTex.asphaltTownMap, 0.72, 0.94, 0.40, -4, 0.95);
    const roadRuralMat = makeAsphaltMat(rTex.asphaltRuralMap, 0.84, 0.96, 0.34, -4, 0.80);
    const junctionApronMat = makeAsphaltMat(rTex.asphaltPlainMap, 0.72, 0.94, 0.42, -2, 0.90);
    const spurTownMat = makeAsphaltMat(rTex.asphaltTownMap, 0.68, 0.94, 0.40, -2, 0.95);
    const spurPlainMat = makeAsphaltMat(rTex.asphaltPlainMap, 0.68, 0.94, 0.42, -2, 0.90);

    const vergeMat = new THREE.MeshStandardMaterial({
      map: vTex,
      normalMap: vNorm,
      normalScale: new THREE.Vector2(0.72, 0.72),
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.24,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    applyVergeShader(vergeMat, cTimeUniform);

    const makeConcreteMat = (
      color: string,
      roughness: number,
      normalScale: number,
      waterlineWeathered = false,
      polyOffset = false,
    ) => {
      const mat = new THREE.MeshStandardMaterial({
        map: cTex,
        normalMap: cNorm,
        normalScale: new THREE.Vector2(normalScale, normalScale),
        color,
        roughness,
        metalness: 0.02,
        ...(polyOffset
          ? { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }
          : {}),
      });
      applyConcreteWeatheringShader(mat, waterlineWeathered);
      return mat;
    };

    const bridgeDeckMat = makeConcreteMat('#9ba2ae', 0.88, 0.55, false);
    const bridgeCurbMat = makeConcreteMat('#b8bec6', 0.86, 0.50, false);
    const bridgePierMat = makeConcreteMat('#8b939d', 0.89, 0.60, true);
    const drainMat = makeConcreteMat('#969da6', 0.91, 0.48, false, true);
    const culvertMat = makeConcreteMat('#9aa1a9', 0.90, 0.48, false);
    const medianMat = makeConcreteMat('#b4bac2', 0.88, 0.48, false);
    const retainingMat = new THREE.MeshStandardMaterial({
      map: mTex.map,
      normalMap: mTex.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: '#d4d0c8',
      roughness: 0.92,
      metalness: 0.02,
    });
    applyConcreteWeatheringShader(retainingMat, false);

    const markingsMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -7,
      polygonOffsetUnits: -7,
      depthWrite: false,
    });
    applyRoadMarkingShader(markingsMat);

    const townKerbsMat = new THREE.MeshStandardMaterial({
      map: cTex,
      normalMap: cNorm,
      normalScale: new THREE.Vector2(0.35, 0.35),
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.02,
    });

    const milestonePlaqueMat = new THREE.MeshStandardMaterial({
      map: msAtlasTex,
      roughness: 0.78,
      metalness: 0.02,
    });
    applyMilestoneAtlasShader(milestonePlaqueMat);

    // Town zebra crosswalks flanking the 2 Jorhat Town cross-streets
    const cwSlabs: {
      position: [number, number, number];
      quaternion: [number, number, number, number];
      width: number;
    }[] = [];
    const cwUp = new THREE.Vector3(0, 1, 0);
    const cwMat = new THREE.Matrix4();
    const cwQuat = new THREE.Quaternion();
    for (const baseT of [LANDMARK_T.TOWN_INTERSECTION_1, LANDMARK_T.TOWN_INTERSECTION_2]) {
      for (const dt of [-0.0022, 0.0022]) {
        const s = roadSpline.getSampleAtT(baseT + dt);
        const fwd = s.tangent.clone().normalize();
        const right = new THREE.Vector3().crossVectors(fwd, cwUp).normalize();
        const orthoUp = new THREE.Vector3().crossVectors(right, fwd).normalize();
        cwMat.makeBasis(right, orthoUp, fwd);
        cwQuat.setFromRotationMatrix(cwMat);
        const xRotate = new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(1, 0, 0),
          -Math.PI * 0.5,
        );
        cwQuat.multiply(xRotate);
        cwSlabs.push({
          position: [s.point.x, s.point.y + 0.012, s.point.z],
          quaternion: [cwQuat.x, cwQuat.y, cwQuat.z, cwQuat.w],
          width: s.halfWidth * 1.82,
        });
      }
    }

    // Steel expansion-joint strips at every bridge deck entry & exit
    const joints: {
      position: [number, number, number];
      quaternion: [number, number, number, number];
      width: number;
    }[] = [];
    for (const road of roadSpline.roads) {
      const count = road.samples.length;
      for (let i = 0; i < count - 1; i++) {
        const s = road.samples[i];
        const sNext = road.samples[(i + 1) % count];
        if (s.isBridge !== sNext.isBridge) {
          const edge = s.isBridge ? s : sNext;
          const fwd = edge.tangent.clone().normalize();
          const right = new THREE.Vector3().crossVectors(fwd, cwUp).normalize();
          const orthoUp = new THREE.Vector3().crossVectors(right, fwd).normalize();
          cwMat.makeBasis(right, orthoUp, fwd);
          cwQuat.setFromRotationMatrix(cwMat);
          joints.push({
            position: [edge.point.x, edge.point.y + 0.008, edge.point.z],
            quaternion: [cwQuat.x, cwQuat.y, cwQuat.z, cwQuat.w],
            width: edge.halfWidth * 1.98,
          });
        }
      }
    }

    const kinds: IndianSignKind[] = [
      'speed-30',
      'speed-40',
      'speed-60',
      'speed-80',
      'speed-100',
      'chevron-left',
      'chevron-right',
      'breaker-warn',
      'narrow-bridge',
      'steep-climb',
      'steep-descent',
      'hairpin-left',
      'hairpin-right',
      'no-overtake',
      'pedestrian-warn',
      'village-ahead',
      'route-nh37',
      'route-sh21',
      'tea-estate-sign',
      'junction-jorhat',
      'junction-tea',
      'gantry-nh',
      'gantry-town',
      'pass-sikkim',
      'monastery-sign',
    ];
    const sTex = {} as Record<IndianSignKind, THREE.CanvasTexture>;
    const sFaceMats = {} as Record<IndianSignKind, THREE.MeshStandardMaterial>;
    const signAniso = Math.min(8, maxAniso);
    for (const k of kinds) {
      sTex[k] = createSignTexture(k, signAniso);
      sFaceMats[k] = new THREE.MeshStandardMaterial({
        map: sTex[k],
        roughness: k.startsWith('gantry-') ? 0.32 : 0.34,
        metalness: 0.08,
      });
    }

    const sbTex = createSpeedBreakerTexture();
    const culvertBoreMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.95 });
    const speedBreakerMat = new THREE.MeshStandardMaterial({ map: sbTex, roughness: 0.76 });
    const gantryPoleMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.78, roughness: 0.34 });
    const gantryBeamMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.78, roughness: 0.34 });
    const signPostMat = new THREE.MeshStandardMaterial({ color: '#8c95a2', metalness: 0.82, roughness: 0.32 });
    const signBackRoundTriMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.76, roughness: 0.36 });
    const signBackSquareMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.72, roughness: 0.38 });
    const crosswalkMat = new THREE.MeshStandardMaterial({
      map: cwTex,
      transparent: true,
      depthWrite: false,
      roughness: 0.86,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -6,
    });
    const jointPlateMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      metalness: 0.72,
      roughness: 0.38,
    });
    const jointGapMat = new THREE.MeshStandardMaterial({
      color: '#18181b',
      roughness: 0.92,
    });
    const drainGrateMat = new THREE.MeshStandardMaterial({
      color: '#272b30',
      metalness: 0.58,
      roughness: 0.60,
    });
    const guardrailBeamMat = new THREE.MeshStandardMaterial({
      color: '#a8b1bd',
      metalness: 0.82,
      roughness: 0.30,
      envMapIntensity: 1.4,
      side: THREE.DoubleSide,
    });
    const wireMat = new THREE.LineBasicMaterial({ color: '#1f2937' });

    const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    const unitPlaneGeo = new THREE.PlaneGeometry(1, 1);
    const pierCylGeo = new THREE.CylinderGeometry(0.58, 0.72, 1, 10);
    const culvertBoreGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.14, 12);
    culvertBoreGeo.rotateZ(Math.PI * 0.5);
    const signPostGeo = new THREE.CylinderGeometry(0.042, 0.046, 2.7, 8);
    signPostGeo.translate(0, 1.35, 0);
    const signSquareBackGeo = new THREE.BoxGeometry(0.88, 0.88, 0.032);
    const signSquareFrontGeo = new THREE.PlaneGeometry(0.84, 0.84);
    signSquareFrontGeo.translate(0, 0, 0.018);
    const gantryFootGeo = new THREE.CylinderGeometry(0.42, 0.48, 0.4, 8);
    const gantryPoleGeo = new THREE.CylinderGeometry(0.18, 0.22, 7.2, 8);
    const gantryBeamGeo = new THREE.BoxGeometry(21.4, 0.42, 0.42);
    const gantryBoardGeo = new THREE.BoxGeometry(8.4, 2.8, 0.14);

    // Flanged I-channel steel guardrail post + spacer block + ground collar (1 instanced draw call)
    const postWeb = new THREE.BoxGeometry(0.08, 0.84, 0.12);
    postWeb.translate(0, 0.36, 0);
    const postCollar = new THREE.BoxGeometry(0.15, 0.08, 0.16);
    postCollar.translate(0, 0.01, 0);
    const postBracket = new THREE.BoxGeometry(0.13, 0.16, 0.09);
    postBracket.translate(0, 0.58, 0);
    const pGeo = mergeSimpleGeos([postWeb, postCollar, postBracket]);

    // Angled reflector tab mounted neatly on top of guardrail post (per-instance color)
    const delGeo = new THREE.BoxGeometry(0.11, 0.075, 0.045);
    delGeo.translate(0, 0.81, 0);

    // Flared guardrail terminal end-shoe & concrete ground anchor + reflector collar
    const gtShoe = new THREE.BoxGeometry(0.24, 0.34, 0.44);
    gtShoe.translate(0, 0.38, 0);
    const gtFoot = new THREE.BoxGeometry(0.32, 0.24, 0.38);
    gtFoot.translate(0, 0.10, 0);
    const gtPost = new THREE.BoxGeometry(0.11, 0.46, 0.12);
    gtPost.translate(0, 0.28, 0);
    const gTermGeo = mergeSimpleGeos([gtShoe, gtFoot, gtPost]);
    const gTermBandGeo = new THREE.BoxGeometry(0.26, 0.14, 0.14);
    gTermBandGeo.translate(0, 0.46, 0.17);

    // 3D Cat's-Eye Reflective Road Stud (cast aluminium housing + beveled lens strip)
    const rStudBodyGeo = new THREE.BoxGeometry(0.115, 0.020, 0.115);
    rStudBodyGeo.translate(0, 0.008, 0);
    const rStudLensGeo = new THREE.BoxGeometry(0.082, 0.014, 0.026);
    rStudLensGeo.translate(0, 0.015, 0);

    // Slotted Cast-Iron Roadside Storm-Drain Grate (perimeter frame + 4 longitudinal bars)
    const dgFrameL = new THREE.BoxGeometry(0.06, 0.03, 0.88);
    dgFrameL.translate(-0.24, 0.0, 0);
    const dgFrameR = new THREE.BoxGeometry(0.06, 0.03, 0.88);
    dgFrameR.translate(0.24, 0.0, 0);
    const dgFrameF = new THREE.BoxGeometry(0.54, 0.03, 0.06);
    dgFrameF.translate(0, 0, 0.41);
    const dgFrameB = new THREE.BoxGeometry(0.54, 0.03, 0.06);
    dgFrameB.translate(0, 0, -0.41);
    const dgBar1 = new THREE.BoxGeometry(0.032, 0.022, 0.78);
    dgBar1.translate(-0.12, 0.004, 0);
    const dgBar2 = new THREE.BoxGeometry(0.032, 0.022, 0.78);
    dgBar2.translate(0, 0.004, 0);
    const dgBar3 = new THREE.BoxGeometry(0.032, 0.022, 0.78);
    dgBar3.translate(0.12, 0.004, 0);
    const dGrateGeo = mergeSimpleGeos([dgFrameL, dgFrameR, dgFrameF, dgFrameB, dgBar1, dgBar2, dgBar3]);

    const mBaseGeo = buildJerseyMedianGeometry();
    const mCapGeo = new THREE.BoxGeometry(0.36, 0.12, 3.6);
    mCapGeo.translate(0, 0.76, 0);
    const mNoseGeo = buildMedianNoseGeometry();

    const rWallGeo = new THREE.BoxGeometry(1, 1, 1);
    const rCapGeo = new THREE.BoxGeometry(1, 0.14, 1);
    const rButtressGeo = new THREE.BoxGeometry(1, 1, 1);

    const eMarkerGeo = new THREE.BoxGeometry(0.22, 0.78, 0.22);
    eMarkerGeo.translate(0, 0.32, 0);
    const eMarkerBandGeo = new THREE.BoxGeometry(0.235, 0.14, 0.235);
    eMarkerBandGeo.translate(0, 0.56, 0);

    const sCircFront = new THREE.CircleGeometry(0.45, 24);
    sCircFront.translate(0, 0, 0.018);
    const sCircBack = new THREE.CylinderGeometry(0.46, 0.46, 0.024, 24);
    sCircBack.rotateX(Math.PI * 0.5);
    const sTriFront = buildTriangleSignGeometry();
    const sTriBack = buildTriangleBackingGeometry();
    const sFootGeo = new THREE.CylinderGeometry(0.14, 0.17, 0.22, 8);
    sFootGeo.translate(0, 0.05, 0);

    const msBase = new THREE.BoxGeometry(0.42, 0.62, 0.22);
    msBase.translate(0, 0.31, 0);
    const msCap = new THREE.CylinderGeometry(0.21, 0.21, 0.22, 10, 1, false, 0, Math.PI);
    msCap.rotateY(Math.PI * 0.5);
    msCap.rotateZ(Math.PI * 0.5);
    msCap.translate(0, 0.64, 0);

    // Double-sided front & back KM distance face plates with per-instance atlas UV offset
    const msPlaqueFront = new THREE.PlaneGeometry(0.36, 0.36);
    msPlaqueFront.translate(0, 0.34, 0.114);
    const msPlaqueBack = new THREE.PlaneGeometry(0.36, 0.36);
    msPlaqueBack.rotateY(Math.PI);
    msPlaqueBack.translate(0, 0.34, -0.114);
    const msPlaqueGeo = mergeSimpleGeos([msPlaqueFront, msPlaqueBack]);
    if (worldProps.milestones.length > 0) {
      const tileUvs = new Float32Array(worldProps.milestones.length * 2);
      for (let i = 0; i < worldProps.milestones.length; i++) {
        const km = Math.max(1, Math.min(64, Math.round(worldProps.milestones[i].km)));
        const idx = km - 1;
        const col = idx % 8;
        const row = Math.floor(idx / 8);
        tileUvs[i * 2] = col / 8;
        tileUvs[i * 2 + 1] = (7 - row) / 8;
      }
      msPlaqueGeo.setAttribute('aTileUv', new THREE.InstancedBufferAttribute(tileUvs, 2));
    }

    // 200m Hectometre Boundary Stone
    const hmBaseGeo = new THREE.BoxGeometry(0.26, 0.42, 0.15);
    hmBaseGeo.translate(0, 0.19, 0);
    const hmBandGeo = new THREE.BoxGeometry(0.272, 0.11, 0.16);
    hmBandGeo.translate(0, 0.36, 0);

    // Concrete Prestressed RCC Pole: tapered 4-chamfered shaft + plinth collar + top steel cap
    const concShaft = new THREE.CylinderGeometry(0.11, 0.19, 7.08, 4);
    concShaft.rotateY(Math.PI * 0.25);
    concShaft.translate(0, 3.52, 0);
    const concPlinth = new THREE.BoxGeometry(0.34, 0.38, 0.34);
    concPlinth.translate(0, 0.14, 0);
    const concCap = new THREE.BoxGeometry(0.20, 0.08, 0.20);
    concCap.translate(0, 7.06, 0);
    const cPoleMast = mergeSimpleGeos([concShaft, concPlinth, concCap]);

    // Galvanized steel channel crossarm + twin diagonal V-braces + pole clamp band
    const cArmBeam = new THREE.BoxGeometry(1.36, 0.085, 0.095);
    cArmBeam.translate(0, 6.72, 0);
    const cArmClamp = new THREE.BoxGeometry(0.24, 0.14, 0.24);
    cArmClamp.translate(0, 6.72, 0);
    const cArmBraceL = new THREE.BoxGeometry(0.58, 0.04, 0.04);
    cArmBraceL.rotateZ(Math.PI * 0.26);
    cArmBraceL.translate(-0.24, 6.48, 0);
    const cArmBraceR = new THREE.BoxGeometry(0.58, 0.04, 0.04);
    cArmBraceR.rotateZ(-Math.PI * 0.26);
    cArmBraceR.translate(0.24, 6.48, 0);
    const cPoleArm = mergeSimpleGeos([cArmBeam, cArmClamp, cArmBraceL, cArmBraceR]);

    // Rural Wood Pole: tapered creosote timber mast + weathered base collar
    const woodShaft = new THREE.CylinderGeometry(0.085, 0.145, 7.04, 8);
    woodShaft.translate(0, 3.5, 0);
    const woodCollar = new THREE.CylinderGeometry(0.16, 0.19, 0.30, 8);
    woodCollar.translate(0, 0.11, 0);
    const wPoleMast = mergeSimpleGeos([woodShaft, woodCollar]);

    // Timber crossarm + bolted angled side braces + saddle block
    const wArmBeam = new THREE.BoxGeometry(1.30, 0.10, 0.10);
    wArmBeam.translate(0, 6.72, 0);
    const wArmSaddle = new THREE.BoxGeometry(0.22, 0.13, 0.22);
    wArmSaddle.translate(0, 6.72, 0);
    const wArmBraceL = new THREE.BoxGeometry(0.54, 0.045, 0.045);
    wArmBraceL.rotateZ(Math.PI * 0.26);
    wArmBraceL.translate(-0.22, 6.48, 0);
    const wArmBraceR = new THREE.BoxGeometry(0.54, 0.045, 0.045);
    wArmBraceR.rotateZ(-Math.PI * 0.26);
    wArmBraceR.translate(0.22, 6.48, 0);
    const wPoleArm = mergeSimpleGeos([wArmBeam, wArmSaddle, wArmBraceL, wArmBraceR]);

    // Multi-shed ceramic pin insulators (top 3 phases) + side neutral spool insulator
    const insParts: THREE.BufferGeometry[] = [];
    for (const ix of [-0.52, 0, 0.52]) {
      const insBase = new THREE.CylinderGeometry(0.036, 0.052, 0.08, 6);
      insBase.translate(ix, 6.79, 0);
      const insShed = new THREE.CylinderGeometry(0.048, 0.064, 0.04, 6);
      insShed.translate(ix, 6.84, 0);
      insParts.push(insBase, insShed);
    }
    const spool = new THREE.CylinderGeometry(0.045, 0.045, 0.09, 6);
    spool.rotateZ(Math.PI * 0.5);
    spool.translate(0.17, 6.22, 0);
    insParts.push(spool);
    const epInsulators = mergeSimpleGeos(insParts);

    // Swan-neck galvanized streetlamp arm + pole clamp + hooded luminaire cowl
    const lClamp = new THREE.CylinderGeometry(0.145, 0.145, 0.14, 8);
    lClamp.translate(0, 5.56, 0);
    const lArm1 = new THREE.BoxGeometry(0.86, 0.06, 0.06);
    lArm1.rotateZ(0.24);
    lArm1.translate(0.41, 5.66, 0);
    const lArm2 = new THREE.BoxGeometry(0.58, 0.055, 0.055);
    lArm2.rotateZ(0.08);
    lArm2.translate(1.06, 5.79, 0);
    const lHood = new THREE.BoxGeometry(0.48, 0.085, 0.24);
    lHood.translate(1.36, 5.83, 0);
    const lBrkGeo = mergeSimpleGeos([lClamp, lArm1, lArm2, lHood]);

    const lBulbGeo = new THREE.BoxGeometry(0.40, 0.05, 0.18);
    lBulbGeo.translate(1.36, 5.775, 0);

    // Pole-mounted Distribution Transformer (mounting channels + finned tank + HV ceramic bushings)
    const xfTank = new THREE.BoxGeometry(0.66, 0.90, 0.54);
    xfTank.translate(-0.44, 4.18, 0);
    const xfMount = new THREE.BoxGeometry(0.48, 0.14, 0.34);
    xfMount.translate(-0.18, 4.46, 0);
    const xfMountLow = new THREE.BoxGeometry(0.48, 0.12, 0.34);
    xfMountLow.translate(-0.18, 3.84, 0);
    const xfFin = new THREE.BoxGeometry(0.76, 0.64, 0.62);
    xfFin.translate(-0.44, 4.16, 0);
    const xfBush1 = new THREE.CylinderGeometry(0.025, 0.042, 0.22, 6);
    xfBush1.translate(-0.56, 4.72, -0.14);
    const xfBush2 = new THREE.CylinderGeometry(0.025, 0.042, 0.22, 6);
    xfBush2.translate(-0.44, 4.72, 0.0);
    const xfBush3 = new THREE.CylinderGeometry(0.025, 0.042, 0.22, 6);
    xfBush3.translate(-0.32, 4.72, 0.14);
    const xfGeo = mergeSimpleGeos([xfTank, xfMount, xfMountLow, xfFin, xfBush1, xfBush2, xfBush3]);

    return {
      road2LaneGeo: roadMesh.geometry2Lane,
      road4LaneGeo: roadMesh.geometry4Lane,
      roadTownGeo: roadMesh.geometryTown,
      roadRuralGeo: roadMesh.geometryRural,
      junctionApronGeo: roadMesh.junctionApronGeo,
      bridgeDeckGeo: roadMesh.bridgeDeckGeo,
      bridgeCurbGeo: roadMesh.bridgeCurbGeo,
      vergeGeo: vGeo,
      markingsGeo: mGeo,
      townKerbsGeo: tkGeo,
      vergeTex: vTex,
      vergeNormal: vNorm,
      concreteTexHandle: cTexHandle,
      concreteNormalHandle: cNormHandle,
      masonryTexHandle: mTexHandle,
      fenceWoodTex: fWoodTex,
      crosswalkTex: cwTex,
      milestoneAtlasTex: msAtlasTex,
      crosswalkSlabs: cwSlabs,
      bridgeJoints: joints,
      railBeamGeo: beamGeo,
      drainCurbGeo: drainGeo,
      wireGeo: wires,
      spurGeos: sGeos,
      roadTextures: rTex,
      signTextures: sTex,
      breakerTex: sbTex,
      postGeo: pGeo,
      delineatorGeo: delGeo,
      guardrailTermGeo: gTermGeo,
      guardrailTermBandGeo: gTermBandGeo,
      roadStudBodyGeo: rStudBodyGeo,
      roadStudLensGeo: rStudLensGeo,
      drainGrateGeo: dGrateGeo,
      medianBaseGeo: mBaseGeo,
      medianCapGeo: mCapGeo,
      medianNoseGeo: mNoseGeo,
      retainingWallGeo: rWallGeo,
      retainingCapGeo: rCapGeo,
      retainingButtressGeo: rButtressGeo,
      edgeMarkerGeo: eMarkerGeo,
      edgeMarkerBandGeo: eMarkerBandGeo,
      signCircleFrontGeo: sCircFront,
      signCircleBackGeo: sCircBack,
      signTriFrontGeo: sTriFront,
      signTriBackGeo: sTriBack,
      signSquareFrontGeo,
      signSquareBackGeo,
      signFootingGeo: sFootGeo,
      signPostGeo,
      unitBoxGeo,
      unitPlaneGeo,
      pierCylGeo,
      culvertBoreGeo,
      gantryFootGeo,
      gantryPoleGeo,
      gantryBeamGeo,
      gantryBoardGeo,
      milestoneBaseGeo: msBase,
      milestoneCapGeo: msCap,
      milestonePlaqueGeo: msPlaqueGeo,
      hectometreBaseGeo: hmBaseGeo,
      hectometreBandGeo: hmBandGeo,
      concPoleMastGeo: cPoleMast,
      concPoleArmGeo: cPoleArm,
      woodPoleMastGeo: wPoleMast,
      woodPoleArmGeo: wPoleArm,
      poleInsulatorGeo: epInsulators,
      lampBracketGeo: lBrkGeo,
      lampBulbGeo: lBulbGeo,
      transformerGeo: xfGeo,
      roadMaterials: {
        road2LaneMat,
        road4LaneMat,
        roadTownMat,
        roadRuralMat,
        junctionApronMat,
        spurTownMat,
        spurPlainMat,
        vergeMat,
        markingsMat,
        townKerbsMat,
        milestonePlaqueMat,
        bridgeDeckMat,
        bridgeCurbMat,
        bridgePierMat,
        drainMat,
        culvertMat,
        culvertBoreMat,
        speedBreakerMat,
        gantryPoleMat,
        gantryBeamMat,
        signPostMat,
        signBackRoundTriMat,
        signBackSquareMat,
        medianMat,
        retainingMat,
        crosswalkMat,
        jointPlateMat,
        jointGapMat,
        drainGrateMat,
        guardrailBeamMat,
        wireMat,
      },
      signFaceMats: sFaceMats,
      cloudTimeUniform: cTimeUniform,
    };
  }, [gl, isMobile, worldProps.electricPoles, worldProps.milestones, worldProps.spurRoads]);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (postsRef.current && delineatorRef.current && worldProps.guardrailPosts.length > 0) {
      for (let i = 0; i < worldProps.guardrailPosts.length; i++) {
        const post = worldProps.guardrailPosts[i];
        dummy.position.set(post.position[0], post.position[1], post.position[2]);
        dummy.rotation.set(0, post.rotationY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        postsRef.current.setMatrixAt(i, dummy.matrix);
        delineatorRef.current.setMatrixAt(i, dummy.matrix);
        color.set(post.delineatorColor);
        delineatorRef.current.setColorAt(i, color);
      }
      postsRef.current.instanceMatrix.needsUpdate = true;
      delineatorRef.current.instanceMatrix.needsUpdate = true;
      if (delineatorRef.current.instanceColor) {
        delineatorRef.current.instanceColor.needsUpdate = true;
      }
      postsRef.current.computeBoundingSphere();
      delineatorRef.current.computeBoundingSphere();
    }

    if (
      guardrailTermRef.current &&
      guardrailTermBandRef.current &&
      worldProps.guardrailTerminals.length > 0
    ) {
      for (let i = 0; i < worldProps.guardrailTerminals.length; i++) {
        const gt = worldProps.guardrailTerminals[i];
        dummy.position.set(gt.position[0], gt.position[1], gt.position[2]);
        dummy.rotation.set(0, gt.rotationY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        guardrailTermRef.current.setMatrixAt(i, dummy.matrix);
        guardrailTermBandRef.current.setMatrixAt(i, dummy.matrix);
        color.set(gt.isBridgeApproach ? '#ef4444' : '#facc15');
        guardrailTermBandRef.current.setColorAt(i, color);
      }
      guardrailTermRef.current.instanceMatrix.needsUpdate = true;
      guardrailTermBandRef.current.instanceMatrix.needsUpdate = true;
      if (guardrailTermBandRef.current.instanceColor) {
        guardrailTermBandRef.current.instanceColor.needsUpdate = true;
      }
      guardrailTermRef.current.computeBoundingSphere();
      guardrailTermBandRef.current.computeBoundingSphere();
    }

    if (
      roadStudBodyRef.current &&
      roadStudLensRef.current &&
      worldProps.roadStuds.length > 0
    ) {
      for (let i = 0; i < worldProps.roadStuds.length; i++) {
        const rs = worldProps.roadStuds[i];
        dummy.position.set(rs.position[0], rs.position[1], rs.position[2]);
        dummy.rotation.set(0, rs.rotationY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        roadStudBodyRef.current.setMatrixAt(i, dummy.matrix);
        roadStudLensRef.current.setMatrixAt(i, dummy.matrix);
        color.set(rs.color);
        roadStudLensRef.current.setColorAt(i, color);
      }
      roadStudBodyRef.current.instanceMatrix.needsUpdate = true;
      roadStudLensRef.current.instanceMatrix.needsUpdate = true;
      if (roadStudLensRef.current.instanceColor) {
        roadStudLensRef.current.instanceColor.needsUpdate = true;
      }
      roadStudBodyRef.current.computeBoundingSphere();
      roadStudLensRef.current.computeBoundingSphere();
    }

    if (drainGrateRef.current && worldProps.drainGrates.length > 0) {
      for (let i = 0; i < worldProps.drainGrates.length; i++) {
        const dg = worldProps.drainGrates[i];
        dummy.position.set(dg.position[0], dg.position[1], dg.position[2]);
        dummy.rotation.set(0, dg.rotationY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        drainGrateRef.current.setMatrixAt(i, dummy.matrix);
      }
      drainGrateRef.current.instanceMatrix.needsUpdate = true;
      drainGrateRef.current.computeBoundingSphere();
    }

    if (medianBaseRef.current && medianCapRef.current && worldProps.medianBlocks.length > 0) {
      for (let i = 0; i < worldProps.medianBlocks.length; i++) {
        const mb = worldProps.medianBlocks[i];
        dummy.position.set(mb.position[0], mb.position[1], mb.position[2]);
        dummy.rotation.set(0, mb.rotationY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        medianBaseRef.current.setMatrixAt(i, dummy.matrix);
        medianCapRef.current.setMatrixAt(i, dummy.matrix);

        color.set(i % 2 === 0 ? '#facc15' : '#1e293b');
        medianCapRef.current.setColorAt(i, color);
      }
      medianBaseRef.current.instanceMatrix.needsUpdate = true;
      medianCapRef.current.instanceMatrix.needsUpdate = true;
      if (medianCapRef.current.instanceColor) {
        medianCapRef.current.instanceColor.needsUpdate = true;
      }
      medianBaseRef.current.computeBoundingSphere();
      medianCapRef.current.computeBoundingSphere();
    }

    if (medianNoseRef.current && worldProps.medianNoses.length > 0) {
      for (let i = 0; i < worldProps.medianNoses.length; i++) {
        const mn = worldProps.medianNoses[i];
        dummy.position.set(mn.position[0], mn.position[1], mn.position[2]);
        dummy.rotation.set(0, mn.rotationY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        medianNoseRef.current.setMatrixAt(i, dummy.matrix);
      }
      medianNoseRef.current.instanceMatrix.needsUpdate = true;
      medianNoseRef.current.computeBoundingSphere();
    }

    if (
      retainingWallRef.current &&
      retainingCapRef.current &&
      worldProps.retainingWalls.length > 0
    ) {
      for (let i = 0; i < worldProps.retainingWalls.length; i++) {
        const rw = worldProps.retainingWalls[i];
        dummy.position.set(rw.position[0], rw.position[1], rw.position[2]);
        dummy.rotation.set(0, rw.rotationY, 0);
        dummy.scale.set(rw.width, rw.height, rw.length);
        dummy.updateMatrix();
        retainingWallRef.current.setMatrixAt(i, dummy.matrix);

        dummy.position.set(rw.position[0], rw.position[1] + rw.height * 0.5 + 0.05, rw.position[2]);
        dummy.scale.set(rw.width + 0.08, 1, rw.length + 0.04);
        dummy.updateMatrix();
        retainingCapRef.current.setMatrixAt(i, dummy.matrix);
      }
      retainingWallRef.current.instanceMatrix.needsUpdate = true;
      retainingCapRef.current.instanceMatrix.needsUpdate = true;
      retainingWallRef.current.computeBoundingSphere();
      retainingCapRef.current.computeBoundingSphere();
    }

    if (retainingButtressRef.current && retainingButtresses.length > 0) {
      for (let i = 0; i < retainingButtresses.length; i++) {
        const rw = retainingButtresses[i];
        dummy.position.set(rw.position[0], rw.position[1] - 0.04, rw.position[2]);
        dummy.rotation.set(0, rw.rotationY, 0);
        dummy.scale.set(rw.width + 0.36, rw.height * 0.96, 0.56);
        dummy.updateMatrix();
        retainingButtressRef.current.setMatrixAt(i, dummy.matrix);
      }
      retainingButtressRef.current.instanceMatrix.needsUpdate = true;
      retainingButtressRef.current.computeBoundingSphere();
    }

    if (
      edgeMarkerRef.current &&
      edgeMarkerBandRef.current &&
      worldProps.edgeMarkers.length > 0
    ) {
      for (let i = 0; i < worldProps.edgeMarkers.length; i++) {
        const em = worldProps.edgeMarkers[i];
        dummy.position.set(em.position[0], em.position[1], em.position[2]);
        dummy.rotation.set(0, em.rotationY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        edgeMarkerRef.current.setMatrixAt(i, dummy.matrix);
        edgeMarkerBandRef.current.setMatrixAt(i, dummy.matrix);
        color.set(em.isCurveOuter ? '#f59e0b' : '#1f2937');
        edgeMarkerBandRef.current.setColorAt(i, color);
      }
      edgeMarkerRef.current.instanceMatrix.needsUpdate = true;
      edgeMarkerBandRef.current.instanceMatrix.needsUpdate = true;
      if (edgeMarkerBandRef.current.instanceColor) {
        edgeMarkerBandRef.current.instanceColor.needsUpdate = true;
      }
      edgeMarkerRef.current.computeBoundingSphere();
      edgeMarkerBandRef.current.computeBoundingSphere();
    }

    if (
      milestoneBaseRef.current &&
      milestoneCapRef.current &&
      milestonePlaqueRef.current &&
      worldProps.milestones.length > 0
    ) {
      for (let i = 0; i < worldProps.milestones.length; i++) {
        const ms = worldProps.milestones[i];
        dummy.position.set(ms.position[0], ms.position[1], ms.position[2]);
        dummy.rotation.set(0, ms.rotationY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        milestoneBaseRef.current.setMatrixAt(i, dummy.matrix);
        milestoneCapRef.current.setMatrixAt(i, dummy.matrix);
        milestonePlaqueRef.current.setMatrixAt(i, dummy.matrix);
        color.set(ms.capColor);
        milestoneCapRef.current.setColorAt(i, color);
      }
      milestoneBaseRef.current.instanceMatrix.needsUpdate = true;
      milestoneCapRef.current.instanceMatrix.needsUpdate = true;
      milestonePlaqueRef.current.instanceMatrix.needsUpdate = true;
      if (milestoneCapRef.current.instanceColor) {
        milestoneCapRef.current.instanceColor.needsUpdate = true;
      }
      milestoneBaseRef.current.computeBoundingSphere();
      milestoneCapRef.current.computeBoundingSphere();
      milestonePlaqueRef.current.computeBoundingSphere();
    }

    if (
      hectometreBaseRef.current &&
      hectometreBandRef.current &&
      worldProps.hectometreStones.length > 0
    ) {
      for (let i = 0; i < worldProps.hectometreStones.length; i++) {
        const hm = worldProps.hectometreStones[i];
        dummy.position.set(hm.position[0], hm.position[1], hm.position[2]);
        dummy.rotation.set(0, hm.rotationY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        hectometreBaseRef.current.setMatrixAt(i, dummy.matrix);
        hectometreBandRef.current.setMatrixAt(i, dummy.matrix);
        color.set(hm.bandColor);
        hectometreBandRef.current.setColorAt(i, color);
      }
      hectometreBaseRef.current.instanceMatrix.needsUpdate = true;
      hectometreBandRef.current.instanceMatrix.needsUpdate = true;
      if (hectometreBandRef.current.instanceColor) {
        hectometreBandRef.current.instanceColor.needsUpdate = true;
      }
      hectometreBaseRef.current.computeBoundingSphere();
      hectometreBandRef.current.computeBoundingSphere();
    }

    if (concretePoleMastRef.current && concretePoleArmRef.current && concretePoles.length > 0) {
      for (let i = 0; i < concretePoles.length; i++) {
        const ep = concretePoles[i];
        dummy.position.set(ep.position[0], ep.position[1], ep.position[2]);
        dummy.rotation.set(0, ep.rotationY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        concretePoleMastRef.current.setMatrixAt(i, dummy.matrix);
        concretePoleArmRef.current.setMatrixAt(i, dummy.matrix);
      }
      concretePoleMastRef.current.instanceMatrix.needsUpdate = true;
      concretePoleArmRef.current.instanceMatrix.needsUpdate = true;
      concretePoleMastRef.current.computeBoundingSphere();
      concretePoleArmRef.current.computeBoundingSphere();
    }

    if (woodPoleMastRef.current && woodPoleArmRef.current && woodPoles.length > 0) {
      for (let i = 0; i < woodPoles.length; i++) {
        const ep = woodPoles[i];
        dummy.position.set(ep.position[0], ep.position[1], ep.position[2]);
        // Subtle organic lean on rural timber poles
        const leanZ = ((i % 5) - 2) * 0.008;
        dummy.rotation.set(0, ep.rotationY, leanZ, 'YXZ');
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        woodPoleMastRef.current.setMatrixAt(i, dummy.matrix);
        woodPoleArmRef.current.setMatrixAt(i, dummy.matrix);
      }
      woodPoleMastRef.current.instanceMatrix.needsUpdate = true;
      woodPoleArmRef.current.instanceMatrix.needsUpdate = true;
      woodPoleMastRef.current.computeBoundingSphere();
      woodPoleArmRef.current.computeBoundingSphere();
    }

    if (poleInsulatorRef.current && worldProps.electricPoles.length > 0) {
      for (let i = 0; i < worldProps.electricPoles.length; i++) {
        const ep = worldProps.electricPoles[i];
        dummy.position.set(ep.position[0], ep.position[1], ep.position[2]);
        dummy.rotation.set(0, ep.rotationY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poleInsulatorRef.current.setMatrixAt(i, dummy.matrix);
      }
      poleInsulatorRef.current.instanceMatrix.needsUpdate = true;
      poleInsulatorRef.current.computeBoundingSphere();
    }

    if (lampBracketRef.current && lampBulbRef.current && lampPoles.length > 0) {
      for (let i = 0; i < lampPoles.length; i++) {
        const ep = lampPoles[i];
        dummy.position.set(ep.position[0], ep.position[1], ep.position[2]);
        dummy.rotation.set(0, ep.rotationY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lampBracketRef.current.setMatrixAt(i, dummy.matrix);
        lampBulbRef.current.setMatrixAt(i, dummy.matrix);
      }
      lampBracketRef.current.instanceMatrix.needsUpdate = true;
      lampBulbRef.current.instanceMatrix.needsUpdate = true;
      lampBracketRef.current.computeBoundingSphere();
      lampBulbRef.current.computeBoundingSphere();
    }

    if (transformerRef.current && transformerPoles.length > 0) {
      for (let i = 0; i < transformerPoles.length; i++) {
        const ep = transformerPoles[i];
        dummy.position.set(ep.position[0], ep.position[1], ep.position[2]);
        dummy.rotation.set(0, ep.rotationY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        transformerRef.current.setMatrixAt(i, dummy.matrix);
      }
      transformerRef.current.instanceMatrix.needsUpdate = true;
      transformerRef.current.computeBoundingSphere();
    }

    // Batch crosswalks, bridge joints, bridge abutments, bridge piers, culverts, speed breakers & road signs
    const parentObj = new THREE.Object3D();
    const childObj = new THREE.Object3D();
    const composedMat = new THREE.Matrix4();

    if (crosswalkRef.current && crosswalkSlabs.length > 0) {
      for (let i = 0; i < crosswalkSlabs.length; i++) {
        const cw = crosswalkSlabs[i];
        dummy.position.set(cw.position[0], cw.position[1], cw.position[2]);
        dummy.quaternion.set(cw.quaternion[0], cw.quaternion[1], cw.quaternion[2], cw.quaternion[3]);
        dummy.scale.set(cw.width, 3.2, 1);
        dummy.updateMatrix();
        crosswalkRef.current.setMatrixAt(i, dummy.matrix);
      }
      crosswalkRef.current.instanceMatrix.needsUpdate = true;
      crosswalkRef.current.computeBoundingSphere();
      dummy.rotation.set(0, 0, 0);
    }

    if (jointPlateRef.current && jointGapRef.current && bridgeJoints.length > 0) {
      for (let i = 0; i < bridgeJoints.length; i++) {
        const bj = bridgeJoints[i];
        parentObj.position.set(bj.position[0], bj.position[1], bj.position[2]);
        parentObj.quaternion.set(bj.quaternion[0], bj.quaternion[1], bj.quaternion[2], bj.quaternion[3]);
        parentObj.scale.set(1, 1, 1);
        parentObj.updateMatrix();

        childObj.position.set(0, 0, 0);
        childObj.rotation.set(0, 0, 0);
        childObj.scale.set(bj.width, 0.016, 0.34);
        childObj.updateMatrix();
        composedMat.multiplyMatrices(parentObj.matrix, childObj.matrix);
        jointPlateRef.current.setMatrixAt(i, composedMat);

        childObj.position.set(0, 0.004, 0);
        childObj.scale.set(bj.width * 0.98, 0.018, 0.08);
        childObj.updateMatrix();
        composedMat.multiplyMatrices(parentObj.matrix, childObj.matrix);
        jointGapRef.current.setMatrixAt(i, composedMat);
      }
      jointPlateRef.current.instanceMatrix.needsUpdate = true;
      jointGapRef.current.instanceMatrix.needsUpdate = true;
      jointPlateRef.current.computeBoundingSphere();
      jointGapRef.current.computeBoundingSphere();
      parentObj.rotation.set(0, 0, 0);
    }

    if (abutmentBoxRef.current && worldProps.bridgeAbutments.length > 0) {
      let abIdx = 0;
      for (let i = 0; i < worldProps.bridgeAbutments.length; i++) {
        const ab = worldProps.bridgeAbutments[i];
        parentObj.position.set(ab.position[0], ab.position[1], ab.position[2]);
        parentObj.rotation.set(0, ab.rotationY, 0);
        parentObj.scale.set(1, 1, 1);
        parentObj.updateMatrix();

        childObj.position.set(0, -1.55, ab.isStart ? -0.35 : 0.35);
        childObj.rotation.set(0, 0, 0);
        childObj.scale.set(ab.halfWidth * 2.15, 2.9, 0.95);
        childObj.updateMatrix();
        composedMat.multiplyMatrices(parentObj.matrix, childObj.matrix);
        abutmentBoxRef.current.setMatrixAt(abIdx++, composedMat);

        for (const side of [-1, 1]) {
          childObj.position.set(
            side * (ab.halfWidth + 0.95),
            -0.85,
            ab.isStart ? -1.4 : 1.4,
          );
          childObj.rotation.set(0, side * (ab.isStart ? -0.45 : 0.45), 0);
          childObj.scale.set(0.45, 2.1, 2.6);
          childObj.updateMatrix();
          composedMat.multiplyMatrices(parentObj.matrix, childObj.matrix);
          abutmentBoxRef.current.setMatrixAt(abIdx++, composedMat);
        }
      }
      abutmentBoxRef.current.instanceMatrix.needsUpdate = true;
      abutmentBoxRef.current.computeBoundingSphere();
    }

    if (
      pierCylRef.current &&
      pierFootingRef.current &&
      pierCapRef.current &&
      worldProps.bridgePiers.length > 0
    ) {
      let cylIdx = 0;
      for (let i = 0; i < worldProps.bridgePiers.length; i++) {
        const pier = worldProps.bridgePiers[i];
        parentObj.position.set(pier.position[0], pier.position[1], pier.position[2]);
        parentObj.rotation.set(0, pier.rotationY, 0);
        parentObj.scale.set(1, 1, 1);
        parentObj.updateMatrix();

        childObj.rotation.set(0, 0, 0);
        childObj.scale.set(1, pier.height, 1);
        childObj.position.set(-pier.width * 0.34, 0, 0);
        childObj.updateMatrix();
        composedMat.multiplyMatrices(parentObj.matrix, childObj.matrix);
        pierCylRef.current.setMatrixAt(cylIdx++, composedMat);

        childObj.position.set(pier.width * 0.34, 0, 0);
        childObj.updateMatrix();
        composedMat.multiplyMatrices(parentObj.matrix, childObj.matrix);
        pierCylRef.current.setMatrixAt(cylIdx++, composedMat);

        childObj.position.set(0, -pier.height * 0.5 + 1.3, 0);
        childObj.scale.set(pier.width * 0.96, 1.3, 1.95);
        childObj.updateMatrix();
        composedMat.multiplyMatrices(parentObj.matrix, childObj.matrix);
        pierFootingRef.current.setMatrixAt(i, composedMat);

        childObj.position.set(0, pier.height * 0.5 - 0.55, 0);
        childObj.scale.set(pier.width * 0.92, 0.75, 1.3);
        childObj.updateMatrix();
        composedMat.multiplyMatrices(parentObj.matrix, childObj.matrix);
        pierCapRef.current.setMatrixAt(i, composedMat);
      }
      pierCylRef.current.instanceMatrix.needsUpdate = true;
      pierFootingRef.current.instanceMatrix.needsUpdate = true;
      pierCapRef.current.instanceMatrix.needsUpdate = true;
      pierCylRef.current.computeBoundingSphere();
      pierFootingRef.current.computeBoundingSphere();
      pierCapRef.current.computeBoundingSphere();
    }

    if (
      culvertWallRef.current &&
      culvertCopingRef.current &&
      culvertBoreRef.current &&
      culvertApronRef.current &&
      worldProps.culverts.length > 0
    ) {
      let wallIdx = 0;
      let sideIdx = 0;
      for (let i = 0; i < worldProps.culverts.length; i++) {
        const c = worldProps.culverts[i];
        parentObj.position.set(c.position[0], c.position[1], c.position[2]);
        parentObj.rotation.set(0, c.rotationY, 0);
        parentObj.scale.set(1, 1, 1);
        parentObj.updateMatrix();

        for (const side of [-1, 1]) {
          const baseX = side * (c.halfWidth + 1.18);
          const baseY = -0.34;

          childObj.position.set(baseX, baseY, 0);
          childObj.rotation.set(0, 0, 0);
          childObj.scale.set(0.42, 0.82, 2.35);
          childObj.updateMatrix();
          composedMat.multiplyMatrices(parentObj.matrix, childObj.matrix);
          culvertWallRef.current.setMatrixAt(wallIdx++, composedMat);

          for (const wSide of [-1, 1]) {
            childObj.position.set(baseX + side * 0.55, baseY - 0.08, wSide * 1.35);
            childObj.rotation.set(0, side * wSide * 0.45, 0);
            childObj.scale.set(0.26, 0.66, 1.05);
            childObj.updateMatrix();
            composedMat.multiplyMatrices(parentObj.matrix, childObj.matrix);
            culvertWallRef.current.setMatrixAt(wallIdx++, composedMat);
          }

          childObj.position.set(baseX, baseY + 0.43, 0);
          childObj.rotation.set(0, 0, 0);
          childObj.scale.set(0.52, 0.1, 2.45);
          childObj.updateMatrix();
          composedMat.multiplyMatrices(parentObj.matrix, childObj.matrix);
          culvertCopingRef.current.setMatrixAt(sideIdx, composedMat);

          childObj.position.set(baseX + side * 0.2, baseY - 0.08, 0);
          childObj.scale.set(1, 1, 1);
          childObj.updateMatrix();
          composedMat.multiplyMatrices(parentObj.matrix, childObj.matrix);
          culvertBoreRef.current.setMatrixAt(sideIdx, composedMat);

          childObj.position.set(baseX + side * 0.68, baseY - 0.42, 0);
          childObj.scale.set(1.1, 0.14, 2.1);
          childObj.updateMatrix();
          composedMat.multiplyMatrices(parentObj.matrix, childObj.matrix);
          culvertApronRef.current.setMatrixAt(sideIdx, composedMat);

          sideIdx++;
        }
      }
      culvertWallRef.current.instanceMatrix.needsUpdate = true;
      culvertCopingRef.current.instanceMatrix.needsUpdate = true;
      culvertBoreRef.current.instanceMatrix.needsUpdate = true;
      culvertApronRef.current.instanceMatrix.needsUpdate = true;
      culvertWallRef.current.computeBoundingSphere();
      culvertCopingRef.current.computeBoundingSphere();
      culvertBoreRef.current.computeBoundingSphere();
      culvertApronRef.current.computeBoundingSphere();
    }

    if (speedBreakerRef.current && speedBreakers.length > 0) {
      for (let i = 0; i < speedBreakers.length; i++) {
        const sb = speedBreakers[i];
        dummy.position.set(sb.position[0], sb.position[1], sb.position[2]);
        dummy.quaternion.set(sb.quaternion[0], sb.quaternion[1], sb.quaternion[2], sb.quaternion[3]);
        dummy.scale.set(sb.width, 0.085, 1.05);
        dummy.updateMatrix();
        speedBreakerRef.current.setMatrixAt(i, dummy.matrix);
      }
      speedBreakerRef.current.instanceMatrix.needsUpdate = true;
      speedBreakerRef.current.computeBoundingSphere();
      dummy.rotation.set(0, 0, 0);
    }

    if (signFootingInstRef.current && signPostInstRef.current && nonGantrySigns.length > 0) {
      for (let i = 0; i < nonGantrySigns.length; i++) {
        const s = nonGantrySigns[i];
        dummy.position.set(s.position[0], s.position[1], s.position[2]);
        dummy.rotation.set(0, s.rotationY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        signFootingInstRef.current.setMatrixAt(i, dummy.matrix);
        signPostInstRef.current.setMatrixAt(i, dummy.matrix);
      }
      signFootingInstRef.current.instanceMatrix.needsUpdate = true;
      signPostInstRef.current.instanceMatrix.needsUpdate = true;
      signFootingInstRef.current.computeBoundingSphere();
      signPostInstRef.current.computeBoundingSphere();
    }

    const populateSignHeadInst = (
      mesh: THREE.InstancedMesh | null,
      signs: typeof nonGantrySigns,
      yOff: number,
    ) => {
      if (!mesh || signs.length === 0) return;
      for (let i = 0; i < signs.length; i++) {
        const s = signs[i];
        parentObj.position.set(s.position[0], s.position[1], s.position[2]);
        parentObj.rotation.set(0, s.rotationY, 0);
        parentObj.scale.set(1, 1, 1);
        parentObj.updateMatrix();

        childObj.position.set(0, yOff, 0.048);
        childObj.rotation.set(0, 0, 0);
        childObj.scale.set(1, 1, 1);
        childObj.updateMatrix();
        composedMat.multiplyMatrices(parentObj.matrix, childObj.matrix);
        mesh.setMatrixAt(i, composedMat);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    };

    populateSignHeadInst(signBackCircleInstRef.current, circleSigns, 2.45);
    populateSignHeadInst(signBackTriInstRef.current, triSigns, 2.46);
    populateSignHeadInst(signBackSquareInstRef.current, squareSigns, 2.45);

    for (const group of signFaceGroups) {
      const faceInst = signFaceInstRefs.current[group.kind];
      populateSignHeadInst(faceInst, group.signs, group.shape === 'tri' ? 2.46 : 2.45);
    }
  }, [
    worldProps,
    retainingButtresses,
    concretePoles,
    woodPoles,
    lampPoles,
    transformerPoles,
    crosswalkSlabs,
    bridgeJoints,
    speedBreakers,
    nonGantrySigns,
    circleSigns,
    triSigns,
    squareSigns,
    signFaceGroups,
  ]);

  useEffect(() => {
    cloudTimeRef.current = cloudTimeUniform;
    return () => {
      cloudTimeRef.current = null;
    };
  }, [cloudTimeUniform]);

  useFrame((_, delta) => {
    const ct = cloudTimeRef.current;
    if (ct) {
      ct.value += Math.min(delta, 0.05);
    }
  });

  useEffect(() => {
    return () => {
      road2LaneGeo.dispose();
      road4LaneGeo.dispose();
      roadTownGeo.dispose();
      roadRuralGeo.dispose();
      junctionApronGeo.dispose();
      bridgeDeckGeo.dispose();
      bridgeCurbGeo.dispose();
      vergeGeo.dispose();
      markingsGeo.dispose();
      townKerbsGeo.dispose();
      vergeTex.dispose();
      vergeNormal.dispose();
      concreteTexHandle.release();
      concreteNormalHandle.release();
      masonryTexHandle.release();
      fenceWoodTex.map.dispose();
      fenceWoodTex.normalMap.dispose();
      crosswalkTex.dispose();
      milestoneAtlasTex.dispose();
      railBeamGeo.dispose();
      drainCurbGeo.dispose();
      wireGeo.dispose();
      spurGeos.forEach((g) => g.dispose());
      postGeo.dispose();
      delineatorGeo.dispose();
      guardrailTermGeo.dispose();
      guardrailTermBandGeo.dispose();
      roadStudBodyGeo.dispose();
      roadStudLensGeo.dispose();
      drainGrateGeo.dispose();
      medianBaseGeo.dispose();
      medianCapGeo.dispose();
      medianNoseGeo.dispose();
      retainingWallGeo.dispose();
      retainingCapGeo.dispose();
      retainingButtressGeo.dispose();
      edgeMarkerGeo.dispose();
      edgeMarkerBandGeo.dispose();
      signCircleFrontGeo.dispose();
      signCircleBackGeo.dispose();
      signTriFrontGeo.dispose();
      signTriBackGeo.dispose();
      signSquareFrontGeo.dispose();
      signSquareBackGeo.dispose();
      signFootingGeo.dispose();
      signPostGeo.dispose();
      unitBoxGeo.dispose();
      unitPlaneGeo.dispose();
      pierCylGeo.dispose();
      culvertBoreGeo.dispose();
      gantryFootGeo.dispose();
      gantryPoleGeo.dispose();
      gantryBeamGeo.dispose();
      gantryBoardGeo.dispose();
      milestoneBaseGeo.dispose();
      milestoneCapGeo.dispose();
      milestonePlaqueGeo.dispose();
      hectometreBaseGeo.dispose();
      hectometreBandGeo.dispose();
      concPoleMastGeo.dispose();
      concPoleArmGeo.dispose();
      woodPoleMastGeo.dispose();
      woodPoleArmGeo.dispose();
      poleInsulatorGeo.dispose();
      lampBracketGeo.dispose();
      lampBulbGeo.dispose();
      transformerGeo.dispose();
      roadTextures.asphalt2LaneMap.dispose();
      roadTextures.asphalt4LaneMap.dispose();
      roadTextures.asphaltTownMap.dispose();
      roadTextures.asphaltRuralMap.dispose();
      roadTextures.asphaltPlainMap.dispose();
      roadTextures.asphaltNormal.dispose();
      roadTextures.asphaltRoughness.dispose();
      Object.values(roadMaterials).forEach((m) => m.dispose());
      Object.values(signFaceMats).forEach((m) => m.dispose());
      breakerTex.dispose();
      Object.values(signTextures).forEach((t) => t.dispose());
    };
  }, [
    road2LaneGeo,
    road4LaneGeo,
    roadTownGeo,
    roadRuralGeo,
    junctionApronGeo,
    bridgeDeckGeo,
    bridgeCurbGeo,
    vergeGeo,
    markingsGeo,
    townKerbsGeo,
    vergeTex,
    vergeNormal,
    concreteTexHandle,
    concreteNormalHandle,
    masonryTexHandle,
    fenceWoodTex,
    crosswalkTex,
    milestoneAtlasTex,
    railBeamGeo,
    drainCurbGeo,
    wireGeo,
    spurGeos,
    postGeo,
    delineatorGeo,
    guardrailTermGeo,
    guardrailTermBandGeo,
    roadStudBodyGeo,
    roadStudLensGeo,
    drainGrateGeo,
    medianBaseGeo,
    medianCapGeo,
    medianNoseGeo,
    retainingWallGeo,
    retainingCapGeo,
    retainingButtressGeo,
    edgeMarkerGeo,
    edgeMarkerBandGeo,
    signCircleFrontGeo,
    signCircleBackGeo,
    signTriFrontGeo,
    signTriBackGeo,
    signSquareFrontGeo,
    signSquareBackGeo,
    signFootingGeo,
    signPostGeo,
    unitBoxGeo,
    unitPlaneGeo,
    pierCylGeo,
    culvertBoreGeo,
    gantryFootGeo,
    gantryPoleGeo,
    gantryBeamGeo,
    gantryBoardGeo,
    milestoneBaseGeo,
    milestoneCapGeo,
    milestonePlaqueGeo,
    hectometreBaseGeo,
    hectometreBandGeo,
    concPoleMastGeo,
    concPoleArmGeo,
    woodPoleMastGeo,
    woodPoleArmGeo,
    poleInsulatorGeo,
    lampBracketGeo,
    lampBulbGeo,
    transformerGeo,
    roadTextures,
    roadMaterials,
    signFaceMats,
    breakerTex,
    signTextures,
  ]);

  return (
    <group>
      {/* 2-Lane State Highway & Mountain Ghat Roads */}
      <mesh geometry={road2LaneGeo} material={roadMaterials.road2LaneMat} receiveShadow />

      {/* 4-Lane Divided Indian National Highway */}
      <mesh geometry={road4LaneGeo} material={roadMaterials.road4LaneMat} receiveShadow />

      {/* Jorhat Town Main Street */}
      <mesh geometry={roadTownGeo} material={roadMaterials.roadTownMat} receiveShadow />

      {/* Narrow Assam Rural Village & Tea Estate Roads */}
      <mesh geometry={roadRuralGeo} material={roadMaterials.roadRuralMat} receiveShadow />

      {/* Flared T-Junction Bell-Mouth Aprons */}
      <mesh geometry={junctionApronGeo} material={roadMaterials.junctionApronMat} receiveShadow />

      {/* Coherent Spline-Aligned Dynamic Markings (Mountain No-Overtaking Lines, Junction Stop Bars, Breaker Approaches) */}
      <mesh geometry={markingsGeo} material={roadMaterials.markingsMat} receiveShadow />

      {/* Jorhat Town Alternating Painted Urban Concrete Kerbs */}
      <mesh geometry={townKerbsGeo} material={roadMaterials.townKerbsMat} receiveShadow />

      {/* Jorhat Town Pedestrian Zebra Crosswalks & Stop Bars (Instanced) */}
      {crosswalkSlabs.length > 0 && (
        <instancedMesh
          ref={crosswalkRef}
          args={[unitPlaneGeo, roadMaterials.crosswalkMat, crosswalkSlabs.length]}
          receiveShadow
        />
      )}

      {/* Steel Bridge Abutment Expansion Joints (Instanced Twin Steel Comb Plates + Elastomeric Gap) */}
      {bridgeJoints.length > 0 && (
        <>
          <instancedMesh
            ref={jointPlateRef}
            args={[unitBoxGeo, roadMaterials.jointPlateMat, bridgeJoints.length]}
            receiveShadow
          />
          <instancedMesh
            ref={jointGapRef}
            args={[unitBoxGeo, roadMaterials.jointGapMat, bridgeJoints.length]}
          />
        </>
      )}

      {/* Reinforced Concrete Bridge Decks, Side Girders & Parapet Curbs */}
      <mesh
        geometry={bridgeDeckGeo}
        material={roadMaterials.bridgeDeckMat}
        castShadow={!isMobile}
        receiveShadow
      />

      <mesh
        geometry={bridgeCurbGeo}
        material={roadMaterials.bridgeCurbMat}
        castShadow={!isMobile}
        receiveShadow
      />

      {/* Concrete Bridge Abutment Headwalls & Splayed Wingwalls (Instanced) */}
      {worldProps.bridgeAbutments.length > 0 && (
        <instancedMesh
          ref={abutmentBoxRef}
          args={[unitBoxGeo, roadMaterials.bridgePierMat, worldProps.bridgeAbutments.length * 3]}
          castShadow={!isMobile}
          receiveShadow
        />
      )}

      {/* River & Stream Bridge Concrete Support Piers + Waterline Footing Caps (Instanced) */}
      {worldProps.bridgePiers.length > 0 && (
        <>
          <instancedMesh
            ref={pierCylRef}
            args={[pierCylGeo, roadMaterials.bridgePierMat, worldProps.bridgePiers.length * 2]}
            castShadow={!isMobile}
            receiveShadow
          />
          <instancedMesh
            ref={pierFootingRef}
            args={[unitBoxGeo, roadMaterials.bridgePierMat, worldProps.bridgePiers.length]}
            receiveShadow
          />
          <instancedMesh
            ref={pierCapRef}
            args={[unitBoxGeo, roadMaterials.bridgeDeckMat, worldProps.bridgePiers.length]}
            castShadow={!isMobile}
            receiveShadow
          />
        </>
      )}

      {/* Gravel / Laterite Road Verges Blending Asphalt Into Terrain */}
      <mesh geometry={vergeGeo} material={roadMaterials.vergeMat} receiveShadow />

      {/* Town Cross-Streets, Petrol Pump & Dhaba Paved Forecourts */}
      {worldProps.spurRoads.map((slab, idx) => (
        <mesh
          key={`spur-${idx}`}
          geometry={spurGeos[idx]}
          material={
            slab.kind === 'town-street'
              ? roadMaterials.spurTownMat
              : roadMaterials.spurPlainMat
          }
          position={slab.position}
          rotation={[-Math.PI * 0.5, 0, slab.rotationY]}
          receiveShadow
        />
      ))}

      {/* Roadside Concrete Drainage V-Channels & Instanced Cast-Iron Storm-Drain Grates */}
      <mesh geometry={drainCurbGeo} material={roadMaterials.drainMat} receiveShadow />
      {worldProps.drainGrates.length > 0 && (
        <instancedMesh
          ref={drainGrateRef}
          args={[drainGrateGeo, roadMaterials.drainGrateMat, worldProps.drainGrates.length]}
          receiveShadow
        />
      )}

      {/* Countryside & Hill Concrete Wingwall Drainage Culverts & Stone Riprap Aprons (Instanced) */}
      {worldProps.culverts.length > 0 && (
        <>
          <instancedMesh
            ref={culvertWallRef}
            args={[unitBoxGeo, roadMaterials.culvertMat, worldProps.culverts.length * 6]}
            receiveShadow
          />
          <instancedMesh
            ref={culvertCopingRef}
            args={[unitBoxGeo, roadMaterials.bridgeCurbMat, worldProps.culverts.length * 2]}
            receiveShadow
          />
          <instancedMesh
            ref={culvertBoreRef}
            args={[culvertBoreGeo, roadMaterials.culvertBoreMat, worldProps.culverts.length * 2]}
          />
          <instancedMesh
            ref={culvertApronRef}
            args={[unitBoxGeo, roadMaterials.retainingMat, worldProps.culverts.length * 2]}
            receiveShadow
          />
        </>
      )}

      {/* Yellow & Black Painted Speed Breakers (Instanced) */}
      {speedBreakers.length > 0 && (
        <instancedMesh
          ref={speedBreakerRef}
          args={[unitBoxGeo, roadMaterials.speedBreakerMat, speedBreakers.length]}
          receiveShadow
          castShadow={!isMobile}
        />
      )}

      {/* Galvanized Steel Folded W-Beam Guardrails with Flared End Wings */}
      <mesh
        geometry={railBeamGeo}
        material={roadMaterials.guardrailBeamMat}
        castShadow={!isMobile}
        receiveShadow
      />

      {/* Instanced Flanged Steel Guardrail Posts & Color-Coded Reflective Delineators */}
      {worldProps.guardrailPosts.length > 0 && (
        <>
          <instancedMesh
            ref={postsRef}
            args={[postGeo, undefined, worldProps.guardrailPosts.length]}
            castShadow={!isMobile}
            receiveShadow
          >
            <meshStandardMaterial color="#646d78" metalness={0.74} roughness={0.42} />
          </instancedMesh>
          <instancedMesh
            ref={delineatorRef}
            args={[delineatorGeo, undefined, worldProps.guardrailPosts.length]}
          >
            <meshStandardMaterial
              emissive="#334155"
              emissiveIntensity={0.14}
              roughness={0.20}
              metalness={0.15}
              envMapIntensity={1.5}
            />
          </instancedMesh>
        </>
      )}

      {/* Anchored Guardrail End Terminals & Hazard Reflector Collars */}
      {worldProps.guardrailTerminals.length > 0 && (
        <>
          <instancedMesh
            ref={guardrailTermRef}
            args={[guardrailTermGeo, undefined, worldProps.guardrailTerminals.length]}
            receiveShadow
          >
            <meshStandardMaterial color="#8c95a2" metalness={0.62} roughness={0.44} />
          </instancedMesh>
          <instancedMesh
            ref={guardrailTermBandRef}
            args={[guardrailTermBandGeo, undefined, worldProps.guardrailTerminals.length]}
          >
            <meshStandardMaterial roughness={0.34} metalness={0.12} />
          </instancedMesh>
        </>
      )}

      {/* 3D Reflective Cat's-Eye Road Studs */}
      {worldProps.roadStuds.length > 0 && (
        <>
          <instancedMesh
            ref={roadStudBodyRef}
            args={[roadStudBodyGeo, undefined, worldProps.roadStuds.length]}
          >
            <meshStandardMaterial color="#475569" metalness={0.74} roughness={0.36} />
          </instancedMesh>
          <instancedMesh
            ref={roadStudLensRef}
            args={[roadStudLensGeo, undefined, worldProps.roadStuds.length]}
          >
            <meshStandardMaterial
              emissive="#334155"
              emissiveIntensity={0.28}
              roughness={0.18}
              metalness={0.12}
            />
          </instancedMesh>
        </>
      )}

      {/* Region C Chamfered Concrete Jersey Median + Tapered Bullnose Ends */}
      {worldProps.medianBlocks.length > 0 && (
        <>
          <instancedMesh
            ref={medianBaseRef}
            args={[medianBaseGeo, undefined, worldProps.medianBlocks.length]}
            material={roadMaterials.medianMat}
            castShadow={!isMobile}
            receiveShadow
          />
          <instancedMesh
            ref={medianCapRef}
            args={[medianCapGeo, undefined, worldProps.medianBlocks.length]}
            castShadow={!isMobile}
          >
            <meshStandardMaterial roughness={0.72} />
          </instancedMesh>
        </>
      )}
      {worldProps.medianNoses.length > 0 && (
        <instancedMesh
          ref={medianNoseRef}
          args={[medianNoseGeo, undefined, worldProps.medianNoses.length]}
          castShadow={!isMobile}
          receiveShadow
        >
          <meshStandardMaterial color="#facc15" roughness={0.62} />
        </instancedMesh>
      )}

      {/* Coursed Stone Masonry Mountain Road-Cut Retaining Walls + Coping Caps + Masonry Buttresses */}
      {worldProps.retainingWalls.length > 0 && (
        <>
          <instancedMesh
            ref={retainingWallRef}
            args={[retainingWallGeo, undefined, worldProps.retainingWalls.length]}
            material={roadMaterials.retainingMat}
            castShadow={!isMobile}
            receiveShadow
          />
          <instancedMesh
            ref={retainingCapRef}
            args={[retainingCapGeo, undefined, worldProps.retainingWalls.length]}
            material={roadMaterials.bridgeCurbMat}
            receiveShadow
          />
          {retainingButtresses.length > 0 && (
            <instancedMesh
              ref={retainingButtressRef}
              args={[retainingButtressGeo, undefined, retainingButtresses.length]}
              material={roadMaterials.retainingMat}
              castShadow={false}
              receiveShadow
            />
          )}
        </>
      )}

      {/* Mountain Road Edge Guide Bollards on Unguarded Bends */}
      {worldProps.edgeMarkers.length > 0 && (
        <>
          <instancedMesh
            ref={edgeMarkerRef}
            args={[edgeMarkerGeo, undefined, worldProps.edgeMarkers.length]}
            material={roadMaterials.bridgeCurbMat}
            castShadow={!isMobile}
            receiveShadow
          />
          <instancedMesh
            ref={edgeMarkerBandRef}
            args={[edgeMarkerBandGeo, undefined, worldProps.edgeMarkers.length]}
          >
            <meshStandardMaterial roughness={0.4} />
          </instancedMesh>
        </>
      )}

      {/* Indian Highway & State Road Km Milestones + Numbered Distance Plaques + 200m Hectometre Stones */}
      {worldProps.milestones.length > 0 && (
        <>
          <instancedMesh
            ref={milestoneBaseRef}
            args={[milestoneBaseGeo, undefined, worldProps.milestones.length]}
            castShadow={!isMobile}
          >
            <meshStandardMaterial map={concreteTexHandle.texture} color="#f1f5f9" roughness={0.82} />
          </instancedMesh>
          <instancedMesh
            ref={milestoneCapRef}
            args={[milestoneCapGeo, undefined, worldProps.milestones.length]}
            castShadow={!isMobile}
          >
            <meshStandardMaterial roughness={0.68} />
          </instancedMesh>
          <instancedMesh
            ref={milestonePlaqueRef}
            args={[milestonePlaqueGeo, roadMaterials.milestonePlaqueMat, worldProps.milestones.length]}
            castShadow={false}
          />
        </>
      )}
      {worldProps.hectometreStones.length > 0 && (
        <>
          <instancedMesh
            ref={hectometreBaseRef}
            args={[hectometreBaseGeo, undefined, worldProps.hectometreStones.length]}
            receiveShadow
          >
            <meshStandardMaterial map={concreteTexHandle.texture} color="#e2e8f0" roughness={0.86} />
          </instancedMesh>
          <instancedMesh
            ref={hectometreBandRef}
            args={[hectometreBandGeo, undefined, worldProps.hectometreStones.length]}
          >
            <meshStandardMaterial roughness={0.68} />
          </instancedMesh>
        </>
      )}

      {/* Electric Poles (Differentiated Concrete vs Wood), Braced Cross-Arms, Multi-Shed Insulators, Streetlights, Transformers & Overhead Wires */}
      {worldProps.electricPoles.length > 0 && (
        <>
          {concretePoles.length > 0 && (
            <>
              <instancedMesh
                ref={concretePoleMastRef}
                args={[concPoleMastGeo, undefined, concretePoles.length]}
                castShadow={!isMobile}
              >
                <meshStandardMaterial
                  map={concreteTexHandle.texture}
                  normalMap={concreteNormalHandle.texture}
                  normalScale={new THREE.Vector2(0.45, 0.45)}
                  color="#cfd6de"
                  roughness={0.86}
                />
              </instancedMesh>
              <instancedMesh
                ref={concretePoleArmRef}
                args={[concPoleArmGeo, undefined, concretePoles.length]}
                castShadow={false}
              >
                <meshStandardMaterial color="#64748b" metalness={0.68} roughness={0.42} />
              </instancedMesh>
            </>
          )}
          {woodPoles.length > 0 && (
            <>
              <instancedMesh
                ref={woodPoleMastRef}
                args={[woodPoleMastGeo, undefined, woodPoles.length]}
                castShadow={!isMobile}
              >
                <meshStandardMaterial
                  map={fenceWoodTex.map}
                  normalMap={fenceWoodTex.normalMap}
                  normalScale={new THREE.Vector2(0.55, 0.55)}
                  color="#6e4c30"
                  roughness={0.92}
                />
              </instancedMesh>
              <instancedMesh
                ref={woodPoleArmRef}
                args={[woodPoleArmGeo, undefined, woodPoles.length]}
                castShadow={false}
              >
                <meshStandardMaterial
                  map={fenceWoodTex.map}
                  color="#5c3f26"
                  roughness={0.9}
                />
              </instancedMesh>
            </>
          )}
          <instancedMesh
            ref={poleInsulatorRef}
            args={[poleInsulatorGeo, undefined, worldProps.electricPoles.length]}
            castShadow={false}
          >
            <meshStandardMaterial color="#64748b" roughness={0.26} metalness={0.22} />
          </instancedMesh>
          {lampPoles.length > 0 && (
            <>
              <instancedMesh
                ref={lampBracketRef}
                args={[lampBracketGeo, undefined, lampPoles.length]}
                castShadow={false}
              >
                <meshStandardMaterial color="#64748b" metalness={0.72} roughness={0.38} />
              </instancedMesh>
              <instancedMesh
                ref={lampBulbRef}
                args={[lampBulbGeo, undefined, lampPoles.length]}
                castShadow={false}
              >
                <meshStandardMaterial
                  color="#fef3c7"
                  emissive="#fbbf24"
                  emissiveIntensity={0.68}
                  roughness={0.25}
                />
              </instancedMesh>
            </>
          )}
          {transformerPoles.length > 0 && (
            <instancedMesh
              ref={transformerRef}
              args={[transformerGeo, undefined, transformerPoles.length]}
              castShadow={!isMobile}
            >
              <meshStandardMaterial color="#475569" metalness={0.48} roughness={0.56} />
            </instancedMesh>
          )}
          <lineSegments geometry={wireGeo} material={roadMaterials.wireMat} />
        </>
      )}

      {/* Indian Road Signs (Instanced) & Overhead NH Direction Gantries */}
      {nonGantrySigns.length > 0 && (
        <>
          <instancedMesh
            ref={signFootingInstRef}
            args={[signFootingGeo, roadMaterials.bridgePierMat, nonGantrySigns.length]}
            receiveShadow
          />
          <instancedMesh
            ref={signPostInstRef}
            args={[signPostGeo, roadMaterials.signPostMat, nonGantrySigns.length]}
            castShadow={!isMobile}
          />
        </>
      )}
      {circleSigns.length > 0 && (
        <instancedMesh
          ref={signBackCircleInstRef}
          args={[signCircleBackGeo, roadMaterials.signBackRoundTriMat, circleSigns.length]}
          castShadow={!isMobile}
        />
      )}
      {triSigns.length > 0 && (
        <instancedMesh
          ref={signBackTriInstRef}
          args={[signTriBackGeo, roadMaterials.signBackRoundTriMat, triSigns.length]}
          castShadow={!isMobile}
        />
      )}
      {squareSigns.length > 0 && (
        <instancedMesh
          ref={signBackSquareInstRef}
          args={[signSquareBackGeo, roadMaterials.signBackSquareMat, squareSigns.length]}
          castShadow={!isMobile}
        />
      )}
      {signFaceGroups.map((group) => (
        <instancedMesh
          key={`sign-face-${group.kind}`}
          ref={(el) => {
            signFaceInstRefs.current[group.kind] = el;
          }}
          args={[
            group.shape === 'circle'
              ? signCircleFrontGeo
              : group.shape === 'tri'
                ? signTriFrontGeo
                : signSquareFrontGeo,
            signFaceMats[group.kind],
            group.signs.length,
          ]}
        />
      ))}

      {gantrySigns.map((sign, idx) => (
        <group
          key={`gantry-${idx}`}
          position={sign.position}
          rotation={[0, sign.rotationY, 0]}
        >
          {[-10.4, 10.4].map((gx, gi) => (
            <group key={`gp-${gi}`} position={[gx, 0, 0]}>
              <mesh
                position={[0, 0.14, 0]}
                geometry={gantryFootGeo}
                material={roadMaterials.bridgePierMat}
                receiveShadow
              />
              <mesh
                position={[0, 3.6, 0]}
                geometry={gantryPoleGeo}
                material={roadMaterials.gantryPoleMat}
                castShadow={!isMobile}
              />
            </group>
          ))}
          <mesh
            position={[0, 6.75, 0]}
            geometry={gantryBeamGeo}
            material={roadMaterials.gantryBeamMat}
            castShadow={!isMobile}
          />
          <mesh
            position={[-4.2, 6.3, 0.3]}
            geometry={gantryBoardGeo}
            material={signFaceMats[sign.kind]}
            castShadow={!isMobile}
          />
        </group>
      ))}
    </group>
  );
}
