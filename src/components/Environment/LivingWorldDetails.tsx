'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { createContactShadowTexture } from '@/src/systems/proceduralTextures';
import type { GraphicsQuality, VehicleTelemetry } from '@/src/types/game';
import {
  getWorldPropsData,
  type ParkedVehiclePlacement,
  type RiverBoatPlacement,
  type RoadsidePropPlacement,
  type WildlifePlacement,
} from '@/src/world/worldData';

import {
  createSharedVehicleResources,
  DetailedVehicleMesh,
} from './vehicleModels';

interface LivingWorldDetailsProps {
  telemetryRef: React.MutableRefObject<VehicleTelemetry | null>;
  graphicsQuality?: GraphicsQuality;
  isMobile?: boolean;
}

interface BirdUnit {
  flockIdx: number;
  localOffset: [number, number, number];
  scale: number;
  phase: number;
}

function buildSkyBirdGeometry(): THREE.BufferGeometry {
  // Streamlined gull/kite silhouette in local space: nose along +Z, wingspan along ±X
  const positions = new Float32Array([
    // Left inner wing
    0.0, 0.0, 0.22,
    -0.42, 0.08, 0.02,
    0.0, 0.0, -0.24,
    // Left outer wing tip
    -0.42, 0.08, 0.02,
    -0.86, 0.02, -0.22,
    0.0, 0.0, -0.24,
    // Right inner wing
    0.0, 0.0, 0.22,
    0.0, 0.0, -0.24,
    0.42, 0.08, 0.02,
    // Right outer wing tip
    0.42, 0.08, 0.02,
    0.0, 0.0, -0.24,
    0.86, 0.02, -0.22,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildRiverBoatHullGeometry(): THREE.BufferGeometry {
  // Traditional Assam wooden Nao canoe profile (narrow upturned bow & stern)
  const shape = new THREE.Shape();
  shape.moveTo(-2.65, 0.56);
  shape.quadraticCurveTo(-2.15, 0.08, -1.35, 0.0);
  shape.lineTo(1.35, 0.0);
  shape.quadraticCurveTo(2.15, 0.08, 2.65, 0.56);
  shape.lineTo(2.15, 0.48);
  shape.quadraticCurveTo(1.35, 0.28, 0.0, 0.28);
  shape.quadraticCurveTo(-1.35, 0.28, -2.15, 0.48);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth: 1.08,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.54);
  geo.rotateY(Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

function RiverBoatModel({
  boat,
  hullGeo,
  canopyGeo,
  woodMat,
  bambooMat,
  ropeMat,
  registerBoat,
}: {
  boat: RiverBoatPlacement;
  hullGeo: THREE.BufferGeometry;
  canopyGeo: THREE.BufferGeometry;
  woodMat: THREE.MeshStandardMaterial;
  bambooMat: THREE.MeshStandardMaterial;
  ropeMat: THREE.MeshStandardMaterial;
  registerBoat: (g: THREE.Group | null) => void;
}) {
  return (
    <group>
      {/* Fixed Bamboo Mooring Stake driven into Shallow Riverbed */}
      <mesh position={boat.stakePos} castShadow>
        <cylinderGeometry args={[0.055, 0.07, 1.55, 6]} />
        <meshStandardMaterial color="#785630" roughness={0.92} />
      </mesh>
      <group
        ref={registerBoat}
        position={boat.position}
        rotation={[0, boat.rotationY, 0]}
        scale={boat.scale}
      >
        <mesh geometry={hullGeo} material={woodMat} castShadow receiveShadow />
        {/* Inner Thwart Benches */}
        {[-0.85, 0.85].map((bz, i) => (
          <mesh key={`th-${i}`} position={[0, 0.34, bz]} castShadow>
            <boxGeometry args={[0.92, 0.06, 0.22]} />
            <meshStandardMaterial color="#7c4a27" roughness={0.88} />
          </mesh>
        ))}
        {/* Woven Bamboo Chhoi Sun Canopy */}
        {boat.hasCanopy && (
          <mesh
            position={[0, 0.58, 0.15]}
            rotation={[Math.PI * 0.5, 0, 0]}
            geometry={canopyGeo}
            material={bambooMat}
            castShadow
          />
        )}
        {/* Wooden Boatman Oar */}
        <mesh position={[0.32, 0.38, -0.2]} rotation={[0.06, 0.14, 0]} material={ropeMat}>
          <cylinderGeometry args={[0.03, 0.03, 2.35, 6]} />
        </mesh>
      </group>
    </group>
  );
}

function RoadsidePropModel({
  p,
  getStdMat,
}: {
  p: RoadsidePropPlacement;
  getStdMat: (color: string, roughness?: number, metalness?: number) => THREE.MeshStandardMaterial;
}) {
  if (p.kind === 'bamboo-fence') {
    const postMat = getStdMat('#8c6d3f', 0.9);
    const railMat = getStdMat('#a68450', 0.88);
    return (
      <group position={p.position} rotation={[0, p.rotationY, 0]} scale={p.scale}>
        {[-1.5, -0.5, 0.5, 1.5].map((px, i) => (
          <mesh key={`fp-${i}`} position={[px, 0.52, 0]} material={postMat} castShadow>
            <cylinderGeometry args={[0.045, 0.055, 1.15, 6]} />
          </mesh>
        ))}
        {[0.36, 0.78].map((ry, i) => (
          <mesh
            key={`fr-${i}`}
            position={[0, ry, 0]}
            rotation={[0, 0, Math.PI * 0.5]}
            material={railMat}
            castShadow
          >
            <cylinderGeometry args={[0.035, 0.035, 3.25, 6]} />
          </mesh>
        ))}
      </group>
    );
  }
  if (p.kind === 'haystack') {
    return (
      <group position={p.position} rotation={[0, p.rotationY, 0]} scale={p.scale}>
        <mesh position={[0, 1.15, 0]} material={getStdMat('#6b4423', 0.92)} castShadow>
          <cylinderGeometry args={[0.06, 0.07, 2.6, 6]} />
        </mesh>
        <mesh position={[0, 0.65, 0]} material={getStdMat('#b59449', 0.95)} castShadow receiveShadow>
          <cylinderGeometry args={[0.92, 1.08, 1.2, 10]} />
        </mesh>
        <mesh position={[0, 1.65, 0]} material={getStdMat('#c4a254', 0.95)} castShadow>
          <coneGeometry args={[1.04, 1.05, 10]} />
        </mesh>
      </group>
    );
  }
  if (p.kind === 'wood-stack') {
    const logMatA = getStdMat('#6e472b', 0.93);
    const logMatB = getStdMat('#57361f', 0.93);
    return (
      <group position={p.position} rotation={[0, p.rotationY, 0]} scale={p.scale}>
        {[
          [-0.28, 0.14],
          [0, 0.14],
          [0.28, 0.14],
          [-0.14, 0.36],
          [0.14, 0.36],
          [0, 0.58],
        ].map(([lx, ly], i) => (
          <mesh
            key={`lg-${i}`}
            position={[lx, ly, 0]}
            rotation={[Math.PI * 0.5, 0, 0]}
            material={i % 2 === 0 ? logMatA : logMatB}
            castShadow
          >
            <cylinderGeometry args={[0.11, 0.12, 1.35, 7]} />
          </mesh>
        ))}
      </group>
    );
  }
  if (p.kind === 'village-well') {
    const woodMat = getStdMat('#5c3a21', 0.9);
    return (
      <group position={p.position} rotation={[0, p.rotationY, 0]} scale={p.scale}>
        <mesh position={[0, 0.45, 0]} material={getStdMat('#cbd5e1', 0.9)} castShadow receiveShadow>
          <cylinderGeometry args={[0.92, 0.98, 0.96, 14]} />
        </mesh>
        <mesh position={[0, 0.94, 0]} material={getStdMat('#1e3a3a', 0.25)}>
          <cylinderGeometry args={[0.68, 0.68, 0.06, 14]} />
        </mesh>
        {[-0.75, 0.75].map((px, i) => (
          <mesh key={`wp-${i}`} position={[px, 1.45, 0]} material={woodMat} castShadow>
            <cylinderGeometry args={[0.055, 0.06, 1.25, 6]} />
          </mesh>
        ))}
        <mesh position={[0, 2.02, 0]} rotation={[0, 0, Math.PI * 0.5]} material={woodMat} castShadow>
          <cylinderGeometry args={[0.055, 0.055, 1.65, 6]} />
        </mesh>
      </group>
    );
  }
  if (p.kind === 'tea-baskets') {
    const basketMat = getStdMat('#a67c46', 0.92);
    const leafMat = getStdMat('#3f7d20', 0.88);
    return (
      <group position={p.position} rotation={[0, p.rotationY, 0]} scale={p.scale}>
        {[
          [-0.48, 0.38, -0.2],
          [0.42, 0.38, 0.18],
          [0.0, 0.38, 0.45],
        ].map(([bx, by, bz], i) => (
          <group key={`tb-${i}`} position={[bx, by, bz]}>
            <mesh material={basketMat} castShadow>
              <cylinderGeometry args={[0.32, 0.18, 0.72, 9]} />
            </mesh>
            <mesh position={[0, 0.34, 0]} material={leafMat}>
              <sphereGeometry args={[0.26, 8, 6]} />
            </mesh>
          </group>
        ))}
      </group>
    );
  }
  // Festive temple bunting flags
  const flagCols = ['#f97316', '#facc15', '#dc2626'] as const;
  return (
    <group position={p.position} rotation={[0, p.rotationY, 0]} scale={p.scale}>
      {[-1.4, -0.7, 0, 0.7, 1.4].map((fx, i) => (
        <mesh
          key={`bn-${i}`}
          position={[fx, 0, 2.1]}
          rotation={[0, 0, Math.PI]}
          material={getStdMat(flagCols[i % 3], 0.6)}
        >
          <coneGeometry args={[0.16, 0.28, 3]} />
        </mesh>
      ))}
    </group>
  );
}

function getParkedShadowSize(kind: ParkedVehiclePlacement['kind']): readonly [number, number] {
  switch (kind) {
    case 'truck':
      return [2.9, 8.2];
    case 'van':
      return [2.35, 5.2];
    case 'suv':
      return [2.45, 4.9];
    case 'sedan':
      return [2.3, 4.75];
    case 'hatchback':
      return [2.16, 4.0];
    case 'auto':
      return [1.6, 2.9];
    case 'scooter':
      return [0.85, 1.9];
  }
}

function WildlifeModel({
  w,
  getStdMat,
  registerHead,
}: {
  w: WildlifePlacement;
  getStdMat: (color: string, roughness?: number, metalness?: number) => THREE.MeshStandardMaterial;
  registerHead?: (g: THREE.Group | null) => void;
}) {
  if (w.kind === 'egret') {
    const bodyMat = getStdMat(w.colorHex, 0.75);
    return (
      <group position={w.position} rotation={[0, w.rotationY, 0]} scale={w.scale}>
        {[-0.08, 0.08].map((lx, i) => (
          <mesh key={`el-${i}`} position={[lx, 0.25, 0]} material={getStdMat('#1f2937', 0.8)}>
            <cylinderGeometry args={[0.02, 0.02, 0.52, 5]} />
          </mesh>
        ))}
        <mesh position={[0, 0.55, 0]} rotation={[0.22, 0, 0]} material={bodyMat} castShadow>
          <capsuleGeometry args={[0.14, 0.32, 4, 8]} />
        </mesh>
        <group ref={registerHead} position={[0, 0.64, 0.18]}>
          <mesh position={[0, 0.24, 0.06]} rotation={[0.18, 0, 0]} material={bodyMat}>
            <cylinderGeometry args={[0.035, 0.048, 0.46, 6]} />
          </mesh>
          <mesh
            position={[0, 0.45, 0.22]}
            rotation={[Math.PI * 0.5, 0, 0]}
            material={getStdMat('#f59e0b', 0.5)}
          >
            <coneGeometry args={[0.032, 0.22, 5]} />
          </mesh>
        </group>
      </group>
    );
  }

  if (w.kind === 'cattle') {
    const coatMat = getStdMat(w.colorHex, 0.88);
    const hornMat = getStdMat('#e7e5e4', 0.65);
    return (
      <group position={w.position} rotation={[0, w.rotationY, 0]} scale={w.scale}>
        <mesh position={[0, 0.88, 0]} material={coatMat} castShadow receiveShadow>
          <boxGeometry args={[0.68, 0.68, 1.48]} />
        </mesh>
        {[
          [-0.22, -0.52],
          [0.22, -0.52],
          [-0.22, 0.52],
          [0.22, 0.52],
        ].map(([lx, lz], i) => (
          <mesh key={`cl-${i}`} position={[lx, 0.32, lz]} material={coatMat} castShadow>
            <cylinderGeometry args={[0.075, 0.065, 0.66, 6]} />
          </mesh>
        ))}
        <group ref={registerHead} position={[0, 0.96, 0.82]}>
          <mesh position={[0, -0.05, 0.14]} rotation={[0.38, 0, 0]} material={coatMat} castShadow>
            <boxGeometry args={[0.38, 0.42, 0.44]} />
          </mesh>
          {[-0.22, 0.22].map((hx, i) => (
            <mesh
              key={`hn-${i}`}
              position={[hx, 0.18, 0.1]}
              rotation={[0, 0, hx < 0 ? 0.45 : -0.45]}
              material={hornMat}
            >
              <coneGeometry args={[0.045, 0.24, 5]} />
            </mesh>
          ))}
        </group>
      </group>
    );
  }

  if (w.kind === 'rhino') {
    const hideMat = getStdMat(w.colorHex, 0.92);
    return (
      <group position={w.position} rotation={[0, w.rotationY, 0]} scale={w.scale}>
        <mesh position={[0, 1.05, 0]} material={hideMat} castShadow receiveShadow>
          <boxGeometry args={[1.15, 1.05, 2.35]} />
        </mesh>
        {/* Armor-fold shoulder & hip plates */}
        <mesh position={[0, 1.1, 0.6]} material={getStdMat('#3f3f46', 0.94)} castShadow>
          <boxGeometry args={[1.22, 1.02, 0.55]} />
        </mesh>
        {[
          [-0.38, -0.78],
          [0.38, -0.78],
          [-0.38, 0.78],
          [0.38, 0.78],
        ].map(([lx, lz], i) => (
          <mesh key={`rl-${i}`} position={[lx, 0.36, lz]} material={hideMat} castShadow>
            <cylinderGeometry args={[0.16, 0.14, 0.76, 7]} />
          </mesh>
        ))}
        <group ref={registerHead} position={[0, 0.96, 1.38]}>
          <mesh position={[0, 0, 0.22]} rotation={[0.25, 0, 0]} material={hideMat} castShadow>
            <boxGeometry args={[0.62, 0.62, 0.78]} />
          </mesh>
          {/* Iconic Single Indian Rhino Horn */}
          <mesh position={[0, 0.38, 0.48]} rotation={[0.2, 0, 0]} material={getStdMat('#27272a', 0.75)}>
            <coneGeometry args={[0.09, 0.42, 7]} />
          </mesh>
        </group>
      </group>
    );
  }

  // Wild Assam Elephant
  const eleMat = getStdMat(w.colorHex, 0.92);
  const tuskMat = getStdMat('#fef3c7', 0.4);
  const earMat = getStdMat('#374151', 0.92);
  return (
    <group position={w.position} rotation={[0, w.rotationY, 0]} scale={w.scale}>
      <mesh position={[0, 1.85, 0]} material={eleMat} castShadow receiveShadow>
        <boxGeometry args={[1.55, 1.48, 2.85]} />
      </mesh>
      {[
        [-0.52, -0.95],
        [0.52, -0.95],
        [-0.52, 0.95],
        [0.52, 0.95],
      ].map(([lx, lz], i) => (
        <mesh key={`el-${i}`} position={[lx, 0.68, lz]} material={eleMat} castShadow>
          <cylinderGeometry args={[0.24, 0.22, 1.38, 8]} />
        </mesh>
      ))}
      <group ref={registerHead} position={[0, 2.02, 1.65]}>
        <mesh position={[0, 0, 0.15]} material={eleMat} castShadow>
          <boxGeometry args={[1.1, 1.15, 0.95]} />
        </mesh>
        {[-0.78, 0.78].map((ex, i) => (
          <mesh
            key={`ea-${i}`}
            position={[ex, 0.05, 0.05]}
            rotation={[0, ex < 0 ? 0.25 : -0.25, 0]}
            material={earMat}
          >
            <boxGeometry args={[0.52, 0.92, 0.08]} />
          </mesh>
        ))}
        {/* Curved Ivory Tusks & Trunk */}
        {[-0.32, 0.32].map((tx, i) => (
          <mesh key={`tk-${i}`} position={[tx, -0.35, 0.78]} rotation={[1.1, 0, 0]} material={tuskMat}>
            <coneGeometry args={[0.06, 0.72, 6]} />
          </mesh>
        ))}
        <mesh position={[0, -0.82, 0.62]} rotation={[0.18, 0, 0]} material={eleMat} castShadow>
          <cylinderGeometry args={[0.16, 0.09, 1.45, 7]} />
        </mesh>
      </group>
    </group>
  );
}

export default function LivingWorldDetails({
  telemetryRef,
  graphicsQuality = 'high',
  isMobile = false,
}: LivingWorldDetailsProps) {
  const sectorSize = isMobile ? 480 : 800;
  const worldProps = useMemo(() => getWorldPropsData(), []);

  // Sector refs for culled parked vehicles, roadside props & wildlife
  const sectorGroupRefs = useRef<Map<string, THREE.Group>>(new Map());
  const lastSectorRef = useRef<{ px: number; pz: number } | null>(null);
  const birdUpdateTimerRef = useRef(0);

  const boatGroupRefs = useRef<(THREE.Group | null)[]>([]);
  const wildlifeHeadRefs = useRef<(THREE.Group | null)[]>([]);
  const birdInstRef = useRef<THREE.InstancedMesh>(null);
  const lotusPadInstRef = useRef<THREE.InstancedMesh>(null);
  const lotusBloomInstRef = useRef<THREE.InstancedMesh>(null);

  const birdTimeUniformRef = useRef<{ value: number } | null>(null);
  const dummyObj = useMemo(() => new THREE.Object3D(), []);
  const boatPosArr = useMemo(
    () => worldProps.riverBoats.map((b) => [b.position[0], b.position[2]] as const),
    [worldProps.riverBoats],
  );
  const wildlifeBaseArr = useMemo(
    () => worldProps.wildlife.map((w) => [w.position[0], w.position[2], w.phase, w.kind] as const),
    [worldProps.wildlife],
  );

  // Flatten sky bird flock specs
  const birdUnits = useMemo<BirdUnit[]>(() => {
    const list: BirdUnit[] = [];
    worldProps.birdFlocks.forEach((flock, fIdx) => {
      for (let i = 0; i < flock.count; i++) {
        let ox = 0;
        let oy = 0;
        let oz = 0;
        if (flock.isVFormation) {
          const rank = Math.ceil(i / 2);
          const side = i % 2 === 1 ? -1 : 1;
          ox = i === 0 ? 0 : side * rank * 3.4;
          oy = (i % 3) * 0.45;
          oz = i === 0 ? 0 : -rank * 3.1;
        } else {
          const ang = (i / flock.count) * Math.PI * 2;
          ox = Math.cos(ang) * (5 + (i % 3) * 3.2);
          oy = ((i % 3) - 1) * 1.4;
          oz = Math.sin(ang) * (5 + (i % 2) * 3.0);
        }
        list.push({
          flockIdx: fIdx,
          localOffset: [ox, oy, oz],
          scale: flock.scale * (0.9 + (i % 3) * 0.08),
          phase: fIdx * 1.9 + i * 1.15,
        });
      }
    });
    return list;
  }, [worldProps.birdFlocks]);

  const bloomPads = useMemo(
    () => worldProps.lotusPads.filter((p) => p.hasBloom),
    [worldProps.lotusPads],
  );

  // Build sector buckets for props, parked vehicles & wildlife
  const sectorBuckets = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        gx: number;
        gz: number;
        props: { item: RoadsidePropPlacement; idx: number }[];
        vehicles: { item: ParkedVehiclePlacement; idx: number }[];
        wildlife: { item: WildlifePlacement; idx: number }[];
      }
    >();
    const getBucket = (x: number, z: number) => {
      const gx = Math.floor(x / sectorSize);
      const gz = Math.floor(z / sectorSize);
      const key = `${gx},${gz}`;
      let b = map.get(key);
      if (!b) {
        b = { key, gx, gz, props: [], vehicles: [], wildlife: [] };
        map.set(key, b);
      }
      return b;
    };
    worldProps.roadsideProps.forEach((item, idx) => {
      getBucket(item.position[0], item.position[2]).props.push({ item, idx });
    });
    worldProps.parkedVehicles.forEach((item, idx) => {
      getBucket(item.position[0], item.position[2]).vehicles.push({ item, idx });
    });
    worldProps.wildlife.forEach((item, idx) => {
      getBucket(item.position[0], item.position[2]).wildlife.push({ item, idx });
    });
    return Array.from(map.values());
  }, [worldProps, sectorSize]);

  // Shared Geometries & Materials
  const resources = useMemo(() => {
    const birdGeo = buildSkyBirdGeometry();
    const phases = new Float32Array(birdUnits.length);
    for (let i = 0; i < birdUnits.length; i++) phases[i] = birdUnits[i].phase;
    birdGeo.setAttribute('aBirdPhase', new THREE.InstancedBufferAttribute(phases, 1));

    const birdTimeUniform = { value: 0 };
    const birdMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.78,
      side: THREE.DoubleSide,
    });
    birdMat.onBeforeCompile = (shader) => {
      shader.uniforms.uBirdTime = birdTimeUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uBirdTime;
           attribute float aBirdPhase;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float flap = sin(uBirdTime * 7.2 + aBirdPhase) * 0.56;
           transformed.y += abs(position.x) * flap;`,
        );
    };

    const boatHullGeo = buildRiverBoatHullGeometry();
    const boatCanopyGeo = new THREE.CylinderGeometry(0.56, 0.56, 1.85, 8, 1, true, -Math.PI * 0.5, Math.PI);
    const boatWoodMat = new THREE.MeshStandardMaterial({ color: '#4a2e16', roughness: 0.9 });
    const boatBambooMat = new THREE.MeshStandardMaterial({
      color: '#b48a52',
      roughness: 0.92,
      side: THREE.DoubleSide,
    });
    const boatRopeMat = new THREE.MeshStandardMaterial({ color: '#9c7344', roughness: 0.88 });

    const lotusPadGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.024, 10, 1, false, 0.25, Math.PI * 1.84);
    const lotusPadMat = new THREE.MeshStandardMaterial({ color: '#2b6b2b', roughness: 0.72 });
    const lotusBloomGeo = new THREE.ConeGeometry(0.18, 0.22, 6);
    lotusBloomGeo.rotateX(Math.PI);
    lotusBloomGeo.translate(0, 0.11, 0);
    const lotusBloomMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 });

    const shadowTex = createContactShadowTexture();
    const vehicleShared = createSharedVehicleResources(shadowTex, isMobile);

    const pooledStdMats = new Map<string, THREE.MeshStandardMaterial>();
    const getStdMat = (
      color: string,
      roughness = 0.85,
      metalness = 0.0,
    ): THREE.MeshStandardMaterial => {
      const key = `${color}_${roughness}_${metalness}`;
      const existing = pooledStdMats.get(key);
      if (existing) return existing;
      const mat = new THREE.MeshStandardMaterial({ color, roughness, metalness });
      pooledStdMats.set(key, mat);
      return mat;
    };

    return {
      birdGeo,
      birdMat,
      birdTimeUniform,
      boatHullGeo,
      boatCanopyGeo,
      boatWoodMat,
      boatBambooMat,
      boatRopeMat,
      lotusPadGeo,
      lotusPadMat,
      lotusBloomGeo,
      lotusBloomMat,
      vehicleShared,
      getStdMat,
      dispose: () => {
        birdGeo.dispose();
        birdMat.dispose();
        boatHullGeo.dispose();
        boatCanopyGeo.dispose();
        boatWoodMat.dispose();
        boatBambooMat.dispose();
        boatRopeMat.dispose();
        lotusPadGeo.dispose();
        lotusPadMat.dispose();
        lotusBloomGeo.dispose();
        lotusBloomMat.dispose();
        vehicleShared.dispose();
        shadowTex.dispose();
        pooledStdMats.forEach((m) => m.dispose());
      },
    };
  }, [birdUnits, isMobile]);

  useEffect(() => {
    birdTimeUniformRef.current = resources.birdTimeUniform;
    return () => {
      birdTimeUniformRef.current = null;
      resources.dispose();
    };
  }, [resources]);

  // Populate static pond lotus pads & blooms once on mount
  useEffect(() => {
    const padMesh = lotusPadInstRef.current;
    if (padMesh && worldProps.lotusPads.length > 0) {
      for (let i = 0; i < worldProps.lotusPads.length; i++) {
        const lp = worldProps.lotusPads[i];
        dummyObj.position.set(lp.position[0], lp.position[1], lp.position[2]);
        dummyObj.rotation.set(0, lp.rotationY, 0);
        dummyObj.scale.setScalar(lp.scale);
        dummyObj.updateMatrix();
        padMesh.setMatrixAt(i, dummyObj.matrix);
      }
      padMesh.instanceMatrix.needsUpdate = true;
      padMesh.computeBoundingSphere();
    }

    const bloomMesh = lotusBloomInstRef.current;
    if (bloomMesh && bloomPads.length > 0) {
      const col = new THREE.Color();
      for (let i = 0; i < bloomPads.length; i++) {
        const lp = bloomPads[i];
        dummyObj.position.set(lp.position[0], lp.position[1] + 0.02, lp.position[2]);
        dummyObj.rotation.set(0, lp.rotationY, 0);
        dummyObj.scale.setScalar(lp.scale);
        dummyObj.updateMatrix();
        bloomMesh.setMatrixAt(i, dummyObj.matrix);
        col.setRGB(lp.bloomTint[0], lp.bloomTint[1], lp.bloomTint[2]);
        bloomMesh.setColorAt(i, col);
      }
      bloomMesh.instanceMatrix.needsUpdate = true;
      if (bloomMesh.instanceColor) bloomMesh.instanceColor.needsUpdate = true;
      bloomMesh.computeBoundingSphere();
    }
  }, [worldProps.lotusPads, bloomPads, dummyObj]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    if (birdTimeUniformRef.current) birdTimeUniformRef.current.value += dt;

    const tel = telemetryRef.current;
    const px = tel ? tel.position[0] : 0;
    const pz = tel ? tel.position[2] : 0;

    // 1. Sector culling for roadside props, parked vehicles & wildlife
    const sx = Math.floor(px / sectorSize);
    const sz = Math.floor(pz / sectorSize);
    const prevS = lastSectorRef.current;
    if (!prevS || prevS.px !== sx || prevS.pz !== sz) {
      lastSectorRef.current = { px: sx, pz: sz };
      for (let i = 0; i < sectorBuckets.length; i++) {
        const b = sectorBuckets[i];
        const grp = sectorGroupRefs.current.get(b.key);
        if (grp) {
          grp.visible = Math.abs(b.gx - sx) <= 1 && Math.abs(b.gz - sz) <= 1;
        }
      }
    }

    // 2. Sky bird flocks circling gently overhead (throttled on mobile to ~25Hz)
    birdUpdateTimerRef.current += dt;
    const shouldUpdateBirds = !isMobile || birdUpdateTimerRef.current >= 0.04;
    const birdMesh = birdInstRef.current;
    if (shouldUpdateBirds && birdMesh && birdUnits.length > 0) {
      birdUpdateTimerRef.current = 0;
      for (let i = 0; i < birdUnits.length; i++) {
        const bu = birdUnits[i];
        const fl = worldProps.birdFlocks[bu.flockIdx];
        const ang = t * fl.speed + fl.phase;
        const fx = fl.center[0] + Math.cos(ang) * fl.orbitRadius;
        const fz = fl.center[2] + Math.sin(ang) * fl.orbitRadius;
        const fy = fl.center[1] + Math.sin(t * 0.45 + fl.phase) * 2.4;

        // Tangent heading around orbit
        const tx = -Math.sin(ang);
        const tz = Math.cos(ang);
        const rx = -tz;
        const rz = tx;
        const bx = fx + rx * bu.localOffset[0] + tx * bu.localOffset[2];
        const by = fy + bu.localOffset[1] + Math.sin(t * 1.4 + bu.phase) * 0.35;
        const bz = fz + rz * bu.localOffset[0] + tz * bu.localOffset[2];

        dummyObj.position.set(bx, by, bz);
        dummyObj.rotation.set(0, Math.atan2(tx, tz), Math.sin(t * 0.8 + bu.phase) * 0.12);
        dummyObj.scale.setScalar(bu.scale);
        dummyObj.updateMatrix();
        birdMesh.setMatrixAt(i, dummyObj.matrix);
      }
      birdMesh.instanceMatrix.needsUpdate = true;
    }

    // 3. Gentle rocking for nearby moored river boats
    const boatVisSq = isMobile ? 300 * 300 : 450 * 450;
    for (let i = 0; i < boatPosArr.length; i++) {
      const grp = boatGroupRefs.current[i];
      if (!grp) continue;
      const dx = boatPosArr[i][0] - px;
      const dz = boatPosArr[i][1] - pz;
      if (dx * dx + dz * dz > boatVisSq) continue;
      grp.position.y = worldProps.riverBoats[i].position[1] + Math.sin(t * 1.6 + i * 1.3) * 0.035;
      grp.rotation.z = Math.sin(t * 1.2 + i * 0.9) * 0.032;
      grp.rotation.x = Math.cos(t * 1.4 + i * 1.7) * 0.018;
    }

    // 4. Subtle wildlife head-nodding/pecking when nearby
    const wildlifeSq = isMobile ? 180 * 180 : 260 * 260;
    for (let i = 0; i < wildlifeBaseArr.length; i++) {
      const head = wildlifeHeadRefs.current[i];
      if (!head) continue;
      const [wx, wz, phase, kind] = wildlifeBaseArr[i];
      const dx = wx - px;
      const dz = wz - pz;
      if (dx * dx + dz * dz > wildlifeSq) continue;
      if (kind === 'egret') {
        head.rotation.x = Math.max(0, Math.sin(t * 1.3 + phase)) * 0.42;
      } else if (kind === 'cattle' || kind === 'rhino') {
        head.rotation.x = 0.25 + Math.sin(t * 0.9 + phase) * 0.22;
      } else {
        head.rotation.y = Math.sin(t * 0.7 + phase) * 0.16;
      }
    }
  });

  return (
    <group>
      {/* 1. Sky Bird Flocks */}
      {birdUnits.length > 0 && (
        <instancedMesh
          ref={birdInstRef}
          args={[resources.birdGeo, resources.birdMat, birdUnits.length]}
          frustumCulled={false}
        />
      )}

      {/* 2. Moored Wooden Country Boats (Nao) along Riverbanks */}
      {worldProps.riverBoats.map((boat, idx) => (
        <RiverBoatModel
          key={`boat-${idx}`}
          boat={boat}
          hullGeo={resources.boatHullGeo}
          canopyGeo={resources.boatCanopyGeo}
          woodMat={resources.boatWoodMat}
          bambooMat={resources.boatBambooMat}
          ropeMat={resources.boatRopeMat}
          registerBoat={(g) => {
            boatGroupRefs.current[idx] = g;
          }}
        />
      ))}

      {/* 4. Floating Water Lilies & Lotus Blooms on Village Ponds (Pukhuri) */}
      {worldProps.lotusPads.length > 0 && (
        <instancedMesh
          ref={lotusPadInstRef}
          args={[resources.lotusPadGeo, resources.lotusPadMat, worldProps.lotusPads.length]}
          receiveShadow
        />
      )}
      {bloomPads.length > 0 && (
        <instancedMesh
          ref={lotusBloomInstRef}
          args={[resources.lotusBloomGeo, resources.lotusBloomMat, bloomPads.length]}
        />
      )}

      {/* 5. Sector-Culled Roadside Props, Parked Vehicles & Waterfront/Distant Wildlife */}
      {sectorBuckets.map((bucket) => (
        <group
          key={`living-sector-${bucket.key}`}
          ref={(el) => {
            if (el) sectorGroupRefs.current.set(bucket.key, el);
            else sectorGroupRefs.current.delete(bucket.key);
          }}
        >
          {bucket.props.map(({ item, idx }) => (
            <RoadsidePropModel key={`rp-${idx}`} p={item} getStdMat={resources.getStdMat} />
          ))}
          {bucket.vehicles.map(({ item, idx }) => (
            <group key={`pv-${idx}`} position={item.position} rotation={[0, item.rotationY, 0]}>
              <DetailedVehicleMesh
                kind={item.kind}
                primaryColor={item.primaryColor}
                secondaryColor={item.secondaryColor}
                shadowSize={getParkedShadowSize(item.kind)}
                shared={resources.vehicleShared}
                withRider={false}
              />
            </group>
          ))}
          {bucket.wildlife.map(({ item, idx }) => (
            <WildlifeModel
              key={`wl-${idx}`}
              w={item}
              getStdMat={resources.getStdMat}
              registerHead={(g) => {
                wildlifeHeadRefs.current[idx] = g;
              }}
            />
          ))}
        </group>
      ))}
    </group>
  );
}
