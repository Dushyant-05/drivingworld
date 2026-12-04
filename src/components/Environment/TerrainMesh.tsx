'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import type { VehicleTelemetry } from '@/src/types/game';
import {
  RIVER_WATER_Y,
  getMainRiverCenterZ,
  getMainRiverHalfWidth,
  getStreamCenterX,
  getStreamHalfWidth,
} from '@/src/world/riverMath';
import {
  WORLD_BOUNDS,
  buildTerrainChunkGeometry,
} from '@/src/world/terrainGeometry';
import { ASSAM_PONDS } from '@/src/world/terrainMath';
import { createTerrainTextureSet } from '@/src/systems/proceduralTextures';

interface TerrainMeshProps {
  telemetryRef: React.MutableRefObject<VehicleTelemetry | null>;
}

const ACTIVE_CHUNK_RADIUS = 2; // 5x5 grid = 2000m x 2000m around player
const MAX_CACHED_CHUNKS = 30;

function buildRiverRibbonGeometry(): THREE.BufferGeometry {
  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // 1. Main winding Assam River ribbon (West -> East across entire 3.2km valley)
  const mainSteps = 120;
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
    uvs.push(accumMain / 60, 0);
    uvs.push(accumMain / 60, 1);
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
  const streamSteps = 44;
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
    uvs.push(0, accumStream / 40);
    uvs.push(1, accumStream / 40);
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
  const radialSegs = 144;
  const ringSegs = 9;
  const innerRadius = 1420;
  const outerRadius = 3550;
  const centerX = 300;
  const centerZ = -150;

  const verts: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const valleyColor = new THREE.Color('#3b593d');
  const mistMidColor = new THREE.Color('#667e7a');
  const ridgeRockColor = new THREE.Color('#77838a');
  const peakMistColor = new THREE.Color('#a4b4be');
  const tmp = new THREE.Color();

  for (let r = 0; r <= ringSegs; r++) {
    const t = r / ringSegs;
    const rad = innerRadius + t * (outerRadius - innerRadius);
    for (let a = 0; a <= radialSegs; a++) {
      const theta = (a / radialSegs) * Math.PI * 2;
      const x = centerX + Math.cos(theta) * rad;
      const z = centerZ + Math.sin(theta) * rad;

      const northBias = Math.max(0.36, 0.78 - Math.sin(theta) * 0.48);
      const ridge1 = Math.pow(1 - Math.abs(Math.sin(theta * 5.0 + 0.6)), 1.6) * 245 * northBias;
      const ridge2 = Math.abs(Math.cos(theta * 11.0 - 1.2)) * 124 * northBias;
      const ridge3 = Math.sin(theta * 23.0 + r * 0.6) * 38;
      const envelope = Math.sin(Math.min(1, t * 1.12) * Math.PI * 0.88);
      const y = 10 + (ridge1 + ridge2 + ridge3) * envelope * (0.45 + t * 0.95);

      verts.push(x, y, z);

      if (y > 235) {
        tmp.lerpColors(ridgeRockColor, peakMistColor, Math.min(1, (y - 235) / 120));
      } else if (y > 135) {
        tmp.lerpColors(mistMidColor, ridgeRockColor, Math.min(1, (y - 135) / 100));
      } else {
        tmp.lerpColors(valleyColor, mistMidColor, Math.min(1, Math.max(0, (y - 32) / 103)));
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

export default function TerrainMesh({ telemetryRef }: TerrainMeshProps) {
  const { gl } = useThree();
  const distantMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const waterNormalRef = useRef<THREE.Texture | null>(null);
  const chunksGroupRef = useRef<THREE.Group>(null);
  const playerChunkRef = useRef<[number, number] | null>(null);
  const chunkCacheRef = useRef<Map<string, THREE.Mesh>>(new Map());

  const { distantGeo, riverGeo, texSet, terrainMaterial } = useMemo(() => {
    const dGeo = buildDistantMountainRing();
    const rGeo = buildRiverRibbonGeometry();
    const maxAniso = Math.min(16, gl.capabilities.getMaxAnisotropy());
    const tSet = createTerrainTextureSet(maxAniso);
    tSet.grassDetailMap.repeat.set(160, 160);
    tSet.terrainNormalMap.repeat.set(140, 140);

    const tMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: tSet.grassDetailMap,
      normalMap: tSet.terrainNormalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.92,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: 3,
      polygonOffsetUnits: 3,
    });
    tMat.onBeforeCompile = (shader) => {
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
           varying vec3 vWorldPos;
           varying vec3 vWorldNorm;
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
          '#include <color_fragment>',
          `#include <color_fragment>
           float nMacro = tNoise(vWorldPos.xz * 0.018);
           float nMid = tNoise(vWorldPos.xz * 0.085);
           float nFine = tNoise(vWorldPos.xz * 0.42);
           float organicVar = nMacro * 0.55 + nMid * 0.30 + nFine * 0.15;
           diffuseColor.rgb *= (0.86 + organicVar * 0.28);

           float patchMask = smoothstep(0.56, 0.82, nMacro);
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06, 0.96, 0.82), patchMask * 0.36);

           float slope = 1.0 - clamp(vWorldNorm.y, 0.0, 1.0);
           float mossMask = smoothstep(0.10, 0.24, slope) * (1.0 - smoothstep(0.28, 0.46, slope));
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.28, 0.13), mossMask * 0.45);

           float cliffMask = smoothstep(0.22, 0.48, slope);
           float strata = 0.82 + 0.24 * sin(vWorldPos.y * 1.65 + nMid * 4.2 + vWorldPos.x * 0.06);
           vec3 graniteCol = vec3(0.32, 0.31, 0.29) * strata;
           vec3 lateriteCol = vec3(0.42, 0.28, 0.20) * strata;
           vec3 cliffCol = mix(lateriteCol, graniteCol, smoothstep(14.0, 42.0, vWorldPos.y));
           diffuseColor.rgb = mix(diffuseColor.rgb, cliffCol, cliffMask * 0.88);`,
        );
    };

    return { distantGeo: dGeo, riverGeo: rGeo, texSet: tSet, terrainMaterial: tMat };
  }, [gl]);

  // Helper to attach/evict active 5x5 terrain chunk meshes imperatively on Three.js group
  const syncTerrainChunks = useMemo(
    () => (pcx: number, pcz: number) => {
      const group = chunksGroupRef.current;
      if (!group) return;
      const cache = chunkCacheRef.current;
      const maxC = WORLD_BOUNDS.chunksPerAxis - 1;
      const activeSet = new Set<string>();

      for (let dz = -ACTIVE_CHUNK_RADIUS; dz <= ACTIVE_CHUNK_RADIUS; dz++) {
        for (let dx = -ACTIVE_CHUNK_RADIUS; dx <= ACTIVE_CHUNK_RADIUS; dx++) {
          const cx = pcx + dx;
          const cz = pcz + dz;
          if (cx < 0 || cx > maxC || cz < 0 || cz > maxC) continue;
          const key = `${cx}_${cz}`;
          activeSet.add(key);

          let mesh = cache.get(key);
          if (mesh) {
            cache.delete(key);
            cache.set(key, mesh);
            if (mesh.material !== terrainMaterial) {
              mesh.material = terrainMaterial;
            }
          } else {
            const geo = buildTerrainChunkGeometry(cx, cz, 72);
            mesh = new THREE.Mesh(geo, terrainMaterial);
            mesh.receiveShadow = true;
            mesh.name = `terrain_chunk_${key}`;
            cache.set(key, mesh);
          }

          if (mesh.parent !== group) {
            group.add(mesh);
          }
          mesh.visible = true;
        }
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
        if (!oldestKey) break;
        const oldMesh = cache.get(oldestKey);
        if (oldMesh) {
          group.remove(oldMesh);
          oldMesh.geometry.dispose();
        }
        cache.delete(oldestKey);
      }
    },
    [terrainMaterial],
  );

  // Initialize initial 5x5 chunks on mount & clean up geometries on unmount
  useEffect(() => {
    const tel = telemetryRef.current;
    const [icx, icz] = tel ? getChunkCoords(tel.position[0], tel.position[2]) : getChunkCoords(0, 0);
    playerChunkRef.current = [icx, icz];
    syncTerrainChunks(icx, icz);
  }, [syncTerrainChunks, telemetryRef]);

  useEffect(() => {
    waterNormalRef.current = texSet.waterNormalMap;
    return () => {
      waterNormalRef.current = null;
    };
  }, [texSet]);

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
             const vec3 SUN_DIR = vec3(0.7208, 0.3145, -0.616);`,
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
             float crag = sin(vMountPos.x * 0.045 + vMountPos.y * 0.14) * cos(vMountPos.z * 0.045);
             diffuseColor.rgb *= (0.92 + 0.14 * crag);

             // Directional atmospheric scattering (warm golden haze towards sun, cool Himalayan mist away)
             vec3 toCam = normalize(cameraPosition - vMountPos);
             float sunScattering = max(0.0, dot(-toCam, SUN_DIR));
             vec3 hazeCol = mix(vec3(0.796, 0.859, 0.894), vec3(0.97, 0.88, 0.76), pow(sunScattering, 2.2) * 0.62);

             // Soft horizon mist dissolving mountain foothills seamlessly into valley floor & sky dome
             float valleyMist = clamp(1.0 - (vMountPos.y - 10.0) / 125.0, 0.0, 1.0);
             diffuseColor.rgb = mix(diffuseColor.rgb, hazeCol, valleyMist * 0.65);

             // Snow-dusted upper ridges catching golden afternoon sunlight
             float snowCap = smoothstep(225.0, 300.0, vMountPos.y + crag * 18.0) * smoothstep(0.42, 0.85, vMountNorm.y);
             vec3 snowCol = mix(vec3(0.88, 0.91, 0.94), vec3(1.0, 0.94, 0.84), pow(sunScattering, 1.8) * 0.5);
             diffuseColor.rgb = mix(diffuseColor.rgb, snowCol, snowCap * 0.78);`,
          );
      };
      dMat.needsUpdate = true;
    }
  }, []);

  useFrame((_, delta) => {
    const wn = waterNormalRef.current;
    if (wn) {
      const dt = Math.min(delta, 0.05);
      wn.offset.x += dt * 0.024;
      wn.offset.y += dt * 0.012;
    }

    const tel = telemetryRef.current;
    if (tel) {
      const [cx, cz] = getChunkCoords(tel.position[0], tel.position[2]);
      const prev = playerChunkRef.current;
      if (!prev || cx !== prev[0] || cz !== prev[1]) {
        playerChunkRef.current = [cx, cz];
        syncTerrainChunks(cx, cz);
      }
    }
  });

  useEffect(() => {
    return () => {
      distantGeo.dispose();
      riverGeo.dispose();
      terrainMaterial.dispose();
      texSet.grassDetailMap.dispose();
      texSet.terrainNormalMap.dispose();
      texSet.waterNormalMap.dispose();
    };
  }, [distantGeo, riverGeo, terrainMaterial, texSet]);

  return (
    <group>
      {/* Active 5x5 Seamless Streamed Terrain Chunks */}
      <group ref={chunksGroupRef} />

      {/* Winding Assam River & Tea-Valley Tributary Water Surface */}
      <mesh geometry={riverGeo} receiveShadow>
        <meshPhysicalMaterial
          color="#245350"
          normalMap={texSet.waterNormalMap}
          normalScale={new THREE.Vector2(0.45, 0.45)}
          roughness={0.07}
          metalness={0.14}
          clearcoat={0.95}
          clearcoatRoughness={0.04}
          envMapIntensity={1.65}
        />
      </mesh>

      {/* Reflective Rippling Assamese Village Ponds (Pukhuri) */}
      {ASSAM_PONDS.map((pond, i) => (
        <mesh
          key={i}
          position={[pond.x, pond.waterY, pond.z]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        >
          <circleGeometry args={[pond.radius + 1.4, 40]} />
          <meshPhysicalMaterial
            color="#204a44"
            normalMap={texSet.waterNormalMap}
            normalScale={new THREE.Vector2(0.38, 0.38)}
            roughness={0.05}
            metalness={0.14}
            clearcoat={1.0}
            clearcoatRoughness={0.035}
            envMapIntensity={1.7}
          />
        </mesh>
      ))}

      {/* Distant Eastern Himalayan & Khasi Mountain Silhouettes */}
      <mesh geometry={distantGeo}>
        <meshStandardMaterial
          ref={distantMatRef}
          vertexColors
          roughness={0.96}
          metalness={0.0}
        />
      </mesh>
    </group>
  );
}
