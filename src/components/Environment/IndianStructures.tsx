'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import type { VehicleTelemetry } from '@/src/types/game';
import { getWorldPropsData, type StructurePlacement } from '@/src/world/worldData';
import {
  createBannerTexture,
  createBuildingFacadeTexture,
  createConcreteTexture,
  createCorrugatedRoofTexture,
  createIkraWallTexture,
} from '@/src/systems/proceduralTextures';

function AssamHouse({
  s,
  roofTex,
  ikraTex,
  concreteTex,
}: {
  s: StructurePlacement;
  roofTex: THREE.CanvasTexture;
  ikraTex: THREE.CanvasTexture;
  concreteTex: THREE.CanvasTexture;
}) {
  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Sub-ground Foundation Skirt (prevents floating on rolling terrain) */}
      <mesh position={[0, -0.22, 0]} receiveShadow>
        <boxGeometry args={[7.8, 0.54, 6.2]} />
        <meshStandardMaterial color="#78716c" roughness={0.94} />
      </mesh>
      {/* Raised Masonry & Bamboo Plinth */}
      <mesh position={[0, 0.36, 0]} castShadow receiveShadow>
        <boxGeometry args={[7.6, 0.72, 6.0]} />
        <meshStandardMaterial map={concreteTex} color="#8a837b" roughness={0.94} />
      </mesh>
      {/* Front Porch Steps */}
      <mesh position={[0, 0.22, 3.25]} receiveShadow>
        <boxGeometry args={[2.2, 0.44, 0.65]} />
        <meshStandardMaterial map={concreteTex} color="#968e84" roughness={0.92} />
      </mesh>
      {/* Whitewashed Ikra Walls with Timber Battens */}
      <mesh position={[0, 2.0, -0.3]} castShadow receiveShadow>
        <boxGeometry args={[6.8, 2.6, 4.6]} />
        <meshStandardMaterial map={ikraTex} color={s.colorHex} roughness={0.88} />
      </mesh>
      {/* Timber Verandah Posts & Bamboo Railing */}
      {[-2.8, -0.95, 0.95, 2.8].map((px, i) => (
        <mesh key={i} position={[px, 1.98, 2.62]} castShadow>
          <boxGeometry args={[0.14, 2.52, 0.14]} />
          <meshStandardMaterial color="#5c3a21" roughness={0.9} />
        </mesh>
      ))}
      {[-1.88, 1.88].map((rx, i) => (
        <mesh key={`rail-${i}`} position={[rx, 1.24, 2.62]} castShadow>
          <boxGeometry args={[1.82, 0.12, 0.08]} />
          <meshStandardMaterial color="#6b4423" roughness={0.9} />
        </mesh>
      ))}
      {/* Door, Framed Windows & Warm Porch Lantern */}
      <mesh position={[0, 1.68, 2.02]}>
        <boxGeometry args={[1.05, 1.9, 0.1]} />
        <meshStandardMaterial color="#5c3a21" roughness={0.84} />
      </mesh>
      <mesh position={[0, 2.75, 2.15]}>
        <sphereGeometry args={[0.1, 8, 8]} />
        <meshStandardMaterial
          color="#fef3c7"
          emissive="#f59e0b"
          emissiveIntensity={1.4}
        />
      </mesh>
      {[-1.95, 1.95].map((wx, i) => (
        <group key={i} position={[wx, 2.06, 2.02]}>
          <mesh>
            <boxGeometry args={[1.04, 1.04, 0.08]} />
            <meshStandardMaterial color="#5c3a21" roughness={0.85} />
          </mesh>
          <mesh position={[0, 0, 0.03]}>
            <boxGeometry args={[0.84, 0.84, 0.06]} />
            <meshStandardMaterial color="#1e293b" roughness={0.35} />
          </mesh>
        </group>
      ))}
      {/* Pitched Corrugated Tin Roof (Chala) with Timber Fascia */}
      <mesh position={[0, 3.68, -0.92]} rotation={[0.38, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[8.1, 0.1, 3.9]} />
        <meshStandardMaterial
          map={roofTex}
          color={s.accentHex}
          roughness={0.56}
          metalness={0.36}
        />
      </mesh>
      <mesh position={[0, 3.68, 1.72]} rotation={[-0.38, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[8.1, 0.1, 4.05]} />
        <meshStandardMaterial
          map={roofTex}
          color={s.accentHex}
          roughness={0.56}
          metalness={0.36}
        />
      </mesh>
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
  const isMarket = s.kind === 'market-stall';

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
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
        <mesh position={[0, 0.34, 1.75]} castShadow>
          <boxGeometry args={[2.1, 0.1, 0.45]} />
          <meshStandardMaterial color="#854d0e" roughness={0.88} />
        </mesh>
      )}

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
                : isMarket || s.kind === 'fruit-vendor'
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
          map={isMarket || s.kind === 'fruit-vendor' ? undefined : roofTex}
          color={s.colorHex}
          roughness={0.62}
          metalness={isKirana || isTea ? 0.35 : 0.05}
        />
      </mesh>

      {/* Painted Storefront Signboard */}
      <mesh position={[0, 2.38, 1.54]}>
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
}: {
  s: StructurePlacement;
  facadeTex: THREE.CanvasTexture;
  shopBanner: THREE.CanvasTexture;
}) {
  const floors = 2 + (s.variant % 2);
  const height = floors * 3.1;
  const width = 6.9 + (s.variant % 2) * 1.4;
  const depth = 6.2;

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      <mesh position={[0, height * 0.5, 0]} castShadow receiveShadow>
        <boxGeometry args={[width, height, depth]} />
        <meshStandardMaterial
          map={facadeTex}
          color={s.colorHex}
          roughness={0.86}
          metalness={0.05}
        />
      </mesh>
      {/* Concrete Shopfront Sunshade Chhajja */}
      <mesh position={[0, 2.92, depth * 0.5 + 0.58]} castShadow>
        <boxGeometry args={[width + 0.22, 0.15, 1.16]} />
        <meshStandardMaterial color={s.accentHex} roughness={0.76} />
      </mesh>
      {/* Painted Indian Commercial Shop Signboard */}
      <mesh position={[0, 3.24, depth * 0.5 + 1.19]}>
        <boxGeometry args={[width * 0.86, 0.72, 0.08]} />
        <meshStandardMaterial map={shopBanner} roughness={0.4} />
      </mesh>
      {/* Upper Floor Balcony & AC Condenser Unit */}
      <mesh position={[0, 3.65, depth * 0.5 + 0.45]} castShadow>
        <boxGeometry args={[width * 0.72, 0.88, 0.88]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.82} />
      </mesh>
      <mesh position={[width * 0.36, 4.1, depth * 0.5 + 0.25]} castShadow>
        <boxGeometry args={[0.72, 0.48, 0.32]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.55} />
      </mesh>
      {/* Rooftop Parapet & Black Water Tank */}
      <mesh position={[0, height + 0.35, 0]} castShadow>
        <boxGeometry args={[width + 0.16, 0.7, depth + 0.16]} />
        <meshStandardMaterial color={s.accentHex} roughness={0.85} />
      </mesh>
      <mesh position={[width * 0.25, height + 1.15, -depth * 0.2]} castShadow>
        <cylinderGeometry args={[0.58, 0.58, 1.15, 10]} />
        <meshStandardMaterial color="#18181b" roughness={0.55} />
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
      <mesh position={[0, 0.85, -2.25]} castShadow>
        <boxGeometry args={[8.5, 0.85, 0.45]} />
        <meshStandardMaterial color="#57534e" roughness={0.9} />
      </mesh>
      {[-1.5, 1.5].map((px, i) => (
        <mesh key={i} position={[px, 1.75, 0.4]} castShadow>
          <cylinderGeometry args={[0.11, 0.13, 2.8, 8]} />
          <meshStandardMaterial color="#78350f" roughness={0.85} />
        </mesh>
      ))}
      <mesh position={[0, 3.25, 0.4]} castShadow>
        <coneGeometry args={[2.6, 1.2, 4]} />
        <meshStandardMaterial color={s.accentHex} roughness={0.8} />
      </mesh>
    </group>
  );
}

interface IndianStructuresProps {
  telemetryRef?: React.MutableRefObject<VehicleTelemetry | null>;
}

const STRUCTURE_SECTOR_SIZE = 800;

interface StructureBucket {
  key: string;
  gx: number;
  gz: number;
  items: { s: StructurePlacement; idx: number }[];
}

export default function IndianStructures({ telemetryRef }: IndianStructuresProps) {
  const { gl } = useThree();
  const worldProps = useMemo(() => getWorldPropsData(), []);
  const sectorGroupRefs = useRef<Map<string, THREE.Group>>(new Map());
  const lastSectorRef = useRef<{ px: number; pz: number } | null>(null);

  const sectorBuckets = useMemo(() => {
    const map = new Map<string, StructureBucket>();
    worldProps.structures.forEach((s, idx) => {
      const gx = Math.floor(s.position[0] / STRUCTURE_SECTOR_SIZE);
      const gz = Math.floor(s.position[2] / STRUCTURE_SECTOR_SIZE);
      const key = `${gx},${gz}`;
      let bucket = map.get(key);
      if (!bucket) {
        bucket = { key, gx, gz, items: [] };
        map.set(key, bucket);
      }
      bucket.items.push({ s, idx });
    });
    return Array.from(map.values());
  }, [worldProps]);

  useFrame(() => {
    const pos = telemetryRef?.current?.position;
    if (!pos) return;
    const px = Math.floor(pos[0] / STRUCTURE_SECTOR_SIZE);
    const pz = Math.floor(pos[2] / STRUCTURE_SECTOR_SIZE);
    const prev = lastSectorRef.current;
    if (prev && prev.px === px && prev.pz === pz) return;

    lastSectorRef.current = { px, pz };
    for (let i = 0; i < sectorBuckets.length; i++) {
      const b = sectorBuckets[i];
      const grp = sectorGroupRefs.current.get(b.key);
      if (grp) {
        grp.visible = Math.abs(b.gx - px) <= 1 && Math.abs(b.gz - pz) <= 1;
      }
    }
  });

  const textures = useMemo(() => {
    const maxAniso = Math.min(8, gl.capabilities.getMaxAnisotropy());
    const roofTex = createCorrugatedRoofTexture(maxAniso);
    const facadeTex = createBuildingFacadeTexture(maxAniso);
    const ikraTex = createIkraWallTexture(maxAniso);
    const concreteTex = createConcreteTexture(maxAniso);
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

    return {
      roofTex,
      facadeTex,
      ikraTex,
      concreteTex,
      tollBanner,
      pumpBanner,
      dhabaBanner,
      teaSign,
      kiranaSign,
      fruitSign,
      shopSigns,
      billboards,
    };
  }, [gl]);

  useEffect(() => {
    return () => {
      textures.roofTex.dispose();
      textures.facadeTex.dispose();
      textures.ikraTex.dispose();
      textures.concreteTex.dispose();
      textures.tollBanner.dispose();
      textures.pumpBanner.dispose();
      textures.dhabaBanner.dispose();
      textures.teaSign.dispose();
      textures.kiranaSign.dispose();
      textures.fruitSign.dispose();
      textures.shopSigns.forEach((s) => s.dispose());
      textures.billboards.forEach((b) => b.dispose());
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
              <meshStandardMaterial map={textures.concreteTex} color="#adb5bd" roughness={0.85} />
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

      {/* 4. Sector-Culled Roadside Villages, Shops, Town Buildings, Temples, Bus Stops & Hoardings */}
      {sectorBuckets.map((bucket) => (
        <group
          key={`sector-${bucket.key}`}
          ref={(el) => {
            if (el) sectorGroupRefs.current.set(bucket.key, el);
            else sectorGroupRefs.current.delete(bucket.key);
          }}
        >
          {bucket.items.map(({ s, idx }) => {
            if (s.kind === 'assam-house') {
              return (
                <AssamHouse
                  key={`str-${idx}`}
                  s={s}
                  roofTex={textures.roofTex}
                  ikraTex={textures.ikraTex}
                  concreteTex={textures.concreteTex}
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
                />
              );
            }
            if (s.kind === 'temple') {
              return <SmallTemple key={`str-${idx}`} s={s} />;
            }
            if (s.kind === 'bus-stop') {
              return <BusStopShelter key={`str-${idx}`} s={s} />;
            }
            if (s.kind === 'viewpoint') {
              return <MountainViewpoint key={`str-${idx}`} s={s} />;
            }
            const banner = textures.billboards[s.variant % textures.billboards.length];
            return (
              <group key={`str-${idx}`} position={s.position} rotation={[0, s.rotationY, 0]}>
                {[-2.4, 2.4].map((px, i) => (
                  <mesh key={i} position={[px, 2.8, 0]} castShadow>
                    <cylinderGeometry args={[0.14, 0.16, 5.6, 8]} />
                    <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.4} />
                  </mesh>
                ))}
                <mesh position={[0, 4.7, 0.1]} castShadow>
                  <boxGeometry args={[7.4, 2.4, 0.18]} />
                  <meshStandardMaterial color="#1e293b" roughness={0.6} />
                </mesh>
                <mesh position={[0, 4.7, 0.21]}>
                  <planeGeometry args={[7.1, 2.15]} />
                  <meshStandardMaterial map={banner} roughness={0.35} />
                </mesh>
              </group>
            );
          })}
        </group>
      ))}
    </group>
  );
}
