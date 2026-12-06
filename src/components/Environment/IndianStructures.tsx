'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import type { VehicleTelemetry } from '@/src/types/game';
import { getWorldPropsData, type StructurePlacement } from '@/src/world/worldData';
import {
  acquireConcreteNormalTexture,
  acquireConcreteTexture,
  acquireStoneMasonryTexture,
  createBannerTexture,
  createBrickPlasterTexture,
  createBuildingFacadeTexture,
  createCorrugatedRoofTexture,
  createIkraWallTexture,
  createInfoBoardTexture,
  createSlateRoofTexture,
  createWoodPlankTexture,
} from '@/src/systems/proceduralTextures';

function createGablePrismGeo(): THREE.BufferGeometry {
  // Unit triangular prism: spans X in [-0.5, 0.5] (gable width), Y in [0, 1] (apex height), Z in [-0.5, 0.5] (extrusion)
  const positions = new Float32Array([
    // Front triangle (+Z)
    -0.5, 0, 0.5,
    0.5, 0, 0.5,
    0, 1, 0.5,
    // Back triangle (-Z)
    0.5, 0, -0.5,
    -0.5, 0, -0.5,
    0, 1, -0.5,
    // Left slope
    -0.5, 0, -0.5,
    -0.5, 0, 0.5,
    0, 1, 0.5,
    -0.5, 0, -0.5,
    0, 1, 0.5,
    0, 1, -0.5,
    // Right slope
    0.5, 0, 0.5,
    0.5, 0, -0.5,
    0, 1, -0.5,
    0.5, 0, 0.5,
    0, 1, -0.5,
    0, 1, 0.5,
  ]);
  const uvs = new Float32Array([
    0, 0, 1, 0, 0.5, 1,
    0, 0, 1, 0, 0.5, 1,
    0, 0, 1, 0, 1, 1,
    0, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1,
    0, 0, 1, 1, 0, 1,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

interface ArchMaterials {
  gableGeo: THREE.BufferGeometry;
  timberDark: THREE.MeshStandardMaterial;
  timberMid: THREE.MeshStandardMaterial;
  windowGlass: THREE.MeshStandardMaterial;
  windowWarm: THREE.MeshStandardMaterial;
  brassHandle: THREE.MeshStandardMaterial;
  lanternGlow: THREE.MeshStandardMaterial;
  groundShadow65: THREE.MeshBasicMaterial;
  groundShadow70: THREE.MeshBasicMaterial;
  groundShadow75: THREE.MeshBasicMaterial;
  stoneSill: THREE.MeshStandardMaterial;
  shutterGreen: THREE.MeshStandardMaterial;
  shutterBlue: THREE.MeshStandardMaterial;
  railingSteel: THREE.MeshStandardMaterial;
  pool: (key: string, factory: () => THREE.Material) => THREE.Material;
}

function WindowUnit({
  pos,
  rotY = 0,
  w = 1.0,
  h = 1.0,
  hasShutters = false,
  shutterOpen = true,
  shutterMat,
  arch,
  emissiveWarm = false,
}: {
  pos: readonly [number, number, number];
  rotY?: number;
  w?: number;
  h?: number;
  hasShutters?: boolean;
  shutterOpen?: boolean;
  shutterMat?: THREE.MeshStandardMaterial;
  arch: ArchMaterials;
  emissiveWarm?: boolean;
}) {
  const sMat = shutterMat ?? arch.shutterGreen;
  return (
    <group position={pos} rotation={[0, rotY, 0]}>
      {/* Outer timber/masonry casing */}
      <mesh material={arch.timberDark}>
        <boxGeometry args={[w, h, 0.08]} />
      </mesh>
      {/* Recessed glazed sash */}
      <mesh position={[0, 0, 0.025]} material={emissiveWarm ? arch.windowWarm : arch.windowGlass}>
        <boxGeometry args={[w * 0.78, h * 0.78, 0.05]} />
      </mesh>
      {/* Vertical & horizontal mullion bars */}
      <mesh position={[0, 0, 0.055]} material={arch.timberMid}>
        <boxGeometry args={[0.045, h * 0.78, 0.025]} />
      </mesh>
      <mesh position={[0, 0, 0.055]} material={arch.timberMid}>
        <boxGeometry args={[w * 0.78, 0.045, 0.025]} />
      </mesh>
      {/* Projecting sill ledge & lintel */}
      <mesh position={[0, -h * 0.5 - 0.035, 0.045]} material={arch.stoneSill}>
        <boxGeometry args={[w + 0.18, 0.07, 0.16]} />
      </mesh>
      <mesh position={[0, h * 0.5 + 0.035, 0.03]} material={arch.timberDark}>
        <boxGeometry args={[w + 0.14, 0.07, 0.12]} />
      </mesh>
      {/* Optional louvered wooden shutters */}
      {hasShutters &&
        [-1, 1].map((side, i) => (
          <mesh
            key={i}
            position={[
              shutterOpen ? side * (w * 0.68) : side * (w * 0.21),
              0,
              shutterOpen ? 0.04 : 0.06,
            ]}
            material={sMat}
            castShadow
          >
            <boxGeometry args={[w * 0.36, h * 0.84, 0.04]} />
          </mesh>
        ))}
    </group>
  );
}

function DoorUnit({
  pos,
  rotY = 0,
  w = 1.05,
  h = 1.9,
  arch,
}: {
  pos: readonly [number, number, number];
  rotY?: number;
  w?: number;
  h?: number;
  arch: ArchMaterials;
}) {
  return (
    <group position={pos} rotation={[0, rotY, 0]}>
      {/* Door frame */}
      <mesh material={arch.timberDark}>
        <boxGeometry args={[w + 0.12, h + 0.08, 0.09]} />
      </mesh>
      {/* Recessed paneled leaf */}
      <mesh position={[0, 0, 0.02]} material={arch.timberMid}>
        <boxGeometry args={[w * 0.88, h * 0.94, 0.07]} />
      </mesh>
      {/* Brass handle plate */}
      <mesh position={[w * 0.3, -0.05, 0.065]} material={arch.brassHandle}>
        <boxGeometry args={[0.04, 0.14, 0.03]} />
      </mesh>
      {/* Stone threshold step */}
      <mesh position={[0, -h * 0.5 - 0.04, 0.12]} material={arch.stoneSill}>
        <boxGeometry args={[w + 0.28, 0.08, 0.26]} />
      </mesh>
    </group>
  );
}

function AssamHouse({
  s,
  roofTex,
  ikraTex,
  concreteTex,
  concreteNormal,
  arch,
}: {
  s: StructurePlacement;
  roofTex: THREE.CanvasTexture;
  ikraTex: THREE.CanvasTexture;
  concreteTex: THREE.CanvasTexture;
  concreteNormal: THREE.DataTexture;
  arch: ArchMaterials;
}) {
  const layout = s.variant % 4;
  const isStilt = layout === 1;
  const isLWing = layout === 2;
  const isWideBay = layout === 3;
  const baseY = isStilt ? 1.18 : 0.72;
  const bodyW = isWideBay ? 8.0 : 6.8;
  const shutterMat = s.variant % 2 === 0 ? arch.shutterGreen : arch.shutterBlue;
  const ikraWallMat = arch.pool(`ikra:${s.colorHex}`, () => new THREE.MeshStandardMaterial({ map: ikraTex, color: s.colorHex, roughness: 0.88 }));
  const roofMat = arch.pool(`roof:${s.accentHex}`, () => new THREE.MeshStandardMaterial({ map: roofTex, color: s.accentHex, roughness: 0.56, metalness: 0.36 }));
  const plinthMat = arch.pool('ah-plinth', () => new THREE.MeshStandardMaterial({ map: concreteTex, normalMap: concreteNormal, normalScale: new THREE.Vector2(0.45, 0.45), color: '#8a837b', roughness: 0.92 }));
  const postMat = arch.pool('ah-post', () => new THREE.MeshStandardMaterial({ color: '#5c3a21', roughness: 0.9 }));

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Ground Contact Shadow Skirt & Gravel Transition Apron */}
      <mesh position={[0, -0.25, 0]} rotation={[-Math.PI * 0.5, 0, 0]} material={arch.groundShadow70} receiveShadow>
        <planeGeometry args={[bodyW + 2.2, 7.2]} />
      </mesh>
      {isStilt ? (
        <>
          {/* Chang Ghar (Assamese Bamboo & Timber Stilt House) */}
          <mesh position={[0, -0.14, 0]} material={arch.pool('ah-dirt-pad', () => new THREE.MeshStandardMaterial({ color: '#6e5c4b', roughness: 0.95 }))} receiveShadow>
            <boxGeometry args={[7.4, 0.34, 5.8]} />
          </mesh>
          {[-3.1, 0, 3.1].map((sx) =>
            [-2.2, 0.2, 2.3].map((sz) => (
              <mesh
                key={`stilt-${sx}-${sz}`}
                position={[sx, 0.36, sz]}
                material={postMat}
                castShadow
              >
                <cylinderGeometry args={[0.1, 0.13, 1.82, 7]} />
              </mesh>
            )),
          )}
          {/* Elevated Timber Platform Deck */}
          <mesh position={[0, 1.16, 0]} material={arch.pool('ah-deck', () => new THREE.MeshStandardMaterial({ color: '#7c4a27', roughness: 0.9 }))} castShadow receiveShadow>
            <boxGeometry args={[7.4, 0.16, 5.8]} />
          </mesh>
          {/* Bamboo Entry Ladder */}
          <group position={[0, 0.58, 3.25]} rotation={[-0.45, 0, 0]}>
            {[-0.48, 0.48].map((lx, i) => (
              <mesh key={`lad-${i}`} position={[lx, 0, 0]} material={arch.pool('ah-lad', () => new THREE.MeshStandardMaterial({ color: '#856338', roughness: 0.88 }))} castShadow>
                <cylinderGeometry args={[0.045, 0.045, 1.45, 6]} />
              </mesh>
            ))}
            {[-0.45, -0.15, 0.15, 0.45].map((ry, i) => (
              <mesh key={`rung-${i}`} position={[0, ry, 0]} material={arch.pool('ah-rung', () => new THREE.MeshStandardMaterial({ color: '#a17a45', roughness: 0.88 }))} castShadow>
                <boxGeometry args={[0.96, 0.06, 0.08]} />
              </mesh>
            ))}
          </group>
        </>
      ) : (
        <>
          {/* Deep Sub-ground Foundation Skirt (prevents floating on rolling terrain slopes) */}
          <mesh position={[0, -0.52, 0]} material={arch.pool('ah-sub', () => new THREE.MeshStandardMaterial({ color: '#5f5852', roughness: 0.95 }))} receiveShadow>
            <boxGeometry args={[bodyW + 1.0, 1.24, 6.3]} />
          </mesh>
          {/* Raised Masonry & Bamboo Plinth */}
          <mesh position={[0, 0.36, 0]} material={plinthMat} castShadow receiveShadow>
            <boxGeometry args={[bodyW + 0.8, 0.72, 6.0]} />
          </mesh>
          {/* Tiered Front Porch Steps */}
          <mesh position={[0, 0.14, 3.32]} material={arch.pool('ah-step1', () => new THREE.MeshStandardMaterial({ color: '#8c847a', roughness: 0.92 }))} receiveShadow>
            <boxGeometry args={[2.3, 0.28, 0.72]} />
          </mesh>
          <mesh position={[0, 0.36, 3.12]} material={plinthMat} receiveShadow>
            <boxGeometry args={[2.1, 0.22, 0.48]} />
          </mesh>
        </>
      )}

      {/* Whitewashed Ikra Walls with Timber Battens */}
      <mesh position={[0, baseY + 1.28, -0.3]} material={ikraWallMat} castShadow receiveShadow>
        <boxGeometry args={[bodyW, 2.58, 4.6]} />
      </mesh>
      {/* Triangular Gable End Infill under Pitched Roof */}
      <mesh
        position={[0, baseY + 2.56, -0.3]}
        rotation={[0, Math.PI * 0.5, 0]}
        scale={[4.58, 0.94, bodyW - 0.04]}
        geometry={arch.gableGeo}
        material={ikraWallMat}
        castShadow
      />

      {/* Optional Projecting L-Wing Bedroom Extension */}
      {isLWing && (
        <group position={[-2.1, 0, 1.85]}>
          <mesh position={[0, baseY + 1.18, 0]} material={ikraWallMat} castShadow receiveShadow>
            <boxGeometry args={[2.8, 2.38, 2.5]} />
          </mesh>
          <mesh position={[0, baseY + 2.66, 0]} rotation={[0.28, 0, 0]} material={roofMat} castShadow>
            <boxGeometry args={[3.2, 0.1, 2.95]} />
          </mesh>
        </group>
      )}

      {/* Timber Verandah Posts & Bamboo Railing */}
      {(isWideBay ? [-3.3, -1.1, 1.1, 3.3] : [-2.8, -0.95, 0.95, 2.8]).map((px, i) => (
        <mesh key={i} position={[px, baseY + 1.24, 2.62]} material={postMat} castShadow>
          <boxGeometry args={[0.14, 2.48, 0.14]} />
        </mesh>
      ))}
      {[-1.88, 1.88].map((rx, i) => (
        <group key={`rail-${i}`}>
          <mesh position={[rx, baseY + 0.72, 2.62]} material={arch.timberMid} castShadow>
            <boxGeometry args={[1.82, 0.09, 0.08]} />
          </mesh>
          <mesh position={[rx, baseY + 0.38, 2.62]} material={arch.timberMid} castShadow>
            <boxGeometry args={[1.82, 0.07, 0.06]} />
          </mesh>
        </group>
      ))}

      {/* Paneled Door, Framed Shuttered Windows & Warm Porch Lantern */}
      <DoorUnit pos={[isLWing ? 1.1 : 0, baseY + 0.96, 2.02]} arch={arch} />
      <mesh position={[isLWing ? 1.1 : 0, baseY + 2.05, 2.15]} material={arch.lanternGlow}>
        <sphereGeometry args={[0.1, 8, 8]} />
      </mesh>
      {(isWideBay ? [-2.75, -1.35, 1.45, 2.75] : [-1.95, 1.95]).map((wx, i) => (
        <WindowUnit
          key={i}
          pos={[wx, baseY + 1.34, 2.02]}
          w={0.96}
          h={0.98}
          hasShutters
          shutterOpen={s.variant % 3 !== 2}
          shutterMat={shutterMat}
          arch={arch}
        />
      ))}
      {/* Side Wall Windows */}
      {[-bodyW * 0.5 - 0.01, bodyW * 0.5 + 0.01].map((sx, i) => (
        <WindowUnit
          key={`sw-${i}`}
          pos={[sx, baseY + 1.34, -0.35]}
          rotY={sx > 0 ? Math.PI * 0.5 : -Math.PI * 0.5}
          w={0.95}
          h={0.92}
          hasShutters
          shutterMat={shutterMat}
          arch={arch}
        />
      ))}

      {/* True A-Frame Pitched Corrugated Tin Roof (Chala) + Verandah Canopy + Ridge Cap */}
      <mesh position={[0, baseY + 3.02, -1.62]} rotation={[-0.37, 0, 0]} material={roofMat} castShadow receiveShadow>
        <boxGeometry args={[bodyW + 1.25, 0.1, 2.85]} />
      </mesh>
      <mesh position={[0, baseY + 3.02, 1.02]} rotation={[0.37, 0, 0]} material={roofMat} castShadow receiveShadow>
        <boxGeometry args={[bodyW + 1.25, 0.1, 2.85]} />
      </mesh>
      {/* Front Verandah Sloped Lean-To Roof Overhang */}
      <mesh position={[0, baseY + 2.46, 2.52]} rotation={[0.18, 0, 0]} material={roofMat} castShadow receiveShadow>
        <boxGeometry args={[bodyW + 1.2, 0.09, 1.45]} />
      </mesh>
      {/* Timber & Metal Ridge Cap */}
      <mesh position={[0, baseY + 3.55, -0.3]} material={arch.timberDark} castShadow>
        <boxGeometry args={[bodyW + 1.32, 0.14, 0.24]} />
      </mesh>
      {isWideBay && (
        <mesh position={[0, baseY + 3.68, 0.2]} material={roofMat} castShadow>
          <boxGeometry args={[2.2, 0.42, 1.1]} />
        </mesh>
      )}
    </group>
  );
}

function RoadsideStall({
  s,
  roofTex,
  signMap,
}: {
  s: StructurePlacement;
  roofTex: THREE.CanvasTexture;
  signMap: THREE.CanvasTexture;
}) {
  const isTea = s.kind === 'tea-stall';
  const isKirana = s.kind === 'kirana-shop';
  const isFruit = s.kind === 'fruit-vendor';
  const isMarket = s.kind === 'market-stall';

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Ground Contact Shadow Skirt */}
      <mesh position={[0, -0.1, 0.28]} rotation={[-Math.PI * 0.5, 0, 0]} receiveShadow>
        <planeGeometry args={[4.4, 3.4]} />
        <meshBasicMaterial color="#1a1512" transparent opacity={0.65} />
      </mesh>
      {/* Foundation Plinth Floor (anchors firmly into terrain) */}
      <mesh position={[0, -0.06, 0.28]} receiveShadow>
        <boxGeometry args={[3.65, 0.32, 2.75]} />
        <meshStandardMaterial color="#5c381e" roughness={0.92} />
      </mesh>
      {[
        [-1.65, -1.1],
        [1.65, -1.1],
        [-1.65, 1.1],
        [1.65, 1.1],
      ].map(([px, pz], i) => (
        <mesh key={i} position={[px, 1.0, pz]} castShadow>
          <cylinderGeometry args={[0.065, 0.07, 3.1, 6]} />
          <meshStandardMaterial color="#6b4423" roughness={0.9} />
        </mesh>
      ))}

      {(isKirana || isTea) && (
        <mesh position={[0, 1.22, -1.08]} castShadow receiveShadow>
          <boxGeometry args={[3.4, 2.44, 0.14]} />
          <meshStandardMaterial color={s.accentHex} roughness={0.86} />
        </mesh>
      )}

      {/* Counter Table */}
      <mesh position={[0, 0.56, 0.72]} castShadow receiveShadow>
        <boxGeometry args={[3.2, 0.92, 0.78]} />
        <meshStandardMaterial
          color={isKirana ? '#475569' : '#7c4a27'}
          roughness={0.88}
        />
      </mesh>

      {/* Wooden Customer Bench in front of Tea Stall */}
      {isTea && (
        <group>
          <mesh position={[0, 0.34, 1.75]} castShadow>
            <boxGeometry args={[2.1, 0.1, 0.45]} />
            <meshStandardMaterial color="#854d0e" roughness={0.88} />
          </mesh>
          {[-0.8, 0.8].map((lx, i) => (
            <mesh key={`bl-${i}`} position={[lx, 0.16, 1.75]} castShadow>
              <boxGeometry args={[0.1, 0.34, 0.4]} />
              <meshStandardMaterial color="#713f12" roughness={0.9} />
            </mesh>
          ))}
        </group>
      )}

      {/* Hanging Bright Banana Bunches for Fruit Vendors */}
      {isFruit &&
        [-1.15, -0.55, 0.65].map((bx, i) => (
          <mesh key={`ban-${i}`} position={[bx, 2.02, 1.18]} castShadow>
            <cylinderGeometry args={[0.14, 0.09, 0.48, 7]} />
            <meshStandardMaterial color="#eab308" roughness={0.55} />
          </mesh>
        ))}

      {/* Merchandise: Brass Tea Kettle & Glass Biscuit Jars or Fruit Crates */}
      {[-0.88, 0, 0.88].map((cx, i) => (
        <mesh key={i} position={[cx, 1.18, 0.72]} castShadow>
          {isTea && i === 0 ? (
            <cylinderGeometry args={[0.2, 0.24, 0.38, 10]} />
          ) : (
            <boxGeometry args={[0.52, 0.3, 0.44]} />
          )}
          <meshStandardMaterial
            color={
              isTea
                ? i === 0
                  ? '#d97706'
                  : '#e2e8f0'
                : isMarket || isFruit
                  ? ['#f59e0b', '#dc2626', '#65a30d'][i]
                  : '#94a3b8'
            }
            metalness={isTea && i === 0 ? 0.8 : 0.08}
            roughness={isTea && i === 0 ? 0.28 : 0.65}
          />
        </mesh>
      ))}

      {/* Slanted Corrugated Tin or Striped Tarpaulin Awning */}
      <mesh position={[0, 2.58, 0.08]} rotation={[0.18, 0, 0]} castShadow>
        <boxGeometry args={[3.95, 0.08, 3.05]} />
        <meshStandardMaterial
          map={isMarket || isFruit ? undefined : roofTex}
          color={s.colorHex}
          roughness={0.62}
          metalness={isKirana || isTea ? 0.35 : 0.05}
        />
      </mesh>
      {/* Front Scalloped Tarpaulin Valance */}
      <mesh position={[0, 2.28, 1.56]} castShadow>
        <boxGeometry args={[3.9, 0.22, 0.06]} />
        <meshStandardMaterial color={s.accentHex} roughness={0.7} />
      </mesh>

      {/* Painted Storefront Signboard */}
      <mesh position={[0, 2.46, 1.6]}>
        <boxGeometry args={[3.0, 0.56, 0.06]} />
        <meshStandardMaterial map={signMap} roughness={0.45} />
      </mesh>
    </group>
  );
}

function TownBuilding({
  s,
  facadeTex,
  shopBanner,
  arch,
}: {
  s: StructurePlacement;
  facadeTex: THREE.CanvasTexture;
  shopBanner: THREE.CanvasTexture;
  arch: ArchMaterials;
}) {
  const floors = 2 + (s.variant % 3); // 2, 3, or 4 storeys
  const height = floors * 3.1;
  const width = 6.6 + (s.variant % 3) * 1.15;
  const depth = 5.8 + ((s.variant >> 1) % 2) * 0.9;
  const hasStripedAwning = s.variant % 2 === 1;
  const hasSolarTank = s.variant % 3 === 1;
  const balconyFloors = floors >= 3 ? [3.2, 6.3] : [3.2];

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Ground Contact Shadow Skirt */}
      <mesh position={[0, -0.24, 0]} rotation={[-Math.PI * 0.5, 0, 0]} receiveShadow>
        <planeGeometry args={[width + 1.8, depth + 1.8]} />
        <meshBasicMaterial color="#1a1512" transparent opacity={0.75} />
      </mesh>
      {/* Ground Foundation Skirt */}
      <mesh position={[0, -0.26, 0]} receiveShadow>
        <boxGeometry args={[width + 0.32, 0.68, depth + 0.32]} />
        <meshStandardMaterial color="#52525b" roughness={0.94} />
      </mesh>

      {/* Main Multi-Storey Concrete Block */}
      <mesh position={[0, height * 0.5, 0]} castShadow receiveShadow>
        <boxGeometry args={[width, height, depth]} />
        <meshStandardMaterial
          map={facadeTex}
          color={s.colorHex}
          roughness={0.86}
          metalness={0.05}
        />
      </mesh>

      {/* Ground-Floor Colonnade Pillars, Roller Shutter Bay & Side Moulding */}
      <mesh position={[0, 1.4, depth * 0.5 - 0.04]}>
        <boxGeometry args={[width * 0.84, 2.55, 0.14]} />
        <meshStandardMaterial color="#1e293b" roughness={0.45} metalness={0.22} />
      </mesh>
      {[-width * 0.44, 0, width * 0.44].map((cx, i) => (
        <mesh key={`col-${i}`} position={[cx, 1.45, depth * 0.5 + 0.06]} castShadow>
          <boxGeometry args={[0.32, 2.9, 0.32]} />
          <meshStandardMaterial color={s.accentHex} roughness={0.82} />
        </mesh>
      ))}

      {/* Concrete Shopfront Sunshade Chhajja or Sloped Cloth Awning */}
      <mesh
        position={[0, 2.94, depth * 0.5 + 0.58]}
        rotation={[hasStripedAwning ? 0.28 : 0, 0, 0]}
        castShadow
      >
        <boxGeometry args={[width + 0.22, 0.14, 1.24]} />
        <meshStandardMaterial color={s.accentHex} roughness={hasStripedAwning ? 0.65 : 0.78} />
      </mesh>

      {/* Painted Indian Commercial Shop Signboard */}
      <mesh position={[0, 3.3, depth * 0.5 + 1.18]}>
        <boxGeometry args={[width * 0.86, 0.72, 0.08]} />
        <meshStandardMaterial map={shopBanner} roughness={0.4} />
      </mesh>

      {/* Open Upper Floor Balconies (floor slab + corner posts + open steel balustrade + doors/windows) */}
      {balconyFloors.map((by, bi) => (
        <group key={`bal-${bi}`}>
          {/* Floor Slab */}
          <mesh position={[0, by, depth * 0.5 + 0.44]} castShadow receiveShadow>
            <boxGeometry args={[width * 0.74, 0.14, 0.92]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.84} />
          </mesh>
          {/* Top & Mid Railings */}
          <mesh position={[0, by + 0.86, depth * 0.5 + 0.86]} material={arch.railingSteel} castShadow>
            <boxGeometry args={[width * 0.74, 0.06, 0.06]} />
          </mesh>
          <mesh position={[0, by + 0.48, depth * 0.5 + 0.86]} material={arch.railingSteel}>
            <boxGeometry args={[width * 0.74, 0.04, 0.04]} />
          </mesh>
          {/* Side Return Rails & Baluster Stanchions */}
          {[-width * 0.35, -width * 0.18, 0, width * 0.18, width * 0.35].map((bx, k) => (
            <mesh key={`st-${k}`} position={[bx, by + 0.44, depth * 0.5 + 0.86]} material={arch.railingSteel}>
              <boxGeometry args={[0.045, 0.86, 0.045]} />
            </mesh>
          ))}
          {[-width * 0.36, width * 0.36].map((sx, k) => (
            <mesh key={`sr-${k}`} position={[sx, by + 0.86, depth * 0.5 + 0.44]} material={arch.railingSteel}>
              <boxGeometry args={[0.05, 0.06, 0.88]} />
            </mesh>
          ))}
          {/* Balcony Windows / French Doors */}
          {[-width * 0.2, width * 0.2].map((wx, k) => (
            <WindowUnit
              key={`bw-${k}`}
              pos={[wx, by + 1.25, depth * 0.5 + 0.02]}
              w={1.05}
              h={1.25}
              arch={arch}
            />
          ))}
        </group>
      ))}
      <mesh position={[width * 0.38, 4.15, depth * 0.5 + 0.25]} castShadow>
        <boxGeometry args={[0.72, 0.48, 0.32]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.55} />
      </mesh>

      {/* Rooftop Parapet, Raised Staircase Mumty, Water Tank & Optional Solar Water Heater */}
      <mesh position={[0, height + 0.35, 0]} castShadow>
        <boxGeometry args={[width + 0.16, 0.7, depth + 0.16]} />
        <meshStandardMaterial color={s.accentHex} roughness={0.85} />
      </mesh>
      {s.variant % 2 === 0 && (
        <mesh position={[-width * 0.22, height + 1.05, -depth * 0.18]} castShadow>
          <boxGeometry args={[width * 0.34, 1.5, depth * 0.38]} />
          <meshStandardMaterial color={s.colorHex} roughness={0.85} />
        </mesh>
      )}
      <mesh position={[width * 0.25, height + 1.15, -depth * 0.2]} castShadow>
        <cylinderGeometry args={[0.58, 0.58, 1.15, 10]} />
        <meshStandardMaterial color="#18181b" roughness={0.55} />
      </mesh>
      {hasSolarTank && (
        <group position={[0, height + 0.95, 0.4]}>
          <mesh position={[0, 0.36, -0.35]} rotation={[0, 0, Math.PI * 0.5]} castShadow>
            <cylinderGeometry args={[0.24, 0.24, 1.5, 10]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.6} roughness={0.3} />
          </mesh>
          <mesh position={[0, -0.05, 0.38]} rotation={[0.52, 0, 0]} castShadow>
            <boxGeometry args={[1.6, 0.08, 1.3]} />
            <meshStandardMaterial color="#0f172a" metalness={0.4} roughness={0.25} />
          </mesh>
        </group>
      )}
    </group>
  );
}

function TeaFactory({
  s,
  roofTex,
  ikraTex,
  concreteTex,
  concreteNormal,
  factoryBanner,
}: {
  s: StructurePlacement;
  roofTex: THREE.CanvasTexture;
  ikraTex: THREE.CanvasTexture;
  concreteTex: THREE.CanvasTexture;
  concreteNormal: THREE.DataTexture;
  factoryBanner: THREE.CanvasTexture;
}) {
  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Ground Contact Shadow Skirt */}
      <mesh position={[0, -0.58, 0]} rotation={[-Math.PI * 0.5, 0, 0]} receiveShadow>
        <planeGeometry args={[19.2, 12.4]} />
        <meshBasicMaterial color="#1a1512" transparent opacity={0.75} />
      </mesh>
      {/* Heavy Masonry Plinth */}
      <mesh position={[0, -0.15, 0]} receiveShadow>
        <boxGeometry args={[17.2, 0.85, 10.6]} />
        <meshStandardMaterial
          map={concreteTex}
          normalMap={concreteNormal}
          normalScale={new THREE.Vector2(0.5, 0.5)}
          color="#78716c"
          roughness={0.94}
        />
      </mesh>

      {/* Main Brick & Ikra Withering Hall */}
      <mesh position={[0, 3.05, -0.4]} castShadow receiveShadow>
        <boxGeometry args={[15.8, 5.6, 8.6]} />
        <meshStandardMaterial map={ikraTex} color={s.colorHex} roughness={0.86} />
      </mesh>

      {/* Corrugated Pitched Roof Leaves + Clerestory Monitor Vent Ridge */}
      <mesh position={[0, 6.2, -2.55]} rotation={[0.28, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[16.8, 0.14, 5.2]} />
        <meshStandardMaterial
          map={roofTex}
          color={s.accentHex}
          roughness={0.55}
          metalness={0.38}
        />
      </mesh>
      <mesh position={[0, 6.2, 1.75]} rotation={[-0.28, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[16.8, 0.14, 5.2]} />
        <meshStandardMaterial
          map={roofTex}
          color={s.accentHex}
          roughness={0.55}
          metalness={0.38}
        />
      </mesh>
      {/* Upper Clerestory Loft Ridge */}
      <mesh position={[0, 7.2, -0.4]} castShadow>
        <boxGeometry args={[12.4, 1.2, 2.2]} />
        <meshStandardMaterial
          map={roofTex}
          color="#cbd5e1"
          roughness={0.52}
          metalness={0.35}
        />
      </mesh>

      {/* Industrial Tea-Leaf Dryer Chimney Stack */}
      <mesh position={[6.5, 6.8, -3.2]} castShadow>
        <cylinderGeometry args={[0.48, 0.72, 13.6, 12]} />
        <meshStandardMaterial color="#475569" metalness={0.48} roughness={0.58} />
      </mesh>
      <mesh position={[6.5, 13.1, -3.2]} castShadow>
        <cylinderGeometry args={[0.56, 0.56, 0.85, 12]} />
        <meshStandardMaterial color="#b91c1c" roughness={0.62} />
      </mesh>

      {/* Covered Front Loading Bay Portico */}
      {[-5.6, -2.0, 2.0, 5.6].map((px, i) => (
        <mesh key={`fp-${i}`} position={[px, 2.1, 5.4]} castShadow>
          <boxGeometry args={[0.24, 4.0, 0.24]} />
          <meshStandardMaterial color="#334155" metalness={0.55} roughness={0.45} />
        </mesh>
      ))}
      <mesh position={[0, 4.15, 4.7]} rotation={[-0.14, 0, 0]} castShadow>
        <boxGeometry args={[12.8, 0.12, 2.9]} />
        <meshStandardMaterial
          map={roofTex}
          color={s.accentHex}
          roughness={0.56}
          metalness={0.35}
        />
      </mesh>

      {/* Heritage Tea Estate Factory Banner */}
      <mesh position={[0, 4.85, 4.05]}>
        <boxGeometry args={[10.8, 1.35, 0.12]} />
        <meshStandardMaterial map={factoryBanner} roughness={0.4} />
      </mesh>
    </group>
  );
}

function TeaBungalow({
  s,
  roofTex,
  ikraTex,
  concreteTex,
  concreteNormal,
  arch,
}: {
  s: StructurePlacement;
  roofTex: THREE.CanvasTexture;
  ikraTex: THREE.CanvasTexture;
  concreteTex: THREE.CanvasTexture;
  concreteNormal: THREE.DataTexture;
  arch: ArchMaterials;
}) {
  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Sub-ground Skirt & Raised Planter's Masonry Plinth */}
      <mesh position={[0, -0.32, 0]} receiveShadow>
        <boxGeometry args={[11.6, 0.84, 9.0]} />
        <meshStandardMaterial color="#6e6761" roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
        <boxGeometry args={[11.2, 0.9, 8.6]} />
        <meshStandardMaterial
          map={concreteTex}
          normalMap={concreteNormal}
          normalScale={new THREE.Vector2(0.45, 0.45)}
          color="#9e958b"
          roughness={0.9}
        />
      </mesh>
      {/* Front Porch Staircase */}
      <mesh position={[0, 0.28, 4.7]} receiveShadow>
        <boxGeometry args={[3.2, 0.56, 1.1]} />
        <meshStandardMaterial color="#a8a29e" roughness={0.88} />
      </mesh>

      {/* Main Whitewashed Colonial-Assam Core + Gable Wall */}
      <mesh position={[0, 2.5, -0.4]} castShadow receiveShadow>
        <boxGeometry args={[8.4, 3.2, 5.6]} />
        <meshStandardMaterial map={ikraTex} color={s.colorHex} roughness={0.86} />
      </mesh>
      <mesh
        position={[0, 4.08, -0.4]}
        rotation={[0, Math.PI * 0.5, 0]}
        scale={[5.58, 1.15, 8.36]}
        geometry={arch.gableGeo}
        castShadow
      >
        <meshStandardMaterial map={ikraTex} color={s.colorHex} roughness={0.86} />
      </mesh>

      {/* Wraparound Verandah White Pillars & Timber Balustrade */}
      {[-4.8, -1.7, 1.7, 4.8].map((px, i) => (
        <mesh key={`bc-${i}`} position={[px, 2.35, 3.8]} castShadow>
          <cylinderGeometry args={[0.16, 0.19, 3.0, 10]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.78} />
        </mesh>
      ))}
      {[-3.25, 3.25].map((rx, i) => (
        <group key={`br-${i}`}>
          <mesh position={[rx, 1.45, 3.8]} material={arch.timberDark} castShadow>
            <boxGeometry args={[3.1, 0.12, 0.12]} />
          </mesh>
          <mesh position={[rx, 1.12, 3.8]} material={arch.timberMid}>
            <boxGeometry args={[3.1, 0.08, 0.08]} />
          </mesh>
        </group>
      ))}

      {/* Framed French Windows, Paneled Double Door & Warm Verandah Lamps */}
      {[-2.8, 2.8].map((wx, i) => (
        <WindowUnit
          key={`bw-${i}`}
          pos={[wx, 2.45, 2.42]}
          w={1.45}
          h={1.78}
          hasShutters
          shutterMat={arch.shutterGreen}
          arch={arch}
        />
      ))}
      <DoorUnit pos={[0, 2.25, 2.42]} w={1.35} h={2.4} arch={arch} />
      {[-1.7, 1.7].map((lx, i) => (
        <mesh key={`bl-${i}`} position={[lx, 3.35, 3.55]}>
          <sphereGeometry args={[0.12, 8, 8]} />
          <meshStandardMaterial
            color="#fef3c7"
            emissive="#f59e0b"
            emissiveIntensity={1.5}
          />
        </mesh>
      ))}

      {/* Planter's Brick Fireplace Chimney Stack */}
      <mesh position={[-3.3, 4.1, -2.0]} castShadow>
        <boxGeometry args={[0.88, 3.8, 0.88]} />
        <meshStandardMaterial color="#7c2d12" roughness={0.9} />
      </mesh>
      <mesh position={[-3.3, 6.08, -2.0]} castShadow>
        <boxGeometry args={[1.05, 0.18, 1.05]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.85} />
      </mesh>

      {/* True Pitched Planter's Roof Overhang & Ridge Cap */}
      <mesh position={[0, 4.68, -1.95]} rotation={[-0.36, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[12.4, 0.12, 3.7]} />
        <meshStandardMaterial
          map={roofTex}
          color={s.accentHex}
          roughness={0.56}
          metalness={0.34}
        />
      </mesh>
      <mesh position={[0, 4.52, 1.9]} rotation={[0.32, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[12.4, 0.12, 5.1]} />
        <meshStandardMaterial
          map={roofTex}
          color={s.accentHex}
          roughness={0.56}
          metalness={0.34}
        />
      </mesh>
      <mesh position={[0, 5.3, -0.4]} material={arch.timberDark} castShadow>
        <boxGeometry args={[12.5, 0.16, 0.28]} />
      </mesh>
    </group>
  );
}

function BhoralGranary({ s }: { s: StructurePlacement }) {
  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Packed Earth Pad */}
      <mesh position={[0, -0.08, 0]} receiveShadow>
        <cylinderGeometry args={[1.65, 1.75, 0.24, 10]} />
        <meshStandardMaterial color="#6e5c4b" roughness={0.95} />
      </mesh>
      {/* 4 Timber Stilts */}
      {[
        [-0.78, -0.78],
        [0.78, -0.78],
        [-0.78, 0.78],
        [0.78, 0.78],
      ].map(([sx, sz], i) => (
        <mesh key={`bs-${i}`} position={[sx, 0.5, sz]} castShadow>
          <cylinderGeometry args={[0.08, 0.1, 1.08, 6]} />
          <meshStandardMaterial color="#5c3a21" roughness={0.92} />
        </mesh>
      ))}
      {/* Woven Bamboo Grain Bin */}
      <mesh position={[0, 1.62, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.05, 0.96, 1.35, 12]} />
        <meshStandardMaterial color={s.colorHex} roughness={0.9} />
      </mesh>
      {/* Overhanging Conical Thatch Roof */}
      <mesh position={[0, 2.72, 0]} castShadow receiveShadow>
        <coneGeometry args={[1.62, 1.25, 12]} />
        <meshStandardMaterial color={s.accentHex} roughness={0.94} />
      </mesh>
    </group>
  );
}

function TeaEstateGate({
  s,
  gateBanner,
}: {
  s: StructurePlacement;
  gateBanner: THREE.CanvasTexture;
}) {
  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Twin Masonry Entrance Pillars well clear of road edges (x = ±7.6m outside 5.4m carriageway) */}
      {[-7.6, 7.6].map((px, i) => (
        <group key={`tp-${i}`} position={[px, 0, 0]}>
          <mesh position={[0, -0.25, 0]} receiveShadow>
            <boxGeometry args={[1.55, 0.6, 1.55]} />
            <meshStandardMaterial color="#57534e" roughness={0.94} />
          </mesh>
          <mesh position={[0, 2.7, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.25, 5.4, 1.25]} />
            <meshStandardMaterial color="#f5f0e4" roughness={0.84} />
          </mesh>
          <mesh position={[0, 1.2, 0]} castShadow>
            <boxGeometry args={[1.34, 0.55, 1.34]} />
            <meshStandardMaterial color="#9c4221" roughness={0.86} />
          </mesh>
          <mesh position={[0, 5.6, 0]} castShadow>
            <coneGeometry args={[0.98, 0.85, 4]} />
            <meshStandardMaterial color="#14532d" roughness={0.62} />
          </mesh>
          <mesh position={[0, 6.18, 0]} castShadow>
            <sphereGeometry args={[0.2, 10, 10]} />
            <meshStandardMaterial color="#facc15" metalness={0.8} roughness={0.25} />
          </mesh>
        </group>
      ))}

      {/* Overhead Heritage Arch Beam (y = 6.2m clearance for all buses/trucks) */}
      <mesh position={[0, 6.2, 0]} castShadow>
        <boxGeometry args={[16.2, 0.42, 0.44]} />
        <meshStandardMaterial color="#14532d" roughness={0.45} metalness={0.28} />
      </mesh>
      <mesh position={[0, 6.2, 0.28]}>
        <boxGeometry args={[10.4, 1.35, 0.14]} />
        <meshStandardMaterial map={gateBanner} roughness={0.36} />
      </mesh>
      <mesh position={[0, 6.2, -0.28]} rotation={[0, Math.PI, 0]}>
        <boxGeometry args={[10.4, 1.35, 0.14]} />
        <meshStandardMaterial map={gateBanner} roughness={0.36} />
      </mesh>
    </group>
  );
}

function SmallTemple({ s }: { s: StructurePlacement }) {
  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Sub-ground Plinth Anchor */}
      <mesh position={[0, -0.2, 0]} receiveShadow>
        <boxGeometry args={[5.7, 0.5, 5.7]} />
        <meshStandardMaterial color="#78716c" roughness={0.94} />
      </mesh>
      <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
        <boxGeometry args={[5.5, 0.7, 5.5]} />
        <meshStandardMaterial color="#d6d3d1" roughness={0.88} />
      </mesh>
      <mesh position={[0, 2.0, -0.3]} castShadow receiveShadow>
        <boxGeometry args={[3.4, 2.6, 3.4]} />
        <meshStandardMaterial color={s.colorHex} roughness={0.78} />
      </mesh>
      {[-1.3, 1.3].map((px, i) => (
        <mesh key={i} position={[px, 2.0, 2.0]} castShadow>
          <cylinderGeometry args={[0.16, 0.2, 2.6, 8]} />
          <meshStandardMaterial color="#fed7aa" roughness={0.72} />
        </mesh>
      ))}
      <mesh position={[0, 3.8, -0.3]} castShadow>
        <coneGeometry args={[2.1, 1.8, 4]} />
        <meshStandardMaterial color={s.accentHex} roughness={0.65} />
      </mesh>
      <mesh position={[0, 4.9, -0.3]} castShadow>
        <coneGeometry args={[1.35, 1.6, 4]} />
        <meshStandardMaterial color="#fb923c" roughness={0.62} />
      </mesh>
      <mesh position={[0, 5.95, -0.3]} castShadow>
        <sphereGeometry args={[0.24, 10, 10]} />
        <meshStandardMaterial color="#facc15" metalness={0.85} roughness={0.22} />
      </mesh>
    </group>
  );
}

function BusStopShelter({ s }: { s: StructurePlacement }) {
  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Sub-ground Platform Anchor */}
      <mesh position={[0, -0.16, 0]} receiveShadow>
        <boxGeometry args={[4.86, 0.44, 2.16]} />
        <meshStandardMaterial color="#64748b" roughness={0.94} />
      </mesh>
      <mesh position={[0, 0.08, 0]} receiveShadow>
        <boxGeometry args={[4.8, 0.16, 2.1]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.9} />
      </mesh>
      <mesh position={[0, 1.25, -0.88]} castShadow>
        <boxGeometry args={[4.6, 2.2, 0.1]} />
        <meshStandardMaterial color={s.colorHex} roughness={0.6} />
      </mesh>
      {[-2.1, 2.1].map((px, i) => (
        <mesh key={i} position={[px, 1.0, 0.72]} castShadow>
          <cylinderGeometry args={[0.06, 0.06, 2.85, 8]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.7} roughness={0.3} />
        </mesh>
      ))}
      <mesh position={[0, 0.52, -0.32]} castShadow>
        <boxGeometry args={[3.4, 0.12, 0.48]} />
        <meshStandardMaterial color={s.accentHex} roughness={0.55} />
      </mesh>
      <mesh position={[0, 2.48, -0.05]} rotation={[0.12, 0, 0]} castShadow>
        <boxGeometry args={[4.9, 0.1, 2.25]} />
        <meshStandardMaterial color={s.accentHex} roughness={0.45} metalness={0.3} />
      </mesh>
    </group>
  );
}

function MountainViewpoint({ s }: { s: StructurePlacement }) {
  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Sub-ground Foundation Anchor */}
      <mesh position={[0, -0.28, 0]} receiveShadow>
        <boxGeometry args={[8.7, 0.62, 5.4]} />
        <meshStandardMaterial color="#57534e" roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.25, 0]} receiveShadow>
        <boxGeometry args={[8.5, 0.5, 5.2]} />
        <meshStandardMaterial color="#78716c" roughness={0.92} />
      </mesh>
      {/* Stone & Timber Safety Parapet overlooking Valley */}
      <mesh position={[0, 0.82, -2.25]} castShadow>
        <boxGeometry args={[8.5, 0.78, 0.45]} />
        <meshStandardMaterial color="#57534e" roughness={0.9} />
      </mesh>
      <mesh position={[0, 1.24, -2.25]} castShadow>
        <boxGeometry args={[8.7, 0.1, 0.55]} />
        <meshStandardMaterial color="#78350f" roughness={0.85} />
      </mesh>
      {/* Carved Timber Pavilion Columns & Tiered Himalayan Roof */}
      {[-1.55, 1.55].map((px, i) => (
        <group key={i} position={[px, 0, 0.4]}>
          <mesh position={[0, 1.75, 0]} castShadow>
            <cylinderGeometry args={[0.12, 0.14, 2.8, 8]} />
            <meshStandardMaterial color="#7f1d1d" roughness={0.82} />
          </mesh>
          <mesh position={[0, 2.95, 0]} castShadow>
            <boxGeometry args={[0.38, 0.22, 0.38]} />
            <meshStandardMaterial color="#eab308" roughness={0.55} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 3.28, 0.4]} castShadow>
        <coneGeometry args={[2.75, 1.15, 4]} />
        <meshStandardMaterial color="#991b1b" roughness={0.75} />
      </mesh>
      <mesh position={[0, 3.92, 0.4]} castShadow>
        <coneGeometry args={[0.45, 0.45, 8]} />
        <meshStandardMaterial color="#f59e0b" metalness={0.78} roughness={0.28} />
      </mesh>
      {/* Timber Viewing Bench & Stacked Himalayan Stone Cairn */}
      <mesh position={[0, 0.72, -1.35]} castShadow>
        <boxGeometry args={[2.6, 0.12, 0.52]} />
        <meshStandardMaterial color="#78350f" roughness={0.85} />
      </mesh>
      <group position={[-3.3, 0.5, 1.2]}>
        <mesh position={[0, 0.18, 0]} castShadow>
          <dodecahedronGeometry args={[0.34, 0]} />
          <meshStandardMaterial color="#64748b" roughness={0.94} />
        </mesh>
        <mesh position={[0.02, 0.52, -0.02]} castShadow>
          <dodecahedronGeometry args={[0.24, 0]} />
          <meshStandardMaterial color="#78716c" roughness={0.94} />
        </mesh>
        <mesh position={[0, 0.78, 0]} castShadow>
          <dodecahedronGeometry args={[0.16, 0]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.92} />
        </mesh>
      </group>
    </group>
  );
}

function HimalayanMonastery({
  s,
  concreteTex,
  concreteNormal,
}: {
  s: StructurePlacement;
  concreteTex: THREE.CanvasTexture;
  concreteNormal: THREE.DataTexture;
}) {
  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Ground Contact Shadow Skirt */}
      <mesh position={[0, -0.98, 0]} rotation={[-Math.PI * 0.5, 0, 0]} receiveShadow>
        <planeGeometry args={[16.8, 13.4]} />
        <meshBasicMaterial color="#1a1512" transparent opacity={0.75} />
      </mesh>
      {/* Sub-ground Stone Foundation Skirt */}
      <mesh position={[0, -0.45, 0]} receiveShadow>
        <boxGeometry args={[14.8, 1.1, 11.4]} />
        <meshStandardMaterial color="#4b5563" roughness={0.95} />
      </mesh>
      {/* Raised Monastery Courtyard Terrace */}
      <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
        <boxGeometry args={[14.4, 0.85, 11.0]} />
        <meshStandardMaterial
          map={concreteTex}
          normalMap={concreteNormal}
          normalScale={new THREE.Vector2(0.55, 0.55)}
          color="#cbd5e1"
          roughness={0.9}
        />
      </mesh>
      {/* Grand Entrance Stone Stairway */}
      {[0, 1, 2].map((st) => (
        <mesh key={`ms-${st}`} position={[0, 0.14 + st * 0.24, 6.2 - st * 0.42]} receiveShadow>
          <boxGeometry args={[4.2, 0.26, 0.65]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.92} />
        </mesh>
      ))}
      {/* Main Whitewashed Gompa Assembly Hall */}
      <mesh position={[0, 3.05, -0.6]} castShadow receiveShadow>
        <boxGeometry args={[10.8, 4.4, 7.6]} />
        <meshStandardMaterial color={s.colorHex} roughness={0.86} />
      </mesh>
      {/* Traditional Maroon/Crimson Upper Frieze Band */}
      <mesh position={[0, 5.05, -0.6]} castShadow>
        <boxGeometry args={[11.1, 0.72, 7.9]} />
        <meshStandardMaterial color={s.accentHex} roughness={0.78} />
      </mesh>
      {/* Gold Trim Belt Below Roof Eaves */}
      <mesh position={[0, 5.46, -0.6]}>
        <boxGeometry args={[11.2, 0.14, 8.0]} />
        <meshStandardMaterial color="#f59e0b" metalness={0.62} roughness={0.34} />
      </mesh>
      {/* Recessed Timber-Framed Windows on Front & Sides */}
      {[-3.4, 3.4].map((wx, i) => (
        <group key={`mw-${i}`} position={[wx, 3.15, 3.22]}>
          <mesh>
            <boxGeometry args={[1.6, 1.75, 0.1]} />
            <meshStandardMaterial color="#7f1d1d" roughness={0.8} />
          </mesh>
          <mesh position={[0, -0.05, 0.04]}>
            <boxGeometry args={[1.1, 1.25, 0.06]} />
            <meshStandardMaterial color="#0f172a" roughness={0.25} metalness={0.5} />
          </mesh>
          <mesh position={[0, 0.96, 0.06]}>
            <boxGeometry args={[1.85, 0.2, 0.16]} />
            <meshStandardMaterial color="#eab308" roughness={0.55} />
          </mesh>
        </group>
      ))}
      {/* Red-Pillared Entrance Portico */}
      <mesh position={[0, 1.9, 3.8]} castShadow>
        <boxGeometry args={[4.4, 0.35, 1.9]} />
        <meshStandardMaterial color="#7f1d1d" roughness={0.8} />
      </mesh>
      {[-1.7, 1.7].map((px, i) => (
        <mesh key={`mp-${i}`} position={[px, 2.2, 4.35]} castShadow>
          <cylinderGeometry args={[0.18, 0.22, 2.8, 10]} />
          <meshStandardMaterial color="#b91c1c" roughness={0.72} />
        </mesh>
      ))}
      {/* Ornate Carved Double Doors */}
      <mesh position={[0, 2.15, 3.22]}>
        <boxGeometry args={[2.1, 2.6, 0.12]} />
        <meshStandardMaterial color="#7c2d12" roughness={0.75} />
      </mesh>
      <mesh position={[0, 3.85, 4.42]} castShadow>
        <boxGeometry args={[4.8, 0.45, 2.3]} />
        <meshStandardMaterial color="#991b1b" roughness={0.72} />
      </mesh>
      <mesh position={[0, 4.28, 4.42]} castShadow>
        <coneGeometry args={[3.4, 1.1, 4]} />
        <meshStandardMaterial color="#d97706" metalness={0.55} roughness={0.35} />
      </mesh>
      {/* Upper Clerestory & Tiered Golden-Copper Pagoda Roof */}
      <mesh position={[0, 6.2, -0.6]} castShadow>
        <boxGeometry args={[7.2, 1.4, 5.2]} />
        <meshStandardMaterial color={s.accentHex} roughness={0.76} />
      </mesh>
      <mesh position={[0, 5.8, -0.6]} rotation={[0, Math.PI * 0.25, 0]} castShadow>
        <coneGeometry args={[8.4, 1.75, 4]} />
        <meshStandardMaterial color="#b45309" metalness={0.45} roughness={0.42} />
      </mesh>
      <mesh position={[0, 7.45, -0.6]} rotation={[0, Math.PI * 0.25, 0]} castShadow>
        <coneGeometry args={[5.4, 1.85, 4]} />
        <meshStandardMaterial color="#d97706" metalness={0.62} roughness={0.32} />
      </mesh>
      {/* Golden Sertog Spire & Dharma Wheel Medallion */}
      <mesh position={[0, 8.85, -0.6]} castShadow>
        <cylinderGeometry args={[0.14, 0.36, 1.35, 10]} />
        <meshStandardMaterial color="#facc15" metalness={0.84} roughness={0.22} />
      </mesh>
      <mesh position={[0, 9.75, -0.6]}>
        <sphereGeometry args={[0.24, 10, 10]} />
        <meshStandardMaterial color="#fde047" metalness={0.86} roughness={0.2} />
      </mesh>
      <mesh position={[0, 4.82, 4.55]} rotation={[Math.PI * 0.5, 0, 0]}>
        <torusGeometry args={[0.38, 0.07, 8, 16]} />
        <meshStandardMaterial color="#facc15" metalness={0.82} roughness={0.24} />
      </mesh>
    </group>
  );
}

function BuddhistChorten({ s }: { s: StructurePlacement }) {
  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Sub-ground Stone Plinth */}
      <mesh position={[0, -0.25, 0]} receiveShadow>
        <boxGeometry args={[4.6, 0.65, 4.6]} />
        <meshStandardMaterial color="#64748b" roughness={0.94} />
      </mesh>
      {/* Stepped Whitewashed Tiers */}
      <mesh position={[0, 0.38, 0]} castShadow receiveShadow>
        <boxGeometry args={[4.2, 0.76, 4.2]} />
        <meshStandardMaterial color={s.colorHex} roughness={0.86} />
      </mesh>
      <mesh position={[0, 1.02, 0]} castShadow receiveShadow>
        <boxGeometry args={[3.35, 0.56, 3.35]} />
        <meshStandardMaterial color={s.colorHex} roughness={0.86} />
      </mesh>
      <mesh position={[0, 1.48, 0]} castShadow>
        <boxGeometry args={[2.75, 0.38, 2.75]} />
        <meshStandardMaterial color="#991b1b" roughness={0.78} />
      </mesh>
      {/* Rounded Vase Dome (Bumpa) */}
      <mesh position={[0, 2.28, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.05, 1.28, 1.28, 16]} />
        <meshStandardMaterial color={s.colorHex} roughness={0.82} />
      </mesh>
      <mesh position={[0, 2.95, 0]} castShadow>
        <sphereGeometry args={[1.06, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
        <meshStandardMaterial color={s.colorHex} roughness={0.82} />
      </mesh>
      {/* Golden Harmika Crown Box */}
      <mesh position={[0, 3.56, 0]} castShadow>
        <boxGeometry args={[1.08, 0.56, 1.08]} />
        <meshStandardMaterial color={s.accentHex} metalness={0.62} roughness={0.32} />
      </mesh>
      {/* 13-Step Conical Golden Spire & Sun-Moon Finial */}
      <mesh position={[0, 4.68, 0]} castShadow>
        <coneGeometry args={[0.48, 1.72, 14]} />
        <meshStandardMaterial color="#f59e0b" metalness={0.75} roughness={0.26} />
      </mesh>
      <mesh position={[0, 5.75, 0]}>
        <sphereGeometry args={[0.16, 10, 10]} />
        <meshStandardMaterial color="#fde047" metalness={0.85} roughness={0.2} />
      </mesh>
    </group>
  );
}

function PrayerWheelShrine({ s }: { s: StructurePlacement }) {
  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Sub-ground Masonry Base */}
      <mesh position={[0, -0.2, 0]} receiveShadow>
        <boxGeometry args={[4.6, 0.52, 2.2]} />
        <meshStandardMaterial color="#57534e" roughness={0.94} />
      </mesh>
      <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
        <boxGeometry args={[4.4, 0.7, 1.9]} />
        <meshStandardMaterial color="#e7e5e4" roughness={0.88} />
      </mesh>
      {/* Timber Canopy Posts */}
      {[-1.85, 1.85].map((px, i) => (
        <mesh key={`pw-p-${i}`} position={[px, 1.48, 0]} castShadow>
          <cylinderGeometry args={[0.11, 0.13, 2.15, 8]} />
          <meshStandardMaterial color={s.colorHex} roughness={0.78} />
        </mesh>
      ))}
      {/* Three Golden Cylindrical Mani Prayer Wheels */}
      {[-1.1, 0, 1.1].map((wx, i) => (
        <group key={`wheel-${i}`} position={[wx, 1.25, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.32, 0.32, 0.88, 14]} />
            <meshStandardMaterial color="#f59e0b" metalness={0.72} roughness={0.28} />
          </mesh>
          <mesh position={[0, 0.45, 0]}>
            <cylinderGeometry args={[0.35, 0.35, 0.08, 14]} />
            <meshStandardMaterial color="#991b1b" roughness={0.6} />
          </mesh>
          <mesh position={[0, -0.45, 0]}>
            <cylinderGeometry args={[0.35, 0.35, 0.08, 14]} />
            <meshStandardMaterial color="#991b1b" roughness={0.6} />
          </mesh>
          <mesh>
            <cylinderGeometry args={[0.04, 0.04, 1.38, 6]} />
            <meshStandardMaterial color="#451a03" roughness={0.7} />
          </mesh>
        </group>
      ))}
      {/* Overhanging Himalayan Timber Gable Roof */}
      <mesh position={[0, 2.58, 0]} castShadow>
        <boxGeometry args={[4.9, 0.2, 2.5]} />
        <meshStandardMaterial color="#7f1d1d" roughness={0.74} />
      </mesh>
      <mesh position={[0, 2.95, 0]} rotation={[0, Math.PI * 0.25, 0]} castShadow>
        <coneGeometry args={[2.55, 0.85, 4]} />
        <meshStandardMaterial color="#b45309" metalness={0.35} roughness={0.5} />
      </mesh>
    </group>
  );
}

function HimalayanHouse({
  s,
  roofTex,
  concreteTex,
  concreteNormal,
  arch,
}: {
  s: StructurePlacement;
  roofTex: THREE.CanvasTexture;
  concreteTex: THREE.CanvasTexture;
  concreteNormal: THREE.DataTexture;
  arch: ArchMaterials;
}) {
  const twoStorey = s.variant === 1;
  const upperTopY = twoStorey ? 4.6 : 3.8;
  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Deep Sub-ground Stone Foundation Anchor */}
      <mesh position={[0, -0.55, 0]} receiveShadow>
        <boxGeometry args={[7.9, 1.38, 6.3]} />
        <meshStandardMaterial color="#4b5563" roughness={0.95} />
      </mesh>
      {/* Stone Masonry Ground Storey */}
      <mesh position={[0, 1.05, 0]} castShadow receiveShadow>
        <boxGeometry args={[7.2, 2.1, 5.4]} />
        <meshStandardMaterial
          map={concreteTex}
          normalMap={concreteNormal}
          normalScale={new THREE.Vector2(0.6, 0.6)}
          color="#78716c"
          roughness={0.93}
        />
      </mesh>
      {/* Ground Storey Door & Window */}
      <DoorUnit pos={[-1.4, 0.96, 2.72]} w={1.0} h={1.82} arch={arch} />
      <WindowUnit pos={[1.55, 1.15, 2.72]} w={1.05} h={0.92} arch={arch} />
      {/* Whitewashed & Timber-Framed Upper Storey + Gable Infill */}
      <mesh position={[0, twoStorey ? 3.35 : 2.95, 0]} castShadow receiveShadow>
        <boxGeometry args={[7.45, twoStorey ? 2.5 : 1.7, 5.65]} />
        <meshStandardMaterial color={s.colorHex} roughness={0.86} />
      </mesh>
      <mesh
        position={[0, upperTopY - 0.02, 0]}
        rotation={[0, Math.PI * 0.5, 0]}
        scale={[5.62, 1.15, 7.4]}
        geometry={arch.gableGeo}
        castShadow
      >
        <meshStandardMaterial color={s.colorHex} roughness={0.86} />
      </mesh>
      {/* Traditional Maroon Timber Window Lintels & Frames */}
      {[-2.1, 2.1].map((wx, i) => (
        <group key={`hw-${i}`} position={[wx, twoStorey ? 3.35 : 2.95, 2.86]}>
          <mesh>
            <boxGeometry args={[1.28, 1.05, 0.08]} />
            <meshStandardMaterial color="#7f1d1d" roughness={0.82} />
          </mesh>
          <mesh position={[0, 0, 0.04]} material={arch.windowGlass}>
            <boxGeometry args={[0.88, 0.72, 0.04]} />
          </mesh>
          <mesh position={[0, 0, 0.065]} material={arch.timberMid}>
            <boxGeometry args={[0.045, 0.72, 0.02]} />
          </mesh>
          <mesh position={[0, 0.62, 0.04]}>
            <boxGeometry args={[1.44, 0.16, 0.12]} />
            <meshStandardMaterial color="#d97706" roughness={0.62} />
          </mesh>
        </group>
      ))}
      {/* Open Timber Front Balcony Deck & Railings */}
      <mesh position={[0, 2.18, 3.05]} material={arch.timberDark} castShadow>
        <boxGeometry args={[7.6, 0.14, 0.68]} />
      </mesh>
      <mesh position={[0, 2.86, 3.34]} material={arch.timberMid} castShadow>
        <boxGeometry args={[7.55, 0.08, 0.08]} />
      </mesh>
      {[-3.6, -1.8, 0, 1.8, 3.6].map((bx, i) => (
        <mesh key={`hbp-${i}`} position={[bx, 2.52, 3.34]} material={arch.timberDark}>
          <boxGeometry args={[0.09, 0.68, 0.09]} />
        </mesh>
      ))}
      {/* Sloped Mountain Corrugated Gable Roof + Ridge Cap */}
      <mesh
        position={[0, twoStorey ? 5.05 : 4.25, 1.55]}
        rotation={[0.38, 0, 0]}
        castShadow
      >
        <boxGeometry args={[8.2, 0.12, 3.6]} />
        <meshStandardMaterial map={roofTex} color={s.accentHex} roughness={0.58} metalness={0.32} />
      </mesh>
      <mesh
        position={[0, twoStorey ? 5.05 : 4.25, -1.55]}
        rotation={[-0.38, 0, 0]}
        castShadow
      >
        <boxGeometry args={[8.2, 0.12, 3.6]} />
        <meshStandardMaterial map={roofTex} color={s.accentHex} roughness={0.58} metalness={0.32} />
      </mesh>
      <mesh position={[0, twoStorey ? 5.72 : 4.92, 0]} material={arch.timberDark} castShadow>
        <boxGeometry args={[8.3, 0.14, 0.24]} />
      </mesh>
    </group>
  );
}

function MountainCabin({
  s,
  woodTex,
  slateTex,
  stoneMap,
  stoneNormal,
  arch,
}: {
  s: StructurePlacement;
  woodTex: THREE.CanvasTexture;
  slateTex: THREE.CanvasTexture;
  stoneMap: THREE.CanvasTexture;
  stoneNormal: THREE.DataTexture;
  arch: ArchMaterials;
}) {
  const hasPorchDeck = s.variant !== 2;
  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Deep Stone Masonry Slope-Compensating Plinth */}
      <mesh position={[0, -0.4, 0.15]} castShadow receiveShadow>
        <boxGeometry args={[6.9, 1.52, 5.9]} />
        <meshStandardMaterial
          map={stoneMap}
          normalMap={stoneNormal}
          normalScale={new THREE.Vector2(0.55, 0.55)}
          color="#948e85"
          roughness={0.94}
        />
      </mesh>
      {/* Timber Deck Floor & Entry Steps */}
      <mesh position={[0, 0.42, 0.2]} castShadow receiveShadow>
        <boxGeometry args={[6.6, 0.16, 5.6]} />
        <meshStandardMaterial map={woodTex} color="#704a2d" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.18, 3.22]} receiveShadow>
        <boxGeometry args={[2.0, 0.44, 0.7]} />
        <meshStandardMaterial color="#6b655e" roughness={0.93} />
      </mesh>
      {/* Main Timber Plank Cabin Body + Gable End Infill */}
      <mesh position={[0, 1.72, -0.35]} castShadow receiveShadow>
        <boxGeometry args={[5.8, 2.5, 4.2]} />
        <meshStandardMaterial map={woodTex} color={s.colorHex} roughness={0.86} />
      </mesh>
      <mesh
        position={[0, 2.95, -0.35]}
        rotation={[0, Math.PI * 0.5, 0]}
        scale={[4.18, 1.04, 5.76]}
        geometry={arch.gableGeo}
        castShadow
      >
        <meshStandardMaterial map={woodTex} color={s.colorHex} roughness={0.86} />
      </mesh>
      {/* Stone Fireplace Chimney Stack + Terracotta Chimney Pot */}
      <mesh position={[-2.55, 2.35, -1.25]} castShadow receiveShadow>
        <boxGeometry args={[0.92, 4.9, 0.96]} />
        <meshStandardMaterial
          map={stoneMap}
          normalMap={stoneNormal}
          normalScale={new THREE.Vector2(0.5, 0.5)}
          color="#7d776f"
          roughness={0.95}
        />
      </mesh>
      <mesh position={[-2.55, 4.92, -1.25]} castShadow>
        <boxGeometry args={[1.08, 0.16, 1.12]} />
        <meshStandardMaterial color="#475569" roughness={0.88} />
      </mesh>
      <mesh position={[-2.55, 5.18, -1.25]} castShadow>
        <cylinderGeometry args={[0.16, 0.2, 0.42, 8]} />
        <meshStandardMaterial color="#9a3412" roughness={0.82} />
      </mesh>
      {/* Timber Porch Posts & Rail */}
      {hasPorchDeck &&
        [-2.75, 0, 2.75].map((px, i) => (
          <mesh key={`mcp-${i}`} position={[px, 1.54, 2.68]} material={arch.timberDark} castShadow>
            <boxGeometry args={[0.15, 2.16, 0.15]} />
          </mesh>
        ))}
      {hasPorchDeck &&
        [-1.38, 1.38].map((rx, i) => (
          <group key={`mcr-${i}`}>
            <mesh position={[rx, 1.06, 2.68]} material={arch.timberMid} castShadow>
              <boxGeometry args={[2.55, 0.1, 0.09]} />
            </mesh>
            <mesh position={[rx, 0.76, 2.68]} material={arch.timberDark}>
              <boxGeometry args={[2.55, 0.07, 0.07]} />
            </mesh>
          </group>
        ))}
      {/* Paneled Cabin Door & Framed Warm-Lit Windows */}
      <DoorUnit pos={[0, 1.38, 1.77]} w={0.98} h={1.85} arch={arch} />
      {[-1.75, 1.75].map((wx, i) => (
        <WindowUnit
          key={`mcw-${i}`}
          pos={[wx, 1.78, 1.77]}
          w={1.02}
          h={0.94}
          hasShutters
          shutterMat={arch.shutterGreen}
          arch={arch}
          emissiveWarm={s.variant === 0}
        />
      ))}
      <WindowUnit
        pos={[2.91, 1.78, -0.35]}
        rotY={Math.PI * 0.5}
        w={0.95}
        h={0.88}
        arch={arch}
        emissiveWarm={s.variant === 0}
      />
      {/* Steep True A-Frame Slate Shingle Gable Roof with Cat-Slide Porch Overhang */}
      <mesh position={[0, 3.36, 1.15]} rotation={[0.44, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[6.9, 0.14, 3.6]} />
        <meshStandardMaterial map={slateTex} color={s.accentHex} roughness={0.82} />
      </mesh>
      <mesh position={[0, 3.5, -1.52]} rotation={[-0.44, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[6.9, 0.14, 2.85]} />
        <meshStandardMaterial map={slateTex} color={s.accentHex} roughness={0.82} />
      </mesh>
      <mesh position={[0, 4.02, -0.35]} material={arch.timberDark} castShadow>
        <boxGeometry args={[7.0, 0.16, 0.24]} />
      </mesh>
    </group>
  );
}

function ModernRuralHouse({
  s,
  brickPlasterTex,
  concreteTex,
  concreteNormal,
  arch,
}: {
  s: StructurePlacement;
  brickPlasterTex: THREE.CanvasTexture;
  concreteTex: THREE.CanvasTexture;
  concreteNormal: THREE.DataTexture;
  arch: ArchMaterials;
}) {
  const hasMumty = s.variant % 2 === 0;
  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Deep Foundation Skirt */}
      <mesh position={[0, -0.5, 0]} receiveShadow>
        <boxGeometry args={[7.8, 1.4, 6.4]} />
        <meshStandardMaterial color="#64605a" roughness={0.95} />
      </mesh>
      {/* Plinth Terrace & Tiered Porch Steps */}
      <mesh position={[0, 0.34, 0]} castShadow receiveShadow>
        <boxGeometry args={[7.6, 0.68, 6.2]} />
        <meshStandardMaterial
          map={concreteTex}
          normalMap={concreteNormal}
          normalScale={new THREE.Vector2(0.45, 0.45)}
          color="#9b958c"
          roughness={0.9}
        />
      </mesh>
      <mesh position={[0, 0.14, 3.42]} receiveShadow>
        <boxGeometry args={[2.4, 0.28, 0.72]} />
        <meshStandardMaterial color="#969089" roughness={0.92} />
      </mesh>
      <mesh position={[0, 0.36, 3.18]} receiveShadow>
        <boxGeometry args={[2.2, 0.22, 0.5]} />
        <meshStandardMaterial color="#a8a29e" roughness={0.9} />
      </mesh>
      {/* Main Brick-and-Plaster Rural Home */}
      <mesh position={[0, 2.08, -0.25]} castShadow receiveShadow>
        <boxGeometry args={[7.0, 2.86, 5.1]} />
        <meshStandardMaterial map={brickPlasterTex} color={s.colorHex} roughness={0.86} />
      </mesh>
      {/* Veranda Columns, Parapet Rails & Chhajja Sunshade */}
      {[-2.9, -0.95, 0.95, 2.9].map((px, i) => (
        <mesh key={`mrp-${i}`} position={[px, 1.98, 2.75]} castShadow>
          <boxGeometry args={[0.24, 2.66, 0.24]} />
          <meshStandardMaterial color={s.accentHex} roughness={0.84} />
        </mesh>
      ))}
      {[-1.92, 1.92].map((rx, i) => (
        <mesh key={`mvr-${i}`} position={[rx, 1.18, 2.75]} material={arch.railingSteel}>
          <boxGeometry args={[1.76, 0.08, 0.08]} />
        </mesh>
      ))}
      <mesh position={[0, 3.36, 2.68]} castShadow>
        <boxGeometry args={[7.35, 0.18, 1.25]} />
        <meshStandardMaterial color={s.accentHex} roughness={0.82} />
      </mesh>
      {/* Paneled Door, Framed Windows with Chhajja Eyebrows & Porch Bulb */}
      <DoorUnit pos={[0, 1.66, 2.32]} w={1.08} h={1.95} arch={arch} />
      <mesh position={[0, 2.8, 2.45]}>
        <sphereGeometry args={[0.09, 8, 8]} />
        <meshStandardMaterial color="#fef3c7" emissive="#f59e0b" emissiveIntensity={1.2} />
      </mesh>
      {[-2.05, 2.05].map((wx, i) => (
        <WindowUnit
          key={`mrw-${i}`}
          pos={[wx, 2.04, 2.32]}
          w={1.12}
          h={1.02}
          hasShutters
          shutterMat={arch.shutterBlue}
          arch={arch}
        />
      ))}
      {[-3.51, 3.51].map((sx, i) => (
        <group key={`mrsw-${i}`}>
          <WindowUnit
            pos={[sx, 2.04, -0.25]}
            rotY={sx > 0 ? Math.PI * 0.5 : -Math.PI * 0.5}
            w={1.0}
            h={0.96}
            arch={arch}
          />
          <mesh position={[sx + (sx > 0 ? 0.18 : -0.18), 2.64, -0.25]} castShadow>
            <boxGeometry args={[0.42, 0.08, 1.28]} />
            <meshStandardMaterial color={s.accentHex} roughness={0.82} />
          </mesh>
        </group>
      ))}
      {/* Flat Concrete Roof + Parapet Rim + Stair Mumty + Overhead Water Tank */}
      <mesh position={[0, 3.62, -0.15]} castShadow receiveShadow>
        <boxGeometry args={[7.5, 0.24, 5.8]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.86} />
      </mesh>
      <mesh position={[0, 3.96, -0.15]} castShadow>
        <boxGeometry args={[7.56, 0.56, 5.86]} />
        <meshStandardMaterial color={s.accentHex} roughness={0.85} />
      </mesh>
      {hasMumty && (
        <mesh position={[-1.7, 4.66, -0.9]} castShadow>
          <boxGeometry args={[2.3, 1.5, 2.1]} />
          <meshStandardMaterial color={s.colorHex} roughness={0.86} />
        </mesh>
      )}
      <mesh position={[1.95, 4.68, -1.0]} castShadow>
        <cylinderGeometry args={[0.56, 0.56, 1.12, 12]} />
        <meshStandardMaterial color="#18181b" roughness={0.55} />
      </mesh>
    </group>
  );
}

function VillageHall({
  s,
  brickPlasterTex,
  roofTex,
  stoneMap,
  stoneNormal,
  hallBanner,
  arch,
}: {
  s: StructurePlacement;
  brickPlasterTex: THREE.CanvasTexture;
  roofTex: THREE.CanvasTexture;
  stoneMap: THREE.CanvasTexture;
  stoneNormal: THREE.DataTexture;
  hallBanner: THREE.CanvasTexture;
  arch: ArchMaterials;
}) {
  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Wide Masonry Terrace Foundation */}
      <mesh position={[0, -0.45, 0]} receiveShadow>
        <boxGeometry args={[13.4, 1.4, 8.2]} />
        <meshStandardMaterial
          map={stoneMap}
          normalMap={stoneNormal}
          normalScale={new THREE.Vector2(0.5, 0.5)}
          color="#918a80"
          roughness={0.94}
        />
      </mesh>
      <mesh position={[0, 0.38, 0]} castShadow receiveShadow>
        <boxGeometry args={[12.9, 0.42, 7.8]} />
        <meshStandardMaterial color="#b5afa6" roughness={0.9} />
      </mesh>
      {/* Wide Front Steps */}
      <mesh position={[0, 0.24, 4.25]} receiveShadow>
        <boxGeometry args={[4.0, 0.52, 1.1]} />
        <meshStandardMaterial color="#a8a29e" roughness={0.9} />
      </mesh>
      {/* Main Hall Block + Gable End Infill */}
      <mesh position={[0, 2.15, -0.35]} castShadow receiveShadow>
        <boxGeometry args={[11.8, 3.25, 6.2]} />
        <meshStandardMaterial map={brickPlasterTex} color={s.colorHex} roughness={0.86} />
      </mesh>
      <mesh
        position={[0, 3.76, -0.35]}
        rotation={[0, Math.PI * 0.5, 0]}
        scale={[6.18, 0.98, 11.74]}
        geometry={arch.gableGeo}
        castShadow
      >
        <meshStandardMaterial map={brickPlasterTex} color={s.colorHex} roughness={0.86} />
      </mesh>
      {/* Front Veranda Pillars */}
      {[-5.2, -2.6, 0, 2.6, 5.2].map((px, i) => (
        <mesh key={`vhp-${i}`} position={[px, 2.05, 3.4]} castShadow>
          <boxGeometry args={[0.28, 3.0, 0.28]} />
          <meshStandardMaterial color={s.accentHex} roughness={0.82} />
        </mesh>
      ))}
      {/* Paneled Double Doors & Tall Framed Windows */}
      <DoorUnit pos={[0, 1.72, 2.77]} w={1.8} h={2.25} arch={arch} />
      {[-4.0, -2.0, 2.0, 4.0].map((wx, i) => (
        <WindowUnit
          key={`vhw-${i}`}
          pos={[wx, 2.15, 2.77]}
          w={1.15}
          h={1.28}
          hasShutters
          shutterMat={arch.shutterBlue}
          arch={arch}
        />
      ))}
      {/* True A-Frame Corrugated Pitched Roof + Ridge Cap */}
      <mesh position={[0, 4.26, -1.9]} rotation={[-0.29, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[12.8, 0.14, 3.9]} />
        <meshStandardMaterial map={roofTex} color={s.accentHex} roughness={0.58} metalness={0.34} />
      </mesh>
      <mesh position={[0, 4.18, 1.75]} rotation={[0.29, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[12.8, 0.14, 4.8]} />
        <meshStandardMaterial map={roofTex} color={s.accentHex} roughness={0.58} metalness={0.34} />
      </mesh>
      <mesh position={[0, 4.78, -0.35]} material={arch.timberDark} castShadow>
        <boxGeometry args={[12.9, 0.15, 0.26]} />
      </mesh>
      {/* Community Hall Name Signboard */}
      <mesh position={[0, 3.35, 3.55]}>
        <boxGeometry args={[6.4, 0.92, 0.1]} />
        <meshStandardMaterial map={hallBanner} roughness={0.4} />
      </mesh>
    </group>
  );
}

function UtilityShed({
  s,
  brickPlasterTex,
  woodTex,
  roofTex,
}: {
  s: StructurePlacement;
  brickPlasterTex: THREE.CanvasTexture;
  woodTex: THREE.CanvasTexture;
  roofTex: THREE.CanvasTexture;
}) {
  const isWood = s.variant % 2 === 0;
  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh position={[0, -0.25, 0]} receiveShadow>
        <boxGeometry args={[4.4, 0.84, 3.8]} />
        <meshStandardMaterial color="#78716c" roughness={0.95} />
      </mesh>
      <mesh position={[0, 1.25, 0]} castShadow receiveShadow>
        <boxGeometry args={[3.6, 2.32, 3.0]} />
        <meshStandardMaterial
          map={isWood ? woodTex : brickPlasterTex}
          color={s.colorHex}
          roughness={0.88}
        />
      </mesh>
      {/* Sloped Monopitch Corrugated Roof */}
      <mesh position={[0, 2.52, 0]} rotation={[0.2, 0, 0]} castShadow>
        <boxGeometry args={[4.2, 0.1, 3.6]} />
        <meshStandardMaterial map={roofTex} color={s.accentHex} roughness={0.6} metalness={0.32} />
      </mesh>
      {/* Heavy Steel Door & Louver Vent */}
      <mesh position={[-0.65, 1.08, 1.52]}>
        <boxGeometry args={[0.96, 1.85, 0.08]} />
        <meshStandardMaterial color="#334155" roughness={0.55} metalness={0.35} />
      </mesh>
      <mesh position={[0.9, 1.65, 1.52]}>
        <boxGeometry args={[0.95, 0.55, 0.08]} />
        <meshStandardMaterial color="#1e293b" roughness={0.6} />
      </mesh>
      <mesh position={[1.86, 1.3, 0.4]} castShadow>
        <boxGeometry args={[0.18, 0.65, 0.45]} />
        <meshStandardMaterial color="#475569" roughness={0.5} metalness={0.4} />
      </mesh>
    </group>
  );
}

function BridgesideHut({
  s,
  concreteTex,
  concreteNormal,
  slateTex,
  stoneMap,
  stoneNormal,
  arch,
}: {
  s: StructurePlacement;
  concreteTex: THREE.CanvasTexture;
  concreteNormal: THREE.DataTexture;
  slateTex: THREE.CanvasTexture;
  stoneMap: THREE.CanvasTexture;
  stoneNormal: THREE.DataTexture;
  arch: ArchMaterials;
}) {
  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh position={[0, -0.34, 0]} receiveShadow>
        <boxGeometry args={[4.3, 1.12, 3.9]} />
        <meshStandardMaterial
          map={stoneMap}
          normalMap={stoneNormal}
          normalScale={new THREE.Vector2(0.5, 0.5)}
          color="#8c857d"
          roughness={0.94}
        />
      </mesh>
      <mesh position={[0, 1.34, 0]} castShadow receiveShadow>
        <boxGeometry args={[3.3, 2.38, 2.9]} />
        <meshStandardMaterial
          map={concreteTex}
          normalMap={concreteNormal}
          normalScale={new THREE.Vector2(0.35, 0.35)}
          color={s.colorHex}
          roughness={0.86}
        />
      </mesh>
      {/* Gable End Wall */}
      <mesh
        position={[0, 2.52, 0]}
        rotation={[0, Math.PI * 0.5, 0]}
        scale={[2.88, 0.62, 3.28]}
        geometry={arch.gableGeo}
        castShadow
      >
        <meshStandardMaterial color={s.colorHex} roughness={0.86} />
      </mesh>
      {/* Front Observation Window & Watchman Door */}
      <WindowUnit pos={[0, 1.56, 1.47]} w={1.45} h={0.95} arch={arch} />
      <DoorUnit pos={[1.67, 1.15, 0]} rotY={Math.PI * 0.5} w={0.9} h={1.88} arch={arch} />
      {/* True A-Frame Pitched Slate Roof + Ridge Cap */}
      <mesh position={[0, 2.86, 0.85]} rotation={[0.36, 0, 0]} castShadow>
        <boxGeometry args={[3.9, 0.12, 2.05]} />
        <meshStandardMaterial map={slateTex} color={s.accentHex} roughness={0.8} />
      </mesh>
      <mesh position={[0, 2.86, -0.85]} rotation={[-0.36, 0, 0]} castShadow>
        <boxGeometry args={[3.9, 0.12, 2.05]} />
        <meshStandardMaterial map={slateTex} color={s.accentHex} roughness={0.8} />
      </mesh>
      <mesh position={[0, 3.24, 0]} material={arch.timberDark} castShadow>
        <boxGeometry args={[3.96, 0.11, 0.2]} />
      </mesh>
      {/* Roadside River-Level Gauge Post */}
      <mesh position={[-1.95, 1.15, 1.45]} castShadow>
        <boxGeometry args={[0.16, 2.2, 0.16]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.6} />
      </mesh>
      <mesh position={[-1.95, 1.75, 1.54]}>
        <boxGeometry args={[0.18, 0.45, 0.04]} />
        <meshStandardMaterial color="#dc2626" roughness={0.55} />
      </mesh>
    </group>
  );
}

function WaterTower({ s }: { s: StructurePlacement }) {
  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Reinforced Concrete Footing Pad */}
      <mesh position={[0, -0.28, 0]} receiveShadow>
        <boxGeometry args={[4.5, 0.92, 4.5]} />
        <meshStandardMaterial color="#78716c" roughness={0.94} />
      </mesh>
      {/* 4 Support Legs */}
      {[
        [-1.35, -1.35],
        [1.35, -1.35],
        [-1.35, 1.35],
        [1.35, 1.35],
      ].map(([lx, lz], i) => (
        <mesh key={`wtl-${i}`} position={[lx, 3.1, lz]} castShadow receiveShadow>
          <cylinderGeometry args={[0.19, 0.24, 6.2, 8]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.86} />
        </mesh>
      ))}
      {/* Horizontal Collar Bracing Ring */}
      {[2.4, 4.8].map((by, idx) => (
        <mesh key={`wtb-${idx}`} position={[0, by, 0]} castShadow>
          <boxGeometry args={[2.95, 0.22, 2.95]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.85} />
        </mesh>
      ))}
      {/* Elevated Ring Deck */}
      <mesh position={[0, 6.22, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[2.25, 2.15, 0.28, 16]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.85} />
      </mesh>
      {/* Cylindrical Overhead Water Reservoir */}
      <mesh position={[0, 7.65, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.95, 1.95, 2.6, 18]} />
        <meshStandardMaterial color={s.colorHex} roughness={0.78} />
      </mesh>
      <mesh position={[0, 7.65, 0]}>
        <cylinderGeometry args={[1.98, 1.98, 0.48, 18]} />
        <meshStandardMaterial color={s.accentHex} roughness={0.62} />
      </mesh>
      {/* Conical Cap & Central Riser Pipe */}
      <mesh position={[0, 9.28, 0]} castShadow>
        <coneGeometry args={[2.1, 0.72, 18]} />
        <meshStandardMaterial color={s.accentHex} roughness={0.72} />
      </mesh>
      <mesh position={[0, 3.1, 0]} castShadow>
        <cylinderGeometry args={[0.14, 0.14, 6.2, 8]} />
        <meshStandardMaterial color="#334155" metalness={0.45} roughness={0.55} />
      </mesh>
    </group>
  );
}

function RestStop({
  s,
  slateTex,
  restStopBanner,
}: {
  s: StructurePlacement;
  slateTex: THREE.CanvasTexture;
  restStopBanner: THREE.CanvasTexture;
}) {
  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Gravel/Stone Hardstand Pad */}
      <mesh position={[0, -0.22, 0]} receiveShadow>
        <boxGeometry args={[6.2, 0.68, 4.6]} />
        <meshStandardMaterial color="#78716c" roughness={0.94} />
      </mesh>
      <mesh position={[0, 0.15, 0]} receiveShadow>
        <boxGeometry args={[5.9, 0.14, 4.3]} />
        <meshStandardMaterial color="#9e9589" roughness={0.92} />
      </mesh>
      {/* 4 Timber Pavilion Posts */}
      {[
        [-2.2, -1.3],
        [2.2, -1.3],
        [-2.2, 1.3],
        [2.2, 1.3],
      ].map(([px, pz], i) => (
        <mesh key={`rsp-${i}`} position={[px, 1.45, pz]} castShadow>
          <cylinderGeometry args={[0.11, 0.13, 2.65, 8]} />
          <meshStandardMaterial color="#5c3a21" roughness={0.9} />
        </mesh>
      ))}
      {/* Timber Table & Benches */}
      <mesh position={[0, 0.84, 0]} castShadow>
        <boxGeometry args={[2.3, 0.1, 0.92]} />
        <meshStandardMaterial color={s.colorHex} roughness={0.86} />
      </mesh>
      {[-0.86, 0.86].map((bz, i) => (
        <mesh key={`rsb-${i}`} position={[0, 0.52, bz]} castShadow>
          <boxGeometry args={[2.2, 0.1, 0.36]} />
          <meshStandardMaterial color="#854d0e" roughness={0.88} />
        </mesh>
      ))}
      {/* Shaded Pitched Roof + Ridge Cap */}
      <mesh position={[0, 2.9, 0.92]} rotation={[0.3, 0, 0]} castShadow>
        <boxGeometry args={[5.4, 0.1, 2.1]} />
        <meshStandardMaterial map={slateTex} color={s.accentHex} roughness={0.82} />
      </mesh>
      <mesh position={[0, 2.9, -0.92]} rotation={[-0.3, 0, 0]} castShadow>
        <boxGeometry args={[5.4, 0.1, 2.1]} />
        <meshStandardMaterial map={slateTex} color={s.accentHex} roughness={0.82} />
      </mesh>
      <mesh position={[0, 3.24, 0]} castShadow>
        <boxGeometry args={[5.48, 0.1, 0.18]} />
        <meshStandardMaterial color="#3b2618" roughness={0.85} />
      </mesh>
      {/* Header Banner */}
      <mesh position={[0, 2.38, 1.42]}>
        <boxGeometry args={[3.8, 0.52, 0.08]} />
        <meshStandardMaterial map={restStopBanner} roughness={0.45} />
      </mesh>
    </group>
  );
}

function InfoBoard({
  s,
  slateTex,
  boardTex,
}: {
  s: StructurePlacement;
  slateTex: THREE.CanvasTexture;
  boardTex: THREE.CanvasTexture;
}) {
  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh position={[0, -0.18, 0]} receiveShadow>
        <boxGeometry args={[2.75, 0.65, 0.9]} />
        <meshStandardMaterial color="#64605a" roughness={0.94} />
      </mesh>
      {[-1.08, 1.08].map((px, i) => (
        <mesh key={`ibp-${i}`} position={[px, 1.25, 0]} castShadow>
          <boxGeometry args={[0.14, 2.45, 0.14]} />
          <meshStandardMaterial color={s.colorHex} roughness={0.88} />
        </mesh>
      ))}
      <mesh position={[0, 1.56, 0]} castShadow>
        <boxGeometry args={[2.38, 1.24, 0.14]} />
        <meshStandardMaterial color="#3f2818" roughness={0.86} />
      </mesh>
      <mesh position={[0, 1.56, 0.08]}>
        <planeGeometry args={[2.18, 1.08]} />
        <meshStandardMaterial map={boardTex} roughness={0.42} />
      </mesh>
      <mesh position={[0, 1.56, -0.08]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[2.18, 1.08]} />
        <meshStandardMaterial map={boardTex} roughness={0.42} />
      </mesh>
      {/* Protective Pitched Canopy */}
      <mesh position={[0, 2.42, 0.22]} rotation={[0.32, 0, 0]} castShadow>
        <boxGeometry args={[2.8, 0.08, 0.52]} />
        <meshStandardMaterial map={slateTex} color={s.accentHex} roughness={0.8} />
      </mesh>
      <mesh position={[0, 2.42, -0.22]} rotation={[-0.32, 0, 0]} castShadow>
        <boxGeometry args={[2.8, 0.08, 0.52]} />
        <meshStandardMaterial map={slateTex} color={s.accentHex} roughness={0.8} />
      </mesh>
    </group>
  );
}

interface IndianStructuresProps {
  telemetryRef?: React.MutableRefObject<VehicleTelemetry | null>;
  isMobile?: boolean;
}

interface StructureBucket {
  key: string;
  gx: number;
  gz: number;
  items: { s: StructurePlacement; idx: number }[];
}

export default function IndianStructures({
  telemetryRef,
  isMobile = false,
}: IndianStructuresProps) {
  const { gl } = useThree();
  const sectorSize = isMobile ? 480 : 800;
  const worldProps = useMemo(() => getWorldPropsData(), []);
  const [activeSector, setActiveSector] = useState<[number, number]>(() => [
    Math.floor(-2.6 / sectorSize),
    0,
  ]);
  const activeSectorRef = useRef<[number, number]>(activeSector);

  const sectorBuckets = useMemo(() => {
    const map = new Map<string, StructureBucket>();
    worldProps.structures.forEach((s, idx) => {
      const gx = Math.floor(s.position[0] / sectorSize);
      const gz = Math.floor(s.position[2] / sectorSize);
      const key = `${gx},${gz}`;
      let bucket = map.get(key);
      if (!bucket) {
        bucket = { key, gx, gz, items: [] };
        map.set(key, bucket);
      }
      bucket.items.push({ s, idx });
    });
    return Array.from(map.values());
  }, [worldProps, sectorSize]);

  const visibleSectorBuckets = useMemo(
    () =>
      sectorBuckets.filter(
        (b) => Math.abs(b.gx - activeSector[0]) <= 1 && Math.abs(b.gz - activeSector[1]) <= 1,
      ),
    [sectorBuckets, activeSector],
  );

  useFrame(() => {
    const pos = telemetryRef?.current?.position;
    if (!pos) return;
    const px = Math.floor(pos[0] / sectorSize);
    const pz = Math.floor(pos[2] / sectorSize);
    const prev = activeSectorRef.current;
    if (prev[0] === px && prev[1] === pz) return;

    activeSectorRef.current = [px, pz];
    setActiveSector([px, pz]);
  });

  const textures = useMemo(() => {
    const maxAniso = Math.min(isMobile ? 4 : 8, gl.capabilities.getMaxAnisotropy());
    const roofTex = createCorrugatedRoofTexture(maxAniso);
    const facadeTex = createBuildingFacadeTexture(maxAniso);
    const ikraTex = createIkraWallTexture(maxAniso);
    const concreteHandle = acquireConcreteTexture(maxAniso);
    const concreteNormalHandle = acquireConcreteNormalTexture(maxAniso);
    const concreteTex = concreteHandle.texture;
    const concreteNormal = concreteNormalHandle.texture;
    const tollBanner = createBannerTexture(
      'FASTag TOLL PLAZA · NH-37',
      'KEEP LEFT  ·  ALL LANES OPEN',
      '#1e3a8a',
      '#ffffff',
      '#facc15',
    );
    const pumpBanner = createBannerTexture(
      'BHARAT FUEL STATION',
      'PETROL  ·  DIESEL  ·  AIR  ·  24 HRS',
      '#0f172a',
      '#ffffff',
      '#f97316',
    );
    const dhabaBanner = createBannerTexture(
      'ASSAM HIGHWAY DHABA',
      'FRESH CHAI  ·  THALI  ·  PARKING',
      '#7c2d12',
      '#fef3c7',
      '#f59e0b',
    );
    const teaFactoryBanner = createBannerTexture(
      'UPPER ASSAM TEA FACTORY · EST. 1954',
      'ORTHODOX & CTC LEAF PROCESSING UNIT',
      '#14532d',
      '#fef9c3',
      '#eab308',
    );
    const teaGateBanner = createBannerTexture(
      'UPPER ASSAM TEA ESTATE',
      'WELCOME TO JORHAT HERITAGE GARDENS',
      '#14532d',
      '#fef9c3',
      '#facc15',
    );
    const teaSign = createBannerTexture(
      'ASSAM CHAI & SNACKS',
      'FRESH MILK TEA · SAMOSA · BISCUITS',
      '#92400e',
      '#fef3c7',
      '#facc15',
    );
    const kiranaSign = createBannerTexture(
      'SHARMA KIRANA STORE',
      'GENERAL PROVISIONS · COLD DRINKS',
      '#1e40af',
      '#ffffff',
      '#f97316',
    );
    const fruitSign = createBannerTexture(
      'FRESH ASSAM FRUITS',
      'BANANA · PINEAPPLE · TENDER COCONUT',
      '#14532d',
      '#fef9c3',
      '#eab308',
    );
    const shopSigns = [
      createBannerTexture('JANATA MEDICALS', 'PHARMACY · 24X7 CARE', '#065f46', '#ffffff', '#fde047'),
      createBannerTexture('BRAHMAPUTRA TRADERS', 'HARDWARE · PAINTS · CEMENT', '#7f1d1d', '#ffffff', '#f59e0b'),
      createBannerTexture('JORHAT SWEETS & BAKERY', 'PITHA · JALEBI · CHAI', '#9a3412', '#fef3c7', '#facc15'),
      createBannerTexture('NORTH-EAST ELECTRONICS', 'MOBILE · RECHARGE · SERVICE', '#1e3a8a', '#ffffff', '#38bdf8'),
      createBannerTexture('ASSAM SILK EMPORIUM', 'MUGA · PAT · ERANDI WEAVES', '#7f1d1d', '#fef2f2', '#facc15'),
      createBannerTexture('KAZIRANGA BOOK HOUSE', 'STATIONERY · BOOKS · PRINTS', '#1e40af', '#ffffff', '#93c5fd'),
      createBannerTexture('BHARAT TYRE & MOTORS', 'WHEEL ALIGNMENT · SPARES', '#0f172a', '#ffffff', '#f97316'),
      createBannerTexture('SHIVAM TEXTILES', 'SAREES · KURTAS · HANDLOOM', '#064e3b', '#fef3c7', '#facc15'),
    ];
    const billboards = [
      createBannerTexture(
        'ASSAM GOLD TEA',
        'PURE UPPER ASSAM LEAF · SINCE 1968',
        '#14532d',
        '#fef9c3',
        '#eab308',
      ),
      createBannerTexture(
        'KAZIRANGA ECO RESORT',
        'HERITAGE COTTAGES · 18 KM AHEAD',
        '#1e293b',
        '#f8fafc',
        '#10b981',
      ),
      createBannerTexture(
        'DRIVE SAFE ON NH-37',
        'OBEY SPEED LIMITS · KEEP LEFT LANE',
        '#1e40af',
        '#ffffff',
        '#facc15',
      ),
      createBannerTexture(
        'JORHAT BAZAAR & HANDLOOM',
        'MUGA SILK · BAMBOO CRAFT · TOWN CENTER',
        '#7f1d1d',
        '#fef2f2',
        '#f59e0b',
      ),
    ];

    const woodTex = createWoodPlankTexture(maxAniso);
    const slateTex = createSlateRoofTexture(maxAniso);
    const brickPlasterTex = createBrickPlasterTexture(maxAniso);
    const stoneMasonry = acquireStoneMasonryTexture(maxAniso);
    const hallBanners = [
      createBannerTexture(
        'GRAM PANCHAYAT BHAWAN',
        'VILLAGE COUNCIL  ·  PUBLIC HALL',
        '#1e3a5f',
        '#ffffff',
        '#facc15',
      ),
      createBannerTexture(
        'UPPER ASSAM PRIMARY SCHOOL',
        'GOVT. L.P. SCHOOL  ·  EST. 1978',
        '#14532d',
        '#fef9c3',
        '#f59e0b',
      ),
    ];
    const restStopBanner = createBannerTexture(
      'ROADSIDE REST & TEA STOP',
      'SHADED SEATING  ·  WATER STAND',
      '#273526',
      '#fef3c7',
      '#eab308',
    );
    const infoBoards = [0, 1, 2, 3, 4].map((v) => createInfoBoardTexture(v));
    const matPool = new Map<string, THREE.Material>();
    const arch: ArchMaterials = {
      gableGeo: createGablePrismGeo(),
      timberDark: new THREE.MeshStandardMaterial({ color: '#4a2e1a', roughness: 0.88 }),
      timberMid: new THREE.MeshStandardMaterial({ color: '#6b4423', roughness: 0.85 }),
      windowGlass: new THREE.MeshStandardMaterial({
        color: '#162436',
        roughness: 0.22,
        metalness: 0.32,
      }),
      windowWarm: new THREE.MeshStandardMaterial({
        color: '#292524',
        emissive: '#f59e0b',
        emissiveIntensity: 0.34,
        roughness: 0.32,
      }),
      brassHandle: new THREE.MeshStandardMaterial({ color: '#d97706', metalness: 0.75, roughness: 0.3 }),
      lanternGlow: new THREE.MeshStandardMaterial({
        color: '#fef3c7',
        emissive: '#f59e0b',
        emissiveIntensity: 1.4,
      }),
      groundShadow65: new THREE.MeshBasicMaterial({ color: '#1a1512', transparent: true, opacity: 0.65 }),
      groundShadow70: new THREE.MeshBasicMaterial({ color: '#1a1512', transparent: true, opacity: 0.7 }),
      groundShadow75: new THREE.MeshBasicMaterial({ color: '#1a1512', transparent: true, opacity: 0.75 }),
      stoneSill: new THREE.MeshStandardMaterial({ color: '#a8a29e', roughness: 0.9 }),
      shutterGreen: new THREE.MeshStandardMaterial({ color: '#1e5638', roughness: 0.82 }),
      shutterBlue: new THREE.MeshStandardMaterial({ color: '#274c77', roughness: 0.82 }),
      railingSteel: new THREE.MeshStandardMaterial({
        color: '#374151',
        roughness: 0.45,
        metalness: 0.6,
      }),
      pool: (key: string, factory: () => THREE.Material) => {
        let m = matPool.get(key);
        if (!m) {
          m = factory();
          matPool.set(key, m);
        }
        return m;
      },
    };

    return {
      roofTex,
      facadeTex,
      ikraTex,
      concreteTex,
      concreteNormal,
      concreteHandle,
      concreteNormalHandle,
      woodTex,
      slateTex,
      brickPlasterTex,
      stoneMap: stoneMasonry.map,
      stoneNormal: stoneMasonry.normalMap,
      stoneMasonryHandle: stoneMasonry,
      tollBanner,
      pumpBanner,
      dhabaBanner,
      teaFactoryBanner,
      teaGateBanner,
      teaSign,
      kiranaSign,
      fruitSign,
      shopSigns,
      billboards,
      hallBanners,
      restStopBanner,
      infoBoards,
      arch,
      matPool,
    };
  }, [gl, isMobile]);

  useEffect(() => {
    return () => {
      textures.roofTex.dispose();
      textures.facadeTex.dispose();
      textures.ikraTex.dispose();
      textures.concreteHandle.release();
      textures.concreteNormalHandle.release();
      textures.woodTex.dispose();
      textures.slateTex.dispose();
      textures.brickPlasterTex.dispose();
      textures.stoneMasonryHandle.release();
      textures.tollBanner.dispose();
      textures.pumpBanner.dispose();
      textures.dhabaBanner.dispose();
      textures.teaFactoryBanner.dispose();
      textures.teaGateBanner.dispose();
      textures.teaSign.dispose();
      textures.kiranaSign.dispose();
      textures.fruitSign.dispose();
      textures.shopSigns.forEach((s) => s.dispose());
      textures.billboards.forEach((b) => b.dispose());
      textures.hallBanners.forEach((h) => h.dispose());
      textures.restStopBanner.dispose();
      textures.infoBoards.forEach((b) => b.dispose());
      textures.arch.gableGeo.dispose();
      textures.arch.timberDark.dispose();
      textures.arch.timberMid.dispose();
      textures.arch.windowGlass.dispose();
      textures.arch.windowWarm.dispose();
      textures.arch.brassHandle.dispose();
      textures.arch.lanternGlow.dispose();
      textures.arch.groundShadow65.dispose();
      textures.arch.groundShadow70.dispose();
      textures.arch.groundShadow75.dispose();
      textures.arch.stoneSill.dispose();
      textures.arch.shutterGreen.dispose();
      textures.arch.shutterBlue.dispose();
      textures.arch.railingSteel.dispose();
      textures.matPool.forEach((m) => m.dispose());
      textures.matPool.clear();
    };
  }, [textures]);

  const { tollPlaza, petrolPump, highwayDhaba } = worldProps;

  return (
    <group>
      {/* 1. NHAI FASTag Toll Plaza */}
      <group position={tollPlaza.position} rotation={[0, tollPlaza.rotationY, 0]}>
        {[-9.6, -4.8, 0, 4.8, 9.6].map((ix, i) => (
          <group key={`toll-island-${i}`} position={[ix, 0, 0]}>
            <mesh position={[0, 0.25, 0]} castShadow receiveShadow>
              <boxGeometry args={[1.05, 0.5, 11.5]} />
              <meshStandardMaterial
                map={textures.concreteTex}
                normalMap={textures.concreteNormal}
                normalScale={new THREE.Vector2(0.45, 0.45)}
                color="#adb5bd"
                roughness={0.85}
              />
            </mesh>
            <mesh position={[0, 1.55, 0]} castShadow>
              <boxGeometry args={[0.92, 2.2, 3.2]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.55} />
            </mesh>
            <mesh position={[0, 1.85, 0]}>
              <boxGeometry args={[0.96, 0.95, 2.2]} />
              <meshStandardMaterial color="#0f172a" roughness={0.18} metalness={0.5} />
            </mesh>
            <mesh position={[0, 3.1, 0]} castShadow>
              <cylinderGeometry args={[0.2, 0.22, 6.2, 8]} />
              <meshStandardMaterial color="#1e3a8a" roughness={0.45} metalness={0.4} />
            </mesh>
            {i < 4 && (
              <mesh position={[2.35, 1.95, -2.5]} rotation={[0, 0, 0.62]}>
                <boxGeometry args={[3.4, 0.09, 0.09]} />
                <meshStandardMaterial color="#facc15" roughness={0.5} />
              </mesh>
            )}
          </group>
        ))}

        <mesh position={[0, 6.05, 0]} castShadow receiveShadow>
          <boxGeometry args={[24.4, 0.95, 6.4]} />
          <meshStandardMaterial color="#1e3a8a" roughness={0.42} metalness={0.3} />
        </mesh>
        <mesh position={[0, 6.05, 3.25]}>
          <planeGeometry args={[18.5, 1.65]} />
          <meshStandardMaterial map={textures.tollBanner} roughness={0.35} />
        </mesh>
        <mesh position={[0, 6.05, -3.25]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[18.5, 1.65]} />
          <meshStandardMaterial map={textures.tollBanner} roughness={0.35} />
        </mesh>
      </group>

      {/* 2. Bharat Fuel Petrol Pump */}
      <group position={petrolPump.position} rotation={[0, petrolPump.rotationY, 0]}>
        <mesh position={[0, 0.06, 0]} receiveShadow>
          <boxGeometry args={[15.5, 0.12, 13.0]} />
          <meshStandardMaterial color="#64748b" roughness={0.88} />
        </mesh>
        {[
          [-5.2, -2.4],
          [5.2, -2.4],
          [-5.2, 2.4],
          [5.2, 2.4],
        ].map(([px, pz], i) => (
          <mesh key={i} position={[px, 2.6, pz]} castShadow>
            <boxGeometry args={[0.4, 5.2, 0.4]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.4} metalness={0.35} />
          </mesh>
        ))}
        {[-3.2, 3.2].map((dx, i) => (
          <group key={i} position={[dx, 0.12, 0]}>
            <mesh position={[0, 0.12, 0]} receiveShadow>
              <boxGeometry args={[1.4, 0.24, 4.2]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.8} />
            </mesh>
            {[-1.1, 1.1].map((pz, j) => (
              <mesh key={j} position={[0, 1.05, pz]} castShadow>
                <boxGeometry args={[0.72, 1.7, 0.55]} />
                <meshStandardMaterial color="#ea580c" roughness={0.42} />
              </mesh>
            ))}
          </group>
        ))}
        <mesh position={[0, 5.35, 0]} castShadow>
          <boxGeometry args={[14.2, 0.85, 8.6]} />
          <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.3} />
        </mesh>
        <mesh position={[0, 5.35, 4.35]}>
          <planeGeometry args={[13.2, 1.1]} />
          <meshStandardMaterial map={textures.pumpBanner} roughness={0.35} />
        </mesh>
        <mesh position={[0, 1.8, -5.2]} castShadow receiveShadow>
          <boxGeometry args={[9.4, 3.4, 3.4]} />
          <meshStandardMaterial color="#f1f5f9" roughness={0.75} />
        </mesh>
        <mesh position={[7.4, 3.4, 4.8]} castShadow>
          <boxGeometry args={[1.35, 6.8, 0.45]} />
          <meshStandardMaterial color="#ea580c" roughness={0.4} />
        </mesh>
      </group>

      {/* 3. Assam Highway Dhaba */}
      <group position={highwayDhaba.position} rotation={[0, highwayDhaba.rotationY, 0]}>
        <mesh position={[0, 0.12, 0]} receiveShadow>
          <boxGeometry args={[13.0, 0.24, 9.0]} />
          <meshStandardMaterial color="#a8a29e" roughness={0.92} />
        </mesh>
        {[-5.2, -1.8, 1.8, 5.2].map((px, i) => (
          <mesh key={i} position={[px, 1.75, 2.8]} castShadow>
            <cylinderGeometry args={[0.1, 0.12, 3.3, 7]} />
            <meshStandardMaterial color="#78350f" roughness={0.88} />
          </mesh>
        ))}
        <mesh position={[0, 1.75, -2.5]} castShadow receiveShadow>
          <boxGeometry args={[11.2, 3.3, 2.2]} />
          <meshStandardMaterial color="#fef3c7" roughness={0.86} />
        </mesh>
        <mesh position={[0, 3.65, 0.2]} rotation={[0.14, 0, 0]} castShadow>
          <boxGeometry args={[12.8, 0.12, 8.2]} />
          <meshStandardMaterial
            map={textures.roofTex}
            color="#9a3412"
            roughness={0.55}
            metalness={0.35}
          />
        </mesh>
        <mesh position={[0, 3.25, 4.15]}>
          <planeGeometry args={[10.5, 1.25]} />
          <meshStandardMaterial map={textures.dhabaBanner} roughness={0.4} />
        </mesh>
        {[-3.2, 0, 3.2].map((tx, i) => (
          <mesh key={i} position={[tx, 0.58, 1.2]} castShadow>
            <boxGeometry args={[1.9, 0.55, 1.2]} />
            <meshStandardMaterial color="#92400e" roughness={0.85} />
          </mesh>
        ))}
      </group>

      {/* 4. Sector-Windowed Roadside Villages, Tea Estate Structures, Shops, Town Buildings, Temples, Bus Stops & Hoardings */}
      {visibleSectorBuckets.map((bucket) => (
        <group key={`sector-${bucket.key}`}>
          {bucket.items.map(({ s, idx }) => {
            if (s.kind === 'assam-house') {
              return (
                <AssamHouse
                  key={`str-${idx}`}
                  s={s}
                  roofTex={textures.roofTex}
                  ikraTex={textures.ikraTex}
                  concreteTex={textures.concreteTex}
                  concreteNormal={textures.concreteNormal}
                  arch={textures.arch}
                />
              );
            }
            if (s.kind === 'tea-factory') {
              return (
                <TeaFactory
                  key={`str-${idx}`}
                  s={s}
                  roofTex={textures.roofTex}
                  ikraTex={textures.ikraTex}
                  concreteTex={textures.concreteTex}
                  concreteNormal={textures.concreteNormal}
                  factoryBanner={textures.teaFactoryBanner}
                />
              );
            }
            if (s.kind === 'tea-bungalow') {
              return (
                <TeaBungalow
                  key={`str-${idx}`}
                  s={s}
                  roofTex={textures.roofTex}
                  ikraTex={textures.ikraTex}
                  concreteTex={textures.concreteTex}
                  concreteNormal={textures.concreteNormal}
                  arch={textures.arch}
                />
              );
            }
            if (s.kind === 'bhoral') {
              return <BhoralGranary key={`str-${idx}`} s={s} />;
            }
            if (s.kind === 'tea-gate') {
              return (
                <TeaEstateGate
                  key={`str-${idx}`}
                  s={s}
                  gateBanner={textures.teaGateBanner}
                />
              );
            }
            if (
              s.kind === 'tea-stall' ||
              s.kind === 'fruit-vendor' ||
              s.kind === 'kirana-shop' ||
              s.kind === 'market-stall'
            ) {
              const signMap =
                s.kind === 'tea-stall'
                  ? textures.teaSign
                  : s.kind === 'kirana-shop'
                    ? textures.kiranaSign
                    : textures.fruitSign;
              return (
                <RoadsideStall
                  key={`str-${idx}`}
                  s={s}
                  roofTex={textures.roofTex}
                  signMap={signMap}
                />
              );
            }
            if (s.kind === 'town-building') {
              return (
                <TownBuilding
                  key={`str-${idx}`}
                  s={s}
                  facadeTex={textures.facadeTex}
                  shopBanner={textures.shopSigns[idx % textures.shopSigns.length]}
                  arch={textures.arch}
                />
              );
            }
            if (s.kind === 'temple') {
              return <SmallTemple key={`str-${idx}`} s={s} />;
            }
            if (s.kind === 'monastery') {
              return (
                <HimalayanMonastery
                  key={`str-${idx}`}
                  s={s}
                  concreteTex={textures.concreteTex}
                  concreteNormal={textures.concreteNormal}
                />
              );
            }
            if (s.kind === 'chorten') {
              return <BuddhistChorten key={`str-${idx}`} s={s} />;
            }
            if (s.kind === 'prayer-wheel-shrine') {
              return <PrayerWheelShrine key={`str-${idx}`} s={s} />;
            }
            if (s.kind === 'himalayan-house') {
              return (
                <HimalayanHouse
                  key={`str-${idx}`}
                  s={s}
                  roofTex={textures.roofTex}
                  concreteTex={textures.concreteTex}
                  concreteNormal={textures.concreteNormal}
                  arch={textures.arch}
                />
              );
            }
            if (s.kind === 'bus-stop') {
              return <BusStopShelter key={`str-${idx}`} s={s} />;
            }
            if (s.kind === 'viewpoint') {
              return <MountainViewpoint key={`str-${idx}`} s={s} />;
            }
            if (s.kind === 'mountain-cabin') {
              return (
                <MountainCabin
                  key={`str-${idx}`}
                  s={s}
                  woodTex={textures.woodTex}
                  slateTex={textures.slateTex}
                  stoneMap={textures.stoneMap}
                  stoneNormal={textures.stoneNormal}
                  arch={textures.arch}
                />
              );
            }
            if (s.kind === 'modern-rural-house') {
              return (
                <ModernRuralHouse
                  key={`str-${idx}`}
                  s={s}
                  brickPlasterTex={textures.brickPlasterTex}
                  concreteTex={textures.concreteTex}
                  concreteNormal={textures.concreteNormal}
                  arch={textures.arch}
                />
              );
            }
            if (s.kind === 'village-hall') {
              return (
                <VillageHall
                  key={`str-${idx}`}
                  s={s}
                  brickPlasterTex={textures.brickPlasterTex}
                  roofTex={textures.roofTex}
                  stoneMap={textures.stoneMap}
                  stoneNormal={textures.stoneNormal}
                  hallBanner={textures.hallBanners[s.variant % textures.hallBanners.length]}
                  arch={textures.arch}
                />
              );
            }
            if (s.kind === 'utility-shed') {
              return (
                <UtilityShed
                  key={`str-${idx}`}
                  s={s}
                  brickPlasterTex={textures.brickPlasterTex}
                  woodTex={textures.woodTex}
                  roofTex={textures.roofTex}
                />
              );
            }
            if (s.kind === 'bridgeside-hut') {
              return (
                <BridgesideHut
                  key={`str-${idx}`}
                  s={s}
                  concreteTex={textures.concreteTex}
                  concreteNormal={textures.concreteNormal}
                  slateTex={textures.slateTex}
                  stoneMap={textures.stoneMap}
                  stoneNormal={textures.stoneNormal}
                  arch={textures.arch}
                />
              );
            }
            if (s.kind === 'water-tower') {
              return <WaterTower key={`str-${idx}`} s={s} />;
            }
            if (s.kind === 'rest-stop') {
              return (
                <RestStop
                  key={`str-${idx}`}
                  s={s}
                  slateTex={textures.slateTex}
                  restStopBanner={textures.restStopBanner}
                />
              );
            }
            if (s.kind === 'info-board') {
              return (
                <InfoBoard
                  key={`str-${idx}`}
                  s={s}
                  slateTex={textures.slateTex}
                  boardTex={textures.infoBoards[s.variant % textures.infoBoards.length]}
                />
              );
            }
            if (s.kind === 'billboard') {
              const bbIdx = s.variant % textures.billboards.length;
              const banner = textures.billboards[bbIdx];
              const bbPoleMat = textures.arch.pool('bb-pole', () => new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.7, roughness: 0.4 }));
              const bbFrameMat = textures.arch.pool('bb-frame', () => new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.6 }));
              const bbFaceMat = textures.arch.pool(`bb-face:${bbIdx}`, () => new THREE.MeshStandardMaterial({ map: banner, roughness: 0.35 }));
              return (
                <group key={`str-${idx}`} position={s.position} rotation={[0, s.rotationY, 0]}>
                  {[-2.4, 2.4].map((px, i) => (
                    <mesh key={i} position={[px, 2.8, 0]} material={bbPoleMat} castShadow>
                      <cylinderGeometry args={[0.14, 0.16, 5.6, 8]} />
                    </mesh>
                  ))}
                  <mesh position={[0, 4.7, 0.1]} material={bbFrameMat} castShadow>
                    <boxGeometry args={[7.4, 2.4, 0.18]} />
                  </mesh>
                  <mesh position={[0, 4.7, 0.21]} material={bbFaceMat}>
                    <planeGeometry args={[7.1, 2.15]} />
                  </mesh>
                </group>
              );
            }
            return null;
          })}
        </group>
      ))}
    </group>
  );
}
