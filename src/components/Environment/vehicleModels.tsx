'use client';

import * as THREE from 'three';

export type AnyVehicleKind =
  | 'bus'
  | 'truck'
  | 'van'
  | 'suv'
  | 'sedan'
  | 'hatchback'
  | 'auto'
  | 'motorcycle'
  | 'scooter';

export interface SharedVehicleResources {
  wheelGeo: THREE.BufferGeometry;
  rimGeo: THREE.BufferGeometry;
  smallWheelGeo: THREE.BufferGeometry;
  smallRimGeo: THREE.BufferGeometry;
  busBodyGeo: THREE.BufferGeometry;
  busGlassGeo: THREE.BufferGeometry;
  truckCabGeo: THREE.BufferGeometry;
  truckTarpGeo: THREE.BufferGeometry;
  vanBodyGeo: THREE.BufferGeometry;
  vanGlassGeo: THREE.BufferGeometry;
  sedanBodyGeo: THREE.BufferGeometry;
  suvBodyGeo: THREE.BufferGeometry;
  hatchBodyGeo: THREE.BufferGeometry;
  sedanGlassGeo: THREE.BufferGeometry;
  suvGlassGeo: THREE.BufferGeometry;
  hatchGlassGeo: THREE.BufferGeometry;
  autoBodyGeo: THREE.BufferGeometry;
  autoCanopyGeo: THREE.BufferGeometry;
  tireMat: THREE.MeshStandardMaterial;
  rimMat: THREE.MeshStandardMaterial;
  glassMat: THREE.Material;
  grilleMat: THREE.MeshStandardMaterial;
  wheelWellMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  indicatorMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  chromeMat: THREE.MeshStandardMaterial;
  tarpMat: THREE.MeshStandardMaterial;
  riderMat: THREE.MeshStandardMaterial;
  plateMat: THREE.MeshStandardMaterial;
  shadowTex: THREE.CanvasTexture;
  contactShadowMat: THREE.MeshBasicMaterial;
  getPaintMat: (color: string, glossy?: boolean) => THREE.Material;
  dispose: () => void;
}

function mergeVehicleParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = parts.map((g) => {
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

  let totalVerts = 0;
  for (const g of nonIndexed) totalVerts += g.attributes.position.count;

  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);

  let offset = 0;
  for (const g of nonIndexed) {
    pos.set(g.attributes.position.array as Float32Array, offset * 3);
    norm.set(g.attributes.normal.array as Float32Array, offset * 3);
    uv.set(g.attributes.uv.array as Float32Array, offset * 2);
    offset += g.attributes.position.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return merged;
}

interface WheelArchSpec {
  z: number;
  y: number;
  r: number;
}

function makeSilhouetteWithArches(
  pts: [number, number][],
  width: number,
  bevel: number,
  arches: WheelArchSpec[],
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }

  const bottomY = pts[0][1];
  const sortedArches = [...arches].sort((a, b) => b.z - a.z);
  for (const arch of sortedArches) {
    const startAngle = Math.asin(
      THREE.MathUtils.clamp((bottomY - arch.y) / arch.r, -0.45, 0.45),
    );
    const endAngle = Math.PI - startAngle;
    const enterZ = arch.z + Math.cos(startAngle) * arch.r;
    shape.lineTo(enterZ, bottomY);
    shape.absarc(arch.z, arch.y, arch.r, startAngle, endAngle, false);
  }
  shape.closePath();

  const innerDepth = Math.max(0.1, width - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth: innerDepth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.translate(0, 0, -innerDepth * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createLatheTireGeo(radius: number, width: number, radialSegs = 18): THREE.BufferGeometry {
  const hw = width * 0.5;
  const rInner = radius * 0.58;
  const rShoulder = radius * 0.94;
  const profile = [
    new THREE.Vector2(rInner, -hw * 0.82),
    new THREE.Vector2(radius * 0.78, -hw),
    new THREE.Vector2(rShoulder, -hw * 0.92),
    new THREE.Vector2(radius, -hw * 0.55),
    new THREE.Vector2(radius, hw * 0.55),
    new THREE.Vector2(rShoulder, hw * 0.92),
    new THREE.Vector2(radius * 0.78, hw),
    new THREE.Vector2(rInner, hw * 0.82),
  ];
  const geo = new THREE.LatheGeometry(profile, radialSegs);
  geo.rotateZ(Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

function createAlloyRimGeo(radius: number, halfWidth: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const lip = new THREE.TorusGeometry(radius, radius * 0.14, 7, 16);
  lip.rotateY(Math.PI * 0.5);
  lip.translate(halfWidth * 0.88, 0, 0);
  parts.push(lip);

  const dish = new THREE.CylinderGeometry(radius * 0.92, radius * 0.42, halfWidth * 0.55, 14);
  dish.rotateZ(Math.PI * 0.5);
  dish.translate(halfWidth * 0.58, 0, 0);
  parts.push(dish);

  const hub = new THREE.CylinderGeometry(radius * 0.28, radius * 0.32, halfWidth * 0.36, 12);
  hub.rotateZ(Math.PI * 0.5);
  hub.translate(halfWidth * 0.85, 0, 0);
  parts.push(hub);

  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2;
    const spoke = new THREE.BoxGeometry(halfWidth * 0.18, radius * 0.82, radius * 0.16);
    spoke.translate(0, radius * 0.48, 0);
    spoke.rotateX(ang);
    spoke.translate(halfWidth * 0.78, 0, 0);
    parts.push(spoke);
  }
  return mergeVehicleParts(parts);
}

export function createSharedVehicleResources(
  shadowTex: THREE.CanvasTexture,
  isMobile: boolean,
): SharedVehicleResources {
  const wheelGeo = createLatheTireGeo(0.35, 0.24, isMobile ? 14 : 18);
  const rimGeo = createAlloyRimGeo(0.215, 0.12);
  const smallWheelGeo = createLatheTireGeo(0.24, 0.16, 12);
  const smallRimGeo = createAlloyRimGeo(0.145, 0.08);

  const busBodyGeo = makeSilhouetteWithArches(
    [
      [-4.55, 0.44],
      [-4.56, 1.32],
      [-4.46, 1.88],
      [-4.24, 2.58],
      [-3.82, 2.74],
      [4.28, 2.74],
      [4.52, 2.54],
      [4.56, 1.88],
      [4.54, 0.44],
    ],
    2.32,
    0.08,
    [
      { z: -2.75, y: 0.44, r: 0.54 },
      { z: 2.55, y: 0.44, r: 0.54 },
    ],
  );
  const busGlassGeo = makeSilhouetteWithArches(
    [
      [-4.48, 1.48],
      [-4.26, 2.48],
      [4.42, 2.48],
      [4.48, 1.54],
    ],
    2.345,
    0.02,
    [],
  );

  const truckCabGeo = makeSilhouetteWithArches(
    [
      [-3.62, 0.48],
      [-3.64, 1.34],
      [-3.52, 1.72],
      [-3.32, 2.38],
      [-2.95, 2.52],
      [-1.32, 2.52],
      [-1.24, 2.32],
      [-1.24, 0.48],
    ],
    2.22,
    0.075,
    [{ z: -2.52, y: 0.46, r: 0.54 }],
  );

  const truckTarpGeo = makeSilhouetteWithArches(
    [
      [-1.08, 1.88],
      [-1.02, 2.68],
      [0.0, 2.86],
      [1.4, 2.9],
      [2.8, 2.86],
      [3.78, 2.68],
      [3.84, 1.88],
    ],
    2.28,
    0.06,
    [],
  );

  const vanBodyGeo = makeSilhouetteWithArches(
    [
      [-2.35, 0.34],
      [-2.34, 0.86],
      [-1.88, 1.06],
      [-1.26, 1.94],
      [2.16, 1.98],
      [2.32, 1.66],
      [2.36, 0.36],
    ],
    1.84,
    0.065,
    [
      { z: -1.46, y: 0.35, r: 0.42 },
      { z: 1.42, y: 0.35, r: 0.42 },
    ],
  );
  const vanGlassGeo = makeSilhouetteWithArches(
    [
      [-1.82, 1.12],
      [-1.26, 1.84],
      [2.12, 1.84],
      [2.26, 1.14],
    ],
    1.865,
    0.02,
    [],
  );

  const sedanBodyGeo = makeSilhouetteWithArches(
    [
      [-2.12, 0.28],
      [-2.10, 0.68],
      [-1.12, 0.88],
      [-0.48, 1.42],
      [0.86, 1.42],
      [1.48, 0.94],
      [2.08, 0.84],
      [2.12, 0.32],
    ],
    1.74,
    0.06,
    [
      { z: -1.38, y: 0.32, r: 0.38 },
      { z: 1.38, y: 0.32, r: 0.38 },
    ],
  );
  const sedanGlassGeo = makeSilhouetteWithArches(
    [
      [-1.04, 0.93],
      [-0.50, 1.35],
      [0.84, 1.35],
      [1.42, 0.96],
    ],
    1.765,
    0.02,
    [],
  );

  const suvBodyGeo = makeSilhouetteWithArches(
    [
      [-2.20, 0.34],
      [-2.16, 0.92],
      [-1.18, 1.08],
      [-0.56, 1.72],
      [1.54, 1.72],
      [2.10, 1.14],
      [2.18, 0.36],
    ],
    1.86,
    0.07,
    [
      { z: -1.38, y: 0.38, r: 0.43 },
      { z: 1.38, y: 0.38, r: 0.43 },
    ],
  );
  const suvGlassGeo = makeSilhouetteWithArches(
    [
      [-1.14, 1.13],
      [-0.58, 1.63],
      [1.48, 1.63],
      [2.00, 1.16],
    ],
    1.885,
    0.02,
    [],
  );

  const hatchBodyGeo = makeSilhouetteWithArches(
    [
      [-1.77, 0.28],
      [-1.73, 0.72],
      [-0.90, 0.90],
      [-0.28, 1.42],
      [1.20, 1.42],
      [1.68, 0.90],
      [1.76, 0.30],
    ],
    1.64,
    0.06,
    [
      { z: -1.14, y: 0.32, r: 0.37 },
      { z: 1.14, y: 0.32, r: 0.37 },
    ],
  );
  const hatchGlassGeo = makeSilhouetteWithArches(
    [
      [-0.84, 0.96],
      [-0.30, 1.35],
      [1.14, 1.35],
      [1.58, 0.95],
    ],
    1.665,
    0.02,
    [],
  );

  const autoBodyGeo = makeSilhouetteWithArches(
    [
      [-1.26, 0.28],
      [-1.24, 0.78],
      [-0.92, 1.12],
      [-0.68, 1.06],
      [-0.62, 0.62],
      [0.45, 0.62],
      [0.64, 1.06],
      [1.22, 1.06],
      [1.28, 0.30],
    ],
    1.28,
    0.05,
    [{ z: 0.86, y: 0.24, r: 0.28 }],
  );
  const autoCanopyGeo = makeSilhouetteWithArches(
    [
      [-0.86, 1.28],
      [-0.62, 1.72],
      [0.25, 1.76],
      [1.12, 1.70],
      [1.20, 1.05],
      [1.04, 1.05],
      [0.98, 1.56],
      [-0.54, 1.58],
      [-0.78, 1.28],
    ],
    1.24,
    0.035,
    [],
  );

  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -5,
  });

  const pooledPaintMats = new Map<string, THREE.Material>();
  const getPaintMat = (color: string, glossy = false): THREE.Material => {
    const key = `${color}_${glossy ? (isMobile ? 'gm' : 'g') : 'm'}`;
    const existing = pooledPaintMats.get(key);
    if (existing) return existing;
    const mat = glossy
      ? isMobile
        ? new THREE.MeshStandardMaterial({
            color,
            roughness: 0.22,
            metalness: 0.52,
            envMapIntensity: 1.35,
          })
        : new THREE.MeshPhysicalMaterial({
            color,
            roughness: 0.18,
            metalness: 0.58,
            clearcoat: 0.88,
            clearcoatRoughness: 0.08,
            envMapIntensity: 1.45,
          })
      : new THREE.MeshStandardMaterial({
          color,
          roughness: 0.42,
          metalness: 0.22,
        });
    pooledPaintMats.set(key, mat);
    return mat;
  };

  const glassMat = isMobile
    ? new THREE.MeshStandardMaterial({
        color: '#0e1726',
        roughness: 0.08,
        metalness: 0.78,
        envMapIntensity: 1.55,
      })
    : new THREE.MeshPhysicalMaterial({
        color: '#0d1624',
        roughness: 0.05,
        metalness: 0.45,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        reflectivity: 0.95,
        envMapIntensity: 1.7,
      });

  const tireMat = new THREE.MeshStandardMaterial({
    color: '#17171b',
    roughness: 0.86,
    metalness: 0.04,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#d8e0ea',
    metalness: 0.86,
    roughness: 0.22,
  });
  const grilleMat = new THREE.MeshStandardMaterial({
    color: '#12151c',
    roughness: 0.72,
    metalness: 0.28,
  });
  const wheelWellMat = new THREE.MeshStandardMaterial({
    color: '#090b0f',
    roughness: 0.94,
    metalness: 0.05,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#fffbeb',
    emissive: '#fef3c7',
    emissiveIntensity: 1.75,
    toneMapped: false,
  });
  const indicatorMat = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    emissive: '#d97706',
    emissiveIntensity: 0.45,
    roughness: 0.28,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: '#b91c1c',
    emissive: '#dc2626',
    emissiveIntensity: 0.45,
    roughness: 0.28,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#d4dde7',
    metalness: 0.86,
    roughness: 0.2,
  });
  const tarpMat = new THREE.MeshStandardMaterial({
    color: '#1e3a5f',
    roughness: 0.78,
    metalness: 0.06,
  });
  const riderMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.45,
    metalness: 0.2,
  });
  const plateMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    roughness: 0.4,
    metalness: 0.1,
  });

  return {
    wheelGeo,
    rimGeo,
    smallWheelGeo,
    smallRimGeo,
    busBodyGeo,
    busGlassGeo,
    truckCabGeo,
    truckTarpGeo,
    vanBodyGeo,
    vanGlassGeo,
    sedanBodyGeo,
    suvBodyGeo,
    hatchBodyGeo,
    sedanGlassGeo,
    suvGlassGeo,
    hatchGlassGeo,
    autoBodyGeo,
    autoCanopyGeo,
    tireMat,
    rimMat,
    glassMat,
    grilleMat,
    wheelWellMat,
    headlightMat,
    indicatorMat,
    taillightMat,
    chromeMat,
    tarpMat,
    riderMat,
    plateMat,
    shadowTex,
    contactShadowMat,
    getPaintMat,
    dispose: () => {
      wheelGeo.dispose();
      rimGeo.dispose();
      smallWheelGeo.dispose();
      smallRimGeo.dispose();
      busBodyGeo.dispose();
      busGlassGeo.dispose();
      truckCabGeo.dispose();
      truckTarpGeo.dispose();
      vanBodyGeo.dispose();
      vanGlassGeo.dispose();
      sedanBodyGeo.dispose();
      suvBodyGeo.dispose();
      hatchBodyGeo.dispose();
      sedanGlassGeo.dispose();
      suvGlassGeo.dispose();
      hatchGlassGeo.dispose();
      autoBodyGeo.dispose();
      autoCanopyGeo.dispose();
      tireMat.dispose();
      rimMat.dispose();
      glassMat.dispose();
      grilleMat.dispose();
      wheelWellMat.dispose();
      headlightMat.dispose();
      indicatorMat.dispose();
      taillightMat.dispose();
      chromeMat.dispose();
      tarpMat.dispose();
      riderMat.dispose();
      plateMat.dispose();
      contactShadowMat.dispose();
      shadowTex.dispose();
      for (const m of pooledPaintMats.values()) m.dispose();
      pooledPaintMats.clear();
    },
  };
}

function WheelAssembly({
  pos,
  scale,
  isSmall,
  isRight,
  shared,
  registerSteer,
  registerSpin,
}: {
  pos: readonly [number, number, number];
  scale?: readonly [number, number, number];
  isSmall?: boolean;
  isRight?: boolean;
  shared: SharedVehicleResources;
  registerSteer?: (g: THREE.Group | null) => void;
  registerSpin?: (g: THREE.Group | null) => void;
}) {
  const tireGeo = isSmall ? shared.smallWheelGeo : shared.wheelGeo;
  const rimGeo = isSmall ? shared.smallRimGeo : shared.rimGeo;

  return (
    <group position={pos} scale={scale} ref={registerSteer}>
      <group ref={registerSpin}>
        <mesh geometry={tireGeo} material={shared.tireMat} castShadow />
        <group rotation={[0, isRight ? 0 : Math.PI, 0]}>
          <mesh geometry={rimGeo} material={shared.rimMat} />
        </group>
      </group>
    </group>
  );
}

export function DetailedVehicleMesh({
  kind,
  primaryColor,
  secondaryColor,
  shadowSize,
  shared,
  brakeMat,
  withRider = true,
  registerBody,
  registerShadow,
  registerWheelSteer,
  registerWheelSpin,
}: {
  kind: AnyVehicleKind;
  primaryColor: string;
  secondaryColor: string;
  shadowSize: readonly [number, number];
  shared: SharedVehicleResources;
  brakeMat?: THREE.Material;
  withRider?: boolean;
  registerBody?: (grp: THREE.Group | null) => void;
  registerShadow?: (mesh: THREE.Mesh | null) => void;
  registerWheelSteer?: (index: number, grp: THREE.Group | null) => void;
  registerWheelSpin?: (index: number, grp: THREE.Group | null) => void;
}) {
  const isGlossy = kind === 'sedan' || kind === 'suv' || kind === 'hatchback' || kind === 'van';
  const primaryMat = shared.getPaintMat(primaryColor, isGlossy);
  const secondaryMat = shared.getPaintMat(secondaryColor, false);
  const rearLampMat = brakeMat ?? shared.taillightMat;

  if (kind === 'bus') {
    return (
      <group>
        <mesh
          ref={registerShadow}
          position={[0, 0.03, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={shared.contactShadowMat}
          renderOrder={1}
        >
          <planeGeometry args={shadowSize} />
        </mesh>

        <group ref={registerBody}>
          {/* Sculpted Coach Shell with carved wheel arches */}
          <mesh geometry={shared.busBodyGeo} material={primaryMat} castShadow receiveShadow />
          {/* Dark underbody chassis & recessed wheel-well liners */}
          <mesh position={[0, 0.42, -0.05]} material={shared.wheelWellMat}>
            <boxGeometry args={[1.95, 0.28, 7.6]} />
          </mesh>
          {/* Accent Beltline Livery Stripe */}
          <mesh position={[0, 1.12, 0.02]} material={secondaryMat}>
            <boxGeometry args={[2.34, 0.28, 8.92]} />
          </mesh>
          {/* Panoramic & Side Window Glass Band */}
          <mesh geometry={shared.busGlassGeo} material={shared.glassMat} />
          {/* Framed Side Window Mullions & Front Windshield Pillars */}
          {[-3.45, -2.15, -0.85, 0.45, 1.75, 3.05, 4.18].map((pz, i) => (
            <mesh key={`bm-${i}`} position={[0, 1.98, pz]} material={shared.grilleMat}>
              <boxGeometry args={[2.36, 0.96, 0.09]} />
            </mesh>
          ))}
          {/* Front windshield divider & wipers */}
          <mesh position={[0, 1.98, -4.44]} rotation={[0.18, 0, 0]} material={shared.grilleMat}>
            <boxGeometry args={[0.06, 0.96, 0.05]} />
          </mesh>
          {/* Illuminated Route Destination Board */}
          <mesh position={[0, 2.58, -4.22]}>
            <boxGeometry args={[1.64, 0.16, 0.07]} />
            <meshStandardMaterial color="#fef3c7" emissive="#f59e0b" emissiveIntensity={0.68} />
          </mesh>
          {/* Slatted Front Grille + Chrome Surround & Molded Bumpers */}
          <mesh position={[0, 0.88, -4.56]} material={shared.grilleMat}>
            <boxGeometry args={[1.48, 0.36, 0.06]} />
          </mesh>
          <mesh position={[0, 0.96, -4.58]} material={shared.chromeMat}>
            <boxGeometry args={[1.52, 0.04, 0.04]} />
          </mesh>
          <mesh position={[0, 0.52, -4.58]} material={shared.grilleMat}>
            <boxGeometry args={[2.32, 0.22, 0.12]} />
          </mesh>
          <mesh position={[0, 0.52, 4.56]} material={shared.grilleMat}>
            <boxGeometry args={[2.32, 0.22, 0.12]} />
          </mesh>
          <mesh position={[0, 0.62, -4.64]} material={shared.plateMat}>
            <boxGeometry args={[0.42, 0.1, 0.02]} />
          </mesh>
          <mesh position={[0, 0.62, 4.62]} material={shared.plateMat}>
            <boxGeometry args={[0.42, 0.1, 0.02]} />
          </mesh>
          {/* Dual Stalked Wide-Angle Mirrors */}
          {[-1.26, 1.26].map((mx, i) => (
            <group key={`mir-${i}`} position={[mx, 2.02, -4.4]}>
              <mesh position={[mx > 0 ? -0.06 : 0.06, 0.08, 0.1]} material={shared.grilleMat}>
                <boxGeometry args={[0.14, 0.04, 0.04]} />
              </mesh>
              <mesh material={shared.grilleMat}>
                <boxGeometry args={[0.1, 0.32, 0.13]} />
              </mesh>
            </group>
          ))}
          {/* Rooftop Luggage Carrier Frame & Tarped Baggage */}
          <mesh position={[0, 2.82, 0.9]} material={shared.chromeMat} castShadow>
            <boxGeometry args={[2.04, 0.14, 5.1]} />
          </mesh>
          <mesh position={[0, 2.96, 1.3]} material={shared.tarpMat} castShadow>
            <boxGeometry args={[1.82, 0.24, 3.4]} />
          </mesh>
          {/* Paired Headlamps, Indicators & Taillights */}
          {[-0.86, 0.86].map((lx, i) => (
            <group key={`hl-${i}`} position={[lx, 0.82, -4.56]}>
              <mesh material={shared.headlightMat}>
                <boxGeometry args={[0.3, 0.16, 0.05]} />
              </mesh>
              <mesh position={[lx > 0 ? 0.2 : -0.2, 0, 0]} material={shared.indicatorMat}>
                <boxGeometry args={[0.09, 0.14, 0.05]} />
              </mesh>
            </group>
          ))}
          {[-0.88, 0.88].map((lx, i) => (
            <mesh key={`tl-${i}`} position={[lx, 0.86, 4.56]} material={rearLampMat}>
              <boxGeometry args={[0.28, 0.22, 0.05]} />
            </mesh>
          ))}
        </group>

        {(
          [
            [-1.08, 0.44, -2.75],
            [1.08, 0.44, -2.75],
            [-1.08, 0.44, 2.55],
            [1.08, 0.44, 2.55],
          ] as const
        ).map((pos, idx) => (
          <WheelAssembly
            key={idx}
            pos={pos}
            scale={[1.2, 1.25, 1.25]}
            isRight={pos[0] > 0}
            shared={shared}
            registerSteer={idx < 2 && registerWheelSteer ? (g) => registerWheelSteer(idx, g) : undefined}
            registerSpin={registerWheelSpin ? (g) => registerWheelSpin(idx, g) : undefined}
          />
        ))}
      </group>
    );
  }

  if (kind === 'truck') {
    return (
      <group>
        <mesh
          ref={registerShadow}
          position={[0, 0.03, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={shared.contactShadowMat}
          renderOrder={1}
        >
          <planeGeometry args={shadowSize} />
        </mesh>

        <group ref={registerBody}>
          {/* Sculpted Forward Cab with front wheel arch */}
          <mesh geometry={shared.truckCabGeo} material={primaryMat} castShadow receiveShadow />
          {/* Sloped Windshield & Side Cab Windows */}
          <mesh position={[0, 1.98, -3.48]} rotation={[0.28, 0, 0]} material={shared.glassMat}>
            <boxGeometry args={[1.92, 0.64, 0.06]} />
          </mesh>
          <mesh position={[0, 1.98, -3.5]} rotation={[0.28, 0, 0]} material={shared.grilleMat}>
            <boxGeometry args={[0.05, 0.66, 0.07]} />
          </mesh>
          <mesh position={[0, 1.96, -2.18]} material={shared.glassMat}>
            <boxGeometry args={[2.24, 0.56, 1.1]} />
          </mesh>
          {/* Sun Visor Brow */}
          <mesh position={[0, 2.48, -3.38]} rotation={[0.15, 0, 0]} material={secondaryMat} castShadow>
            <boxGeometry args={[2.24, 0.14, 0.44]} />
          </mesh>
          {/* Slatted Radiator Grille, Chrome Bar & Steel Bumper */}
          <mesh position={[0, 1.06, -3.64]} material={shared.grilleMat}>
            <boxGeometry args={[1.64, 0.48, 0.06]} />
          </mesh>
          <mesh position={[0, 1.12, -3.66]} material={shared.chromeMat}>
            <boxGeometry args={[1.42, 0.05, 0.04]} />
          </mesh>
          <mesh position={[0, 0.54, -3.68]} material={shared.chromeMat}>
            <boxGeometry args={[2.24, 0.22, 0.14]} />
          </mesh>
          <mesh position={[0, 0.54, -3.76]} material={shared.plateMat}>
            <boxGeometry args={[0.42, 0.1, 0.02]} />
          </mesh>
          {/* Side Mirrors on Tubular Stalks */}
          {[-1.22, 1.22].map((mx, i) => (
            <group key={`tm-${i}`} position={[mx, 1.88, -3.2]}>
              <mesh position={[mx > 0 ? -0.06 : 0.06, 0, 0.06]} material={shared.chromeMat}>
                <boxGeometry args={[0.14, 0.03, 0.03]} />
              </mesh>
              <mesh material={shared.grilleMat}>
                <boxGeometry args={[0.09, 0.34, 0.12]} />
              </mesh>
            </group>
          ))}
          {/* Ladder Frame Rails, Diesel Tank & Rear Mudguards */}
          <mesh position={[0, 0.54, 0.65]} material={shared.wheelWellMat}>
            <boxGeometry args={[1.68, 0.24, 6.4]} />
          </mesh>
          <mesh position={[-0.96, 0.54, -0.35]} rotation={[Math.PI * 0.5, 0, 0]} material={shared.grilleMat}>
            <cylinderGeometry args={[0.24, 0.24, 1.1, 10]} />
          </mesh>
          <mesh position={[0, 0.88, 2.15]} material={shared.wheelWellMat}>
            <boxGeometry args={[2.26, 0.1, 1.32]} />
          </mesh>
          {/* Ribbed Cargo Deck + Arched Tarpaulin Load + Decorated Tailboard */}
          <mesh position={[0, 1.36, 1.38]} material={secondaryMat} castShadow receiveShadow>
            <boxGeometry args={[2.28, 1.12, 4.92]} />
          </mesh>
          {[-0.6, 0.4, 1.4, 2.4, 3.4].map((rz, i) => (
            <mesh key={`rib-${i}`} position={[0, 1.36, rz]} material={shared.grilleMat}>
              <boxGeometry args={[2.33, 1.14, 0.09]} />
            </mesh>
          ))}
          <mesh geometry={shared.truckTarpGeo} material={shared.tarpMat} castShadow receiveShadow />
          <mesh position={[0, 1.08, 3.85]}>
            <boxGeometry args={[2.12, 0.58, 0.06]} />
            <meshStandardMaterial color="#facc15" roughness={0.5} />
          </mesh>
          {/* Headlamps, Indicators & Taillights */}
          {[-0.82, 0.82].map((lx, i) => (
            <group key={`hl-${i}`} position={[lx, 0.84, -3.65]}>
              <mesh material={shared.headlightMat}>
                <boxGeometry args={[0.28, 0.16, 0.05]} />
              </mesh>
              <mesh position={[lx > 0 ? 0.18 : -0.18, 0, 0]} material={shared.indicatorMat}>
                <boxGeometry args={[0.08, 0.14, 0.05]} />
              </mesh>
            </group>
          ))}
          {[-0.86, 0.86].map((lx, i) => (
            <mesh key={`tl-${i}`} position={[lx, 0.72, 3.86]} material={rearLampMat}>
              <boxGeometry args={[0.28, 0.18, 0.05]} />
            </mesh>
          ))}
        </group>

        {(
          [
            [-1.06, 0.44, -2.52],
            [1.06, 0.44, -2.52],
            [-1.06, 0.44, 2.15],
            [1.06, 0.44, 2.15],
          ] as const
        ).map((pos, idx) => (
          <WheelAssembly
            key={idx}
            pos={pos}
            scale={[1.25, 1.25, 1.25]}
            isRight={pos[0] > 0}
            shared={shared}
            registerSteer={idx < 2 && registerWheelSteer ? (g) => registerWheelSteer(idx, g) : undefined}
            registerSpin={registerWheelSpin ? (g) => registerWheelSpin(idx, g) : undefined}
          />
        ))}
      </group>
    );
  }

  if (kind === 'van') {
    return (
      <group>
        <mesh
          ref={registerShadow}
          position={[0, 0.03, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={shared.contactShadowMat}
          renderOrder={1}
        >
          <planeGeometry args={shadowSize} />
        </mesh>

        <group ref={registerBody}>
          <mesh geometry={shared.vanBodyGeo} material={primaryMat} castShadow receiveShadow />
          {/* Dark Wheel-Well Backing & Accent Beltline */}
          <mesh position={[0, 0.44, 0]} material={shared.wheelWellMat}>
            <boxGeometry args={[1.54, 0.3, 3.6]} />
          </mesh>
          <mesh position={[0, 0.76, 0]} material={secondaryMat}>
            <boxGeometry args={[1.86, 0.14, 4.52]} />
          </mesh>
          {/* Panoramic & 3-Bay Framed Side Glass */}
          <mesh geometry={shared.vanGlassGeo} material={shared.glassMat} />
          {[-1.12, -0.08, 0.96, 1.92].map((pz, i) => (
            <mesh key={`vp-${i}`} position={[0, 1.48, pz]} material={shared.grilleMat}>
              <boxGeometry args={[1.88, 0.72, 0.08]} />
            </mesh>
          ))}
          {/* Front Grille & Bumpers */}
          <mesh position={[0, 0.66, -2.35]} material={shared.grilleMat}>
            <boxGeometry args={[1.08, 0.24, 0.06]} />
          </mesh>
          <mesh position={[0, 0.42, -2.36]} material={shared.grilleMat}>
            <boxGeometry args={[1.84, 0.2, 0.12]} />
          </mesh>
          <mesh position={[0, 0.42, 2.36]} material={shared.grilleMat}>
            <boxGeometry args={[1.84, 0.2, 0.12]} />
          </mesh>
          <mesh position={[0, 0.44, -2.43]} material={shared.plateMat}>
            <boxGeometry args={[0.38, 0.09, 0.02]} />
          </mesh>
          <mesh position={[0, 0.56, 2.41]} material={shared.plateMat}>
            <boxGeometry args={[0.38, 0.09, 0.02]} />
          </mesh>
          {/* Side Mirrors */}
          {[-0.98, 0.98].map((mx, i) => (
            <mesh key={`vm-${i}`} position={[mx, 1.24, -1.56]} material={shared.grilleMat}>
              <boxGeometry args={[0.14, 0.18, 0.12]} />
            </mesh>
          ))}
          {/* Rooftop Tourist Luggage Rack */}
          {[-0.64, 0.64].map((rx, i) => (
            <mesh key={`vr-${i}`} position={[rx, 2.04, 0.52]} material={shared.chromeMat}>
              <boxGeometry args={[0.05, 0.08, 2.5]} />
            </mesh>
          ))}
          <mesh position={[0, 2.02, 0.52]} material={shared.grilleMat}>
            <boxGeometry args={[1.32, 0.04, 2.45]} />
          </mesh>
          {/* Headlamps & Vertical Tail Lamps */}
          {[-0.68, 0.68].map((lx, i) => (
            <group key={`vhl-${i}`} position={[lx, 0.72, -2.35]}>
              <mesh material={shared.headlightMat}>
                <boxGeometry args={[0.24, 0.14, 0.04]} />
              </mesh>
              <mesh position={[lx > 0 ? 0.14 : -0.14, 0, 0]} material={shared.indicatorMat}>
                <boxGeometry args={[0.07, 0.14, 0.04]} />
              </mesh>
            </group>
          ))}
          {[-0.76, 0.76].map((lx, i) => (
            <mesh key={`vtl-${i}`} position={[lx, 0.86, 2.36]} material={rearLampMat}>
              <boxGeometry args={[0.14, 0.36, 0.05]} />
            </mesh>
          ))}
        </group>

        {(
          [
            [-0.86, 0.37, -1.46],
            [0.86, 0.37, -1.46],
            [-0.86, 0.37, 1.42],
            [0.86, 0.37, 1.42],
          ] as const
        ).map((pos, idx) => (
          <WheelAssembly
            key={idx}
            pos={pos}
            scale={[1.02, 1.06, 1.06]}
            isRight={pos[0] > 0}
            shared={shared}
            registerSteer={idx < 2 && registerWheelSteer ? (g) => registerWheelSteer(idx, g) : undefined}
            registerSpin={registerWheelSpin ? (g) => registerWheelSpin(idx, g) : undefined}
          />
        ))}
      </group>
    );
  }

  if (kind === 'auto') {
    return (
      <group>
        <mesh
          ref={registerShadow}
          position={[0, 0.03, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={shared.contactShadowMat}
          renderOrder={1}
        >
          <planeGeometry args={shadowSize} />
        </mesh>

        <group ref={registerBody}>
          <mesh geometry={shared.autoBodyGeo} material={primaryMat} castShadow receiveShadow />
          {/* Front Wheel Mudguard Apron */}
          <mesh position={[0, 0.42, -1.04]} rotation={[-0.22, 0, 0]} material={primaryMat} castShadow>
            <boxGeometry args={[0.36, 0.34, 0.44]} />
          </mesh>
          {/* Framed Windshield & Tubular Pillars */}
          <mesh position={[0, 1.32, -0.88]} rotation={[0.22, 0, 0]} material={shared.glassMat}>
            <boxGeometry args={[0.98, 0.46, 0.04]} />
          </mesh>
          {[-0.52, 0.52].map((px, i) => (
            <mesh key={`ap-${i}`} position={[px, 1.32, -0.88]} rotation={[0.22, 0, 0]} material={shared.grilleMat}>
              <boxGeometry args={[0.05, 0.48, 0.05]} />
            </mesh>
          ))}
          <mesh geometry={shared.autoCanopyGeo} material={secondaryMat} castShadow />
          {/* Passenger Grab Rails & Seat */}
          <mesh position={[0, 0.72, 0.78]} material={shared.grilleMat}>
            <boxGeometry args={[1.06, 0.22, 0.44]} />
          </mesh>
          {/* Round Headlamp & Dual Tail Lamps */}
          <mesh position={[0, 0.84, -1.27]} rotation={[Math.PI * 0.5, 0, 0]} material={shared.headlightMat}>
            <cylinderGeometry args={[0.095, 0.095, 0.06, 12]} />
          </mesh>
          {[-0.46, 0.46].map((lx, i) => (
            <mesh key={`tl-${i}`} position={[lx, 0.62, 1.28]} material={rearLampMat}>
              <boxGeometry args={[0.18, 0.12, 0.05]} />
            </mesh>
          ))}
        </group>

        {(
          [
            [0, 0.24, -1.02],
            [-0.58, 0.24, 0.86],
            [0.58, 0.24, 0.86],
          ] as const
        ).map((pos, idx) => (
          <WheelAssembly
            key={idx}
            pos={pos}
            isSmall
            isRight={pos[0] > 0}
            shared={shared}
            registerSteer={idx === 0 && registerWheelSteer ? (g) => registerWheelSteer(0, g) : undefined}
            registerSpin={registerWheelSpin ? (g) => registerWheelSpin(idx, g) : undefined}
          />
        ))}
      </group>
    );
  }

  if (kind === 'motorcycle' || kind === 'scooter') {
    const isScooter = kind === 'scooter';
    const wheelY = isScooter ? 0.212 : 0.26;
    return (
      <group>
        <mesh
          ref={registerShadow}
          position={[0, 0.03, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={shared.contactShadowMat}
          renderOrder={1}
        >
          <planeGeometry args={shadowSize} />
        </mesh>

        <group ref={registerBody}>
          {/* Chassis / Crankcase & Exhaust */}
          <mesh position={[0, 0.44, 0.04]} material={shared.grilleMat} castShadow>
            <boxGeometry args={[isScooter ? 0.38 : 0.26, 0.26, 0.92]} />
          </mesh>
          <mesh position={[0.17, 0.34, 0.26]} rotation={[Math.PI * 0.5, 0, 0]} material={shared.chromeMat}>
            <cylinderGeometry args={[0.042, 0.048, 0.78, 8]} />
          </mesh>
          {/* Fuel Tank (Bike) or Sculpted Fairing Apron (Scooter) */}
          {isScooter ? (
            <>
              <mesh position={[0, 0.58, 0.22]} material={primaryMat} castShadow>
                <boxGeometry args={[0.42, 0.34, 0.92]} />
              </mesh>
              <mesh position={[0, 0.68, -0.48]} rotation={[0.2, 0, 0]} material={primaryMat} castShadow>
                <boxGeometry args={[0.4, 0.58, 0.22]} />
              </mesh>
            </>
          ) : (
            <mesh position={[0, 0.72, -0.18]} rotation={[0.14, 0, 0]} material={primaryMat} castShadow>
              <boxGeometry args={[0.3, 0.26, 0.56]} />
            </mesh>
          )}
          {/* Front Forks & Mudguard */}
          {[-0.08, 0.08].map((fx, i) => (
            <mesh key={`fk-${i}`} position={[fx, 0.62, -0.52]} rotation={[0.26, 0, 0]} material={shared.chromeMat}>
              <cylinderGeometry args={[0.022, 0.022, 0.64, 6]} />
            </mesh>
          ))}
          <mesh position={[0, 0.42, -0.58]} rotation={[0.3, 0, 0]} material={primaryMat}>
            <boxGeometry args={[0.18, 0.07, 0.34]} />
          </mesh>
          {/* Saddle, Handlebars & Twin Mirrors */}
          <mesh position={[0, 0.78, 0.26]} material={shared.grilleMat} castShadow>
            <boxGeometry args={[0.26, 0.12, 0.66]} />
          </mesh>
          <mesh position={[0, 0.96, -0.46]} material={shared.chromeMat}>
            <boxGeometry args={[0.66, 0.045, 0.06]} />
          </mesh>
          <mesh position={[0, 0.88, -0.62]} material={shared.headlightMat}>
            <boxGeometry args={[0.16, 0.13, 0.05]} />
          </mesh>
          <mesh position={[0, 0.76, 0.74]} material={rearLampMat}>
            <boxGeometry args={[0.14, 0.09, 0.05]} />
          </mesh>
          {withRider && (
            <group>
              <mesh position={[0, 1.15, 0.14]} rotation={[-0.24, 0, 0]} material={secondaryMat} castShadow>
                <boxGeometry args={[0.36, 0.52, 0.24]} />
              </mesh>
              <mesh position={[0, 1.53, 0.02]} material={shared.riderMat} castShadow>
                <sphereGeometry args={[0.155, 10, 10]} />
              </mesh>
            </group>
          )}
        </group>

        {(
          [
            [0, wheelY, -0.62],
            [0, wheelY, 0.62],
          ] as const
        ).map((pos, idx) => (
          <WheelAssembly
            key={idx}
            pos={pos}
            scale={isScooter ? [0.85, 0.88, 0.88] : [0.85, 1.08, 1.08]}
            isSmall
            shared={shared}
            registerSteer={idx === 0 && registerWheelSteer ? (g) => registerWheelSteer(0, g) : undefined}
            registerSpin={registerWheelSpin ? (g) => registerWheelSpin(idx, g) : undefined}
          />
        ))}
      </group>
    );
  }

  // Hatchbacks, Sedans & SUVs
  const isSuv = kind === 'suv';
  const isHatch = kind === 'hatchback';
  const bodyLen = isSuv ? 4.4 : isHatch ? 3.55 : 4.25;
  const bodyWidth = isSuv ? 1.86 : isHatch ? 1.64 : 1.74;
  const wheelZ = isHatch ? 1.14 : 1.38;
  const wheelX = bodyWidth * 0.48;
  const wheelY = isSuv ? 0.38 : 0.335;

  const bodyGeo = isSuv
    ? shared.suvBodyGeo
    : isHatch
      ? shared.hatchBodyGeo
      : shared.sedanBodyGeo;
  const glassGeo = isSuv
    ? shared.suvGlassGeo
    : isHatch
      ? shared.hatchGlassGeo
      : shared.sedanGlassGeo;

  const pillarPositions = isSuv ? [-0.08, 0.88] : isHatch ? [-0.02, 0.86] : [0.08, 0.78];

  return (
    <group>
      <mesh
        ref={registerShadow}
        position={[0, 0.03, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={shared.contactShadowMat}
        renderOrder={1}
      >
        <planeGeometry args={shadowSize} />
      </mesh>

      <group ref={registerBody}>
        <mesh geometry={bodyGeo} material={primaryMat} castShadow receiveShadow />
        {/* Dark Wheel-Well Backing & Underbody Floor */}
        <mesh position={[0, 0.38, 0]} material={shared.wheelWellMat}>
          <boxGeometry args={[bodyWidth * 0.78, 0.24, bodyLen * 0.8]} />
        </mesh>
        {/* Reflective Greenhouse Glazing + Dark B/C Window Pillars */}
        <mesh geometry={glassGeo} material={shared.glassMat} />
        {pillarPositions.map((pz, i) => (
          <mesh
            key={`pil-${i}`}
            position={[0, isSuv ? 1.38 : 1.15, pz]}
            material={shared.grilleMat}
          >
            <boxGeometry args={[bodyWidth + 0.045, isSuv ? 0.5 : 0.42, 0.075]} />
          </mesh>
        ))}
        {/* Front Slatted Grille & Chrome Trim */}
        <mesh position={[0, isSuv ? 0.68 : 0.56, -bodyLen * 0.5 - 0.01]} material={shared.grilleMat}>
          <boxGeometry args={[bodyWidth * 0.5, 0.22, 0.05]} />
        </mesh>
        <mesh position={[0, isSuv ? 0.73 : 0.6, -bodyLen * 0.5 - 0.025]} material={shared.chromeMat}>
          <boxGeometry args={[bodyWidth * 0.46, 0.035, 0.03]} />
        </mesh>
        {/* Front & Rear Molded Bumpers + License Plates */}
        <mesh position={[0, 0.36, -bodyLen * 0.5 - 0.02]} material={secondaryMat}>
          <boxGeometry args={[bodyWidth * 0.96, 0.22, 0.11]} />
        </mesh>
        <mesh position={[0, 0.38, bodyLen * 0.5 + 0.02]} material={secondaryMat}>
          <boxGeometry args={[bodyWidth * 0.96, 0.22, 0.11]} />
        </mesh>
        <mesh position={[0, 0.39, -bodyLen * 0.5 - 0.08]} material={shared.plateMat}>
          <boxGeometry args={[0.36, 0.085, 0.02]} />
        </mesh>
        <mesh position={[0, isSuv ? 0.64 : 0.52, bodyLen * 0.5 + 0.04]} material={shared.plateMat}>
          <boxGeometry args={[0.36, 0.085, 0.02]} />
        </mesh>
        {/* Stalked Side Wing Mirrors */}
        {[-bodyWidth * 0.54, bodyWidth * 0.54].map((mx, i) => (
          <mesh
            key={`m-${i}`}
            position={[mx, isSuv ? 1.12 : 0.94, isHatch ? -0.45 : -0.58]}
            material={primaryMat}
          >
            <boxGeometry args={[0.16, 0.095, 0.13]} />
          </mesh>
        ))}
        {/* SUV Roof Rails */}
        {isSuv &&
          [-0.58, 0.58].map((rx, i) => (
            <mesh key={`rail-${i}`} position={[rx, 1.77, 0.42]} material={shared.chromeMat}>
              <boxGeometry args={[0.055, 0.055, 1.85]} />
            </mesh>
          ))}
        {/* Multi-Element Headlights & Brake Taillights */}
        {[-bodyWidth * 0.34, bodyWidth * 0.34].map((lx, i) => (
          <group key={`hl-${i}`} position={[lx, isSuv ? 0.72 : 0.61, -bodyLen * 0.5 - 0.02]}>
            <mesh material={shared.headlightMat}>
              <boxGeometry args={[0.24, 0.13, 0.04]} />
            </mesh>
            <mesh position={[lx > 0 ? 0.13 : -0.13, 0, 0]} material={shared.indicatorMat}>
              <boxGeometry args={[0.07, 0.12, 0.04]} />
            </mesh>
          </group>
        ))}
        {[-bodyWidth * 0.34, bodyWidth * 0.34].map((lx, i) => (
          <mesh
            key={`tl-${i}`}
            position={[lx, isSuv ? 0.79 : 0.66, bodyLen * 0.5 + 0.02]}
            material={rearLampMat}
          >
            <boxGeometry args={[0.3, 0.14, 0.05]} />
          </mesh>
        ))}
      </group>

      {(
        [
          [-wheelX, wheelY, -wheelZ],
          [wheelX, wheelY, -wheelZ],
          [-wheelX, wheelY, wheelZ],
          [wheelX, wheelY, wheelZ],
        ] as const
      ).map((pos, idx) => (
        <WheelAssembly
          key={idx}
          pos={pos}
          scale={isSuv ? [1.05, 1.12, 1.12] : [0.95, 0.96, 0.96]}
          isRight={pos[0] > 0}
          shared={shared}
          registerSteer={idx < 2 && registerWheelSteer ? (g) => registerWheelSteer(idx, g) : undefined}
          registerSpin={registerWheelSpin ? (g) => registerWheelSpin(idx, g) : undefined}
        />
      ))}
    </group>
  );
}
