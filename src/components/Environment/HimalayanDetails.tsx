'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import {
  getWorldPropsData,
  type PrayerFlagPole,
  type PrayerFlagSpan,
  type WaterfallPlacement,
} from '@/src/world/worldData';
import type { GraphicsQuality, VehicleTelemetry } from '@/src/types/game';

interface HimalayanDetailsProps {
  telemetryRef: React.MutableRefObject<VehicleTelemetry | null>;
  graphicsQuality?: GraphicsQuality;
  isMobile?: boolean;
}

const BUDDHIST_FLAG_COLORS = [
  '#1d4ed8', // Blue (Sky / Space)
  '#f8fafc', // White (Air / Wind)
  '#dc2626', // Red (Fire)
  '#15803d', // Green (Water)
  '#eab308', // Yellow (Earth)
];

function createWaterfallTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const baseGrad = ctx.createLinearGradient(0, 0, w, 0);
  baseGrad.addColorStop(0, 'rgba(186, 230, 253, 0.35)');
  baseGrad.addColorStop(0.22, 'rgba(224, 242, 254, 0.88)');
  baseGrad.addColorStop(0.5, 'rgba(248, 250, 252, 0.96)');
  baseGrad.addColorStop(0.78, 'rgba(224, 242, 254, 0.88)');
  baseGrad.addColorStop(1, 'rgba(186, 230, 253, 0.35)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // Vertical cascading water ribbons & aerated white foam streaks
  let seed = 4123;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 65; i++) {
    const sx = 6 + rand() * (w - 12);
    const sy = rand() * h;
    const sw = 2 + rand() * 7;
    const sh = 24 + rand() * 72;
    ctx.fillStyle = `rgba(255, 255, 255, ${0.35 + rand() * 0.5})`;
    ctx.fillRect(sx, sy, sw, sh);
    if (sy + sh > h) {
      ctx.fillRect(sx, sy - h, sw, sh);
    }
  }
  for (let i = 0; i < 40; i++) {
    const sx = 10 + rand() * (w - 20);
    const sy = rand() * h;
    ctx.fillStyle = `rgba(125, 211, 252, ${0.22 + rand() * 0.3})`;
    ctx.fillRect(sx, sy, 3 + rand() * 6, 18 + rand() * 38);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2.4);
  return tex;
}

function createMistSprayTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.08,
    size * 0.5,
    size * 0.5,
    size * 0.5,
  );
  grad.addColorStop(0, 'rgba(248, 252, 255, 0.82)');
  grad.addColorStop(0.5, 'rgba(224, 242, 254, 0.42)');
  grad.addColorStop(1, 'rgba(224, 242, 254, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildWaterfallRibbonGeo(wf: WaterfallPlacement): THREE.BufferGeometry {
  const segY = 12;
  const segX = 4;
  const dx = wf.poolPos[0] - wf.crestPos[0];
  const dz = wf.poolPos[2] - wf.crestPos[2];
  const horizLen = Math.hypot(dx, dz);
  const height = wf.height;

  const dirX = horizLen > 0.001 ? dx / horizLen : 0;
  const dirZ = horizLen > 0.001 ? dz / horizLen : 1;
  const rightX = -dirZ;
  const rightZ = dirX;

  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY; // 0 = crest top, 1 = plunge pool
    // Natural cascade curve: gentle overhang lip at top, steeper plunge near bottom
    const horizProgress = Math.pow(v, 0.85) * horizLen;
    const stepLedgeBump = Math.sin(v * Math.PI * 3.0) * 0.45 * (1 - v);
    const y = wf.crestPos[1] - Math.pow(v, 1.15) * height + 0.35;
    const halfW = wf.width * (0.42 + v * 0.16);

    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX;
      const lat = (u - 0.5) * 2 * halfW;
      const archFwd = (1 - Math.abs(u - 0.5) * 2) * 0.32;
      const px = wf.crestPos[0] + dirX * (horizProgress + stepLedgeBump + archFwd) + rightX * lat;
      const pz = wf.crestPos[2] + dirZ * (horizProgress + stepLedgeBump + archFwd) + rightZ * lat;
      verts.push(px, y, pz);
      uvs.push(u, 1.0 - v);
    }
  }

  const stride = segX + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildPrayerFlagGeometry(spans: PrayerFlagSpan[]): {
  flagsGeo: THREE.BufferGeometry;
  cordsGeo: THREE.BufferGeometry;
} {
  const fVerts: number[] = [];
  const fNorms: number[] = [];
  const fColors: number[] = [];
  const fFlutter: number[] = [];
  const fPhase: number[] = [];
  const fIndices: number[] = [];

  const cVerts: number[] = [];

  const palette = BUDDHIST_FLAG_COLORS.map((hex) => new THREE.Color(hex));
  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const side = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  let vertCounter = 0;

  for (let sIdx = 0; sIdx < spans.length; sIdx++) {
    const sp = spans[sIdx];
    p0.set(sp.startPos[0], sp.startPos[1], sp.startPos[2]);
    p1.set(sp.endPos[0], sp.endPos[1], sp.endPos[2]);
    dir.subVectors(p1, p0);
    const totalDist = dir.length();
    if (totalDist < 0.5) continue;
    const tangent = dir.clone().normalize();
    side.crossVectors(tangent, up).normalize();
    if (side.lengthSq() < 0.01) side.set(1, 0, 0);

    // Catenary support rope polyline
    const ropeSegs = 12;
    for (let r = 0; r < ropeSegs; r++) {
      const tA = r / ropeSegs;
      const tB = (r + 1) / ropeSegs;
      const sagA = 4 * sp.sag * tA * (1 - tA);
      const sagB = 4 * sp.sag * tB * (1 - tB);
      cVerts.push(
        p0.x + dir.x * tA,
        p0.y + dir.y * tA - sagA,
        p0.z + dir.z * tA,
        p0.x + dir.x * tB,
        p0.y + dir.y * tB - sagB,
        p0.z + dir.z * tB,
      );
    }

    // Hanging rectangular 5-color Lungta pennants along the catenary cord
    const fWidth = Math.min(0.58 * sp.scale, (totalDist / (sp.flagCount + 1)) * 0.82);
    const fDrop = 0.62 * sp.scale;

    for (let f = 0; f < sp.flagCount; f++) {
      const t = (f + 0.8) / (sp.flagCount + 0.6);
      const sag = 4 * sp.sag * t * (1 - t);
      const cx = p0.x + dir.x * t;
      const cy = p0.y + dir.y * t - sag;
      const cz = p0.z + dir.z * t;

      const halfW = fWidth * 0.5;
      const dxW = tangent.x * halfW;
      const dzW = tangent.z * halfW;
      const col = palette[(f + sIdx) % palette.length];
      const phase = sIdx * 1.7 + f * 0.65;

      // 4 corners: top-left, top-right, bottom-left, bottom-right
      fVerts.push(
        cx - dxW, cy, cz - dzW,
        cx + dxW, cy, cz + dzW,
        cx - dxW, cy - fDrop, cz - dzW,
        cx + dxW, cy - fDrop, cz + dzW,
      );
      for (let k = 0; k < 4; k++) {
        fNorms.push(side.x, 0.15, side.z);
        fColors.push(col.r, col.g, col.b);
        fPhase.push(phase);
      }
      // Top vertices stay pinned to cord (0), bottom edge flutters freely (1)
      fFlutter.push(0, 0, 1, 1);

      fIndices.push(
        vertCounter,
        vertCounter + 2,
        vertCounter + 1,
        vertCounter + 1,
        vertCounter + 2,
        vertCounter + 3,
      );
      vertCounter += 4;
    }
  }

  const flagsGeo = new THREE.BufferGeometry();
  flagsGeo.setAttribute('position', new THREE.Float32BufferAttribute(fVerts, 3));
  flagsGeo.setAttribute('normal', new THREE.Float32BufferAttribute(fNorms, 3));
  flagsGeo.setAttribute('color', new THREE.Float32BufferAttribute(fColors, 3));
  flagsGeo.setAttribute('aFlagFlutter', new THREE.Float32BufferAttribute(fFlutter, 1));
  flagsGeo.setAttribute('aFlagPhase', new THREE.Float32BufferAttribute(fPhase, 1));
  flagsGeo.setIndex(fIndices);
  flagsGeo.computeBoundingSphere();

  const cordsGeo = new THREE.BufferGeometry();
  cordsGeo.setAttribute('position', new THREE.Float32BufferAttribute(cVerts, 3));
  cordsGeo.computeBoundingSphere();

  return { flagsGeo, cordsGeo };
}

export default function HimalayanDetails({
  telemetryRef,
  graphicsQuality = 'high',
  isMobile = false,
}: HimalayanDetailsProps) {
  const worldProps = useMemo(() => getWorldPropsData(), []);
  const poleInstRef = useRef<THREE.InstancedMesh>(null);
  const poleTopInstRef = useRef<THREE.InstancedMesh>(null);
  const waterTimeUniformRef = useRef<{ value: number } | null>(null);
  const flagTimeUniformRef = useRef<{ value: number } | null>(null);
  const mistRefs = useRef<(THREE.Mesh | null)[]>([]);

  const resources = useMemo(() => {
    const waterTex = createWaterfallTexture();
    const mistTex = createMistSprayTexture();
    const waterTimeUniform = { value: 0 };
    const flagTimeUniform = { value: 0 };

    const wfGeos = worldProps.waterfalls.map((wf) => buildWaterfallRibbonGeo(wf));

    const wfMat = new THREE.MeshStandardMaterial({
      map: waterTex,
      transparent: true,
      opacity: 0.9,
      roughness: 0.2,
      metalness: 0.08,
      emissive: '#38bdf8',
      emissiveIntensity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    wfMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWfTime = waterTimeUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec2 vWfUv;`,
        )
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
           vWfUv = uv;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uWfTime;
           varying vec2 vWfUv;`,
        )
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
             vec2 flowUv = vec2(vWfUv.x, vWfUv.y * 2.2 + uWfTime * 1.45);
             vec4 sampledDiffuseColor = texture2D( map, flowUv );
             float mistFade = smoothstep(0.0, 0.12, vWfUv.y) * smoothstep(1.0, 0.88, vWfUv.y);
             diffuseColor *= sampledDiffuseColor;
             diffuseColor.a *= (0.55 + 0.45 * mistFade);
           #endif`,
        );
    };

    const poolMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      roughness: 0.14,
      metalness: 0.15,
      transparent: true,
      opacity: 0.82,
    });
    const cliffRockMat = new THREE.MeshStandardMaterial({
      color: '#3f4750',
      roughness: 0.92,
      metalness: 0.04,
    });
    const mistMat = new THREE.MeshBasicMaterial({
      map: mistTex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const { flagsGeo, cordsGeo } = buildPrayerFlagGeometry(worldProps.prayerFlagSpans);
    const flagsMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      side: THREE.DoubleSide,
    });
    flagsMat.onBeforeCompile = (shader) => {
      shader.uniforms.uFlagTime = flagTimeUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uFlagTime;
           attribute float aFlagFlutter;
           attribute float aFlagPhase;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float fAmp = aFlagFlutter * 0.24;
           float w1 = sin(uFlagTime * 4.8 + aFlagPhase + position.x * 0.45);
           float w2 = cos(uFlagTime * 3.1 + aFlagPhase * 1.4 + position.z * 0.4);
           transformed.x += w1 * fAmp;
           transformed.z += w2 * fAmp;
           transformed.y += abs(w1) * aFlagFlutter * 0.06;`,
        );
    };

    const cordMat = new THREE.LineBasicMaterial({ color: '#475569' });
    const poleGeo = new THREE.CylinderGeometry(0.055, 0.085, 1.0, 7);
    poleGeo.translate(0, 0.5, 0);
    const poleMat = new THREE.MeshStandardMaterial({ color: '#78573a', roughness: 0.9 });
    const poleTopGeo = new THREE.ConeGeometry(0.11, 0.34, 7);
    poleTopGeo.translate(0, 0.17, 0);
    const poleTopMat = new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      metalness: 0.65,
      roughness: 0.3,
    });

    return {
      waterTex,
      mistTex,
      waterTimeUniform,
      flagTimeUniform,
      wfGeos,
      wfMat,
      poolMat,
      cliffRockMat,
      mistMat,
      flagsGeo,
      cordsGeo,
      flagsMat,
      cordMat,
      poleGeo,
      poleMat,
      poleTopGeo,
      poleTopMat,
      dispose: () => {
        waterTex.dispose();
        mistTex.dispose();
        wfGeos.forEach((g) => g.dispose());
        wfMat.dispose();
        poolMat.dispose();
        cliffRockMat.dispose();
        mistMat.dispose();
        flagsGeo.dispose();
        cordsGeo.dispose();
        flagsMat.dispose();
        cordMat.dispose();
        poleGeo.dispose();
        poleMat.dispose();
        poleTopGeo.dispose();
        poleTopMat.dispose();
      },
    };
  }, [worldProps]);

  useEffect(() => {
    waterTimeUniformRef.current = resources.waterTimeUniform;
    flagTimeUniformRef.current = resources.flagTimeUniform;
    return () => {
      waterTimeUniformRef.current = null;
      flagTimeUniformRef.current = null;
      resources.dispose();
    };
  }, [resources]);

  useEffect(() => {
    const poles = worldProps.prayerFlagPoles;
    const pMesh = poleInstRef.current;
    const tMesh = poleTopInstRef.current;
    if (!pMesh || !tMesh || poles.length === 0) return;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < poles.length; i++) {
      const p: PrayerFlagPole = poles[i];
      dummy.position.set(p.position[0], p.position[1], p.position[2]);
      dummy.rotation.set(0, p.rotationY, 0);
      dummy.scale.set(1, p.height, 1);
      dummy.updateMatrix();
      pMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.position[0], p.position[1] + p.height, p.position[2]);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      tMesh.setMatrixAt(i, dummy.matrix);
    }
    pMesh.instanceMatrix.needsUpdate = true;
    tMesh.instanceMatrix.needsUpdate = true;
    pMesh.computeBoundingSphere();
    tMesh.computeBoundingSphere();
  }, [worldProps.prayerFlagPoles]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    if (waterTimeUniformRef.current) {
      waterTimeUniformRef.current.value += dt;
    }
    if (graphicsQuality !== 'low' && flagTimeUniformRef.current) {
      flagTimeUniformRef.current.value += dt;
    }

    const px = telemetryRef.current?.position[0] ?? 0;
    const pz = telemetryRef.current?.position[2] ?? 0;
    const t = state.clock.elapsedTime;
    const visSq = isMobile ? 280 * 280 : 440 * 440;
    for (let i = 0; i < worldProps.waterfalls.length; i++) {
      const mist = mistRefs.current[i];
      if (!mist) continue;
      const wf = worldProps.waterfalls[i];
      const dx = wf.poolPos[0] - px;
      const dz = wf.poolPos[2] - pz;
      const show = dx * dx + dz * dz < visSq;
      mist.visible = show;
      if (show) {
        mist.scale.setScalar(1.0 + Math.sin(t * 2.2 + i * 1.4) * 0.14);
        mist.rotation.y = t * 0.35 + i;
      }
    }
  });

  return (
    <group>
      {/* 1. Scenic Arunachal & Sikkim Mountain Waterfalls */}
      {worldProps.waterfalls.map((wf, idx) => (
        <group key={`wf-${idx}`}>
          {/* Cascading Animated Water Ribbon */}
          <mesh
            geometry={resources.wfGeos[idx]}
            material={resources.wfMat}
            renderOrder={2}
          />
          {/* Plunge Pool & Flanking Mossy Granite Boulders */}
          <group position={wf.poolPos} rotation={[0, wf.rotationY, 0]}>
            <mesh
              position={[0, 0.14, 0]}
              rotation={[-Math.PI * 0.5, 0, 0]}
              material={resources.poolMat}
              receiveShadow
            >
              <circleGeometry args={[wf.width * 0.92, 18]} />
            </mesh>
            {[-wf.width * 0.72, wf.width * 0.72, -wf.width * 0.45, wf.width * 0.5].map((bx, bIdx) => (
              <mesh
                key={`b-${bIdx}`}
                position={[bx, 0.36 + (bIdx % 2) * 0.25, bIdx < 2 ? -0.4 : 1.1]}
                scale={[1.15, 0.75, 1.0]}
                material={resources.cliffRockMat}
                castShadow={!isMobile}
                receiveShadow
              >
                <dodecahedronGeometry args={[0.92 + (bIdx % 2) * 0.35, 0]} />
              </mesh>
            ))}
            {/* Soft Plunge Mist Cloud */}
            <mesh
              ref={(el) => {
                mistRefs.current[idx] = el;
              }}
              position={[0, 1.35, 0.3]}
              rotation={[-0.45, 0, 0]}
              material={resources.mistMat}
              renderOrder={3}
            >
              <planeGeometry args={[wf.width * 1.65, 3.2]} />
            </mesh>
          </group>
        </group>
      ))}

      {/* 2. Buddhist 5-Color Prayer Flags (Lungta Garlands & Darchor Poles) */}
      {worldProps.prayerFlagSpans.length > 0 && (
        <>
          <mesh
            geometry={resources.flagsGeo}
            material={resources.flagsMat}
            castShadow={!isMobile}
            frustumCulled={false}
          />
          <lineSegments
            geometry={resources.cordsGeo}
            material={resources.cordMat}
            frustumCulled={false}
          />
        </>
      )}
      {worldProps.prayerFlagPoles.length > 0 && (
        <>
          <instancedMesh
            ref={poleInstRef}
            args={[resources.poleGeo, resources.poleMat, worldProps.prayerFlagPoles.length]}
            castShadow={!isMobile}
          />
          <instancedMesh
            ref={poleTopInstRef}
            args={[resources.poleTopGeo, resources.poleTopMat, worldProps.prayerFlagPoles.length]}
          />
        </>
      )}
    </group>
  );
}
