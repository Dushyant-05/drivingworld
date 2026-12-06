import RAPIER from '@dimforge/rapier3d-compat';
import {
  getRoadPhysicsBuffers,
  getRoadVergePhysicsBuffers,
  getWorldPropsData,
} from '@/src/world/worldData';
import { createDirtTrailQueryResult, getDirtTrailNetwork } from '@/src/world/dirtTrails';
import { createRoadQueryResult, roadSpline } from '@/src/world/roadSpline';
import { getBaseLandscapeHeight } from '@/src/world/terrainMath';
import {
  WORLD_BOUNDS,
  buildGuardrailColliderData,
  buildMedianColliderData,
  buildTerrainChunkPhysicsBuffers,
  getSpeedBreakerPlacements,
  getTerrainChunkCoords,
} from '@/src/world/terrainGeometry';

let rapierInitPromise: Promise<typeof RAPIER> | null = null;

export async function ensureRapierInitialized(): Promise<typeof RAPIER> {
  if (!rapierInitPromise) {
    rapierInitPromise = RAPIER.init().then(() => RAPIER);
  }
  return rapierInitPromise;
}

export interface PhysicsEnvironment {
  rapier: typeof RAPIER;
  world: RAPIER.World;
  roadCollider: RAPIER.Collider;
  vergeCollider: RAPIER.Collider;
  guardrailCollider: RAPIER.Collider;
  medianCollider: RAPIER.Collider;
  softObstacleHandles: Set<number>;
  groundHandles: Set<number>;
  syncTerrainChunks: (x: number, z: number, immediate?: boolean) => void;
  syncBackgroundColliders: (batchSize?: number) => boolean;
  dispose: () => void;
}

function yawToQuat(yaw: number): { x: number; y: number; z: number; w: number } {
  const half = yaw * 0.5;
  return { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
}

function rotateLocalXZ(
  origin: [number, number, number],
  yaw: number,
  lx: number,
  ly: number,
  lz: number,
): [number, number, number] {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [
    origin[0] + lx * c + lz * s,
    origin[1] + ly,
    origin[2] - lx * s + lz * c,
  ];
}

export async function createPhysicsWorld(
  terrainSegs = 72,
  onStageChange?: (stage: string) => void,
): Promise<PhysicsEnvironment> {
  onStageChange?.('INITIALIZING PHYSICS ENGINE…');
  const rapier = await ensureRapierInitialized();
  const world = new rapier.World({ x: 0.0, y: -9.81, z: 0.0 });
  world.timestep = 1 / 120;
  world.numSolverIterations = 8;

  onStageChange?.('BUILDING ROADS & TERRAIN…');
  // Road surface TriMesh (2-lane, 4-lane NH, town, rural, junction aprons, forecourts & town streets)
  const roadData = getRoadPhysicsBuffers();
  const roadDesc = rapier.ColliderDesc.trimesh(
    roadData.physicsVertices,
    roadData.physicsIndices,
  )
    .setFriction(0.95)
    .setRestitution(0.0);
  const roadCollider = world.createCollider(roadDesc);

  // Gravel road verge TriMesh matching MountainRoad vergeGeo 1:1
  const vergeData = getRoadVergePhysicsBuffers();
  const vergeDesc = rapier.ColliderDesc.trimesh(
    vergeData.vertices,
    vergeData.indices,
  )
    .setFriction(0.80)
    .setRestitution(0.0);
  const vergeCollider = world.createCollider(vergeDesc);

  const groundHandles = new Set<number>([roadCollider.handle, vergeCollider.handle]);

  // Exact 72x72 Chunked Terrain Colliders matching TerrainMesh 1:1 (active 3x3 = 1200m x 1200m around vehicle)
  const PHYS_CHUNK_RADIUS = 1;
  const MAX_CACHED_PHYS_CHUNKS = 20;
  const chunkColliders = new Map<string, RAPIER.Collider>();
  let lastPhysChunk: [number, number] | null = null;
  let hasPendingChunks = false;

  const syncTerrainChunks = (x: number, z: number, immediate = false) => {
    const [pcx, pcz] = getTerrainChunkCoords(x, z);
    if (
      !immediate &&
      !hasPendingChunks &&
      lastPhysChunk &&
      lastPhysChunk[0] === pcx &&
      lastPhysChunk[1] === pcz
    ) {
      return;
    }
    lastPhysChunk = [pcx, pcz];

    const maxC = WORLD_BOUNDS.chunksPerAxis - 1;
    const activeKeys = new Set<string>();
    const missingChunks: { cx: number; cz: number; distSq: number }[] = [];
    let topologyChanged = false;

    for (let dz = -PHYS_CHUNK_RADIUS; dz <= PHYS_CHUNK_RADIUS; dz++) {
      for (let dx = -PHYS_CHUNK_RADIUS; dx <= PHYS_CHUNK_RADIUS; dx++) {
        const cx = pcx + dx;
        const cz = pcz + dz;
        if (cx < 0 || cx > maxC || cz < 0 || cz > maxC) continue;
        const key = `${cx}_${cz}`;
        activeKeys.add(key);

        const col = chunkColliders.get(key);
        if (col) {
          // Refresh LRU order
          chunkColliders.delete(key);
          chunkColliders.set(key, col);
          if (!col.isEnabled()) {
            col.setEnabled(true);
            topologyChanged = true;
          }
          groundHandles.add(col.handle);
        } else {
          missingChunks.push({ cx, cz, distSq: dx * dx + dz * dz });
        }
      }
    }

    if (missingChunks.length > 0) {
      missingChunks.sort((a, b) => a.distSq - b.distSq);
      const buildCount = immediate ? missingChunks.length : 1;
      for (let i = 0; i < buildCount; i++) {
        const { cx, cz } = missingChunks[i];
        const key = `${cx}_${cz}`;
        const { vertices, indices } = buildTerrainChunkPhysicsBuffers(
          cx,
          cz,
          terrainSegs,
        );
        const desc = rapier.ColliderDesc.trimesh(vertices, indices)
          .setFriction(0.78)
          .setRestitution(0.0);
        const newCol = world.createCollider(desc);
        chunkColliders.set(key, newCol);
        groundHandles.add(newCol.handle);
        topologyChanged = true;
      }
      hasPendingChunks = !immediate && missingChunks.length > 1;
    } else {
      hasPendingChunks = false;
    }

    for (const [key, col] of chunkColliders.entries()) {
      if (!activeKeys.has(key) && col.isEnabled()) {
        col.setEnabled(false);
        groundHandles.delete(col.handle);
        topologyChanged = true;
      }
    }

    while (chunkColliders.size > MAX_CACHED_PHYS_CHUNKS) {
      const oldestKey = chunkColliders.keys().next().value;
      if (!oldestKey || activeKeys.has(oldestKey)) break;
      const oldCol = chunkColliders.get(oldestKey);
      if (oldCol) {
        groundHandles.delete(oldCol.handle);
        world.removeCollider(oldCol, false);
        topologyChanged = true;
      }
      chunkColliders.delete(oldestKey);
    }

    if (topologyChanged) {
      const prevDt = world.timestep;
      world.timestep = 0;
      world.step();
      world.timestep = prevDt;
    }
  };

  // Pre-warm initial 3x3 terrain chunks around spawn
  const initSpawn = roadSpline.getSpawnTransform(0);
  syncTerrainChunks(initSpawn.position[0], initSpawn.position[2], true);

  onStageChange?.('PREPARING STARTING AREA…');

  // Guardrail barrier walls (smooth deflection, zero restitution bounce)
  const railData = buildGuardrailColliderData();
  const railDesc = rapier.ColliderDesc.trimesh(railData.vertices, railData.indices)
    .setFriction(0.14)
    .setFrictionCombineRule(rapier.CoefficientCombineRule.Min)
    .setRestitution(0.0)
    .setRestitutionCombineRule(rapier.CoefficientCombineRule.Min);
  const guardrailCollider = world.createCollider(railDesc);

  // Region C Concrete Median Divider (with tapered closed bullnose ends, zero bounce)
  const medianData = buildMedianColliderData();
  const medianDesc = rapier.ColliderDesc.trimesh(
    medianData.vertices,
    medianData.indices,
  )
    .setFriction(0.14)
    .setFrictionCombineRule(rapier.CoefficientCombineRule.Min)
    .setRestitution(0.0)
    .setRestitutionCombineRule(rapier.CoefficientCombineRule.Min);
  const medianCollider = world.createCollider(medianDesc);

  // Region D & Toll Plaza approach gentle speed breakers
  const breakers = getSpeedBreakerPlacements();
  for (const sb of breakers) {
    const sbDesc = rapier.ColliderDesc.roundCuboid(
      sb.halfExtents[0],
      sb.halfExtents[1],
      sb.halfExtents[2],
      0.025,
    )
      .setTranslation(sb.position[0], sb.position[1], sb.position[2])
      .setRotation({
        x: sb.quaternion[0],
        y: sb.quaternion[1],
        z: sb.quaternion[2],
        w: sb.quaternion[3],
      })
      .setFriction(0.9)
      .setRestitution(0.0);
    const sbCol = world.createCollider(sbDesc);
    groundHandles.add(sbCol.handle);
  }

  // Static World Obstacle Colliders: Priority 1 (<=700m from spawn) built now; outer colliders streamed in background
  const spawnX = initSpawn.position[0];
  const spawnZ = initSpawn.position[2];
  const PRIORITY_RADIUS_SQ = 700 * 700;
  const isNearSpawn = (x: number, z: number) => {
    const dx = x - spawnX;
    const dz = z - spawnZ;
    return dx * dx + dz * dz <= PRIORITY_RADIUS_SQ;
  };

  type DeferredColliderJob =
    | {
        kind: 'cyl';
        x: number;
        yBase: number;
        z: number;
        halfH: number;
        radius: number;
        friction: number;
        isSoftSensor: boolean;
      }
    | {
        kind: 'box';
        x: number;
        yCenter: number;
        z: number;
        hx: number;
        hy: number;
        hz: number;
        yaw: number;
        friction: number;
      };

  const deferredJobs: DeferredColliderJob[] = [];

  const worldProps = getWorldPropsData();
  const softObstacleHandles = new Set<number>();

  const addCylinderColliderNow = (
    x: number,
    yBase: number,
    z: number,
    halfH: number,
    radius: number,
    friction = 0.25,
    isSoftSensor = false,
  ) => {
    const desc = rapier.ColliderDesc.cylinder(halfH, radius)
      .setTranslation(x, yBase + halfH - 0.15, z)
      .setFriction(friction)
      .setFrictionCombineRule(rapier.CoefficientCombineRule.Min)
      .setRestitution(0.0)
      .setRestitutionCombineRule(rapier.CoefficientCombineRule.Min);
    if (isSoftSensor) {
      desc.setSensor(true);
    }
    const col = world.createCollider(desc);
    if (isSoftSensor) {
      softObstacleHandles.add(col.handle);
    }
  };

  const addBoxColliderNow = (
    x: number,
    yCenter: number,
    z: number,
    hx: number,
    hy: number,
    hz: number,
    yaw: number,
    friction = 0.25,
  ) => {
    const desc = rapier.ColliderDesc.cuboid(hx, hy, hz)
      .setTranslation(x, yCenter, z)
      .setRotation(yawToQuat(yaw))
      .setFriction(friction)
      .setFrictionCombineRule(rapier.CoefficientCombineRule.Min)
      .setRestitution(0.0)
      .setRestitutionCombineRule(rapier.CoefficientCombineRule.Min);
    world.createCollider(desc);
  };

  const addCylinderCollider = (
    x: number,
    yBase: number,
    z: number,
    halfH: number,
    radius: number,
    friction = 0.25,
    isSoftSensor = false,
  ) => {
    if (isNearSpawn(x, z)) {
      addCylinderColliderNow(x, yBase, z, halfH, radius, friction, isSoftSensor);
    } else {
      deferredJobs.push({ kind: 'cyl', x, yBase, z, halfH, radius, friction, isSoftSensor });
    }
  };

  const addBoxCollider = (
    x: number,
    yCenter: number,
    z: number,
    hx: number,
    hy: number,
    hz: number,
    yaw: number,
    friction = 0.25,
  ) => {
    if (isNearSpawn(x, z)) {
      addBoxColliderNow(x, yCenter, z, hx, hy, hz, yaw, friction);
    } else {
      deferredJobs.push({ kind: 'box', x, yCenter, z, hx, hy, hz, yaw, friction });
    }
  };

  // 1. Tree trunks & bamboo clumps near paved roads, dirt trails & accessible off-road foothills
  const treeGroups: { items: { position: [number, number, number]; scale: number }[]; baseR: number }[] = [
    { items: worldProps.broadleafTrees, baseR: 0.42 },
    { items: worldProps.broadleafSpreadTrees, baseR: 0.45 },
    { items: worldProps.jungleCanopyTrees, baseR: 0.48 },
    { items: worldProps.albiziaShadeTrees, baseR: 0.34 },
    { items: worldProps.hillTrees, baseR: 0.34 },
    { items: worldProps.hillPineTrees, baseR: 0.32 },
    { items: worldProps.spruceTrees, baseR: 0.32 },
    { items: worldProps.mountainFirTrees, baseR: 0.34 },
    { items: worldProps.betelPalms, baseR: 0.18 },
    { items: worldProps.coconutPalms, baseR: 0.24 },
    { items: worldProps.bambooClumps, baseR: 0.40 },
  ];
  const rqScratch = createRoadQueryResult();
  const dirtTrails = getDirtTrailNetwork(getBaseLandscapeHeight);
  const tqScratch = createDirtTrailQueryResult();

  for (const grp of treeGroups) {
    for (const item of grp.items) {
      const rq = roadSpline.queryXZInto(item.position[0], item.position[2], rqScratch);
      const tq = dirtTrails.queryXZInto(item.position[0], item.position[2], tqScratch);
      if (rq.distance > rq.halfWidth + 135 && tq.distance > 42) continue;
      addCylinderCollider(
        item.position[0],
        item.position[1],
        item.position[2],
        2.6,
        Math.max(0.16, grp.baseR * item.scale),
        0.32,
      );
    }
  }

  // 2. Granite boulders & exposed rock outcrops near drivable roads, dirt trails & accessible mountain slopes
  for (const rock of worldProps.rocks) {
    const rq = roadSpline.queryXZInto(rock.position[0], rock.position[2], rqScratch);
    const tq = dirtTrails.queryXZInto(rock.position[0], rock.position[2], tqScratch);
    if (rq.distance > rq.halfWidth + 145 && tq.distance > 48) continue;
    const rad = Math.max(0.5, (rock.scale[0] + rock.scale[2]) * 0.42);
    const halfH = Math.max(1.2, rock.scale[1] * 0.95);
    addCylinderCollider(rock.position[0], rock.position[1], rock.position[2], halfH, rad, 0.38);
  }
  for (const outcrop of worldProps.rockOutcrops) {
    const rq = roadSpline.queryXZInto(outcrop.position[0], outcrop.position[2], rqScratch);
    const tq = dirtTrails.queryXZInto(outcrop.position[0], outcrop.position[2], tqScratch);
    if (rq.distance > rq.halfWidth + 145 && tq.distance > 48) continue;
    const rad = Math.max(0.8, (outcrop.scale[0] + outcrop.scale[2]) * 0.36);
    const halfH = Math.max(1.2, outcrop.scale[1] * 0.85);
    addCylinderCollider(outcrop.position[0], outcrop.position[1], outcrop.position[2], halfH, rad, 0.42);
  }

  // 3. Roadside Buildings, Houses, Tea Estate Architecture, Temples, Viewpoints, Bus Stops, Stalls & Billboards
  for (const st of worldProps.structures) {
    const sc = st.scale;
    const [px, py, pz] = st.position;
    if (st.kind === 'assam-house' || st.kind === 'modern-rural-house') {
      addBoxCollider(px, py + 1.9, pz, 3.8 * sc, 2.0, 3.0 * sc, st.rotationY, 0.28);
    } else if (st.kind === 'mountain-cabin') {
      addBoxCollider(px, py + 1.85, pz, 3.3 * sc, 2.0, 2.65 * sc, st.rotationY, 0.28);
    } else if (st.kind === 'himalayan-house') {
      addBoxCollider(px, py + 2.0, pz, 3.8 * sc, 2.2, 3.0 * sc, st.rotationY, 0.28);
    } else if (st.kind === 'village-hall') {
      addBoxCollider(px, py + 2.1, pz, 6.4 * sc, 2.2, 3.9 * sc, st.rotationY, 0.28);
    } else if (st.kind === 'utility-shed') {
      addBoxCollider(px, py + 1.25, pz, 2.0 * sc, 1.35, 1.65 * sc, st.rotationY, 0.28);
    } else if (st.kind === 'bridgeside-hut') {
      addBoxCollider(px, py + 1.35, pz, 1.9 * sc, 1.45, 1.65 * sc, st.rotationY, 0.28);
    } else if (st.kind === 'water-tower') {
      for (const [lx, lz] of [
        [-1.35 * sc, -1.35 * sc],
        [1.35 * sc, -1.35 * sc],
        [-1.35 * sc, 1.35 * sc],
        [1.35 * sc, 1.35 * sc],
      ]) {
        const p = rotateLocalXZ(st.position, st.rotationY, lx, 0, lz);
        addCylinderCollider(p[0], p[1], p[2], 3.1, 0.24 * sc, 0.25);
      }
    } else if (st.kind === 'rest-stop') {
      addBoxCollider(px, py + 1.3, pz, 2.45 * sc, 1.4, 1.55 * sc, st.rotationY, 0.25);
    } else if (st.kind === 'info-board') {
      addBoxCollider(px, py + 1.25, pz, 1.35 * sc, 1.3, 0.35 * sc, st.rotationY, 0.22);
    } else if (st.kind === 'tea-factory') {
      addBoxCollider(px, py + 3.0, pz, 8.2 * sc, 3.1, 4.8 * sc, st.rotationY, 0.28);
    } else if (st.kind === 'tea-bungalow') {
      addBoxCollider(px, py + 2.3, pz, 5.5 * sc, 2.4, 4.2 * sc, st.rotationY, 0.28);
    } else if (st.kind === 'bhoral') {
      addCylinderCollider(px, py, pz, 1.5, 1.15 * sc, 0.28);
    } else if (st.kind === 'tea-gate') {
      for (const lx of [-7.6, 7.6]) {
        const p = rotateLocalXZ(st.position, st.rotationY, lx, 2.7, 0);
        addBoxCollider(p[0], p[1], p[2], 0.72, 2.8, 0.72, st.rotationY, 0.25);
      }
    } else if (st.kind === 'town-building') {
      const floors = 2 + (st.variant % 3);
      const halfH = floors * 1.55;
      const w = (6.6 + (st.variant % 3) * 1.15) * 0.5 * sc;
      const d = (5.8 + ((st.variant >> 1) % 2) * 0.9) * 0.5 * sc;
      addBoxCollider(px, py + halfH, pz, w, halfH + 0.1, d, st.rotationY, 0.28);
    } else if (st.kind === 'temple') {
      addBoxCollider(px, py + 2.1, pz, 2.75 * sc, 2.2, 2.75 * sc, st.rotationY, 0.3);
    } else if (st.kind === 'viewpoint') {
      addBoxCollider(px, py + 1.4, pz, 4.25 * sc, 1.5, 2.6 * sc, st.rotationY, 0.3);
    } else if (st.kind === 'bus-stop') {
      addBoxCollider(px, py + 1.25, pz, 2.4 * sc, 1.35, 1.05 * sc, st.rotationY, 0.25);
    } else if (
      st.kind === 'tea-stall' ||
      st.kind === 'fruit-vendor' ||
      st.kind === 'kirana-shop' ||
      st.kind === 'market-stall'
    ) {
      addBoxCollider(px, py + 1.3, pz, 1.75 * sc, 1.35, 1.18 * sc, st.rotationY, 0.28);
    } else if (st.kind === 'billboard') {
      for (const lx of [-2.4, 2.4]) {
        const p = rotateLocalXZ(st.position, st.rotationY, lx, 0, 0);
        addCylinderCollider(p[0], p[1], p[2], 2.8, 0.20, 0.25);
      }
    }
  }

  // 3a. Stone courtyard boundary walls
  for (const bw of worldProps.boundaryWalls) {
    addBoxCollider(
      bw.position[0],
      bw.position[1],
      bw.position[2],
      bw.width * 0.5,
      bw.height * 0.5 + 0.1,
      bw.length * 0.5,
      bw.rotationY,
      0.24,
    );
  }

  // 3b. Parked Vehicles near Petrol Pump, Highway Dhaba, Tea Factory, Town & Village Roadside
  for (const pv of worldProps.parkedVehicles) {
    const [hx, hy, hz] =
      pv.kind === 'truck'
        ? [1.16, 1.4, 3.7]
        : pv.kind === 'suv'
          ? [0.95, 0.9, 2.22]
          : pv.kind === 'sedan'
            ? [0.89, 0.76, 2.14]
            : pv.kind === 'hatchback'
              ? [0.84, 0.76, 1.8]
              : pv.kind === 'auto'
                ? [0.68, 0.85, 1.25]
                : [0.34, 0.56, 0.82];
    addBoxCollider(
      pv.position[0],
      pv.position[1] + hy,
      pv.position[2],
      hx,
      hy,
      hz,
      pv.rotationY,
      0.22,
    );
  }

  // 4. Hero Landmarks: NHAI Toll Plaza Islands, Petrol Pump, Highway Dhaba
  const { tollPlaza, petrolPump, highwayDhaba } = worldProps;
  for (const ix of [-9.6, -4.8, 0, 4.8, 9.6]) {
    const p = rotateLocalXZ(tollPlaza.position, tollPlaza.rotationY, ix, 1.5, 0);
    addBoxCollider(p[0], p[1], p[2], 0.56, 1.65, 5.75, tollPlaza.rotationY, 0.16);
  }

  for (const [cx, cz] of [
    [-5.2, -2.4],
    [5.2, -2.4],
    [-5.2, 2.4],
    [5.2, 2.4],
  ]) {
    const p = rotateLocalXZ(petrolPump.position, petrolPump.rotationY, cx, 0, cz);
    addCylinderCollider(p[0], p[1], p[2], 2.6, 0.28, 0.2);
  }
  for (const dx of [-3.2, 3.2]) {
    const p = rotateLocalXZ(petrolPump.position, petrolPump.rotationY, dx, 1.2, 0);
    addBoxCollider(p[0], p[1], p[2], 0.72, 1.3, 2.1, petrolPump.rotationY, 0.22);
  }
  {
    const officeP = rotateLocalXZ(petrolPump.position, petrolPump.rotationY, 0, 1.8, -5.2);
    addBoxCollider(officeP[0], officeP[1], officeP[2], 4.7, 1.9, 1.7, petrolPump.rotationY, 0.28);
    const pylonP = rotateLocalXZ(petrolPump.position, petrolPump.rotationY, 7.4, 2.4, 4.8);
    addBoxCollider(pylonP[0], pylonP[1], pylonP[2], 0.7, 2.6, 0.28, petrolPump.rotationY, 0.25);
  }

  {
    const hallP = rotateLocalXZ(highwayDhaba.position, highwayDhaba.rotationY, 0, 1.75, -2.5);
    addBoxCollider(hallP[0], hallP[1], hallP[2], 5.6, 1.9, 1.15, highwayDhaba.rotationY, 0.28);
    for (const px of [-5.2, -1.8, 1.8, 5.2]) {
      const colP = rotateLocalXZ(highwayDhaba.position, highwayDhaba.rotationY, px, 0, 2.8);
      addCylinderCollider(colP[0], colP[1], colP[2], 1.7, 0.18, 0.25);
    }
  }

  // 5. Electric poles, gantry stanchions, and soft roadside signs/milestones
  for (const ep of worldProps.electricPoles) {
    addCylinderCollider(ep.position[0], ep.position[1], ep.position[2], 3.4, 0.18, 0.22);
  }

  for (const sign of worldProps.signs) {
    if (sign.isGantry) {
      for (const lx of [-10.4, 10.4]) {
        const p = rotateLocalXZ(sign.position, sign.rotationY, lx, 0, 0);
        addCylinderCollider(p[0], p[1], p[2], 3.5, 0.26, 0.2);
      }
    } else {
      // Small roadside signpost: sensor obstacle so hitting it gently scrubs speed without launching the car
      addCylinderCollider(sign.position[0], sign.position[1], sign.position[2], 1.4, 0.22, 0.1, true);
    }
  }

  for (const ms of worldProps.milestones) {
    // Small roadside milestone: soft sensor obstacle (gentle thud/scrub, never launches the car)
    addCylinderCollider(ms.position[0], ms.position[1], ms.position[2], 0.9, 0.26, 0.1, true);
  }

  // 6. Bridge support piers under river & stream bridges
  for (const pier of worldProps.bridgePiers) {
    for (const px of [-pier.width * 0.34, pier.width * 0.34]) {
      const p = rotateLocalXZ(pier.position, pier.rotationY, px, 0, 0);
      addCylinderCollider(p[0], p[1] - pier.height * 0.5, p[2], pier.height * 0.5, 0.65, 0.28);
    }
  }

  // Hero landmarks, bridge piers, and perimeter walls should always be built synchronously cleanly
  const addSyncBox = addBoxColliderNow;
  void addSyncBox;

  // 7. Outer Valley Basin Perimeter Containment Walls (prevents falling off 3.2km terrain edge)
  const edgeInset = 24;
  const halfWorld = WORLD_BOUNDS.size * 0.5;
  const centerX = (WORLD_BOUNDS.minX + WORLD_BOUNDS.maxX) * 0.5;
  const centerZ = (WORLD_BOUNDS.minZ + WORLD_BOUNDS.maxZ) * 0.5;
  addBoxColliderNow(WORLD_BOUNDS.minX + edgeInset, 80, centerZ, 2, 160, halfWorld, 0, 0.12);
  addBoxColliderNow(WORLD_BOUNDS.maxX - edgeInset, 80, centerZ, 2, 160, halfWorld, 0, 0.12);
  addBoxColliderNow(centerX, 80, WORLD_BOUNDS.minZ + edgeInset, halfWorld, 160, 2, 0, 0.12);
  addBoxColliderNow(centerX, 80, WORLD_BOUNDS.maxZ - edgeInset, halfWorld, 160, 2, 0, 0.12);

  // Populate Rapier query pipeline immediately so frame-0 wheel raycasts never miss
  world.step();

  let deferredCursor = 0;
  let disposed = false;

  const syncBackgroundColliders = (batchSize = 120): boolean => {
    if (disposed || deferredCursor >= deferredJobs.length) {
      return true;
    }
    const end = Math.min(deferredJobs.length, deferredCursor + batchSize);
    for (; deferredCursor < end; deferredCursor++) {
      const job = deferredJobs[deferredCursor];
      if (job.kind === 'cyl') {
        addCylinderColliderNow(
          job.x,
          job.yBase,
          job.z,
          job.halfH,
          job.radius,
          job.friction,
          job.isSoftSensor,
        );
      } else {
        addBoxColliderNow(
          job.x,
          job.yCenter,
          job.z,
          job.hx,
          job.hy,
          job.hz,
          job.yaw,
          job.friction,
        );
      }
    }
    return deferredCursor >= deferredJobs.length;
  };

  return {
    rapier,
    world,
    roadCollider,
    vergeCollider,
    guardrailCollider,
    medianCollider,
    softObstacleHandles,
    groundHandles,
    syncTerrainChunks,
    syncBackgroundColliders,
    dispose: () => {
      disposed = true;
      chunkColliders.clear();
      world.free();
    },
  };
}
