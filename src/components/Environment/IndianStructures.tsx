'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import type { VehicleTelemetry } from '@/src/types/game';
import { getWorldPropsData, type StructurePlacement } from '@/src/world/worldData';
import {
  createBannerTexture,
  createBuildingFacadeTexture,
  createConcreteNormalTexture,
  createConcreteTexture,
  createCorrugatedRoofTexture,
  createIkraWallTexture,
} from '@/src/systems/proceduralTextures';

function AssamHouse({
  s,
  roofTex,
  ikraTex,
  concreteTex,
  concreteNormal,
}: {
  s: StructurePlacement;
  roofTex: THREE.CanvasTexture;
  ikraTex: THREE.CanvasTexture;
  concreteTex: THREE.CanvasTexture;
  concreteNormal: THREE.DataTexture;
}) {
  const layout = s.variant % 4;
  const isStilt = layout === 1;
  const isLWing = layout === 2;
  const isWideBay = layout === 3;
  const baseY = isStilt ? 1.18 : 0.72;
  const bodyW = isWideBay ? 8.0 : 6.8;

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Ground Contact Shadow Skirt & Gravel Transition Apron */}
      <mesh position={[0, -0.25, 0]} rotation={[-Math.PI * 0.5, 0, 0]} receiveShadow>
        <planeGeometry args={[bodyW + 2.2, 7.2]} />
        <meshBasicMaterial color="#1a1512" transparent opacity={0.7} />
      </mesh>
      {isStilt ? (
        <>
          {/* Chang Ghar (Assamese Bamboo & Timber Stilt House) */}
          <mesh position={[0, -0.08, 0]} receiveShadow>
            <boxGeometry args={[7.4, 0.2, 5.8]} />
            <meshStandardMaterial color="#6e5c4b" roughness={0.95} />
          </mesh>
          {[-3.1, 0, 3.1].map((sx) =>
            [-2.2, 0.2, 2.3].map((sz) => (
              <mesh
                key={`stilt-${sx}-${sz}`}
                position={[sx, 0.56, sz]}
                castShadow
              >
                <cylinderGeometry args={[0.1, 0.12, 1.32, 7]} />
                <meshStandardMaterial color="#5c3a21" roughness={0.92} />
              </mesh>
            )),
          )}
          {/* Elevated Timber Platform Deck */}
          <mesh position={[0, 1.16, 0]} castShadow receiveShadow>
            <boxGeometry args={[7.4, 0.16, 5.8]} />
            <meshStandardMaterial color="#7c4a27" roughness={0.9} />
          </mesh>
          {/* Bamboo Entry Ladder */}
          <group position={[0, 0.58, 3.25]} rotation={[-0.45, 0, 0]}>
            {[-0.48, 0.48].map((lx, i) => (
              <mesh key={`lad-${i}`} position={[lx, 0, 0]} castShadow>
                <cylinderGeometry args={[0.045, 0.045, 1.45, 6]} />
                <meshStandardMaterial color="#856338" roughness={0.88} />
              </mesh>
            ))}
            {[-0.45, -0.15, 0.15, 0.45].map((ry, i) => (
              <mesh key={`rung-${i}`} position={[0, ry, 0]} castShadow>
                <boxGeometry args={[0.96, 0.06, 0.08]} />
                <meshStandardMaterial color="#a17a45" roughness={0.88} />
              </mesh>
            ))}
          </group>
        </>
      ) : (
        <>
          {/* Sub-ground Foundation Skirt (prevents floating on rolling terrain) */}
          <mesh position={[0, -0.22, 0]} receiveShadow>
            <boxGeometry args={[bodyW + 1.0, 0.54, 6.2]} />
            <meshStandardMaterial color="#6e6761" roughness={0.95} />
          </mesh>
          {/* Raised Masonry & Bamboo Plinth */}
          <mesh position={[0, 0.36, 0]} castShadow receiveShadow>
            <boxGeometry args={[bodyW + 0.8, 0.72, 6.0]} />
            <meshStandardMaterial
              map={concreteTex}
              normalMap={concreteNormal}
              normalScale={new THREE.Vector2(0.45, 0.45)}
              color="#8a837b"
              roughness={0.92}
            />
          </mesh>
          {/* Front Porch Steps */}
          <mesh position={[0, 0.22, 3.25]} receiveShadow>
            <boxGeometry args={[2.2, 0.44, 0.65]} />
            <meshStandardMaterial
              map={concreteTex}
              normalMap={concreteNormal}
              normalScale={new THREE.Vector2(0.45, 0.45)}
              color="#968e84"
              roughness={0.9}
            />
          </mesh>
        </>
      )}

      {/* Whitewashed Ikra Walls with Timber Battens */}
      <mesh position={[0, baseY + 1.28, -0.3]} castShadow receiveShadow>
        <boxGeometry args={[bodyW, 2.58, 4.6]} />
        <meshStandardMaterial map={ikraTex} color={s.colorHex} roughness={0.88} />
      </mesh>

      {/* Optional Projecting L-Wing Bedroom Extension */}
      {isLWing && (
        <group position={[-2.1, 0, 1.85]}>
          <mesh position={[0, baseY + 1.18, 0]} castShadow receiveShadow>
            <boxGeometry args={[2.8, 2.38, 2.5]} />
            <meshStandardMaterial map={ikraTex} color={s.colorHex} roughness={0.88} />
          </mesh>
          <mesh position={[0, baseY + 2.66, 0]} rotation={[0.32, 0, 0]} castShadow>
            <boxGeometry args={[3.2, 0.1, 2.95]} />
            <meshStandardMaterial
              map={roofTex}
              color={s.accentHex}
              roughness={0.56}
              metalness={0.36}
            />
          </mesh>
        </group>
      )}

      {/* Timber Verandah Posts & Bamboo Railing */}
      {(isWideBay ? [-3.3, -1.1, 1.1, 3.3] : [-2.8, -0.95, 0.95, 2.8]).map((px, i) => (
        <mesh key={i} position={[px, baseY + 1.26, 2.62]} castShadow>
          <boxGeometry args={[0.14, 2.52, 0.14]} />
          <meshStandardMaterial color="#5c3a21" roughness={0.9} />
        </mesh>
      ))}
      {[-1.88, 1.88].map((rx, i) => (
        <mesh key={`rail-${i}`} position={[rx, baseY + 0.52, 2.62]} castShadow>
          <boxGeometry args={[1.82, 0.12, 0.08]} />
          <meshStandardMaterial color="#6b4423" roughness={0.9} />
        </mesh>
      ))}

      {/* Door, Framed Windows & Warm Porch Lantern */}
      <mesh position={[isLWing ? 1.1 : 0, baseY + 0.96, 2.02]}>
        <boxGeometry args={[1.05, 1.9, 0.1]} />
        <meshStandardMaterial color="#5c3a21" roughness={0.84} />
      </mesh>
      <mesh position={[isLWing ? 1.1 : 0, baseY + 2.03, 2.15]}>
        <sphereGeometry args={[0.1, 8, 8]} />
        <meshStandardMaterial
          color="#fef3c7"
          emissive="#f59e0b"
          emissiveIntensity={1.4}
        />
      </mesh>
      {(isWideBay ? [-2.75, -1.35, 1.45, 2.75] : [-1.95, 1.95]).map((wx, i) => (
        <group key={i} position={[wx, baseY + 1.34, 2.02]}>
          <mesh>
            <boxGeometry args={[1.0, 1.0, 0.08]} />
            <meshStandardMaterial color="#5c3a21" roughness={0.85} />
          </mesh>
          <mesh position={[0, 0, 0.03]}>
            <boxGeometry args={[0.8, 0.8, 0.06]} />
            <meshStandardMaterial color="#1e293b" roughness={0.35} />
          </mesh>
        </group>
      ))}

      {/* Pitched Corrugated Tin Roof (Chala) with Timber Fascia */}
      <mesh position={[0, baseY + 2.96, -0.92]} rotation={[0.38, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[bodyW + 1.3, 0.1, 3.9]} />
        <meshStandardMaterial
          map={roofTex}
          color={s.accentHex}
          roughness={0.56}
          metalness={0.36}
        />
      </mesh>
      <mesh position={[0, baseY + 2.96, 1.72]} rotation={[-0.38, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[bodyW + 1.3, 0.1, 4.05]} />
        <meshStandardMaterial
          map={roofTex}
          color={s.accentHex}
          roughness={0.56}
          metalness={0.36}
        />
      </mesh>
      {isWideBay && (
        <mesh position={[0, baseY + 3.68, 0.35]} castShadow>
          <boxGeometry args={[2.2, 0.48, 1.3]} />
          <meshStandardMaterial
            map={roofTex}
            color={s.accentHex}
            roughness={0.58}
            metalness={0.3}
          />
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
}: {
  s: StructurePlacement;
  facadeTex: THREE.CanvasTexture;
  shopBanner: THREE.CanvasTexture;
}) {
  const floors = 2 + (s.variant % 3); // 2, 3, or 4 storeys
  const height = floors * 3.1;
  const width = 6.6 + (s.variant % 3) * 1.15;
  const depth = 5.8 + ((s.variant >> 1) % 2) * 0.9;
  const hasStripedAwning = s.variant % 2 === 1;
  const hasSolarTank = s.variant % 3 === 1;
  const hasUpperBalcony = floors >= 3;

  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Ground Contact Shadow Skirt */}
      <mesh position={[0, -0.24, 0]} rotation={[-Math.PI * 0.5, 0, 0]} receiveShadow>
        <planeGeometry args={[width + 1.8, depth + 1.8]} />
        <meshBasicMaterial color="#1a1512" transparent opacity={0.75} />
      </mesh>
      {/* Ground Foundation Skirt */}
      <mesh position={[0, -0.2, 0]} receiveShadow>
        <boxGeometry args={[width + 0.3, 0.5, depth + 0.3]} />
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

      {/* Ground-Floor Colonnade Pillars & Recessed Commercial Bay */}
      <mesh position={[0, 1.4, depth * 0.5 - 0.06]}>
        <boxGeometry args={[width * 0.84, 2.6, 0.16]} />
        <meshStandardMaterial color="#1e293b" roughness={0.45} metalness={0.18} />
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

      {/* Upper Floor Balcony + Railings + AC Condenser Unit */}
      <mesh position={[0, 3.68, depth * 0.5 + 0.45]} castShadow>
        <boxGeometry args={[width * 0.72, 0.88, 0.88]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.82} />
      </mesh>
      {hasUpperBalcony && (
        <mesh position={[0, 6.78, depth * 0.5 + 0.45]} castShadow>
          <boxGeometry args={[width * 0.68, 0.84, 0.84]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.82} />
        </mesh>
      )}
      <mesh position={[width * 0.36, 4.15, depth * 0.5 + 0.25]} castShadow>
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
}: {
  s: StructurePlacement;
  roofTex: THREE.CanvasTexture;
  ikraTex: THREE.CanvasTexture;
  concreteTex: THREE.CanvasTexture;
  concreteNormal: THREE.DataTexture;
}) {
  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Sub-ground Skirt & Raised Planter's Masonry Plinth */}
      <mesh position={[0, -0.2, 0]} receiveShadow>
        <boxGeometry args={[11.6, 0.6, 9.0]} />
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

      {/* Main Whitewashed Colonial-Assam Core */}
      <mesh position={[0, 2.5, -0.4]} castShadow receiveShadow>
        <boxGeometry args={[8.4, 3.2, 5.6]} />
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
        <mesh key={`br-${i}`} position={[rx, 1.45, 3.8]} castShadow>
          <boxGeometry args={[3.1, 0.14, 0.12]} />
          <meshStandardMaterial color="#5c3a21" roughness={0.88} />
        </mesh>
      ))}

      {/* French Windows & Warm Verandah Lamps */}
      {[-2.8, 2.8].map((wx, i) => (
        <mesh key={`bw-${i}`} position={[wx, 2.45, 2.42]}>
          <boxGeometry args={[1.4, 1.8, 0.1]} />
          <meshStandardMaterial color="#1e293b" roughness={0.35} />
        </mesh>
      ))}
      <mesh position={[0, 2.25, 2.42]}>
        <boxGeometry args={[1.35, 2.4, 0.12]} />
        <meshStandardMaterial color="#5c3a21" roughness={0.82} />
      </mesh>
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

      {/* Sweeping Pitched Planter's Roof with Front Gable Dormer */}
      <mesh position={[0, 4.6, -1.6]} rotation={[0.35, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[12.4, 0.12, 6.2]} />
        <meshStandardMaterial
          map={roofTex}
          color={s.accentHex}
          roughness={0.56}
          metalness={0.34}
        />
      </mesh>
      <mesh position={[0, 4.42, 2.3]} rotation={[-0.32, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[12.4, 0.12, 6.2]} />
        <meshStandardMaterial
          map={roofTex}
          color={s.accentHex}
          roughness={0.56}
          metalness={0.34}
        />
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
}: {
  s: StructurePlacement;
  roofTex: THREE.CanvasTexture;
  concreteTex: THREE.CanvasTexture;
  concreteNormal: THREE.DataTexture;
}) {
  const twoStorey = s.variant === 1;
  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]} scale={s.scale}>
      {/* Sub-ground Foundation Anchor */}
      <mesh position={[0, -0.35, 0]} receiveShadow>
        <boxGeometry args={[7.8, 0.85, 6.2]} />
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
      {/* Whitewashed & Timber-Framed Upper Storey */}
      <mesh position={[0, twoStorey ? 3.35 : 2.95, 0]} castShadow receiveShadow>
        <boxGeometry args={[7.45, twoStorey ? 2.5 : 1.7, 5.65]} />
        <meshStandardMaterial color={s.colorHex} roughness={0.86} />
      </mesh>
      {/* Traditional Maroon Timber Window Lintels & Frames */}
      {[-2.1, 2.1].map((wx, i) => (
        <group key={`hw-${i}`} position={[wx, twoStorey ? 3.35 : 2.95, 2.86]}>
          <mesh>
            <boxGeometry args={[1.28, 1.05, 0.08]} />
            <meshStandardMaterial color="#7f1d1d" roughness={0.82} />
          </mesh>
          <mesh position={[0, 0, 0.04]}>
            <boxGeometry args={[0.88, 0.72, 0.04]} />
            <meshStandardMaterial color="#0f172a" roughness={0.22} metalness={0.5} />
          </mesh>
          <mesh position={[0, 0.62, 0.04]}>
            <boxGeometry args={[1.44, 0.16, 0.12]} />
            <meshStandardMaterial color="#d97706" roughness={0.62} />
          </mesh>
        </group>
      ))}
      {/* Timber Front Balcony Rail */}
      <mesh position={[0, 2.18, 3.05]} castShadow>
        <boxGeometry args={[7.6, 0.14, 0.68]} />
        <meshStandardMaterial color="#5c3a21" roughness={0.88} />
      </mesh>
      {/* Sloped Mountain Corrugated Gable Roof */}
      <mesh
        position={[0, twoStorey ? 4.95 : 4.15, 1.55]}
        rotation={[0.38, 0, 0]}
        castShadow
      >
        <boxGeometry args={[8.2, 0.12, 3.6]} />
        <meshStandardMaterial map={roofTex} color={s.accentHex} roughness={0.58} metalness={0.32} />
      </mesh>
      <mesh
        position={[0, twoStorey ? 4.95 : 4.15, -1.55]}
        rotation={[-0.38, 0, 0]}
        castShadow
      >
        <boxGeometry args={[8.2, 0.12, 3.6]} />
        <meshStandardMaterial map={roofTex} color={s.accentHex} roughness={0.58} metalness={0.32} />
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
  const sectorGroupRefs = useRef<Map<string, THREE.Group>>(new Map());
  const lastSectorRef = useRef<{ px: number; pz: number } | null>(null);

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

  useFrame(() => {
    const pos = telemetryRef?.current?.position;
    if (!pos) return;
    const px = Math.floor(pos[0] / sectorSize);
    const pz = Math.floor(pos[2] / sectorSize);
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
    const maxAniso = Math.min(isMobile ? 4 : 8, gl.capabilities.getMaxAnisotropy());
    const roofTex = createCorrugatedRoofTexture(maxAniso);
    const facadeTex = createBuildingFacadeTexture(maxAniso);
    const ikraTex = createIkraWallTexture(maxAniso);
    const concreteTex = createConcreteTexture(maxAniso);
    const concreteNormal = createConcreteNormalTexture(maxAniso);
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

    return {
      roofTex,
      facadeTex,
      ikraTex,
      concreteTex,
      concreteNormal,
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
    };
  }, [gl, isMobile]);

  useEffect(() => {
    return () => {
      textures.roofTex.dispose();
      textures.facadeTex.dispose();
      textures.ikraTex.dispose();
      textures.concreteTex.dispose();
      textures.concreteNormal.dispose();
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

      {/* 4. Sector-Culled Roadside Villages, Tea Estate Structures, Shops, Town Buildings, Temples, Bus Stops & Hoardings */}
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
                  concreteNormal={textures.concreteNormal}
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
                />
              );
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
