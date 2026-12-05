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
import { ASSAM_PONDS, fbm2D } from '@/src/world/terrainMath';
import { createTerrainTextureSet } from '@/src/systems/proceduralTextures';

interface TerrainMeshProps {
  telemetryRef: React.MutableRefObject<VehicleTelemetry | null>;
  graphicsQuality?: GraphicsQuality;
  isMobile?: boolean;
}

const MAX_CACHED_CHUNKS = 30;

function buildRiverRibbonGeometry(): THREE.BufferGeometry {
  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // 1. Main winding Assam River ribbon (West -> East across entire 3.2km valley)
  // uv.x = downstream flow coordinate, uv.y = cross-channel 0..1 (0 & 1 = banks, 0.5 = deep channel)
  const mainSteps = 128;
  const xMin = WORLD_BOUNDS.minX - 100;
  const xMax = WORLD_BOUNDS.maxX + 100;
  let accumMain = 0;
  for (let i = 0; i <= mainSteps; i++) {
    const t = i / mainSteps;
    const x = xMin + t * (xMax - xMin);
    const zc = getMainRiverCenterZ(x);
    const hw = getMainRiverHalfWidth(x) + 3.2;
    vertices.push(x, RIVER_WATER_Y, zc - hw);
    vertices.push(x, RIVER_WATER_Y, zc + hw);
    uvs.push(accumMain / 55, 0);
    uvs.push(accumMain / 55, 1);
    accumMain += (xMax - xMin) / mainSteps;
  }
  for (let i = 0; i < mainSteps; i++) {
    const a = i * 2;
    const b = i * 2 + 1;
    const c = (i + 1) * 2;
    const d = (i + 1) * 2 + 1;
    indices.push(a, b, c, b, d, c);
  }

  // 2. Tributary stream ribbon flowing South from foothill spring (-420 -> main river)
  const streamSteps = 48;
  const zMin = -415;
  const zMax = 350;
  const baseV = vertices.length / 3;
  let accumStream = 0;
  for (let i = 0; i <= streamSteps; i++) {
    const t = i / streamSteps;
    const z = zMin + t * (zMax - zMin);
    const xc = getStreamCenterX(z);
    const hw = getStreamHalfWidth(z) + 2.2;
    vertices.push(xc - hw, RIVER_WATER_Y - 0.01, z);
    vertices.push(xc + hw, RIVER_WATER_Y - 0.01, z);
    uvs.push(accumStream / 36, 0);
    uvs.push(accumStream / 36, 1);
    accumStream += (zMax - zMin) / streamSteps;
  }
  for (let i = 0; i < streamSteps; i++) {
    const a = baseV + i * 2;
    const b = baseV + i * 2 + 1;
    const c = baseV + (i + 1) * 2;
    const d = baseV + (i + 1) * 2 + 1;
    indices.push(a, c, b, b, c, d);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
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
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterTime = waterTimeUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vWaterWorldPos;
         varying vec2 vWaterUv;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vWaterUv = uv;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWaterTime;
         varying vec3 vWaterWorldPos;
         varying vec2 vWaterUv;
         const vec3 WATER_SUN_DIR = vec3(0.7208, 0.3145, -0.616);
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
         }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float rippleVar = wNoise(vWaterWorldPos.xz * 0.14 + vec2(uWaterTime * 0.22, -uWaterTime * 0.14));
         ${
           isPond
             ? `float radial = length((vWaterUv - vec2(0.5)) * 2.0);
                float bankProx = clamp(radial, 0.0, 1.0);`
             : `float bankProx = abs(vWaterUv.y * 2.0 - 1.0);`
         }
         // Deep Himalayan emerald channel -> shallow olive-silt shoals -> delicate shoreline shimmer
         vec3 deepWaterCol = vec3(0.10, 0.27, 0.27);
         vec3 midWaterCol = vec3(0.15, 0.35, 0.32);
         vec3 shallowCol = vec3(0.25, 0.40, 0.33);
         float edgeOrganic = clamp(bankProx + (rippleVar - 0.5) * 0.16, 0.0, 1.0);
         vec3 waterTint = mix(deepWaterCol, midWaterCol, smoothstep(0.18, 0.65, edgeOrganic));
         waterTint = mix(waterTint, shallowCol, smoothstep(0.68, 0.94, edgeOrganic));
         diffuseColor.rgb = waterTint * (0.92 + rippleVar * 0.16);

         float foamNoise = wNoise(vWaterWorldPos.xz * 0.52 + vec2(uWaterTime * 0.35, uWaterTime * 0.18));
         float shoreFoam = smoothstep(0.86, 0.99, edgeOrganic + foamNoise * 0.08);
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.70, 0.78, 0.75), shoreFoam * 0.45);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#ifdef USE_NORMALMAP_TANGENTSPACE
           vec2 uvFlow1 = vWaterWorldPos.xz * 0.062 + vec2(uWaterTime * 0.042, uWaterTime * 0.015);
           vec2 uvFlow2 = mat2(0.76, -0.65, 0.65, 0.76) * (vWaterWorldPos.xz * 0.115) + vec2(-uWaterTime * 0.024, uWaterTime * 0.032);
           vec3 mapN1 = texture2D( normalMap, uvFlow1 ).xyz * 2.0 - 1.0;
           vec3 mapN2 = texture2D( normalMap, uvFlow2 ).xyz * 2.0 - 1.0;
           vec3 mapN = normalize(vec3((mapN1.xy + mapN2.xy) * 0.52 * normalScale, 1.0));
           normal = normalize( tbn * mapN );
         #endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         vec3 wViewDir = normalize(cameraPosition - vWaterWorldPos);
         vec3 wWorldNorm = normalize(vec3(0.0, 1.0, 0.0) + vec3(
           sin(vWaterWorldPos.x * 0.35 + uWaterTime * 1.4) * 0.08,
           0.0,
           cos(vWaterWorldPos.z * 0.35 - uWaterTime * 1.1) * 0.08
         ));
         vec3 wRefl = reflect(-wViewDir, wWorldNorm);
         float sunSparkle = pow(max(0.0, dot(wRefl, WATER_SUN_DIR)), 52.0);
         float fresnelSky = pow(1.0 - max(0.0, dot(wViewDir, vec3(0.0, 1.0, 0.0))), 3.4);
         totalEmissiveRadiance += vec3(1.0, 0.88, 0.68) * sunSparkle * 0.32;
         totalEmissiveRadiance += vec3(0.56, 0.72, 0.84) * fresnelSky * 0.08;`,
      );
  };
  mat.needsUpdate = true;
}

export default function TerrainMesh({
  telemetryRef,
  graphicsQuality = 'high',
  isMobile = false,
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

  const activeChunkRadius = isMobile && graphicsQuality === 'low' ? 1 : 2;
  const chunkSegs = isMobile ? 48 : 72;

  const {
    distantGeo,
    riverGeo,
    texSet,
    terrainMaterial,
    riverMaterial,
    pondMaterial,
    terrainTimeUniform,
    waterTimeUniform,
  } = useMemo(() => {
    const dGeo = buildDistantMountainRing();
    const rGeo = buildRiverRibbonGeometry();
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
    tMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTerrainTime = tTimeUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vWorldPos;
           varying vec3 vWorldNorm;`,
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
           vec4 wp = modelMatrix * vec4(transformed, 1.0);
           vWorldPos = wp.xyz;
           vWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uTerrainTime;
           varying vec3 vWorldPos;
           varying vec3 vWorldNorm;
           const vec3 TERRAIN_SUN_DIR = vec3(0.7208, 0.3145, -0.616);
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
             // Dual-scale domain-rotated UV lookup eliminates visible grid tiling across hills & plains
             vec2 uvRot = mat2(0.8, 0.6, -0.6, 0.8) * (vMapUv * 0.41) + vec2(0.37, 0.71);
             vec4 texA = texture2D( map, vMapUv );
             vec4 texB = texture2D( map, uvRot );
             float tileBlend = smoothstep(0.24, 0.76, tNoise(vWorldPos.xz * 0.014));
             diffuseColor *= mix(texA, texB, tileBlend);
           #endif`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#ifdef USE_NORMALMAP_TANGENTSPACE
             vec2 normUvRot = mat2(0.8, 0.6, -0.6, 0.8) * (vNormalMapUv * 0.43) + vec2(0.19, 0.63);
             vec3 nA = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
             vec3 nB = texture2D( normalMap, normUvRot ).xyz * 2.0 - 1.0;
             vec3 mapN = normalize(mix(nA, nB, 0.42));
             mapN.xy *= normalScale;
             normal = normalize( tbn * mapN );
           #endif`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           float nMacro = tNoise(vWorldPos.xz * 0.015);
           float nMid = tNoise(vWorldPos.xz * 0.075);
           float nFine = tNoise(vWorldPos.xz * 0.42);
           float organicVar = nMacro * 0.50 + nMid * 0.30 + nFine * 0.20;
           diffuseColor.rgb *= (0.83 + organicVar * 0.34);

           // Sun-warmed grassy meadow patches vs cool shaded forest humus & leaf litter
           float patchMask = smoothstep(0.52, 0.84, nMacro);
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.09, 0.99, 0.80), patchMask * 0.38);

           float groveFloor = smoothstep(0.32, 0.68, tNoise(vWorldPos.xz * 0.0046 + vec2(1.4, -2.2)));
           float flatEnough = 1.0 - smoothstep(0.28, 0.55, 1.0 - clamp(vWorldNorm.y, 0.0, 1.0));
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.68, 0.78, 0.62), groveFloor * flatEnough * 0.40);

           // Damp darkened soil & silt near river waterline
           float riverDamp = 1.0 - smoothstep(7.35, 8.65, vWorldPos.y);
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.60, 0.58, 0.53), riverDamp * 0.58);

           float slope = 1.0 - clamp(vWorldNorm.y, 0.0, 1.0);
           // Gradual talus gravel & earth scree bridging grassy slopes & rocky outcrops (~22..33 deg)
           float screeMask = smoothstep(0.075, 0.165, slope) * (1.0 - smoothstep(0.18, 0.30, slope));
           vec3 screeCol = mix(vec3(0.39, 0.32, 0.24), vec3(0.31, 0.31, 0.27), nMid);
           diffuseColor.rgb = mix(diffuseColor.rgb, screeCol, screeMask * (0.34 + nFine * 0.26));

           float mossMask = smoothstep(0.055, 0.145, slope) * (1.0 - smoothstep(0.19, 0.32, slope));
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.29, 0.13), mossMask * 0.44);

           float cliffMask = smoothstep(0.155, 0.34, slope);
           float strata = 0.80 + 0.24 * sin(vWorldPos.y * 1.55 + nMid * 4.2 + vWorldPos.x * 0.048);
           float cragGrain = 0.88 + 0.24 * nFine;
           vec3 graniteCol = vec3(0.35, 0.34, 0.31) * strata * cragGrain;
           vec3 lateriteCol = vec3(0.44, 0.30, 0.21) * strata * cragGrain;
           vec3 cliffCol = mix(lateriteCol, graniteCol, smoothstep(14.0, 48.0, vWorldPos.y));
           diffuseColor.rgb = mix(diffuseColor.rgb, cliffCol, cliffMask * 0.90);

           // Contact shadow ambient occlusion for terrain valleys and slopes
           float terrainAo = clamp(0.72 + 0.28 * vWorldNorm.y - (1.0 - flatEnough) * 0.12, 0.55, 1.0);
           diffuseColor.rgb *= terrainAo;

           // Synchronized drifting cloud & canopy dappled sunlight across forests, valleys, and hills
           vec2 tCloudShift = vec2(uTerrainTime * 1.4, uTerrainTime * 0.6);
           float tCloud = tNoise((vWorldPos.xz + tCloudShift) * 0.0055);
           float tCanopyDapple = tNoise(vWorldPos.xz * 0.092);
           float sunMottle = mix(0.86, 1.07, smoothstep(0.24, 0.76, tCloud * 0.72 + tCanopyDapple * 0.28));
           diffuseColor.rgb *= sunMottle;`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           float rBankDamp = 1.0 - smoothstep(7.35, 8.45, vWorldPos.y);
           roughnessFactor = mix(roughnessFactor, 0.34, rBankDamp * 0.82);`,
        )
        .replace(
          '#include <fog_fragment>',
          `#ifdef USE_FOG
             #ifdef FOG_EXP2
               float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
             #else
               float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
             #endif
             vec3 fogDir = normalize(vWorldPos - cameraPosition);
             float fogSunScatter = pow(max(0.0, dot(fogDir, TERRAIN_SUN_DIR)), 2.2);
             vec3 sunInscatterCol = mix(fogColor, vec3(0.95, 0.85, 0.72), fogSunScatter * 0.56);
             gl_FragColor.rgb = mix( gl_FragColor.rgb, sunInscatterCol, fogFactor );
           #endif`,
        );
    };

    const rMat = isMobile
      ? new THREE.MeshStandardMaterial({
          color: '#204d4a',
          normalMap: tSet.waterNormalMap,
          normalScale: new THREE.Vector2(0.55, 0.55),
          roughness: 0.14,
          metalness: 0.28,
          envMapIntensity: 1.55,
        })
      : new THREE.MeshPhysicalMaterial({
          color: '#204d4a',
          normalMap: tSet.waterNormalMap,
          normalScale: new THREE.Vector2(0.55, 0.55),
          roughness: 0.06,
          metalness: 0.14,
          clearcoat: 0.96,
          clearcoatRoughness: 0.035,
          envMapIntensity: 1.75,
        });
    applyWaterShader(rMat, wTimeUniform, false);

    const pMat = isMobile
      ? new THREE.MeshStandardMaterial({
          color: '#1e4842',
          normalMap: tSet.waterNormalMap,
          normalScale: new THREE.Vector2(0.46, 0.46),
          roughness: 0.12,
          metalness: 0.28,
          envMapIntensity: 1.6,
        })
      : new THREE.MeshPhysicalMaterial({
          color: '#1e4842',
          normalMap: tSet.waterNormalMap,
          normalScale: new THREE.Vector2(0.46, 0.46),
          roughness: 0.05,
          metalness: 0.14,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
          envMapIntensity: 1.8,
        });
    applyWaterShader(pMat, wTimeUniform, true);

    return {
      distantGeo: dGeo,
      riverGeo: rGeo,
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
            if (item.distSq > 2) continue;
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
             const vec3 SUN_DIR = vec3(0.7208, 0.3145, -0.616);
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
             vec3 foothillForest = mix(vec3(0.14, 0.27, 0.19), vec3(0.21, 0.36, 0.24), forestCanopy);
             float forestMask = (1.0 - smoothstep(105.0, 210.0, vMountPos.y)) * smoothstep(0.30, 0.64, vMountNorm.y);
             diffuseColor.rgb = mix(diffuseColor.rgb, foothillForest, forestMask * 0.64);
             diffuseColor.rgb *= (0.86 + rDetail * 0.26 + 0.09 * crag);

             // Directional atmospheric scattering (warm golden haze towards sun, cool blue Himalayan mist away)
             vec3 toCam = normalize(cameraPosition - vMountPos);
             float sunScattering = max(0.0, dot(-toCam, SUN_DIR));
             vec3 hazeCol = mix(vec3(0.78, 0.86, 0.92), vec3(0.97, 0.89, 0.76), pow(sunScattering, 2.2) * 0.56);

             // Soft layered valley mist rising from Himalayan river gorges
             float valleyMist = clamp(1.0 - (vMountPos.y - 12.0) / 132.0, 0.0, 1.0);
             float gorgeMistBand = exp(-pow((vMountPos.y - 68.0) / 26.0, 2.0)) * 0.26;
             diffuseColor.rgb = mix(diffuseColor.rgb, hazeCol, clamp(valleyMist * 0.62 + gorgeMistBand, 0.0, 0.78));

             // Prominent snow-dusted Eastern Himalayan ridges & Kangchenjunga-inspired horizon peaks
             float snowCap = smoothstep(182.0, 258.0, vMountPos.y + crag * 18.0 + rDetail * 26.0) * smoothstep(0.36, 0.80, vMountNorm.y);
             vec3 snowCol = mix(vec3(0.89, 0.93, 0.97), vec3(1.0, 0.95, 0.87), pow(sunScattering, 1.8) * 0.48);
             diffuseColor.rgb = mix(diffuseColor.rgb, snowCol, snowCap * 0.88);`,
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
      terrainMaterial.dispose();
      riverMaterial.dispose();
      pondMaterial.dispose();
      texSet.grassDetailMap.dispose();
      texSet.terrainNormalMap.dispose();
      texSet.waterNormalMap.dispose();
    };
  }, [distantGeo, riverGeo, terrainMaterial, riverMaterial, pondMaterial, texSet]);

  return (
    <group>
      {/* Active Seamless Streamed Terrain Chunks */}
      <group ref={chunksGroupRef} />

      {/* Winding Assam River & Tea-Valley Tributary Water Surface */}
      <mesh geometry={riverGeo} material={riverMaterial} receiveShadow={!isMobile} />

      {/* Reflective Rippling Assamese Village Ponds (Pukhuri) */}
      {ASSAM_PONDS.map((pond, i) => (
        <mesh
          key={i}
          position={[pond.x, pond.waterY, pond.z]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={pondMaterial}
          receiveShadow={!isMobile}
        >
          <circleGeometry args={[pond.radius + 1.4, 40]} />
        </mesh>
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
