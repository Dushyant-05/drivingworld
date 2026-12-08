'use client';

import * as THREE from 'three';
import {
  acquireContactShadowTexture,
  acquireTireTexture,
  createTireTexture,
} from '@/src/systems/proceduralTextures';

export type AnyVehicleKind =
  | 'bus'
  | 'truck'
  | 'pickup'
  | 'van'
  | 'suv'
  | 'sedan'
  | 'hatchback'
  | 'auto'
  | 'motorcycle'
  | 'scooter';

export interface VehicleWheelSpec {
  pos: readonly [number, number, number];
  scale?: readonly [number, number, number];
  isSmall?: boolean;
  isSteel?: boolean;
  isFrontSteer: boolean;
}

export interface VehicleMergedBundle {
  primaryGeo: THREE.BufferGeometry;
  secondaryGeo?: THREE.BufferGeometry;
  secondaryCastShadow?: boolean;
  secondaryReceiveShadow?: boolean;
  glassGeo?: THREE.BufferGeometry;
  grilleGeo?: THREE.BufferGeometry;
  grilleCastShadow?: boolean;
  chromeGeo?: THREE.BufferGeometry;
  chromeCastShadow?: boolean;
  wheelWellGeo?: THREE.BufferGeometry;
  headlightGeo?: THREE.BufferGeometry;
  indicatorGeo?: THREE.BufferGeometry;
  rearLampGeo?: THREE.BufferGeometry;
  plateGeo?: THREE.BufferGeometry;
  tarpGeo?: THREE.BufferGeometry;
  tarpCastShadow?: boolean;
  tarpReceiveShadow?: boolean;
  cargoGeo?: THREE.BufferGeometry;
  tireGeo?: THREE.BufferGeometry;
  busBoardGeo?: THREE.BufferGeometry;
  truckTailGeo?: THREE.BufferGeometry;
  riderTorsoGeo?: THREE.BufferGeometry;
  riderHelmetGeo?: THREE.BufferGeometry;
  riderVisorGeo?: THREE.BufferGeometry;
  wheels: readonly VehicleWheelSpec[];
}

export interface SharedVehicleResources {
  unitPlaneGeo: THREE.BufferGeometry;
  wheelGeo: THREE.BufferGeometry;
  rimGeo: THREE.BufferGeometry;
  steelRimGeo: THREE.BufferGeometry;
  smallWheelGeo: THREE.BufferGeometry;
  smallRimGeo: THREE.BufferGeometry;
  bundles: Record<AnyVehicleKind, VehicleMergedBundle>;
  tireTexMap: THREE.CanvasTexture;
  tireTexBump: THREE.CanvasTexture;
  tireMat: THREE.MeshStandardMaterial;
  rimMat: THREE.MeshStandardMaterial;
  steelRimMat: THREE.MeshStandardMaterial;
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
  cargoMat: THREE.MeshStandardMaterial;
  busBoardMat: THREE.MeshStandardMaterial;
  truckTailMat: THREE.MeshStandardMaterial;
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
  hub.translate(halfWidth * 0.86, 0, 0);
  parts.push(hub);

  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2;
    const spoke = new THREE.BoxGeometry(halfWidth * 0.2, radius * 0.84, radius * 0.17);
    spoke.translate(0, radius * 0.48, 0);
    spoke.rotateX(ang);
    spoke.translate(halfWidth * 0.8, 0, 0);
    parts.push(spoke);
  }
  return mergeVehicleParts(parts);
}

function createSteelRimGeo(radius: number, halfWidth: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const outerRing = new THREE.TorusGeometry(radius * 0.95, radius * 0.14, 7, 16);
  outerRing.rotateY(Math.PI * 0.5);
  outerRing.translate(halfWidth * 0.86, 0, 0);
  parts.push(outerRing);

  const drum = new THREE.CylinderGeometry(radius * 0.9, radius * 0.55, halfWidth * 0.72, 14);
  drum.rotateZ(Math.PI * 0.5);
  drum.translate(halfWidth * 0.52, 0, 0);
  parts.push(drum);

  const centerCap = new THREE.CylinderGeometry(radius * 0.36, radius * 0.4, halfWidth * 0.46, 12);
  centerCap.rotateZ(Math.PI * 0.5);
  centerCap.translate(halfWidth * 0.82, 0, 0);
  parts.push(centerCap);

  // Heavy commercial lug bosses
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const lug = new THREE.CylinderGeometry(radius * 0.08, radius * 0.08, halfWidth * 0.22, 6);
    lug.rotateZ(Math.PI * 0.5);
    lug.translate(halfWidth * 0.92, Math.cos(ang) * radius * 0.58, Math.sin(ang) * radius * 0.58);
    parts.push(lug);
  }
  return mergeVehicleParts(parts);
}

export function createSharedVehicleResources(
  shadowTex: THREE.CanvasTexture,
  isMobile: boolean,
  onDisposeExtra?: () => void,
  externalTireTex?: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture },
): SharedVehicleResources {
  const ownsTireTex = !externalTireTex;
  const tireTex = externalTireTex ?? createTireTexture();
  tireTex.map.anisotropy = isMobile ? 2 : 4;
  tireTex.bump.anisotropy = isMobile ? 2 : 4;

  const wheelGeo = createLatheTireGeo(0.35, 0.24, isMobile ? 14 : 18);
  const rimGeo = createAlloyRimGeo(0.215, 0.12);
  const steelRimGeo = createSteelRimGeo(0.215, 0.12);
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

  // Rugged Single/Double-Cab Utility Pickup (Bolero Camper / Hilux style)
  const pickupCabGeo = makeSilhouetteWithArches(
    [
      [-2.48, 0.36],
      [-2.45, 0.94],
      [-1.36, 1.12],
      [-0.78, 1.72],
      [0.34, 1.72],
      [0.38, 0.36],
    ],
    1.86,
    0.065,
    [{ z: -1.60, y: 0.39, r: 0.44 }],
  );
  const pickupBedGeo = (() => {
    // Sculpted side walls + tailgate frame surrounding an open cargo bed
    const bedWallLeft = makeSilhouetteWithArches(
      [
        [0.42, 0.36],
        [0.42, 1.12],
        [2.44, 1.12],
        [2.48, 0.38],
      ],
      0.16,
      0.035,
      [{ z: 1.48, y: 0.39, r: 0.44 }],
    );
    bedWallLeft.translate(-0.85, 0, 0);

    const bedWallRight = makeSilhouetteWithArches(
      [
        [0.42, 0.36],
        [0.42, 1.12],
        [2.44, 1.12],
        [2.48, 0.38],
      ],
      0.16,
      0.035,
      [{ z: 1.48, y: 0.39, r: 0.44 }],
    );
    bedWallRight.translate(0.85, 0, 0);

    const bedFloor = new THREE.BoxGeometry(1.62, 0.24, 2.02);
    bedFloor.translate(0, 0.56, 1.44);

    const tailgate = new THREE.BoxGeometry(1.76, 0.64, 0.14);
    tailgate.translate(0, 0.80, 2.41);

    return mergeVehicleParts([bedWallLeft, bedWallRight, bedFloor, tailgate]);
  })();
  const pickupGlassGeo = makeSilhouetteWithArches(
    [
      [-1.30, 1.16],
      [-0.78, 1.63],
      [0.26, 1.63],
      [0.32, 1.16],
    ],
    1.885,
    0.02,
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
            roughness: 0.28,
            metalness: 0.42,
            envMapIntensity: 1.3,
          })
        : new THREE.MeshPhysicalMaterial({
            color,
            roughness: 0.26,
            metalness: 0.44,
            clearcoat: 0.9,
            clearcoatRoughness: 0.1,
            envMapIntensity: 1.42,
          })
      : new THREE.MeshStandardMaterial({
          color,
          roughness: 0.4,
          metalness: 0.22,
        });
    pooledPaintMats.set(key, mat);
    return mat;
  };

  const glassMat = isMobile
    ? new THREE.MeshStandardMaterial({
        color: '#0e1726',
        roughness: 0.16,
        metalness: 0.38,
        envMapIntensity: 1.4,
      })
    : new THREE.MeshPhysicalMaterial({
        color: '#0d1624',
        roughness: 0.12,
        metalness: 0.18,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        reflectivity: 0.95,
        envMapIntensity: 1.65,
      });

  const tireMat = new THREE.MeshStandardMaterial({
    color: '#202228',
    map: tireTex.map,
    bumpMap: tireTex.bump,
    bumpScale: 0.032,
    roughness: 0.84,
    metalness: 0.04,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#dce3ec',
    metalness: 0.82,
    roughness: 0.26,
  });
  const steelRimMat = new THREE.MeshStandardMaterial({
    color: '#9aa4b2',
    metalness: 0.62,
    roughness: 0.42,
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
    color: '#d8e0e9',
    metalness: 0.84,
    roughness: 0.26,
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
  const cargoMat = new THREE.MeshStandardMaterial({
    color: '#8c6239',
    roughness: 0.85,
    metalness: 0.05,
  });
  const busBoardMat = new THREE.MeshStandardMaterial({
    color: '#fef3c7',
    emissive: '#f59e0b',
    emissiveIntensity: 0.68,
  });
  const truckTailMat = new THREE.MeshStandardMaterial({
    color: '#facc15',
    roughness: 0.5,
  });

  const unitPlaneGeo = new THREE.PlaneGeometry(1, 1);

  const _rotEuler = new THREE.Euler();
  const _rotMat = new THREE.Matrix4();
  const makeBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ): THREE.BufferGeometry => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rx !== 0 || ry !== 0 || rz !== 0) {
      _rotEuler.set(rx, ry, rz, 'XYZ');
      _rotMat.makeRotationFromEuler(_rotEuler);
      g.applyMatrix4(_rotMat);
    }
    if (x !== 0 || y !== 0 || z !== 0) g.translate(x, y, z);
    return g;
  };
  const makeCyl = (
    rt: number,
    rb: number,
    h: number,
    segs: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ): THREE.BufferGeometry => {
    const g = new THREE.CylinderGeometry(rt, rb, h, segs);
    if (rx !== 0 || ry !== 0 || rz !== 0) {
      _rotEuler.set(rx, ry, rz, 'XYZ');
      _rotMat.makeRotationFromEuler(_rotEuler);
      g.applyMatrix4(_rotMat);
    }
    if (x !== 0 || y !== 0 || z !== 0) g.translate(x, y, z);
    return g;
  };
  const mergeOpt = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry | undefined => {
    if (parts.length === 0) return undefined;
    if (parts.length === 1) return parts[0];
    const out = mergeVehicleParts(parts);
    for (const p of parts) p.dispose();
    return out;
  };

  const buildBusBundle = (): VehicleMergedBundle => {
    const grilleParts: THREE.BufferGeometry[] = [];
    const chromeParts: THREE.BufferGeometry[] = [];
    const hlParts: THREE.BufferGeometry[] = [];
    const indParts: THREE.BufferGeometry[] = [];
    const rlParts: THREE.BufferGeometry[] = [];
    const wwParts: THREE.BufferGeometry[] = [makeBox(1.95, 0.28, 7.6, 0, 0.42, -0.05)];

    for (const pz of [-3.45, -2.15, -0.85, 0.45, 1.75, 3.05, 4.18]) {
      grilleParts.push(makeBox(2.36, 0.96, 0.09, 0, 1.98, pz));
    }
    grilleParts.push(
      makeBox(0.06, 0.96, 0.05, 0, 1.98, -4.44, 0.18, 0, 0),
      makeBox(1.48, 0.36, 0.06, 0, 0.88, -4.56),
      makeBox(2.32, 0.22, 0.12, 0, 0.52, -4.58),
      makeBox(2.32, 0.22, 0.12, 0, 0.52, 4.56),
    );
    chromeParts.push(
      makeBox(1.52, 0.04, 0.04, 0, 0.96, -4.58),
      makeBox(2.04, 0.14, 5.1, 0, 2.82, 0.9),
    );
    for (const mx of [-1.26, 1.26]) {
      grilleParts.push(
        makeBox(0.14, 0.04, 0.04, mx + (mx > 0 ? -0.06 : 0.06), 2.1, -4.3),
        makeBox(0.1, 0.32, 0.13, mx, 2.02, -4.4),
      );
    }
    for (const lx of [-0.86, 0.86]) {
      grilleParts.push(makeBox(0.42, 0.21, 0.04, lx, 0.82, -4.555));
      hlParts.push(
        makeBox(0.3, 0.16, 0.04, lx, 0.82, -4.54),
        makeBox(0.16, 0.09, 0.04, lx, 0.58, -4.53),
      );
      indParts.push(makeBox(0.09, 0.14, 0.04, lx + (lx > 0 ? 0.2 : -0.2), 0.82, -4.54));
    }
    for (const lx of [-0.88, 0.88]) {
      rlParts.push(makeBox(0.28, 0.22, 0.05, lx, 0.86, 4.56));
      indParts.push(makeBox(0.26, 0.07, 0.05, lx, 0.71, 4.56));
    }
    for (const mx of [-1.02, 1.02]) {
      wwParts.push(makeBox(0.32, 0.26, 0.04, mx, 0.26, 3.22));
    }
    const plateGeo = mergeOpt([
      makeBox(0.42, 0.1, 0.02, 0, 0.62, -4.64),
      makeBox(0.42, 0.1, 0.02, 0, 0.62, 4.62),
    ]);

    return {
      primaryGeo: busBodyGeo,
      secondaryGeo: makeBox(2.34, 0.28, 8.92, 0, 1.12, 0.02),
      glassGeo: busGlassGeo,
      grilleGeo: mergeOpt(grilleParts),
      chromeGeo: mergeOpt(chromeParts),
      chromeCastShadow: true,
      wheelWellGeo: mergeOpt(wwParts),
      headlightGeo: mergeOpt(hlParts),
      indicatorGeo: mergeOpt(indParts),
      rearLampGeo: mergeOpt(rlParts),
      plateGeo,
      tarpGeo: makeBox(1.82, 0.24, 3.4, 0, 2.96, 1.3),
      tarpCastShadow: true,
      busBoardGeo: makeBox(1.64, 0.16, 0.07, 0, 2.58, -4.22),
      wheels: [
        { pos: [-1.08, 0.44, -2.75], scale: [1.2, 1.25, 1.25], isSteel: true, isFrontSteer: true },
        { pos: [1.08, 0.44, -2.75], scale: [1.2, 1.25, 1.25], isSteel: true, isFrontSteer: true },
        { pos: [-1.08, 0.44, 2.55], scale: [1.2, 1.25, 1.25], isSteel: true, isFrontSteer: false },
        { pos: [1.08, 0.44, 2.55], scale: [1.2, 1.25, 1.25], isSteel: true, isFrontSteer: false },
      ],
    };
  };

  const buildTruckBundle = (): VehicleMergedBundle => {
    const glassParts = [
      makeBox(1.92, 0.64, 0.06, 0, 1.98, -3.48, 0.28, 0, 0),
      makeBox(2.24, 0.56, 1.1, 0, 1.96, -2.18),
    ];
    const grilleParts: THREE.BufferGeometry[] = [
      makeBox(0.05, 0.66, 0.07, 0, 1.98, -3.5, 0.28, 0, 0),
      makeBox(1.64, 0.48, 0.06, 0, 1.06, -3.64),
      makeCyl(0.24, 0.24, 1.1, 10, -0.96, 0.54, -0.35, Math.PI * 0.5, 0, 0),
    ];
    for (const rz of [-0.6, 0.4, 1.4, 2.4, 3.4]) {
      grilleParts.push(makeBox(2.33, 1.14, 0.09, 0, 1.36, rz));
    }
    const chromeParts: THREE.BufferGeometry[] = [
      makeBox(1.42, 0.05, 0.04, 0, 1.12, -3.66),
      makeBox(2.24, 0.22, 0.14, 0, 0.54, -3.68),
    ];
    for (const mx of [-1.22, 1.22]) {
      chromeParts.push(makeBox(0.14, 0.03, 0.03, mx + (mx > 0 ? -0.06 : 0.06), 1.88, -3.14));
      grilleParts.push(makeBox(0.09, 0.34, 0.12, mx, 1.88, -3.2));
    }
    const hlParts: THREE.BufferGeometry[] = [];
    const indParts: THREE.BufferGeometry[] = [];
    const rlParts: THREE.BufferGeometry[] = [];
    for (const lx of [-0.82, 0.82]) {
      grilleParts.push(makeBox(0.42, 0.2, 0.04, lx, 0.84, -3.64));
      hlParts.push(makeBox(0.28, 0.16, 0.04, lx, 0.84, -3.655));
      indParts.push(makeBox(0.08, 0.14, 0.04, lx + (lx > 0 ? 0.18 : -0.18), 0.84, -3.655));
    }
    for (const lx of [-0.86, 0.86]) {
      rlParts.push(makeBox(0.28, 0.18, 0.05, lx, 0.72, 3.86));
      indParts.push(makeBox(0.09, 0.16, 0.05, lx + (lx > 0 ? 0.16 : -0.16), 0.72, 3.86));
    }
    const wwParts = [
      makeBox(1.68, 0.24, 6.4, 0, 0.54, 0.65),
      makeBox(2.26, 0.1, 1.32, 0, 0.88, 2.15),
      makeBox(0.34, 0.28, 0.04, -1.02, 0.28, 2.88),
      makeBox(0.34, 0.28, 0.04, 1.02, 0.28, 2.88),
    ];

    return {
      primaryGeo: truckCabGeo,
      secondaryGeo: mergeOpt([
        makeBox(2.24, 0.14, 0.44, 0, 2.48, -3.38, 0.15, 0, 0),
        makeBox(2.28, 1.12, 4.92, 0, 1.36, 1.38),
      ]),
      secondaryCastShadow: true,
      secondaryReceiveShadow: true,
      glassGeo: mergeOpt(glassParts),
      grilleGeo: mergeOpt(grilleParts),
      chromeGeo: mergeOpt(chromeParts),
      wheelWellGeo: mergeOpt(wwParts),
      headlightGeo: mergeOpt(hlParts),
      indicatorGeo: mergeOpt(indParts),
      rearLampGeo: mergeOpt(rlParts),
      plateGeo: makeBox(0.42, 0.1, 0.02, 0, 0.54, -3.76),
      tarpGeo: truckTarpGeo,
      tarpCastShadow: true,
      tarpReceiveShadow: true,
      truckTailGeo: makeBox(2.12, 0.58, 0.06, 0, 1.08, 3.85),
      wheels: [
        { pos: [-1.06, 0.44, -2.52], scale: [1.25, 1.25, 1.25], isSteel: true, isFrontSteer: true },
        { pos: [1.06, 0.44, -2.52], scale: [1.25, 1.25, 1.25], isSteel: true, isFrontSteer: true },
        { pos: [-1.06, 0.44, 2.15], scale: [1.25, 1.25, 1.25], isSteel: true, isFrontSteer: false },
        { pos: [1.06, 0.44, 2.15], scale: [1.25, 1.25, 1.25], isSteel: true, isFrontSteer: false },
      ],
    };
  };

  const buildPickupBundle = (): VehicleMergedBundle => {
    const primaryParts = [
      pickupCabGeo,
      pickupBedGeo,
      makeBox(0.14, 0.14, 0.12, -1.02, 1.16, -0.78),
      makeBox(0.14, 0.14, 0.12, 1.02, 1.16, -0.78),
    ];
    const grilleParts: THREE.BufferGeometry[] = [
      makeBox(1.9, 0.48, 0.075, 0, 1.38, -0.45),
      makeCyl(0.038, 0.038, 0.62, 8, -0.78, 1.42, 0.46),
      makeCyl(0.038, 0.038, 0.62, 8, 0.78, 1.42, 0.46),
      makeCyl(0.038, 0.038, 1.62, 8, 0, 1.72, 0.46, 0, 0, Math.PI * 0.5),
      makeBox(0.04, 0.05, 1.92, -0.84, 1.15, 1.46),
      makeBox(0.04, 0.05, 1.92, 0.84, 1.15, 1.46),
      makeBox(0.1, 0.06, 1.48, -0.95, 0.36, -0.45),
      makeBox(0.1, 0.06, 1.48, 0.95, 0.36, -0.45),
      makeBox(1.08, 0.28, 0.06, 0, 0.74, -2.48),
      makeBox(0.1, 0.035, 0.035, -0.97, 1.16, -0.75),
      makeBox(0.1, 0.035, 0.035, 0.97, 1.16, -0.75),
      makeBox(0.03, 0.04, 0.16, -0.95, 0.98, -0.18),
      makeBox(0.03, 0.04, 0.16, 0.95, 0.98, -0.18),
    ];
    const hlParts: THREE.BufferGeometry[] = [];
    const indParts: THREE.BufferGeometry[] = [];
    const rlParts: THREE.BufferGeometry[] = [];
    for (const lx of [-0.68, 0.68]) {
      grilleParts.push(makeBox(0.34, 0.18, 0.04, lx, 0.76, -2.47));
      hlParts.push(
        makeBox(0.24, 0.14, 0.04, lx, 0.76, -2.48),
        makeBox(0.13, 0.07, 0.04, lx, 0.44, -2.49),
      );
      indParts.push(makeBox(0.07, 0.13, 0.04, lx + (lx > 0 ? 0.14 : -0.14), 0.76, -2.48));
    }
    for (const lx of [-0.78, 0.78]) {
      rlParts.push(makeBox(0.14, 0.28, 0.05, lx, 0.84, 2.48));
      indParts.push(makeBox(0.14, 0.08, 0.05, lx, 0.66, 2.48));
    }

    return {
      primaryGeo: mergeOpt(primaryParts)!,
      secondaryGeo: mergeOpt([
        makeBox(1.82, 0.24, 0.14, 0, 0.42, -2.51),
        makeBox(1.82, 0.22, 0.14, 0, 0.44, 2.5),
      ]),
      glassGeo: pickupGlassGeo,
      grilleGeo: mergeOpt(grilleParts),
      grilleCastShadow: true,
      chromeGeo: mergeOpt([
        makeBox(1.02, 0.04, 0.03, 0, 0.78, -2.5),
        makeBox(0.24, 0.045, 0.03, 0, 0.98, 2.49),
      ]),
      wheelWellGeo: mergeOpt([
        makeBox(1.46, 0.24, 4.15, 0, 0.42, 0),
        makeBox(1.56, 0.05, 1.94, 0, 0.69, 1.44),
        makeBox(0.26, 0.22, 0.04, -0.86, 0.24, 1.98),
        makeBox(0.26, 0.22, 0.04, 0.86, 0.24, 1.98),
      ]),
      headlightGeo: mergeOpt(hlParts),
      indicatorGeo: mergeOpt(indParts),
      rearLampGeo: mergeOpt(rlParts),
      plateGeo: mergeOpt([
        makeBox(0.38, 0.09, 0.02, 0, 0.43, -2.59),
        makeBox(0.38, 0.09, 0.02, 0, 0.64, 2.52),
      ]),
      cargoGeo: makeBox(0.74, 0.38, 0.86, -0.28, 0.9, 1.12, 0, 0.08, 0),
      tarpGeo: makeBox(0.62, 0.3, 0.78, 0.36, 0.86, 1.72, 0, -0.14, 0),
      tarpCastShadow: true,
      wheels: [
        { pos: [-0.90, 0.39, -1.60], scale: [1.06, 1.14, 1.14], isFrontSteer: true },
        { pos: [0.90, 0.39, -1.60], scale: [1.06, 1.14, 1.14], isFrontSteer: true },
        { pos: [-0.90, 0.39, 1.48], scale: [1.06, 1.14, 1.14], isFrontSteer: false },
        { pos: [0.90, 0.39, 1.48], scale: [1.06, 1.14, 1.14], isFrontSteer: false },
      ],
    };
  };

  const buildVanBundle = (): VehicleMergedBundle => {
    const grilleParts: THREE.BufferGeometry[] = [];
    for (const pz of [-1.12, -0.08, 0.96, 1.92]) {
      grilleParts.push(makeBox(1.88, 0.72, 0.08, 0, 1.48, pz));
    }
    grilleParts.push(
      makeBox(1.08, 0.24, 0.06, 0, 0.66, -2.35),
      makeBox(1.84, 0.2, 0.12, 0, 0.42, -2.36),
      makeBox(1.84, 0.2, 0.12, 0, 0.42, 2.36),
      makeBox(0.14, 0.18, 0.12, -0.98, 1.24, -1.56),
      makeBox(0.14, 0.18, 0.12, 0.98, 1.24, -1.56),
      makeBox(1.32, 0.04, 2.45, 0, 2.02, 0.52),
    );
    const hlParts: THREE.BufferGeometry[] = [];
    const indParts: THREE.BufferGeometry[] = [];
    for (const lx of [-0.68, 0.68]) {
      hlParts.push(makeBox(0.24, 0.14, 0.04, lx, 0.72, -2.35));
      indParts.push(makeBox(0.07, 0.14, 0.04, lx + (lx > 0 ? 0.14 : -0.14), 0.72, -2.35));
    }

    return {
      primaryGeo: vanBodyGeo,
      secondaryGeo: makeBox(1.86, 0.14, 4.52, 0, 0.76, 0),
      glassGeo: vanGlassGeo,
      grilleGeo: mergeOpt(grilleParts),
      chromeGeo: mergeOpt([
        makeBox(0.05, 0.08, 2.5, -0.64, 2.04, 0.52),
        makeBox(0.05, 0.08, 2.5, 0.64, 2.04, 0.52),
      ]),
      wheelWellGeo: makeBox(1.54, 0.3, 3.6, 0, 0.44, 0),
      headlightGeo: mergeOpt(hlParts),
      indicatorGeo: mergeOpt(indParts),
      rearLampGeo: mergeOpt([
        makeBox(0.14, 0.36, 0.05, -0.76, 0.86, 2.36),
        makeBox(0.14, 0.36, 0.05, 0.76, 0.86, 2.36),
      ]),
      plateGeo: mergeOpt([
        makeBox(0.38, 0.09, 0.02, 0, 0.44, -2.43),
        makeBox(0.38, 0.09, 0.02, 0, 0.56, 2.41),
      ]),
      wheels: [
        { pos: [-0.86, 0.37, -1.46], scale: [1.02, 1.06, 1.06], isFrontSteer: true },
        { pos: [0.86, 0.37, -1.46], scale: [1.02, 1.06, 1.06], isFrontSteer: true },
        { pos: [-0.86, 0.37, 1.42], scale: [1.02, 1.06, 1.06], isFrontSteer: false },
        { pos: [0.86, 0.37, 1.42], scale: [1.02, 1.06, 1.06], isFrontSteer: false },
      ],
    };
  };

  const buildAutoBundle = (): VehicleMergedBundle => ({
    primaryGeo: mergeOpt([
      autoBodyGeo,
      makeBox(0.36, 0.34, 0.44, 0, 0.42, -1.04, -0.22, 0, 0),
    ])!,
    secondaryGeo: autoCanopyGeo,
    secondaryCastShadow: true,
    glassGeo: makeBox(0.98, 0.46, 0.04, 0, 1.32, -0.88, 0.22, 0, 0),
    grilleGeo: mergeOpt([
      makeBox(0.05, 0.48, 0.05, -0.52, 1.32, -0.88, 0.22, 0, 0),
      makeBox(0.05, 0.48, 0.05, 0.52, 1.32, -0.88, 0.22, 0, 0),
      makeBox(1.06, 0.22, 0.44, 0, 0.72, 0.78),
    ]),
    chromeGeo: makeCyl(0.12, 0.12, 0.05, 12, 0, 0.84, -1.25, Math.PI * 0.5, 0, 0),
    headlightGeo: makeCyl(0.095, 0.095, 0.06, 12, 0, 0.84, -1.27, Math.PI * 0.5, 0, 0),
    rearLampGeo: mergeOpt([
      makeBox(0.18, 0.12, 0.05, -0.46, 0.62, 1.28),
      makeBox(0.18, 0.12, 0.05, 0.46, 0.62, 1.28),
    ]),
    indicatorGeo: mergeOpt([
      makeBox(0.06, 0.11, 0.05, -0.56, 0.62, 1.28),
      makeBox(0.06, 0.11, 0.05, 0.56, 0.62, 1.28),
    ]),
    tireGeo: makeCyl(0.22, 0.22, 0.14, 12, 0, 0.62, 1.3, 0, Math.PI * 0.5, 0),
    wheels: [
      { pos: [0, 0.24, -1.02], isSmall: true, isFrontSteer: true },
      { pos: [-0.58, 0.24, 0.86], isSmall: true, isFrontSteer: false },
      { pos: [0.58, 0.24, 0.86], isSmall: true, isFrontSteer: false },
    ],
  });

  const buildTwoWheelerBundle = (isScooter: boolean): VehicleMergedBundle => {
    const wheelY = isScooter ? 0.212 : 0.26;
    const primaryParts: THREE.BufferGeometry[] = isScooter
      ? [
          makeBox(0.42, 0.34, 0.92, 0, 0.58, 0.22),
          makeBox(0.4, 0.58, 0.22, 0, 0.68, -0.48, 0.2, 0, 0),
        ]
      : [makeBox(0.3, 0.26, 0.56, 0, 0.72, -0.18, 0.14, 0, 0)];
    primaryParts.push(makeBox(0.18, 0.07, 0.34, 0, 0.42, -0.58, 0.3, 0, 0));

    const helmetGeo = new THREE.SphereGeometry(0.155, 10, 10);
    helmetGeo.translate(0, 1.53, 0.02);

    return {
      primaryGeo: mergeOpt(primaryParts)!,
      grilleGeo: mergeOpt([
        makeBox(isScooter ? 0.38 : 0.26, 0.26, 0.92, 0, 0.44, 0.04),
        makeBox(0.26, 0.12, 0.66, 0, 0.78, 0.26),
        makeBox(0.09, 0.06, 0.04, -0.28, 1.07, -0.46),
        makeBox(0.09, 0.06, 0.04, 0.28, 1.07, -0.46),
      ]),
      grilleCastShadow: true,
      chromeGeo: mergeOpt([
        makeCyl(0.042, 0.048, 0.78, 8, 0.17, 0.34, 0.26, Math.PI * 0.5, 0, 0),
        makeCyl(0.022, 0.022, 0.64, 6, -0.08, 0.62, -0.52, 0.26, 0, 0),
        makeCyl(0.022, 0.022, 0.64, 6, 0.08, 0.62, -0.52, 0.26, 0, 0),
        makeBox(0.66, 0.045, 0.06, 0, 0.96, -0.46),
      ]),
      glassGeo: makeBox(0.24, 0.2, 0.025, 0, 1.02, -0.58, 0.35, 0, 0),
      headlightGeo: makeBox(0.16, 0.13, 0.05, 0, 0.88, -0.62),
      rearLampGeo: makeBox(0.14, 0.09, 0.05, 0, 0.76, 0.74),
      plateGeo: makeBox(0.16, 0.07, 0.02, 0, 0.64, 0.76),
      riderTorsoGeo: makeBox(0.36, 0.52, 0.24, 0, 1.15, 0.14, -0.24, 0, 0),
      riderHelmetGeo: helmetGeo,
      riderVisorGeo: makeBox(0.19, 0.08, 0.06, 0, 1.54, -0.12),
      wheels: [
        {
          pos: [0, wheelY, -0.62],
          scale: isScooter ? [0.85, 0.88, 0.88] : [0.85, 1.08, 1.08],
          isSmall: true,
          isFrontSteer: true,
        },
        {
          pos: [0, wheelY, 0.62],
          scale: isScooter ? [0.85, 0.88, 0.88] : [0.85, 1.08, 1.08],
          isSmall: true,
          isFrontSteer: false,
        },
      ],
    };
  };

  const buildCarBundle = (carKind: 'suv' | 'sedan' | 'hatchback'): VehicleMergedBundle => {
    const isSuv = carKind === 'suv';
    const isHatch = carKind === 'hatchback';
    const bodyLen = isSuv ? 4.4 : isHatch ? 3.55 : 4.25;
    const bodyWidth = isSuv ? 1.86 : isHatch ? 1.64 : 1.74;
    const wheelZ = isHatch ? 1.14 : 1.38;
    const wheelX = bodyWidth * 0.48;
    const wheelY = isSuv ? 0.38 : 0.335;
    const bodyGeo = isSuv ? suvBodyGeo : isHatch ? hatchBodyGeo : sedanBodyGeo;
    const glassGeo = isSuv ? suvGlassGeo : isHatch ? hatchGlassGeo : sedanGlassGeo;
    const pillarPositions = isSuv ? [-0.08, 0.88] : isHatch ? [-0.02, 0.86] : [0.08, 0.78];

    const primaryParts: THREE.BufferGeometry[] = [bodyGeo];
    const grilleParts: THREE.BufferGeometry[] = [];
    const chromeParts: THREE.BufferGeometry[] = [
      makeBox(bodyWidth * 0.46, 0.035, 0.03, 0, isSuv ? 0.73 : 0.6, -bodyLen * 0.5 - 0.025),
    ];
    for (const pz of pillarPositions) {
      grilleParts.push(makeBox(bodyWidth + 0.045, isSuv ? 0.5 : 0.42, 0.075, 0, isSuv ? 1.38 : 1.15, pz));
    }
    grilleParts.push(makeBox(bodyWidth * 0.5, 0.22, 0.05, 0, isSuv ? 0.68 : 0.56, -bodyLen * 0.5 - 0.01));

    for (const mx of [-bodyWidth * 0.54, bodyWidth * 0.54]) {
      const mY = isSuv ? 1.12 : 0.94;
      const mZ = isHatch ? -0.45 : -0.58;
      grilleParts.push(makeBox(0.09, 0.03, 0.035, mx + (mx > 0 ? -0.05 : 0.05), mY - 0.01, mZ + 0.02));
      primaryParts.push(makeBox(0.16, 0.095, 0.13, mx, mY, mZ));
    }
    for (const tx of [-bodyWidth * 0.505, bodyWidth * 0.505]) {
      grilleParts.push(makeBox(0.03, 0.055, wheelZ * 1.45, tx, isSuv ? 0.56 : 0.48, 0));
      chromeParts.push(
        makeBox(0.03, 0.035, 0.14, tx, isSuv ? 0.98 : 0.81, -0.18),
        makeBox(0.03, 0.035, 0.14, tx, isSuv ? 0.98 : 0.81, 0.56),
      );
    }
    if (isSuv) {
      chromeParts.push(
        makeBox(0.055, 0.055, 1.85, -0.58, 1.77, 0.42),
        makeBox(0.055, 0.055, 1.85, 0.58, 1.77, 0.42),
      );
    }
    grilleParts.push(
      makeBox(0.04, 0.06, 0.12, 0, isSuv ? 1.76 : 1.45, isSuv ? 1.15 : 0.68),
    );

    const hlParts: THREE.BufferGeometry[] = [];
    const indParts: THREE.BufferGeometry[] = [];
    const rlParts: THREE.BufferGeometry[] = [];
    for (const lx of [-bodyWidth * 0.34, bodyWidth * 0.34]) {
      const hlY = isSuv ? 0.72 : 0.61;
      const hlZ = -bodyLen * 0.5 - 0.01;
      grilleParts.push(makeBox(0.32, 0.16, 0.035, lx, hlY, hlZ));
      hlParts.push(
        makeBox(0.24, 0.13, 0.04, lx, hlY, hlZ - 0.012),
        makeBox(0.12, 0.06, 0.04, lx, hlY + (isSuv ? -0.34 : -0.24), hlZ - 0.02),
      );
      indParts.push(makeBox(0.07, 0.12, 0.04, lx + (lx > 0 ? 0.13 : -0.13), hlY, hlZ - 0.012));

      const tlY = isSuv ? 0.79 : 0.66;
      const tlZ = bodyLen * 0.5 + 0.02;
      rlParts.push(makeBox(0.3, 0.14, 0.05, lx, tlY, tlZ));
      indParts.push(makeBox(0.08, 0.06, 0.05, lx + (lx > 0 ? -0.1 : 0.1), tlY - 0.03, tlZ + 0.005));
    }

    const wScale: readonly [number, number, number] = isSuv
      ? [1.05, 1.12, 1.12]
      : [0.95, 0.96, 0.96];

    return {
      primaryGeo: mergeOpt(primaryParts)!,
      secondaryGeo: mergeOpt([
        makeBox(bodyWidth * 0.96, 0.22, 0.11, 0, 0.36, -bodyLen * 0.5 - 0.02),
        makeBox(bodyWidth * 0.96, 0.22, 0.11, 0, 0.38, bodyLen * 0.5 + 0.02),
      ]),
      glassGeo,
      grilleGeo: mergeOpt(grilleParts),
      chromeGeo: mergeOpt(chromeParts),
      wheelWellGeo: makeBox(bodyWidth * 0.78, 0.24, bodyLen * 0.8, 0, 0.38, 0),
      headlightGeo: mergeOpt(hlParts),
      indicatorGeo: mergeOpt(indParts),
      rearLampGeo: mergeOpt(rlParts),
      plateGeo: mergeOpt([
        makeBox(0.36, 0.085, 0.02, 0, 0.39, -bodyLen * 0.5 - 0.08),
        makeBox(0.36, 0.085, 0.02, 0, isSuv ? 0.64 : 0.52, bodyLen * 0.5 + 0.04),
      ]),
      wheels: [
        { pos: [-wheelX, wheelY, -wheelZ], scale: wScale, isFrontSteer: true },
        { pos: [wheelX, wheelY, -wheelZ], scale: wScale, isFrontSteer: true },
        { pos: [-wheelX, wheelY, wheelZ], scale: wScale, isFrontSteer: false },
        { pos: [wheelX, wheelY, wheelZ], scale: wScale, isFrontSteer: false },
      ],
    };
  };

  const bundles: Record<AnyVehicleKind, VehicleMergedBundle> = {
    bus: buildBusBundle(),
    truck: buildTruckBundle(),
    pickup: buildPickupBundle(),
    van: buildVanBundle(),
    auto: buildAutoBundle(),
    motorcycle: buildTwoWheelerBundle(false),
    scooter: buildTwoWheelerBundle(true),
    suv: buildCarBundle('suv'),
    sedan: buildCarBundle('sedan'),
    hatchback: buildCarBundle('hatchback'),
  };

  return {
    unitPlaneGeo,
    wheelGeo,
    rimGeo,
    steelRimGeo,
    smallWheelGeo,
    smallRimGeo,
    bundles,
    tireTexMap: tireTex.map,
    tireTexBump: tireTex.bump,
    tireMat,
    rimMat,
    steelRimMat,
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
    cargoMat,
    busBoardMat,
    truckTailMat,
    shadowTex,
    contactShadowMat,
    getPaintMat,
    dispose: () => {
      unitPlaneGeo.dispose();
      wheelGeo.dispose();
      rimGeo.dispose();
      steelRimGeo.dispose();
      smallWheelGeo.dispose();
      smallRimGeo.dispose();
      for (const b of Object.values(bundles)) {
        b.primaryGeo.dispose();
        b.secondaryGeo?.dispose();
        b.glassGeo?.dispose();
        b.grilleGeo?.dispose();
        b.chromeGeo?.dispose();
        b.wheelWellGeo?.dispose();
        b.headlightGeo?.dispose();
        b.indicatorGeo?.dispose();
        b.rearLampGeo?.dispose();
        b.plateGeo?.dispose();
        b.tarpGeo?.dispose();
        b.cargoGeo?.dispose();
        b.tireGeo?.dispose();
        b.busBoardGeo?.dispose();
        b.truckTailGeo?.dispose();
        b.riderTorsoGeo?.dispose();
        b.riderHelmetGeo?.dispose();
        b.riderVisorGeo?.dispose();
      }
      if (ownsTireTex) {
        tireTex.map.dispose();
        tireTex.bump.dispose();
      }
      tireMat.dispose();
      rimMat.dispose();
      steelRimMat.dispose();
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
      cargoMat.dispose();
      busBoardMat.dispose();
      truckTailMat.dispose();
      contactShadowMat.dispose();
      if (ownsTireTex) {
        shadowTex.dispose();
      }
      for (const m of pooledPaintMats.values()) m.dispose();
      pooledPaintMats.clear();
      onDisposeExtra?.();
    },
  };
}

const sharedVehiclePool: Record<
  'mobile' | 'desktop',
  { res: SharedVehicleResources; rawDispose: () => void; refs: number } | null
> = {
  mobile: null,
  desktop: null,
};

export function acquireSharedVehicleResources(isMobile: boolean): SharedVehicleResources {
  const key = isMobile ? 'mobile' : 'desktop';
  let entry = sharedVehiclePool[key];
  if (!entry) {
    const shadowHandle = acquireContactShadowTexture();
    const tireHandle = acquireTireTexture();
    const base = createSharedVehicleResources(
      shadowHandle.texture,
      isMobile,
      () => {
        tireHandle.release();
        shadowHandle.release();
      },
      { map: tireHandle.map, bump: tireHandle.bump },
    );
    const rawDispose = base.dispose;
    entry = {
      res: {
        ...base,
        dispose: () => {
          // Each handle below decrements once per acquireSharedVehicleResources call
        },
      },
      rawDispose,
      refs: 0,
    };
    sharedVehiclePool[key] = entry;
  }
  const activeEntry = entry;
  activeEntry.refs += 1;
  let released = false;
  return {
    ...activeEntry.res,
    dispose: () => {
      if (released) return;
      released = true;
      activeEntry.refs -= 1;
      if (activeEntry.refs <= 0) {
        activeEntry.rawDispose();
        if (sharedVehiclePool[key] === activeEntry) {
          sharedVehiclePool[key] = null;
        }
      }
    },
  };
}

function WheelAssembly({
  pos,
  scale,
  isSmall,
  isSteel,
  isRight,
  shared,
  registerSteer,
  registerSpin,
}: {
  pos: readonly [number, number, number];
  scale?: readonly [number, number, number];
  isSmall?: boolean;
  isSteel?: boolean;
  isRight?: boolean;
  shared: SharedVehicleResources;
  registerSteer?: (g: THREE.Group | null) => void;
  registerSpin?: (g: THREE.Group | null) => void;
}) {
  const tireGeo = isSmall ? shared.smallWheelGeo : shared.wheelGeo;
  const rimGeo = isSmall ? shared.smallRimGeo : isSteel ? shared.steelRimGeo : shared.rimGeo;
  const rimMaterial = isSteel ? shared.steelRimMat : shared.rimMat;

  return (
    <group position={pos} scale={scale} ref={registerSteer}>
      <group ref={registerSpin}>
        <mesh geometry={tireGeo} material={shared.tireMat} castShadow />
        <group rotation={[0, isRight ? 0 : Math.PI, 0]}>
          <mesh geometry={rimGeo} material={rimMaterial} />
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
  const isGlossy =
    kind === 'sedan' ||
    kind === 'suv' ||
    kind === 'hatchback' ||
    kind === 'van' ||
    kind === 'pickup';
  const primaryMat = shared.getPaintMat(primaryColor, isGlossy);
  const secondaryMat = shared.getPaintMat(secondaryColor, false);
  const rearLampMat = brakeMat ?? shared.taillightMat;
  const b = shared.bundles[kind];

  return (
    <group>
      <mesh
        ref={registerShadow}
        geometry={shared.unitPlaneGeo}
        material={shared.contactShadowMat}
        position={[0, 0.03, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[shadowSize[0], shadowSize[1], 1]}
        renderOrder={1}
      />

      <group ref={registerBody}>
        <mesh geometry={b.primaryGeo} material={primaryMat} castShadow receiveShadow />
        {b.secondaryGeo && (
          <mesh
            geometry={b.secondaryGeo}
            material={secondaryMat}
            castShadow={b.secondaryCastShadow}
            receiveShadow={b.secondaryReceiveShadow}
          />
        )}
        {b.glassGeo && <mesh geometry={b.glassGeo} material={shared.glassMat} />}
        {b.grilleGeo && (
          <mesh
            geometry={b.grilleGeo}
            material={shared.grilleMat}
            castShadow={b.grilleCastShadow}
          />
        )}
        {b.chromeGeo && (
          <mesh
            geometry={b.chromeGeo}
            material={shared.chromeMat}
            castShadow={b.chromeCastShadow}
          />
        )}
        {b.wheelWellGeo && <mesh geometry={b.wheelWellGeo} material={shared.wheelWellMat} />}
        {b.headlightGeo && <mesh geometry={b.headlightGeo} material={shared.headlightMat} />}
        {b.indicatorGeo && <mesh geometry={b.indicatorGeo} material={shared.indicatorMat} />}
        {b.rearLampGeo && <mesh geometry={b.rearLampGeo} material={rearLampMat} />}
        {b.plateGeo && <mesh geometry={b.plateGeo} material={shared.plateMat} />}
        {b.tarpGeo && (
          <mesh
            geometry={b.tarpGeo}
            material={shared.tarpMat}
            castShadow={b.tarpCastShadow}
            receiveShadow={b.tarpReceiveShadow}
          />
        )}
        {b.cargoGeo && <mesh geometry={b.cargoGeo} material={shared.cargoMat} castShadow />}
        {b.tireGeo && <mesh geometry={b.tireGeo} material={shared.tireMat} castShadow />}
        {b.busBoardGeo && <mesh geometry={b.busBoardGeo} material={shared.busBoardMat} />}
        {b.truckTailGeo && <mesh geometry={b.truckTailGeo} material={shared.truckTailMat} />}
        {withRider && b.riderTorsoGeo && (
          <mesh geometry={b.riderTorsoGeo} material={secondaryMat} castShadow />
        )}
        {withRider && b.riderHelmetGeo && (
          <mesh geometry={b.riderHelmetGeo} material={shared.riderMat} castShadow />
        )}
        {withRider && b.riderVisorGeo && (
          <mesh geometry={b.riderVisorGeo} material={shared.glassMat} />
        )}
      </group>

      {b.wheels.map((w, idx) => (
        <WheelAssembly
          key={idx}
          pos={w.pos}
          scale={w.scale}
          isSmall={w.isSmall}
          isSteel={w.isSteel}
          isRight={w.pos[0] > 0}
          shared={shared}
          registerSteer={
            w.isFrontSteer && registerWheelSteer
              ? (g) => registerWheelSteer(idx, g)
              : undefined
          }
          registerSpin={
            registerWheelSpin ? (g) => registerWheelSpin(idx, g) : undefined
          }
        />
      ))}
    </group>
  );
}
