'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import {
  getWorldPropsData,
  type PrayerFlagPole,
  type PrayerFlagSpan,
} from '@/src/world/worldData';
import type { GraphicsQuality, VehicleTelemetry } from '@/src/types/game';
import { ATMOS_HAZE_GLSL_PARS } from '@/src/world/atmosphere';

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
  graphicsQuality = 'high',
  isMobile = false,
}: HimalayanDetailsProps) {
  const worldProps = useMemo(() => getWorldPropsData(), []);
  const poleInstRef = useRef<THREE.InstancedMesh>(null);
  const poleTopInstRef = useRef<THREE.InstancedMesh>(null);
  const flagTimeUniformRef = useRef<{ value: number } | null>(null);

  const resources = useMemo(() => {
    const flagTimeUniform = { value: 0 };

    const { flagsGeo, cordsGeo } = buildPrayerFlagGeometry(worldProps.prayerFlagSpans);
    const flagsMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      side: THREE.DoubleSide,
    });
    flagsMat.customProgramCacheKey = () => 'drivingworld_flags_v2';
    flagsMat.onBeforeCompile = (shader) => {
      shader.uniforms.uFlagTime = flagTimeUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uFlagTime;
           attribute float aFlagFlutter;
           attribute float aFlagPhase;
           varying vec3 vFlagWorldPos;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float fGust = 0.72 + 0.42 * sin(uFlagTime * 0.65 + position.x * 0.045 - position.z * 0.03);
           float fAmp = aFlagFlutter * 0.24 * fGust;
           float w1 = sin(uFlagTime * 4.4 + aFlagPhase + position.x * 0.42);
           float w2 = cos(uFlagTime * 2.9 + aFlagPhase * 1.4 + position.z * 0.38);
           transformed.x += w1 * fAmp;
           transformed.z += w2 * fAmp;
           transformed.y += abs(w1) * aFlagFlutter * 0.05 * fGust;`,
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
           vFlagWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vFlagWorldPos;
           ${ATMOS_HAZE_GLSL_PARS}`,
        )
        .replace(
          '#include <fog_fragment>',
          `#ifdef USE_FOG
             #ifdef FOG_EXP2
               gl_FragColor.rgb = applyAtmosphericHaze(gl_FragColor.rgb, vFlagWorldPos, fogDensity, 0.0);
             #else
               float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
               gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
             #endif
           #endif`,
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
      flagTimeUniform,
      flagsGeo,
      cordsGeo,
      flagsMat,
      cordMat,
      poleGeo,
      poleMat,
      poleTopGeo,
      poleTopMat,
      dispose: () => {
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
    flagTimeUniformRef.current = resources.flagTimeUniform;
    return () => {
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

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (graphicsQuality !== 'low' && flagTimeUniformRef.current) {
      flagTimeUniformRef.current.value += dt;
    }
  });

  return (
    <group>
      {/* Buddhist 5-Color Prayer Flags (Lungta Garlands & Darchor Poles) */}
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
