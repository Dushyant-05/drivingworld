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
  createConcreteNormalTexture,
  createConcreteTexture,
  createCrosswalkTexture,
  createRoadTextures,
  createSignTexture,
} from '@/src/systems/proceduralTextures';

function applyRoadSurfaceShader(
  mat: THREE.MeshStandardMaterial,
  cloudTimeUniform: { value: number },
  sheenContrast = 1.0,
) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRoadCloudTime = cloudTimeUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vRoadWorldPos;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         vRoadWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uRoadCloudTime;
         varying vec3 vRoadWorldPos;
         const vec3 ROAD_SUN_DIR = vec3(0.7208, 0.3145, -0.616);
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
         // World-space macro bitumen weathering & repaired-patch variation (eliminates longitudinal UV tiling)
         float rMacro = rNoise(vRoadWorldPos.xz * 0.026);
         float rMid = rNoise(vRoadWorldPos.xz * 0.115 + vec2(7.3, -4.1));
         float rPatch = smoothstep(0.66, 0.76, rNoise(vRoadWorldPos.xz * 0.068 + vec2(-3.2, 9.4)));
         float rFine = rNoise(vRoadWorldPos.xz * 0.65);
         diffuseColor.rgb *= (0.90 + rMacro * 0.14 + rMid * 0.06);
         diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.84, 0.85, 0.88), rPatch * 0.36);

         // Warm sun-baked mineral speckling & subtle roadside dust variation
         diffuseColor.rgb *= (0.96 + rFine * 0.08);

         // Synchronized drifting cloud & canopy dappled sunlight across valley roads
         vec2 cloudShift = vec2(uRoadCloudTime * 1.4, uRoadCloudTime * 0.6);
         float rCloud = rNoise((vRoadWorldPos.xz + cloudShift) * 0.0055);
         float rCanopy = rNoise(vRoadWorldPos.xz * 0.095);
         float lightVar = mix(0.87, 1.07, smoothstep(0.24, 0.76, rCloud * 0.72 + rCanopy * 0.28));
         diffuseColor.rgb *= lightVar;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         float rSheen = rNoise(vRoadWorldPos.xz * 0.042 + vec2(2.1, 5.7));
         float rTrackMod = mix(0.84, 1.06, rSheen);
         roughnessFactor = clamp(roughnessFactor * mix(1.0, rTrackMod, ${sheenContrast.toFixed(2)}), 0.60, 0.98);`,
      )
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
           #ifdef FOG_EXP2
             float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
           #else
             float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
           #endif
           vec3 rFogDir = normalize(vRoadWorldPos - cameraPosition);
           float rFogSun = pow(max(0.0, dot(rFogDir, ROAD_SUN_DIR)), 2.2);
           vec3 rSunHaze = mix(fogColor, vec3(0.95, 0.85, 0.72), rFogSun * 0.56);
           gl_FragColor.rgb = mix( gl_FragColor.rgb, rSunHaze, fogFactor );
         #endif`,
      );
  };
  mat.needsUpdate = true;
}

function applyVergeShader(
  mat: THREE.MeshStandardMaterial,
  cloudTimeUniform: { value: number },
) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRoadCloudTime = cloudTimeUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vVergeWorldPos;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         vVergeWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uRoadCloudTime;
         varying vec3 vVergeWorldPos;
         const vec3 VERGE_SUN_DIR = vec3(0.7208, 0.3145, -0.616);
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
         float vGrassPatch = smoothstep(0.45, 0.82, vNoise(vVergeWorldPos.xz * 0.14 + vec2(3.7, -6.2)));
         diffuseColor.rgb *= (0.86 + vMacro * 0.28);
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.35, 0.16), vGrassPatch * 0.28);
         vec2 vCloudShift = vec2(uRoadCloudTime * 1.4, uRoadCloudTime * 0.6);
         float vCloud = vNoise((vVergeWorldPos.xz + vCloudShift) * 0.0055);
         diffuseColor.rgb *= mix(0.87, 1.07, smoothstep(0.24, 0.76, vCloud));`,
      )
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
           #ifdef FOG_EXP2
             float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
           #else
             float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
           #endif
           vec3 vFogDir = normalize(vVergeWorldPos - cameraPosition);
           float vFogSun = pow(max(0.0, dot(vFogDir, VERGE_SUN_DIR)), 2.2);
           vec3 vSunHaze = mix(fogColor, vec3(0.95, 0.85, 0.72), vFogSun * 0.56);
           gl_FragColor.rgb = mix( gl_FragColor.rgb, vSunHaze, fogFactor );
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
        const innerOff = s.halfWidth + 0.04;
        const midOff = s.halfWidth + 0.48;
        const outerOff = s.halfWidth + 0.92;
        const ix = s.point.x + s.right.x * side * innerOff;
        const iz = s.point.z + s.right.z * side * innerOff;
        const mx = s.point.x + s.right.x * side * midOff;
        const mz = s.point.z + s.right.z * side * midOff;
        const ox = s.point.x + s.right.x * side * outerOff;
        const oz = s.point.z + s.right.z * side * outerOff;
        vertices.push(ix, s.point.y + 0.015, iz);
        vertices.push(mx, s.point.y - 0.14, mz);
        vertices.push(ox, s.point.y - 0.02, oz);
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

        const a = base + i * 3;
        const b = a + 1;
        const c = a + 2;
        const d = base + (i + 1) * 3;
        const e = d + 1;
        const f = d + 2;
        if (side === 1) {
          indices.push(a, b, d, b, e, d, b, c, e, c, f, e);
        } else {
          indices.push(a, d, b, b, d, e, b, e, c, c, e, f);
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
  const ctx = canvas.getContext('2d')!;

  // Smooth Assam laterite shoulder -> crushed shingle gravel -> organic grassy embankment fringe
  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0.0, '#443c35');
  grad.addColorStop(0.18, '#694e38');
  grad.addColorStop(0.48, '#75563c');
  grad.addColorStop(0.74, '#66543d');
  grad.addColorStop(0.87, '#4f5d32');
  grad.addColorStop(1.0, '#3e5a2b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  let s = 1419;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  // Crushed river stones, compacted laterite clods & creeping roadside turf tufts
  for (let i = 0; i < 32000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const edgeGrass = x > size * 0.64 && rand() > (0.85 - (x / size) * 0.55);
    if (edgeGrass) {
      const g = Math.floor(66 + rand() * 48);
      ctx.fillStyle = `rgba(${g - 10},${g + 14},${g - 24},0.46)`;
      ctx.fillRect(x, y, 2.0, 4.5);
    } else {
      const shade = Math.floor(54 + rand() * 82);
      ctx.fillStyle = `rgba(${shade + 22},${shade + 4},${shade - 14},0.38)`;
      const sz = rand() > 0.84 ? 3.2 : 1.9;
      ctx.fillRect(x, y, sz, sz);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export default function MountainRoad({ isMobile = false }: { isMobile?: boolean }) {
  const { gl } = useThree();
  const postsRef = useRef<THREE.InstancedMesh>(null);
  const delineatorRef = useRef<THREE.InstancedMesh>(null);
  const medianBaseRef = useRef<THREE.InstancedMesh>(null);
  const medianCapRef = useRef<THREE.InstancedMesh>(null);
  const milestoneBaseRef = useRef<THREE.InstancedMesh>(null);
  const milestoneCapRef = useRef<THREE.InstancedMesh>(null);
  const poleMastRef = useRef<THREE.InstancedMesh>(null);
  const poleArmRef = useRef<THREE.InstancedMesh>(null);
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
    concreteTex,
    concreteNormal,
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
    milestoneBaseGeo,
    milestoneCapGeo,
    poleMastGeo,
    poleArmGeo,
    lampBracketGeo,
    lampBulbGeo,
    transformerGeo,
    roadMaterials,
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
    const cTex = createConcreteTexture(maxAniso);
    const cNorm = createConcreteNormalTexture(maxAniso);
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
      normalMap: cNorm,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.26,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    applyVergeShader(vergeMat, cTimeUniform);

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
      'waterfall-warn',
    ];
    const sTex = {} as Record<IndianSignKind, THREE.CanvasTexture>;
    for (const k of kinds) {
      sTex[k] = createSignTexture(k);
    }

    const sbTex = createSpeedBreakerTexture();

    const pGeo = new THREE.BoxGeometry(0.11, 0.8, 0.11);
    pGeo.translate(0, 0.37, 0);

    const delGeo = new THREE.BoxGeometry(0.12, 0.08, 0.04);
    delGeo.translate(0, 0.8, 0);

    const mBaseGeo = new THREE.BoxGeometry(0.76, 0.72, 3.6);
    mBaseGeo.translate(0, 0.36, 0);
    const mCapGeo = new THREE.BoxGeometry(0.46, 0.16, 3.6);
    mCapGeo.translate(0, 0.78, 0);

    const msBase = new THREE.BoxGeometry(0.42, 0.62, 0.22);
    msBase.translate(0, 0.31, 0);
    const msCap = new THREE.CylinderGeometry(0.21, 0.21, 0.22, 10, 1, false, 0, Math.PI);
    msCap.rotateY(Math.PI * 0.5);
    msCap.rotateZ(Math.PI * 0.5);
    msCap.translate(0, 0.64, 0);

    const epMast = new THREE.CylinderGeometry(0.09, 0.14, 7.0, 8);
    epMast.translate(0, 3.5, 0);
    const epArm = new THREE.BoxGeometry(1.25, 0.08, 0.09);
    epArm.translate(0, 6.72, 0);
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
      concreteTex: cTex,
      concreteNormal: cNorm,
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
      milestoneBaseGeo: msBase,
      milestoneCapGeo: msCap,
      poleMastGeo: epMast,
      poleArmGeo: epArm,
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
      },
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
      }
      postsRef.current.instanceMatrix.needsUpdate = true;
      delineatorRef.current.instanceMatrix.needsUpdate = true;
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

    if (poleMastRef.current && poleArmRef.current && worldProps.electricPoles.length > 0) {
      for (let i = 0; i < worldProps.electricPoles.length; i++) {
        const ep = worldProps.electricPoles[i];
        dummy.position.set(ep.position[0], ep.position[1], ep.position[2]);
        dummy.rotation.set(0, ep.rotationY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poleMastRef.current.setMatrixAt(i, dummy.matrix);
        poleArmRef.current.setMatrixAt(i, dummy.matrix);
      }
      poleMastRef.current.instanceMatrix.needsUpdate = true;
      poleArmRef.current.instanceMatrix.needsUpdate = true;
      poleMastRef.current.computeBoundingSphere();
      poleArmRef.current.computeBoundingSphere();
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
      concreteTex.dispose();
      concreteNormal.dispose();
      crosswalkTex.dispose();
      railBeamGeo.dispose();
      drainCurbGeo.dispose();
      wireGeo.dispose();
      spurGeos.forEach((g) => g.dispose());
      postGeo.dispose();
      delineatorGeo.dispose();
      medianBaseGeo.dispose();
      medianCapGeo.dispose();
      milestoneBaseGeo.dispose();
      milestoneCapGeo.dispose();
      poleMastGeo.dispose();
      poleArmGeo.dispose();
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
      roadMaterials.road2LaneMat.dispose();
      roadMaterials.road4LaneMat.dispose();
      roadMaterials.roadTownMat.dispose();
      roadMaterials.roadRuralMat.dispose();
      roadMaterials.junctionApronMat.dispose();
      roadMaterials.spurTownMat.dispose();
      roadMaterials.spurPlainMat.dispose();
      roadMaterials.vergeMat.dispose();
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
    concreteTex,
    concreteNormal,
    crosswalkTex,
    railBeamGeo,
    drainCurbGeo,
    wireGeo,
    spurGeos,
    postGeo,
    delineatorGeo,
    medianBaseGeo,
    medianCapGeo,
    milestoneBaseGeo,
    milestoneCapGeo,
    poleMastGeo,
    poleArmGeo,
    lampBracketGeo,
    lampBulbGeo,
    transformerGeo,
    roadTextures,
    roadMaterials,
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

      {/* Steel Bridge Abutment Expansion Joints */}
      {bridgeJoints.map((bj, idx) => (
        <mesh
          key={`bj-${idx}`}
          position={bj.position}
          quaternion={bj.quaternion}
          receiveShadow
        >
          <boxGeometry args={[bj.width, 0.016, 0.28]} />
          <meshStandardMaterial color="#475569" metalness={0.68} roughness={0.42} />
        </mesh>
      ))}

      {/* Reinforced Concrete Bridge Decks, Side Girders & Parapet Curbs */}
      <mesh geometry={bridgeDeckGeo} castShadow receiveShadow>
        <meshStandardMaterial
          map={concreteTex}
          normalMap={concreteNormal}
          normalScale={new THREE.Vector2(0.55, 0.55)}
          color="#9ba2ae"
          roughness={0.88}
          metalness={0.03}
        />
      </mesh>

      <mesh geometry={bridgeCurbGeo} castShadow receiveShadow>
        <meshStandardMaterial
          map={concreteTex}
          normalMap={concreteNormal}
          normalScale={new THREE.Vector2(0.5, 0.5)}
          color="#b8bec6"
          roughness={0.86}
          metalness={0.02}
        />
      </mesh>

      {/* River & Stream Bridge Concrete Support Piers */}
      {worldProps.bridgePiers.map((pier, idx) => (
        <group key={`pier-${idx}`} position={pier.position} rotation={[0, pier.rotationY, 0]}>
          <mesh position={[-pier.width * 0.34, 0, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.58, 0.72, pier.height, 10]} />
            <meshStandardMaterial
              map={concreteTex}
              normalMap={concreteNormal}
              normalScale={new THREE.Vector2(0.6, 0.6)}
              color="#8b939d"
              roughness={0.89}
            />
          </mesh>
          <mesh position={[pier.width * 0.34, 0, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.58, 0.72, pier.height, 10]} />
            <meshStandardMaterial
              map={concreteTex}
              normalMap={concreteNormal}
              normalScale={new THREE.Vector2(0.6, 0.6)}
              color="#8b939d"
              roughness={0.89}
            />
          </mesh>
          <mesh position={[0, pier.height * 0.5 - 0.55, 0]} castShadow receiveShadow>
            <boxGeometry args={[pier.width * 0.92, 0.75, 1.3]} />
            <meshStandardMaterial
              map={concreteTex}
              normalMap={concreteNormal}
              normalScale={new THREE.Vector2(0.5, 0.5)}
              color="#9ba2ae"
              roughness={0.86}
            />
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
      <mesh geometry={drainCurbGeo} receiveShadow>
        <meshStandardMaterial
          map={concreteTex}
          normalMap={concreteNormal}
          normalScale={new THREE.Vector2(0.45, 0.45)}
          color="#9ea4ac"
          roughness={0.9}
          polygonOffset
          polygonOffsetFactor={-2}
          polygonOffsetUnits={-2}
        />
      </mesh>

      {/* Countryside & Hill Concrete Headwall Drainage Culverts */}
      {worldProps.culverts.map((c, idx) => (
        <group
          key={`culvert-${idx}`}
          position={c.position}
          rotation={[0, c.rotationY, 0]}
        >
          <mesh position={[-(c.halfWidth + 1.15), -0.32, 0]} receiveShadow>
            <boxGeometry args={[0.38, 0.72, 2.3]} />
            <meshStandardMaterial
              map={concreteTex}
              normalMap={concreteNormal}
              normalScale={new THREE.Vector2(0.45, 0.45)}
              color="#9aa1a9"
              roughness={0.9}
            />
          </mesh>
          <mesh position={[c.halfWidth + 1.15, -0.32, 0]} receiveShadow>
            <boxGeometry args={[0.38, 0.72, 2.3]} />
            <meshStandardMaterial
              map={concreteTex}
              normalMap={concreteNormal}
              normalScale={new THREE.Vector2(0.45, 0.45)}
              color="#9aa1a9"
              roughness={0.9}
            />
          </mesh>
          <mesh
            position={[-(c.halfWidth + 1.32), -0.38, 0]}
            rotation={[0, 0, Math.PI * 0.5]}
          >
            <cylinderGeometry args={[0.24, 0.24, 0.14, 10]} />
            <meshStandardMaterial color="#1f2937" roughness={0.95} />
          </mesh>
          <mesh
            position={[c.halfWidth + 1.32, -0.38, 0]}
            rotation={[0, 0, Math.PI * 0.5]}
          >
            <cylinderGeometry args={[0.24, 0.24, 0.14, 10]} />
            <meshStandardMaterial color="#1f2937" roughness={0.95} />
          </mesh>
        </group>
      ))}

      {/* Yellow & Black Painted Speed Breakers */}
      {speedBreakers.map((sb, idx) => (
        <mesh
          key={`sb-${idx}`}
          position={sb.position}
          quaternion={sb.quaternion}
          receiveShadow
          castShadow={!isMobile}
        >
          <boxGeometry args={[sb.width, 0.085, 1.05]} />
          <meshStandardMaterial map={breakerTex} roughness={0.76} />
        </mesh>
      ))}

      {/* Galvanized Steel Folded W-Beam Guardrails */}
      <mesh geometry={railBeamGeo} castShadow receiveShadow>
        <meshStandardMaterial
          color="#a8b1bd"
          metalness={0.84}
          roughness={0.28}
          envMapIntensity={1.45}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Instanced Steel Guardrail Posts & Reflective Amber Delineators */}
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
              color="#facc15"
              emissive="#f59e0b"
              emissiveIntensity={0.55}
              roughness={0.25}
            />
          </instancedMesh>
        </>
      )}

      {/* Region C Concrete Median Divider + Yellow/Black Top Safety Curb */}
      {worldProps.medianBlocks.length > 0 && (
        <>
          <instancedMesh
            ref={medianBaseRef}
            args={[medianBaseGeo, undefined, worldProps.medianBlocks.length]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              map={concreteTex}
              normalMap={concreteNormal}
              normalScale={new THREE.Vector2(0.45, 0.45)}
              color="#b4bac2"
              roughness={0.88}
            />
          </instancedMesh>
          <instancedMesh
            ref={medianCapRef}
            args={[medianCapGeo, undefined, worldProps.medianBlocks.length]}
            castShadow={!isMobile}
          >
            <meshStandardMaterial roughness={0.7} />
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
            <meshStandardMaterial map={concreteTex} color="#f1f5f9" roughness={0.82} />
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

      {/* Electric Poles, Streetlights, Transformers & 3-Phase Sagging Overhead Wires */}
      {worldProps.electricPoles.length > 0 && (
        <>
          <instancedMesh
            ref={poleMastRef}
            args={[poleMastGeo, undefined, worldProps.electricPoles.length]}
            castShadow
          >
            <meshStandardMaterial color="#9ca3af" roughness={0.88} />
          </instancedMesh>
          <instancedMesh
            ref={poleArmRef}
            args={[poleArmGeo, undefined, worldProps.electricPoles.length]}
          >
            <meshStandardMaterial color="#475569" metalness={0.65} roughness={0.45} />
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
      {worldProps.signs.map((sign, idx) =>
        sign.isGantry ? (
          <group
            key={`sign-${idx}`}
            position={sign.position}
            rotation={[0, sign.rotationY, 0]}
          >
            <mesh position={[-10.4, 3.6, 0]} castShadow>
              <cylinderGeometry args={[0.18, 0.22, 7.2, 8]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.78} roughness={0.34} />
            </mesh>
            <mesh position={[10.4, 3.6, 0]} castShadow>
              <cylinderGeometry args={[0.18, 0.22, 7.2, 8]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.78} roughness={0.34} />
            </mesh>
            <mesh position={[0, 6.75, 0]} castShadow>
              <boxGeometry args={[21.4, 0.42, 0.42]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.78} roughness={0.34} />
            </mesh>
            <mesh position={[-4.2, 6.3, 0.3]} castShadow>
              <boxGeometry args={[8.4, 2.8, 0.14]} />
              <meshStandardMaterial
                map={signTextures[sign.kind]}
                roughness={0.32}
                metalness={0.08}
              />
            </mesh>
          </group>
        ) : (
          <group
            key={`sign-${idx}`}
            position={sign.position}
            rotation={[0, sign.rotationY, 0]}
          >
            <mesh position={[0, 1.35, 0]} castShadow={!isMobile}>
              <cylinderGeometry args={[0.045, 0.045, 2.7, 8]} />
              <meshStandardMaterial color="#8c95a2" metalness={0.82} roughness={0.3} />
            </mesh>
            <mesh position={[0, 2.45, 0.045]} castShadow={!isMobile}>
              <boxGeometry args={[0.84, 0.84, 0.035]} />
              <meshStandardMaterial
                map={signTextures[sign.kind]}
                roughness={0.35}
                metalness={0.1}
              />
            </mesh>
          </group>
        ),
      )}
    </group>
  );
}
