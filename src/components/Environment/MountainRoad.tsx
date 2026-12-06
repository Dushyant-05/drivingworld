'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { LANDMARK_T, roadSpline } from '@/src/world/roadSpline';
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
  createRoadTextures,
  createSignTexture,
  createVergeNormalTexture,
} from '@/src/systems/proceduralTextures';
import { ATMOS_HAZE_GLSL_PARS } from '@/src/world/atmosphere';
import { RIVER_WATER_Y } from '@/src/world/riverMath';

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
  mat.customProgramCacheKey = () => 'road-surface-v4';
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

         // Fine sun-baked stone chip grain & subtle shoulder dust edge feathering
         diffuseColor.rgb *= (0.95 + rFine * 0.07 + rMicro * 0.04);
         float edgeDust = smoothstep(0.41, 0.495, abs(vRoadSurfaceUv.x - 0.5));
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.30, 0.24), edgeDust * 0.22 * (0.65 + rMid * 0.35));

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
         float rTrackMod = mix(0.82, 1.07, rSheen);
         roughnessFactor = clamp(roughnessFactor * mix(1.0, rTrackMod, uSheenContrast) + rPatchRough * 0.06, 0.58, 0.98);`,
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
  mat.customProgramCacheKey = () => 'verge-surface-p3';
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
  const indices: number[] = [];
  const mainSamples = roadSpline.roads[0].samples;

  for (const road of roadSpline.roads) {
    const count = road.samples.length;
    const vertSteps = road.closed ? count + 1 : count;
    const segCount = road.closed ? count : count - 1;

    for (const side of [-1, 1] as const) {
      const base = vertices.length / 3;
      for (let i = 0; i < vertSteps; i++) {
        const s = road.samples[i % count];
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
        vertices.push(mx, s.point.y - 0.15, mz);
        vertices.push(ox, s.point.y - 0.01, oz);
      }

      for (let i = 0; i < segCount; i++) {
        const s = road.samples[i];
        if (s.isBridge) continue;
        const active =
          s.regionId === 'northeast-mountains' || s.regionId === 'indian-town';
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
    const dx = b.topPos[0] - a.topPos[0];
    const dy = b.topPos[1] - a.topPos[1];
    const dz = b.topPos[2] - a.topPos[2];
    const dist = Math.hypot(dx, dy, dz);
    if (dist > 80 || dist < 1) continue;

    for (const wireShift of [-0.52, 0.0, 0.52]) {
      const lenXZ = Math.hypot(dx, dz) || 1;
      const perpX = (-dz / lenXZ) * wireShift;
      const perpZ = (dx / lenXZ) * wireShift;

      for (let s = 0; s < wireSubSteps; s++) {
        const u0 = s / wireSubSteps;
        const u1 = (s + 1) / wireSubSteps;
        const sag0 = Math.sin(u0 * Math.PI) * 0.62;
        const sag1 = Math.sin(u1 * Math.PI) * 0.62;

        positions.push(
          a.topPos[0] + dx * u0 + perpX,
          a.topPos[1] + dy * u0 - sag0,
          a.topPos[2] + dz * u0 + perpZ,
          a.topPos[0] + dx * u1 + perpX,
          a.topPos[1] + dy * u1 - sag1,
          a.topPos[2] + dz * u1 + perpZ,
        );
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

export default function MountainRoad({ isMobile = false }: { isMobile?: boolean }) {
  const { gl } = useThree();
  const postsRef = useRef<THREE.InstancedMesh>(null);
  const delineatorRef = useRef<THREE.InstancedMesh>(null);
  const medianBaseRef = useRef<THREE.InstancedMesh>(null);
  const medianCapRef = useRef<THREE.InstancedMesh>(null);
  const medianNoseRef = useRef<THREE.InstancedMesh>(null);
  const retainingWallRef = useRef<THREE.InstancedMesh>(null);
  const retainingCapRef = useRef<THREE.InstancedMesh>(null);
  const edgeMarkerRef = useRef<THREE.InstancedMesh>(null);
  const edgeMarkerBandRef = useRef<THREE.InstancedMesh>(null);
  const milestoneBaseRef = useRef<THREE.InstancedMesh>(null);
  const milestoneCapRef = useRef<THREE.InstancedMesh>(null);
  const poleMastRef = useRef<THREE.InstancedMesh>(null);
  const poleArmRef = useRef<THREE.InstancedMesh>(null);
  const poleInsulatorRef = useRef<THREE.InstancedMesh>(null);
  const lampBracketRef = useRef<THREE.InstancedMesh>(null);
  const lampBulbRef = useRef<THREE.InstancedMesh>(null);
  const transformerRef = useRef<THREE.InstancedMesh>(null);
  const cloudTimeRef = useRef<{ value: number } | null>(null);

  const worldProps = useMemo(() => getWorldPropsData(), []);
  const speedBreakers = useMemo(() => getSpeedBreakerPlacements(), []);
  const lampPoles = useMemo(
    () => worldProps.electricPoles.filter((p) => p.hasStreetLamp),
    [worldProps.electricPoles],
  );
  const transformerPoles = useMemo(
    () => worldProps.electricPoles.filter((p) => p.hasTransformer),
    [worldProps.electricPoles],
  );

  const {
    road2LaneGeo,
    road4LaneGeo,
    roadTownGeo,
    roadRuralGeo,
    junctionApronGeo,
    bridgeDeckGeo,
    bridgeCurbGeo,
    vergeGeo,
    vergeTex,
    vergeNormal,
    concreteTexHandle,
    concreteNormalHandle,
    masonryTexHandle,
    crosswalkTex,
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
    medianBaseGeo,
    medianCapGeo,
    medianNoseGeo,
    retainingWallGeo,
    retainingCapGeo,
    edgeMarkerGeo,
    edgeMarkerBandGeo,
    signCircleFrontGeo,
    signCircleBackGeo,
    signTriFrontGeo,
    signTriBackGeo,
    signFootingGeo,
    milestoneBaseGeo,
    milestoneCapGeo,
    poleMastGeo,
    poleArmGeo,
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
    const cTex = cTexHandle.texture;
    const cNorm = cNormHandle.texture;
    const mTex = mTexHandle;
    const cwTex = createCrosswalkTexture(maxAniso);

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
    for (const k of kinds) {
      sTex[k] = createSignTexture(k);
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

    const mBaseGeo = buildJerseyMedianGeometry();
    const mCapGeo = new THREE.BoxGeometry(0.36, 0.12, 3.6);
    mCapGeo.translate(0, 0.76, 0);
    const mNoseGeo = buildMedianNoseGeometry();

    const rWallGeo = new THREE.BoxGeometry(1, 1, 1);
    const rCapGeo = new THREE.BoxGeometry(1, 0.14, 1);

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

    const mastShaft = new THREE.CylinderGeometry(0.085, 0.145, 7.05, 8);
    mastShaft.translate(0, 3.5, 0);
    const mastCollar = new THREE.CylinderGeometry(0.18, 0.22, 0.34, 8);
    mastCollar.translate(0, 0.12, 0);
    const epMast = mergeSimpleGeos([mastShaft, mastCollar]);

    const armBeam = new THREE.BoxGeometry(1.28, 0.085, 0.09);
    armBeam.translate(0, 6.72, 0);
    const armBraceL = new THREE.BoxGeometry(0.56, 0.042, 0.042);
    armBraceL.rotateZ(Math.PI * 0.26);
    armBraceL.translate(-0.22, 6.48, 0);
    const armBraceR = new THREE.BoxGeometry(0.56, 0.042, 0.042);
    armBraceR.rotateZ(-Math.PI * 0.26);
    armBraceR.translate(0.22, 6.48, 0);
    const epArm = mergeSimpleGeos([armBeam, armBraceL, armBraceR]);

    const insParts: THREE.BufferGeometry[] = [];
    for (const ix of [-0.48, 0, 0.48]) {
      const ins = new THREE.CylinderGeometry(0.042, 0.056, 0.11, 6);
      ins.translate(ix, 6.81, 0);
      insParts.push(ins);
    }
    const epInsulators = mergeSimpleGeos(insParts);

    const lBrkGeo = new THREE.BoxGeometry(1.35, 0.07, 0.07);
    lBrkGeo.rotateZ(0.18);
    lBrkGeo.translate(0.65, 5.75, 0);
    const lBulbGeo = new THREE.BoxGeometry(0.44, 0.11, 0.22);
    lBulbGeo.translate(1.26, 5.84, 0);
    const xfGeo = new THREE.BoxGeometry(0.68, 0.92, 0.58);
    xfGeo.translate(-0.42, 4.15, 0);

    return {
      road2LaneGeo: roadMesh.geometry2Lane,
      road4LaneGeo: roadMesh.geometry4Lane,
      roadTownGeo: roadMesh.geometryTown,
      roadRuralGeo: roadMesh.geometryRural,
      junctionApronGeo: roadMesh.junctionApronGeo,
      bridgeDeckGeo: roadMesh.bridgeDeckGeo,
      bridgeCurbGeo: roadMesh.bridgeCurbGeo,
      vergeGeo: vGeo,
      vergeTex: vTex,
      vergeNormal: vNorm,
      concreteTexHandle: cTexHandle,
      concreteNormalHandle: cNormHandle,
      masonryTexHandle: mTexHandle,
      crosswalkTex: cwTex,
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
      medianBaseGeo: mBaseGeo,
      medianCapGeo: mCapGeo,
      medianNoseGeo: mNoseGeo,
      retainingWallGeo: rWallGeo,
      retainingCapGeo: rCapGeo,
      edgeMarkerGeo: eMarkerGeo,
      edgeMarkerBandGeo: eMarkerBandGeo,
      signCircleFrontGeo: sCircFront,
      signCircleBackGeo: sCircBack,
      signTriFrontGeo: sTriFront,
      signTriBackGeo: sTriBack,
      signFootingGeo: sFootGeo,
      milestoneBaseGeo: msBase,
      milestoneCapGeo: msCap,
      poleMastGeo: epMast,
      poleArmGeo: epArm,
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
      },
      signFaceMats: sFaceMats,
      cloudTimeUniform: cTimeUniform,
    };
  }, [gl, isMobile, worldProps.electricPoles, worldProps.spurRoads]);

  useEffect(() => {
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
        color.set(ms.capColor);
        milestoneCapRef.current.setColorAt(i, color);
      }
      milestoneBaseRef.current.instanceMatrix.needsUpdate = true;
      milestoneCapRef.current.instanceMatrix.needsUpdate = true;
      if (milestoneCapRef.current.instanceColor) {
        milestoneCapRef.current.instanceColor.needsUpdate = true;
      }
      milestoneBaseRef.current.computeBoundingSphere();
      milestoneCapRef.current.computeBoundingSphere();
    }

    if (
      poleMastRef.current &&
      poleArmRef.current &&
      poleInsulatorRef.current &&
      worldProps.electricPoles.length > 0
    ) {
      for (let i = 0; i < worldProps.electricPoles.length; i++) {
        const ep = worldProps.electricPoles[i];
        dummy.position.set(ep.position[0], ep.position[1], ep.position[2]);
        dummy.rotation.set(0, ep.rotationY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poleMastRef.current.setMatrixAt(i, dummy.matrix);
        poleArmRef.current.setMatrixAt(i, dummy.matrix);
        poleInsulatorRef.current.setMatrixAt(i, dummy.matrix);

        if (ep.poleType === 'concrete') {
          color.set('#cbd5e1');
          poleMastRef.current.setColorAt(i, color);
          color.set('#475569');
          poleArmRef.current.setColorAt(i, color);
        } else {
          color.set('#6b472b');
          poleMastRef.current.setColorAt(i, color);
          color.set('#5a3c22');
          poleArmRef.current.setColorAt(i, color);
        }
      }
      poleMastRef.current.instanceMatrix.needsUpdate = true;
      poleArmRef.current.instanceMatrix.needsUpdate = true;
      poleInsulatorRef.current.instanceMatrix.needsUpdate = true;
      if (poleMastRef.current.instanceColor) poleMastRef.current.instanceColor.needsUpdate = true;
      if (poleArmRef.current.instanceColor) poleArmRef.current.instanceColor.needsUpdate = true;
      poleMastRef.current.computeBoundingSphere();
      poleArmRef.current.computeBoundingSphere();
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
  }, [worldProps, lampPoles, transformerPoles]);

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
      vergeTex.dispose();
      vergeNormal.dispose();
      concreteTexHandle.release();
      concreteNormalHandle.release();
      masonryTexHandle.release();
      crosswalkTex.dispose();
      railBeamGeo.dispose();
      drainCurbGeo.dispose();
      wireGeo.dispose();
      spurGeos.forEach((g) => g.dispose());
      postGeo.dispose();
      delineatorGeo.dispose();
      medianBaseGeo.dispose();
      medianCapGeo.dispose();
      medianNoseGeo.dispose();
      retainingWallGeo.dispose();
      retainingCapGeo.dispose();
      edgeMarkerGeo.dispose();
      edgeMarkerBandGeo.dispose();
      signCircleFrontGeo.dispose();
      signCircleBackGeo.dispose();
      signTriFrontGeo.dispose();
      signTriBackGeo.dispose();
      signFootingGeo.dispose();
      milestoneBaseGeo.dispose();
      milestoneCapGeo.dispose();
      poleMastGeo.dispose();
      poleArmGeo.dispose();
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
    vergeTex,
    vergeNormal,
    concreteTexHandle,
    concreteNormalHandle,
    masonryTexHandle,
    crosswalkTex,
    railBeamGeo,
    drainCurbGeo,
    wireGeo,
    spurGeos,
    postGeo,
    delineatorGeo,
    medianBaseGeo,
    medianCapGeo,
    medianNoseGeo,
    retainingWallGeo,
    retainingCapGeo,
    edgeMarkerGeo,
    edgeMarkerBandGeo,
    signCircleFrontGeo,
    signCircleBackGeo,
    signTriFrontGeo,
    signTriBackGeo,
    signFootingGeo,
    milestoneBaseGeo,
    milestoneCapGeo,
    poleMastGeo,
    poleArmGeo,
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

      {/* Jorhat Town Pedestrian Zebra Crosswalks & Stop Bars */}
      {crosswalkSlabs.map((cw, idx) => (
        <mesh
          key={`cw-${idx}`}
          position={cw.position}
          quaternion={cw.quaternion}
          receiveShadow
        >
          <planeGeometry args={[cw.width, 3.2]} />
          <meshStandardMaterial
            map={crosswalkTex}
            transparent
            depthWrite={false}
            roughness={0.86}
            polygonOffset
            polygonOffsetFactor={-6}
            polygonOffsetUnits={-6}
          />
        </mesh>
      ))}

      {/* Steel Bridge Abutment Expansion Joints (Twin Steel Comb Plates + Elastomeric Gap) */}
      {bridgeJoints.map((bj, idx) => (
        <group key={`bj-${idx}`} position={bj.position} quaternion={bj.quaternion}>
          <mesh receiveShadow>
            <boxGeometry args={[bj.width, 0.016, 0.34]} />
            <meshStandardMaterial color="#334155" metalness={0.72} roughness={0.38} />
          </mesh>
          <mesh position={[0, 0.004, 0]}>
            <boxGeometry args={[bj.width * 0.98, 0.018, 0.08]} />
            <meshStandardMaterial color="#18181b" roughness={0.92} />
          </mesh>
        </group>
      ))}

      {/* Reinforced Concrete Bridge Decks, Side Girders & Parapet Curbs */}
      <mesh
        geometry={bridgeDeckGeo}
        material={roadMaterials.bridgeDeckMat}
        castShadow
        receiveShadow
      />

      <mesh
        geometry={bridgeCurbGeo}
        material={roadMaterials.bridgeCurbMat}
        castShadow
        receiveShadow
      />

      {/* Concrete Bridge Abutment Headwalls & Splayed Wingwalls Anchored into Riverbanks */}
      {worldProps.bridgeAbutments.map((ab, idx) => (
        <group key={`abut-${idx}`} position={ab.position} rotation={[0, ab.rotationY, 0]}>
          <mesh
            position={[0, -1.55, ab.isStart ? -0.35 : 0.35]}
            material={roadMaterials.bridgePierMat}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[ab.halfWidth * 2.15, 2.9, 0.95]} />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh
              key={`wing-${side}`}
              position={[
                side * (ab.halfWidth + 0.95),
                -0.85,
                ab.isStart ? -1.4 : 1.4,
              ]}
              rotation={[0, side * (ab.isStart ? -0.45 : 0.45), 0]}
              material={roadMaterials.bridgePierMat}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[0.45, 2.1, 2.6]} />
            </mesh>
          ))}
        </group>
      ))}

      {/* River & Stream Bridge Concrete Support Piers + Waterline Footing Caps */}
      {worldProps.bridgePiers.map((pier, idx) => (
        <group key={`pier-${idx}`} position={pier.position} rotation={[0, pier.rotationY, 0]}>
          <mesh
            position={[-pier.width * 0.34, 0, 0]}
            material={roadMaterials.bridgePierMat}
            castShadow
            receiveShadow
          >
            <cylinderGeometry args={[0.58, 0.72, pier.height, 10]} />
          </mesh>
          <mesh
            position={[pier.width * 0.34, 0, 0]}
            material={roadMaterials.bridgePierMat}
            castShadow
            receiveShadow
          >
            <cylinderGeometry args={[0.58, 0.72, pier.height, 10]} />
          </mesh>
          {/* Submerged / Waterline Pile Cap Collar */}
          <mesh
            position={[0, -pier.height * 0.5 + 1.3, 0]}
            material={roadMaterials.bridgePierMat}
            receiveShadow
          >
            <boxGeometry args={[pier.width * 0.96, 1.3, 1.95]} />
          </mesh>
          {/* Tapered Hammerhead Pier Cap Beam */}
          <mesh
            position={[0, pier.height * 0.5 - 0.55, 0]}
            material={roadMaterials.bridgeDeckMat}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[pier.width * 0.92, 0.75, 1.3]} />
          </mesh>
        </group>
      ))}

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

      {/* Roadside Concrete Drainage V-Channels */}
      <mesh geometry={drainCurbGeo} material={roadMaterials.drainMat} receiveShadow />

      {/* Countryside & Hill Concrete Wingwall Drainage Culverts & Stone Riprap Aprons */}
      {worldProps.culverts.map((c, idx) => (
        <group
          key={`culvert-${idx}`}
          position={c.position}
          rotation={[0, c.rotationY, 0]}
        >
          {[-1, 1].map((side) => (
            <group key={`ch-${side}`} position={[side * (c.halfWidth + 1.18), -0.34, 0]}>
              <mesh material={roadMaterials.culvertMat} receiveShadow>
                <boxGeometry args={[0.42, 0.82, 2.35]} />
              </mesh>
              {/* Coping Cap */}
              <mesh position={[0, 0.43, 0]} material={roadMaterials.bridgeCurbMat} receiveShadow>
                <boxGeometry args={[0.52, 0.1, 2.45]} />
              </mesh>
              {/* Flared Wingwalls */}
              {[-1, 1].map((wSide) => (
                <mesh
                  key={`cw-${wSide}`}
                  position={[side * 0.55, -0.08, wSide * 1.35]}
                  rotation={[0, side * wSide * 0.45, 0]}
                  material={roadMaterials.culvertMat}
                  receiveShadow
                >
                  <boxGeometry args={[0.26, 0.66, 1.05]} />
                </mesh>
              ))}
              {/* Recessed Concrete Pipe Bore & Collar */}
              <mesh
                position={[side * 0.2, -0.08, 0]}
                rotation={[0, 0, Math.PI * 0.5]}
                material={roadMaterials.culvertBoreMat}
              >
                <cylinderGeometry args={[0.28, 0.28, 0.14, 12]} />
              </mesh>
              {/* Stone Drainage Apron Slab */}
              <mesh
                position={[side * 0.68, -0.42, 0]}
                material={roadMaterials.retainingMat}
                receiveShadow
              >
                <boxGeometry args={[1.1, 0.14, 2.1]} />
              </mesh>
            </group>
          ))}
        </group>
      ))}

      {/* Yellow & Black Painted Speed Breakers */}
      {speedBreakers.map((sb, idx) => (
        <mesh
          key={`sb-${idx}`}
          position={sb.position}
          quaternion={sb.quaternion}
          material={roadMaterials.speedBreakerMat}
          receiveShadow
          castShadow={!isMobile}
        >
          <boxGeometry args={[sb.width, 0.085, 1.05]} />
        </mesh>
      ))}

      {/* Galvanized Steel Folded W-Beam Guardrails with Flared End Wings */}
      <mesh geometry={railBeamGeo} castShadow receiveShadow>
        <meshStandardMaterial
          color="#a8b1bd"
          metalness={0.82}
          roughness={0.30}
          envMapIntensity={1.4}
          side={THREE.DoubleSide}
        />
      </mesh>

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

      {/* Region C Chamfered Concrete Jersey Median + Tapered Bullnose Ends */}
      {worldProps.medianBlocks.length > 0 && (
        <>
          <instancedMesh
            ref={medianBaseRef}
            args={[medianBaseGeo, undefined, worldProps.medianBlocks.length]}
            material={roadMaterials.medianMat}
            castShadow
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
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#facc15" roughness={0.62} />
        </instancedMesh>
      )}

      {/* Coursed Stone Masonry Mountain Road-Cut Retaining Walls + Concrete Coping Caps */}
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

      {/* Indian Highway & State Road Km Milestones */}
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
        </>
      )}

      {/* Electric Poles (Wood vs Concrete), Braced Cross-Arms, Ceramic Insulators, Streetlights, Transformers & 3-Phase Overhead Wires */}
      {worldProps.electricPoles.length > 0 && (
        <>
          <instancedMesh
            ref={poleMastRef}
            args={[poleMastGeo, undefined, worldProps.electricPoles.length]}
            castShadow
          >
            <meshStandardMaterial map={concreteTexHandle.texture} color="#ffffff" roughness={0.86} />
          </instancedMesh>
          <instancedMesh
            ref={poleArmRef}
            args={[poleArmGeo, undefined, worldProps.electricPoles.length]}
          >
            <meshStandardMaterial color="#ffffff" metalness={0.32} roughness={0.56} />
          </instancedMesh>
          <instancedMesh
            ref={poleInsulatorRef}
            args={[poleInsulatorGeo, undefined, worldProps.electricPoles.length]}
          >
            <meshStandardMaterial color="#64748b" roughness={0.28} metalness={0.18} />
          </instancedMesh>
          {lampPoles.length > 0 && (
            <>
              <instancedMesh
                ref={lampBracketRef}
                args={[lampBracketGeo, undefined, lampPoles.length]}
              >
                <meshStandardMaterial color="#64748b" metalness={0.72} roughness={0.38} />
              </instancedMesh>
              <instancedMesh
                ref={lampBulbRef}
                args={[lampBulbGeo, undefined, lampPoles.length]}
              >
                <meshStandardMaterial
                  color="#fef3c7"
                  emissive="#fbbf24"
                  emissiveIntensity={0.65}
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
              <meshStandardMaterial color="#475569" metalness={0.45} roughness={0.58} />
            </instancedMesh>
          )}
          <lineSegments geometry={wireGeo}>
            <lineBasicMaterial color="#1f2937" />
          </lineSegments>
        </>
      )}

      {/* Indian Road Signs & Overhead NH Direction Gantries */}
      {worldProps.signs.map((sign, idx) => {
        const faceMat = signFaceMats[sign.kind];
        if (sign.isGantry) {
          return (
            <group
              key={`sign-${idx}`}
              position={sign.position}
              rotation={[0, sign.rotationY, 0]}
            >
              {[-10.4, 10.4].map((gx, gi) => (
                <group key={`gp-${gi}`} position={[gx, 0, 0]}>
                  <mesh position={[0, 0.14, 0]} material={roadMaterials.bridgePierMat} receiveShadow>
                    <cylinderGeometry args={[0.42, 0.48, 0.4, 8]} />
                  </mesh>
                  <mesh position={[0, 3.6, 0]} material={roadMaterials.gantryPoleMat} castShadow>
                    <cylinderGeometry args={[0.18, 0.22, 7.2, 8]} />
                  </mesh>
                </group>
              ))}
              <mesh position={[0, 6.75, 0]} material={roadMaterials.gantryBeamMat} castShadow>
                <boxGeometry args={[21.4, 0.42, 0.42]} />
              </mesh>
              <mesh position={[-4.2, 6.3, 0.3]} material={faceMat} castShadow>
                <boxGeometry args={[8.4, 2.8, 0.14]} />
              </mesh>
            </group>
          );
        }

        const isCircle = sign.kind.startsWith('speed-');
        const isTriangle = sign.kind === 'breaker-warn' || sign.kind === 'narrow-bridge';

        return (
          <group
            key={`sign-${idx}`}
            position={sign.position}
            rotation={[0, sign.rotationY, 0]}
          >
            {/* Concrete Ground Footing Collar */}
            <mesh geometry={signFootingGeo} material={roadMaterials.bridgePierMat} receiveShadow />
            <mesh position={[0, 1.35, 0]} material={roadMaterials.signPostMat} castShadow={!isMobile}>
              <cylinderGeometry args={[0.042, 0.046, 2.7, 8]} />
            </mesh>
            {isCircle ? (
              <group position={[0, 2.45, 0.048]}>
                <mesh
                  geometry={signCircleBackGeo}
                  material={roadMaterials.signBackRoundTriMat}
                  castShadow={!isMobile}
                />
                <mesh geometry={signCircleFrontGeo} material={faceMat} />
              </group>
            ) : isTriangle ? (
              <group position={[0, 2.46, 0.048]}>
                <mesh
                  geometry={signTriBackGeo}
                  material={roadMaterials.signBackRoundTriMat}
                  castShadow={!isMobile}
                />
                <mesh geometry={signTriFrontGeo} material={faceMat} />
              </group>
            ) : (
              <group position={[0, 2.45, 0.048]}>
                <mesh material={roadMaterials.signBackSquareMat} castShadow={!isMobile}>
                  <boxGeometry args={[0.88, 0.88, 0.032]} />
                </mesh>
                <mesh position={[0, 0, 0.018]} material={faceMat}>
                  <planeGeometry args={[0.84, 0.84]} />
                </mesh>
              </group>
            )}
          </group>
        );
      })}
    </group>
  );
}
