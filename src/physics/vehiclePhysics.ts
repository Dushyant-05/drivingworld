import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { createRoadQueryResult, roadSpline } from '@/src/world/roadSpline';
import {
  createTerrainSample,
  getTerrainHeight,
  getTerrainSlope,
  sampleTerrainInto,
} from '@/src/world/terrainMath';
import type {
  ControlInputs,
  GearboxState,
  VehicleTelemetry,
  WheelTelemetry,
} from '@/src/types/game';

const CHASSIS_MASS = 1720;
const YAW_INERTIA = 2650;
const WHEEL_RADIUS = 0.39;
const SUSPENSION_REST = 0.28;
const SUSPENSION_STIFFNESS = 29000;
const SUSPENSION_BUMP_DAMPING = 3750;
const SUSPENSION_REBOUND_DAMPING = 5200;
const ANTI_ROLL_STIFFNESS = 10800;
const MAX_SUSPENSION_FORCE = 25000;
const EQ_COMPRESSION = 0.145;
const EQ_SUSP_OFFSET = -0.135;

// Mahindra MM540 wheel local offsets relative to chassis origin (local forward is -Z, +X right)
const WHEEL_MOUNTS: readonly [number, number, number][] = [
  [-0.76, 0.36, -1.19], // FL
  [0.76, 0.36, -1.19],  // FR
  [-0.76, 0.36, 1.19],  // RL
  [0.76, 0.36, 1.19],   // RR
];

// Contact patch Y offset relative to chassis origin (~0.30m below COM at y=0.25 -> natural dive, squat, roll)
const CONTACT_PATCH_LOCAL_Y = -0.05;

const GEAR_RATIOS = [3.78, 2.26, 1.48, 1.04, 0.79];
const FINAL_DRIVE = 4.10;
const IDLE_RPM = 800;
const REDLINE_RPM = 5200;

// Reusable scratch math objects (zero GC in physics loop)
const _quat = new THREE.Quaternion();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _wheelWorldPos = new THREE.Vector3();
const _wheelForward = new THREE.Vector3();
const _wheelRight = new THREE.Vector3();
const _contactPoint = new THREE.Vector3();
const _forceVec = new THREE.Vector3();
const _interpPos = new THREE.Vector3();
const _interpQuat = new THREE.Quaternion();

// Critically damped 2nd-order actuator with velocity clamping for jerk-free S-curve transitions
function smoothCriticallyDamped(
  current: number,
  velocity: number,
  target: number,
  omega: number,
  dt: number,
  maxSpeed = Infinity,
): [number, number] {
  const diff = target - current;
  if (Math.abs(diff) < 1e-6 && Math.abs(velocity) < 1e-5) {
    return [target, 0];
  }
  const change = -diff;
  const maxDelta = maxSpeed < Infinity ? maxSpeed * (2 / omega) : Infinity;
  const clampedChange =
    maxDelta < Infinity
      ? THREE.MathUtils.clamp(change, -maxDelta, maxDelta)
      : change;
  const tempTarget = current - clampedChange;
  const temp = (velocity + omega * clampedChange) * dt;
  const decay = Math.exp(-omega * dt);
  let newVelocity = (velocity - omega * temp) * decay;
  let newValue = tempTarget + (clampedChange + temp) * decay;

  // Prevent overshoot past target
  if (Math.abs(diff) > 1e-6 && (diff > 0) === (newValue > target)) {
    newValue = target;
    newVelocity = 0;
  }
  return [newValue, newVelocity];
}

export class RapierSportsCarController {
  public readonly chassisBody: RAPIER.RigidBody;
  public readonly chassisCollider: RAPIER.Collider;
  private readonly bumperCollider: RAPIER.Collider;
  private readonly cabinCollider: RAPIER.Collider;
  private readonly rapier: typeof RAPIER;
  private readonly world: RAPIER.World;
  private readonly softObstacleHandles: Set<number>;
  private readonly groundHandles: Set<number>;

  private prevCompressions = [
    EQ_COMPRESSION,
    EQ_COMPRESSION,
    EQ_COMPRESSION,
    EQ_COMPRESSION,
  ];
  private filteredCompVels = [0, 0, 0, 0];
  private prevSuspOffsets = [
    EQ_SUSP_OFFSET,
    EQ_SUSP_OFFSET,
    EQ_SUSP_OFFSET,
    EQ_SUSP_OFFSET,
  ];
  private currSuspOffsets = [
    EQ_SUSP_OFFSET,
    EQ_SUSP_OFFSET,
    EQ_SUSP_OFFSET,
    EQ_SUSP_OFFSET,
  ];
  private prevSpinAngles = [0, 0, 0, 0];
  private currSpinAngles = [0, 0, 0, 0];
  private prevWheelSteerAngles = [0, 0, 0, 0];
  private currWheelSteerAngles = [0, 0, 0, 0];

  private prevPos = new THREE.Vector3();
  private currPos = new THREE.Vector3();
  private prevQuat = new THREE.Quaternion();
  private currQuat = new THREE.Quaternion();

  private smoothSteerInput = 0;
  private steerVelocity = 0;
  private steerAngle = 0;
  private smoothThrottle = 0;
  private throttleVelocity = 0;
  private smoothBrake = 0;
  private brakeVelocity = 0;
  private rearGripScale = 1.0;

  private gearMode: GearboxState = 'P';
  private currentGear = 1;
  private effectiveGearRatio = GEAR_RATIOS[0];
  private shiftCooldown = 0;
  private shiftBlendTimer = 0;
  private reverseHoldTimer = 0;
  private reverseEngageBlend = 0;
  private idleStandstillTimer = 0;
  private currentRpm = IDLE_RPM;
  private driftFactor = 0;
  private prevForwardSpeed = 0;
  private prevLateralSpeed = 0;
  private smoothedLongG = 0;
  private smoothedLatG = 0;
  private smoothedSpeedKmh = 0;
  private impactIntensity = 0;
  private accumulator = 0;
  private regionNameCache = 'Assam Countryside';
  private collisionCooldown = 0;
  private overturnedTimer = 0;
  private softHitCooldowns = new Map<number, number>();
  private preStepVel = { x: 0, y: 0, z: 0 };
  private preStepGrounded = 4;
  private steeringSensitivity = 1.0;
  private stabilityControl = true;
  private tractionControl = true;
  private readonly roadQueryScratch = createRoadQueryResult();
  private readonly terrainSampleScratch = createTerrainSample();
  private readonly groundRayFilter: (collider: RAPIER.Collider) => boolean;
  private readonly wheelRay: RAPIER.Ray;
  private readonly fallbackRay: RAPIER.Ray;
  private readonly compressions = [0, 0, 0, 0];
  private readonly springForces = [0, 0, 0, 0];
  private readonly groundedFlags = [false, false, false, false];
  private readonly _rayDir = { x: 0, y: -1, z: 0 };
  private readonly _tmpForce = { x: 0, y: 0, z: 0 };
  private readonly _tmpPoint = { x: 0, y: 0, z: 0 };
  private readonly _tmpTorque = { x: 0, y: 0, z: 0 };
  private readonly _tmpVel = { x: 0, y: 0, z: 0 };
  private readonly _tmpAngVel = { x: 0, y: 0, z: 0 };

  public readonly telemetry: VehicleTelemetry;

  constructor(
    rapier: typeof RAPIER,
    world: RAPIER.World,
    softObstacleHandles?: Set<number>,
    groundHandles?: Set<number>,
  ) {
    this.rapier = rapier;
    this.world = world;
    this.softObstacleHandles = softObstacleHandles ?? new Set<number>();
    this.groundHandles = groundHandles ?? new Set<number>();
    this.groundRayFilter = (col: RAPIER.Collider) =>
      this.groundHandles.size === 0 || this.groundHandles.has(col.handle);
    this.wheelRay = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.fallbackRay = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });

    const spawn = roadSpline.getSpawnTransform(0);
    // Static equilibrium ride height puts chassis origin at roadY + 0.165m (ground clearance ~0.295m)
    const spawnY = spawn.position[1] - 0.485;

    // Classic Mahindra MM540 off-road chassis (1720 kg, balanced 4x4 stance)
    const bodyDesc = rapier.RigidBodyDesc.dynamic()
      .setTranslation(spawn.position[0], spawnY, spawn.position[2])
      .setRotation({
        x: spawn.quaternion[0],
        y: spawn.quaternion[1],
        z: spawn.quaternion[2],
        w: spawn.quaternion[3],
      })
      .setLinearDamping(0.0)
      .setAngularDamping(1.25)
      .setCanSleep(false)
      .setCcdEnabled(true);

    this.chassisBody = world.createRigidBody(bodyDesc);

    // Lower belly tub strictly within wheelbase (z=+-1.32) for clean ~32 deg approach/departure angles
    const colDesc = rapier.ColliderDesc.roundCuboid(0.74, 0.24, 1.32, 0.06)
      .setTranslation(0, 0.46, 0)
      .setDensity(0)
      .setFriction(0.08)
      .setFrictionCombineRule(rapier.CoefficientCombineRule.Min)
      .setRestitution(0.0)
      .setRestitutionCombineRule(rapier.CoefficientCombineRule.Min);

    this.chassisCollider = world.createCollider(colDesc, this.chassisBody);

    // Raised bumper & fender belt collider prevents nose/tail digging on mountain slope transitions
    const bumperCol = rapier.ColliderDesc.roundCuboid(0.76, 0.19, 1.84, 0.05)
      .setTranslation(0, 0.69, 0)
      .setDensity(0)
      .setFriction(0.08)
      .setFrictionCombineRule(rapier.CoefficientCombineRule.Min)
      .setRestitution(0.0)
      .setRestitutionCombineRule(rapier.CoefficientCombineRule.Min);
    this.bumperCollider = world.createCollider(bumperCol, this.chassisBody);

    // Upper windshield & tubular roll-cage collider
    const cabinCol = rapier.ColliderDesc.roundCuboid(0.66, 0.28, 0.85, 0.04)
      .setTranslation(0, 1.04, 0.24)
      .setDensity(0)
      .setFriction(0.10)
      .setFrictionCombineRule(rapier.CoefficientCombineRule.Min)
      .setRestitution(0.0)
      .setRestitutionCombineRule(rapier.CoefficientCombineRule.Min);
    this.cabinCollider = world.createCollider(cabinCol, this.chassisBody);

    // 1720 kg total mass, 52/48 weight distribution, planted COM (y=0.25)
    this.chassisBody.setAdditionalMassProperties(
      CHASSIS_MASS,
      { x: 0, y: 0.25, z: -0.04 },
      { x: 2050, y: YAW_INERTIA, z: 980 },
      { x: 0, y: 0, z: 0, w: 1 },
      true,
    );
    this.world.propagateModifiedBodyPositionsToColliders();
    const prevDt = this.world.timestep;
    this.world.timestep = 0;
    this.world.step();
    this.world.timestep = prevDt;

    this.prevPos.set(spawn.position[0], spawnY, spawn.position[2]);
    this.currPos.copy(this.prevPos);
    this.prevQuat.set(
      spawn.quaternion[0],
      spawn.quaternion[1],
      spawn.quaternion[2],
      spawn.quaternion[3],
    );
    this.currQuat.copy(this.prevQuat);

    const makeWheel = (): WheelTelemetry => ({
      suspensionOffset: EQ_SUSP_OFFSET,
      spinAngle: 0,
      steerAngle: 0,
      grounded: true,
      slip: 0,
    });

    this.telemetry = {
      speedKmh: 0,
      speedMph: 0,
      rpm: IDLE_RPM,
      maxRpm: REDLINE_RPM,
      gearMode: 'P',
      gear: 0,
      throttle: 0,
      brake: 0,
      handbrake: false,
      steering: 0,
      steerAngle: 0,
      isReversing: false,
      isBraking: false,
      driftFactor: 0,
      regionName: 'Assam Countryside',
      position: [spawn.position[0], spawnY, spawn.position[2]],
      quaternion: [...spawn.quaternion],
      velocity: [0, 0, 0],
      longitudinalG: 0,
      lateralG: 0,
      impactIntensity: 0,
      wheels: [makeWheel(), makeWheel(), makeWheel(), makeWheel()],
    };
  }

  public setDrivingAssists(options: {
    steeringSensitivity: number;
    stabilityControl: boolean;
    tractionControl: boolean;
  }) {
    this.steeringSensitivity = THREE.MathUtils.clamp(options.steeringSensitivity, 0.5, 1.8);
    this.stabilityControl = options.stabilityControl;
    this.tractionControl = options.tractionControl;
  }

  public resetToNearestRoad(toStart = false) {
    const pos = this.chassisBody.translation();
    let sampleIdx = 0;
    let roadId: 'main' | 'rural-tea-link' | 'hill-valley-connector' | 'central-valley-road' | 'riverside-boulevard' = 'main';
    if (!toStart) {
      const nearest = roadSpline.queryXZ(pos.x, pos.z);
      sampleIdx = nearest.sampleIndex;
      roadId = nearest.roadId;
    }

    const spawn = roadSpline.getSpawnTransform(sampleIdx, roadId);
    const rx = spawn.position[0];
    const ry = spawn.position[1] - 0.485;
    const rz = spawn.position[2];

    this.chassisBody.setTranslation({ x: rx, y: ry, z: rz }, true);
    this.chassisBody.setRotation(
      {
        x: spawn.quaternion[0],
        y: spawn.quaternion[1],
        z: spawn.quaternion[2],
        w: spawn.quaternion[3],
      },
      true,
    );
    this.chassisBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.chassisBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.world.propagateModifiedBodyPositionsToColliders();
    const prevDt = this.world.timestep;
    this.world.timestep = 0;
    this.world.step();
    this.world.timestep = prevDt;

    this.prevPos.set(rx, ry, rz);
    this.currPos.set(rx, ry, rz);
    this.prevQuat.set(
      spawn.quaternion[0],
      spawn.quaternion[1],
      spawn.quaternion[2],
      spawn.quaternion[3],
    );
    this.currQuat.copy(this.prevQuat);

    this.prevCompressions = [
      EQ_COMPRESSION,
      EQ_COMPRESSION,
      EQ_COMPRESSION,
      EQ_COMPRESSION,
    ];
    this.filteredCompVels = [0, 0, 0, 0];
    this.prevSuspOffsets = [
      EQ_SUSP_OFFSET,
      EQ_SUSP_OFFSET,
      EQ_SUSP_OFFSET,
      EQ_SUSP_OFFSET,
    ];
    this.currSuspOffsets = [
      EQ_SUSP_OFFSET,
      EQ_SUSP_OFFSET,
      EQ_SUSP_OFFSET,
      EQ_SUSP_OFFSET,
    ];
    this.prevWheelSteerAngles = [0, 0, 0, 0];
    this.currWheelSteerAngles = [0, 0, 0, 0];
    this.smoothSteerInput = 0;
    this.steerVelocity = 0;
    this.steerAngle = 0;
    this.smoothThrottle = 0;
    this.throttleVelocity = 0;
    this.smoothBrake = 0;
    this.brakeVelocity = 0;
    this.rearGripScale = 1.0;
    this.gearMode = 'P';
    this.currentGear = 1;
    this.effectiveGearRatio = GEAR_RATIOS[0];
    this.shiftCooldown = 0;
    this.shiftBlendTimer = 0;
    this.reverseHoldTimer = 0;
    this.reverseEngageBlend = 0;
    this.idleStandstillTimer = 0;
    this.currentRpm = IDLE_RPM;
    this.driftFactor = 0;
    this.prevForwardSpeed = 0;
    this.prevLateralSpeed = 0;
    this.smoothedLongG = 0;
    this.smoothedLatG = 0;
    this.smoothedSpeedKmh = 0;
    this.impactIntensity = 0;
    this.accumulator = 0;
    this.collisionCooldown = 0;
    this.overturnedTimer = 0;
    this.softHitCooldowns.clear();

    this.regionNameCache = roadSpline.queryXZInto(rx, rz, this.roadQueryScratch).regionName;
    this.telemetry.speedKmh = 0;
    this.telemetry.speedMph = 0;
    this.telemetry.rpm = IDLE_RPM;
    this.telemetry.gearMode = 'P';
    this.telemetry.gear = 0;
    this.telemetry.throttle = 0;
    this.telemetry.brake = 0;
    this.telemetry.handbrake = false;
    this.telemetry.steering = 0;
    this.telemetry.steerAngle = 0;
    this.telemetry.isReversing = false;
    this.telemetry.isBraking = false;
    this.telemetry.driftFactor = 0;
    this.telemetry.regionName = this.regionNameCache;
    this.telemetry.position = [rx, ry, rz];
    this.telemetry.quaternion = [...spawn.quaternion];
    this.telemetry.velocity = [0, 0, 0];
    this.telemetry.longitudinalG = 0;
    this.telemetry.lateralG = 0;
    this.telemetry.impactIntensity = 0;
    for (let i = 0; i < 4; i++) {
      this.telemetry.wheels[i].suspensionOffset = EQ_SUSP_OFFSET;
      this.telemetry.wheels[i].steerAngle = 0;
      this.telemetry.wheels[i].slip = 0;
    }
  }

  public stepFrame(frameDelta: number, inputs: ControlInputs) {
    const clampedDelta = Math.min(frameDelta, 0.05);
    this.accumulator += clampedDelta;
    const fixedDt = 1 / 120;

    let substeps = 0;
    while (this.accumulator >= fixedDt && substeps < 8) {
      this.prevPos.copy(this.currPos);
      this.prevQuat.copy(this.currQuat);
      for (let i = 0; i < 4; i++) {
        this.prevSuspOffsets[i] = this.currSuspOffsets[i];
        this.prevSpinAngles[i] = this.currSpinAngles[i];
        this.prevWheelSteerAngles[i] = this.currWheelSteerAngles[i];
      }

      this.stepPhysics(fixedDt, inputs);
      const preVel = this.chassisBody.linvel();
      this.preStepVel.x = preVel.x;
      this.preStepVel.y = preVel.y;
      this.preStepVel.z = preVel.z;

      this.world.step();
      this.applyPostStepCollisionGuard(fixedDt);

      const p = this.chassisBody.translation();
      const r = this.chassisBody.rotation();
      this.currPos.set(p.x, p.y, p.z);
      this.currQuat.set(r.x, r.y, r.z, r.w);

      this.accumulator -= fixedDt;
      substeps++;
    }
    if (this.accumulator > fixedDt * 2) {
      this.accumulator = fixedDt;
    }

    // Physics-to-visual interpolation eliminates 60Hz vs display refresh micro-jitter
    const alpha = THREE.MathUtils.clamp(this.accumulator / fixedDt, 0, 1);
    _interpPos.lerpVectors(this.prevPos, this.currPos, alpha);
    _interpQuat.slerpQuaternions(this.prevQuat, this.currQuat, alpha);

    this.telemetry.position[0] = _interpPos.x;
    this.telemetry.position[1] = _interpPos.y;
    this.telemetry.position[2] = _interpPos.z;
    this.telemetry.quaternion[0] = _interpQuat.x;
    this.telemetry.quaternion[1] = _interpQuat.y;
    this.telemetry.quaternion[2] = _interpQuat.z;
    this.telemetry.quaternion[3] = _interpQuat.w;

    for (let i = 0; i < 4; i++) {
      this.telemetry.wheels[i].suspensionOffset = THREE.MathUtils.lerp(
        this.prevSuspOffsets[i],
        this.currSuspOffsets[i],
        alpha,
      );
      this.telemetry.wheels[i].spinAngle = THREE.MathUtils.lerp(
        this.prevSpinAngles[i],
        this.currSpinAngles[i],
        alpha,
      );
      this.telemetry.wheels[i].steerAngle = THREE.MathUtils.lerp(
        this.prevWheelSteerAngles[i],
        this.currWheelSteerAngles[i],
        alpha,
      );
    }

    const liveVel = this.chassisBody.linvel();
    this.telemetry.velocity[0] = liveVel.x;
    this.telemetry.velocity[1] = liveVel.y;
    this.telemetry.velocity[2] = liveVel.z;
  }

  private stepPhysics(dt: number, inputs: ControlInputs) {
    this.chassisBody.resetForces(true);
    this.chassisBody.resetTorques(true);

    const bodyPos = this.chassisBody.translation();
    const bodyRot = this.chassisBody.rotation();
    _quat.set(bodyRot.x, bodyRot.y, bodyRot.z, bodyRot.w);

    // Chassis world axes (-Z forward, +X right, +Y up)
    _right.set(1, 0, 0).applyQuaternion(_quat).normalize();
    _up.set(0, 1, 0).applyQuaternion(_quat).normalize();
    _forward.set(0, 0, -1).applyQuaternion(_quat).normalize();

    const linVel = this.chassisBody.linvel();
    const angVel = this.chassisBody.angvel();
    const forwardSpeed =
      linVel.x * _forward.x + linVel.y * _forward.y + linVel.z * _forward.z;
    const lateralSpeed =
      linVel.x * _right.x + linVel.y * _right.y + linVel.z * _right.z;
    const horizSpeedSq = linVel.x * linVel.x + linVel.z * linVel.z;
    const horizSpeed = Math.sqrt(horizSpeedSq);
    // True 3D world-space velocity magnitude (preserves true travel speed on Assam's hill climbs/descents)
    const speedMs = Math.hypot(linVel.x, linVel.y, linVel.z);
    const trueSpeedKmh = speedMs * 3.6;
    const speedKmh = trueSpeedKmh;

    const rawLongG = THREE.MathUtils.clamp(
      (forwardSpeed - this.prevForwardSpeed) / (dt * 9.81),
      -2.0,
      2.0,
    );
    const rawLatG = THREE.MathUtils.clamp(
      (lateralSpeed - this.prevLateralSpeed) / (dt * 9.81) - (angVel.y * forwardSpeed) / 9.81,
      -2.2,
      2.2,
    );
    this.prevForwardSpeed = forwardSpeed;
    this.prevLateralSpeed = lateralSpeed;
    this.smoothedLongG = THREE.MathUtils.damp(this.smoothedLongG, rawLongG, 8.0, dt);
    this.smoothedLatG = THREE.MathUtils.damp(this.smoothedLatG, rawLatG, 8.5, dt);

    // Road-vs-offroad surface query once per substep (O(1) spatial grid, zero alloc)
    const roadQuery = roadSpline.queryXZInto(
      bodyPos.x,
      bodyPos.z,
      this.roadQueryScratch,
    );
    const terrainSample = sampleTerrainInto(
      bodyPos.x,
      bodyPos.z,
      this.terrainSampleScratch,
    );
    const terrainSlope = getTerrainSlope(bodyPos.x, bodyPos.z);
    this.regionNameCache = terrainSample.isDirtTrail ? 'Mountain Dirt Trail' : roadQuery.regionName;

    // 1. Progressive 2nd-Order Pedal & Handbrake Filtering (S-curve tip-in & natural roll-off)
    const throttlePressing = inputs.throttle > this.smoothThrottle;
    const brakePressing = inputs.brake > this.smoothBrake;
    [this.smoothThrottle, this.throttleVelocity] = smoothCriticallyDamped(
      this.smoothThrottle,
      this.throttleVelocity,
      inputs.throttle,
      throttlePressing ? 10.2 : 13.5,
      dt,
      throttlePressing ? 3.8 : 5.2,
    );
    [this.smoothBrake, this.brakeVelocity] = smoothCriticallyDamped(
      this.smoothBrake,
      this.brakeVelocity,
      inputs.brake,
      brakePressing ? 11.5 : 15.0,
      dt,
      brakePressing ? 4.2 : 5.6,
    );
    this.smoothThrottle = THREE.MathUtils.clamp(this.smoothThrottle, 0, 1);
    this.smoothBrake = THREE.MathUtils.clamp(this.smoothBrake, 0, 1);

    // Gradual grip recovery when releasing handbrake makes drifts predictable & smooth
    const targetRearGripScale = inputs.handbrake ? 0.50 : 1.0;
    const rearGripRate = inputs.handbrake ? 11.5 : this.driftFactor > 0.2 ? 4.2 : 6.0;
    this.rearGripScale = THREE.MathUtils.damp(
      this.rearGripScale,
      targetRearGripScale,
      rearGripRate,
      dt,
    );

    // 2. Automatic Gearbox State Machine (P / R / N / D)
    const isStopped = speedMs < 0.16 && Math.abs(forwardSpeed) < 0.18;
    const noPedals = inputs.throttle < 0.05 && inputs.brake < 0.05;

    if (inputs.throttle > 0.05) {
      this.gearMode = 'D';
      this.reverseHoldTimer = 0;
      this.idleStandstillTimer = 0;
    } else if (inputs.brake > 0.05) {
      this.idleStandstillTimer = 0;
      if (this.gearMode === 'R') {
        if (forwardSpeed > 0.8) {
          this.gearMode = 'D';
        }
      } else if (this.gearMode === 'P' || this.gearMode === 'N') {
        if (isStopped) {
          this.reverseHoldTimer += dt;
          if (this.reverseHoldTimer >= 0.08) {
            this.gearMode = 'R';
          }
        }
      } else {
        if (isStopped) {
          this.reverseHoldTimer += dt;
          if (this.reverseHoldTimer >= 0.22) {
            this.gearMode = 'R';
          }
        } else {
          this.reverseHoldTimer = 0;
        }
      }
    } else {
      this.reverseHoldTimer = 0;
      if (isStopped) {
        this.idleStandstillTimer += dt;
        if (this.gearMode !== 'P') {
          if (this.idleStandstillTimer > 2.6 || inputs.handbrake) {
            this.gearMode = 'P';
          } else if (this.idleStandstillTimer > 0.25) {
            this.gearMode = 'N';
          }
        }
      } else {
        this.idleStandstillTimer = 0;
        if (this.gearMode === 'N' || (this.gearMode === 'P' && horizSpeed > 1.2)) {
          this.gearMode = forwardSpeed >= 0 ? 'D' : 'R';
        }
      }
    }

    this.reverseEngageBlend =
      this.gearMode === 'R'
        ? THREE.MathUtils.damp(this.reverseEngageBlend, 1.0, 7.5, dt)
        : 0;

    // 3. Progressive Speed-Sensitive Steering with Critically Damped Rack & Self-Centering
    const speedRatio = THREE.MathUtils.clamp(speedKmh / 140, 0, 1);
    const isSteeringActive = Math.abs(inputs.steer) > 0.02;
    const steerTarget = isSteeringActive ? THREE.MathUtils.clamp(inputs.steer, -1, 1) : 0;

    // Smooth rational speed curve (finite slope near 0 km/h avoids low-speed steering twitch)
    const speedCurve = (speedRatio * 1.28) / (speedRatio + 0.34);

    let steerOmega: number;
    let maxSteerSpeed: number;
    if (isSteeringActive) {
      const counterSteerBlend = THREE.MathUtils.clamp(-steerTarget * this.smoothSteerInput, 0, 1);
      const baseOmega = THREE.MathUtils.lerp(14.0, 9.4, speedCurve) * this.steeringSensitivity;
      const baseMaxSpeed = THREE.MathUtils.lerp(4.4, 2.5, speedCurve) * this.steeringSensitivity;
      steerOmega = baseOmega * (1.0 + 0.25 * counterSteerBlend);
      maxSteerSpeed = baseMaxSpeed * (1.0 + 0.32 * counterSteerBlend);
    } else {
      const movingBlend = THREE.MathUtils.smoothstep(speedKmh, 1.2, 34);
      const driftReturnScale =
        1.0 - THREE.MathUtils.smoothstep(this.driftFactor, 0.14, 0.58) * 0.20;
      steerOmega =
        THREE.MathUtils.lerp(
          6.2,
          12.4,
          THREE.MathUtils.lerp(0.26, 1.0, speedCurve) * movingBlend,
        ) * driftReturnScale;
      maxSteerSpeed =
        THREE.MathUtils.lerp(2.4, 3.8, movingBlend * speedCurve) * driftReturnScale;
    }

    [this.smoothSteerInput, this.steerVelocity] = smoothCriticallyDamped(
      this.smoothSteerInput,
      this.steerVelocity,
      steerTarget,
      steerOmega,
      dt,
      maxSteerSpeed,
    );
    this.smoothSteerInput = THREE.MathUtils.clamp(this.smoothSteerInput, -1, 1);

    // Tight MM540 turning lock (~34 deg at low speed -> ~5.5 deg highway stability limit)
    const baseMaxSteer = THREE.MathUtils.lerp(0.60, 0.095, speedCurve);
    const driftSteerAuthority =
      1.0 + THREE.MathUtils.smoothstep(this.driftFactor, 0.14, 0.55) * 0.40;
    this.steerAngle = this.smoothSteerInput * baseMaxSteer * driftSteerAuthority;

    // 4. 5-Speed Classic Diesel Gearbox, Low-End Torque & Shift Blending
    this.shiftCooldown = Math.max(0, this.shiftCooldown - dt);
    this.shiftBlendTimer = Math.max(0, this.shiftBlendTimer - dt);

    if (this.gearMode === 'P' || this.gearMode === 'N') {
      const targetRpm = IDLE_RPM;
      this.currentRpm = THREE.MathUtils.damp(this.currentRpm, targetRpm, 6.5, dt);
    } else if (this.gearMode === 'R') {
      const revWheelRpm =
        (Math.abs(Math.min(0, forwardSpeed)) / WHEEL_RADIUS) * (60 / (2 * Math.PI));
      const revLaunchFloor =
        IDLE_RPM +
        this.smoothBrake * 1200 * (1 - THREE.MathUtils.smoothstep(speedKmh, 0, 14));
      const targetRpm = Math.max(
        revLaunchFloor,
        IDLE_RPM + revWheelRpm * 3.65 * FINAL_DRIVE + this.smoothBrake * 340,
      );
      this.currentRpm = THREE.MathUtils.clamp(
        THREE.MathUtils.damp(this.currentRpm, targetRpm, 8.2, dt),
        IDLE_RPM,
        REDLINE_RPM,
      );
    } else {
      const ratio = GEAR_RATIOS[this.currentGear - 1];
      const wheelRpm = (Math.max(0, forwardSpeed) / WHEEL_RADIUS) * (60 / (2 * Math.PI));
      const engineRpmFromSpeed = wheelRpm * ratio * FINAL_DRIVE;
      const launchSlipFloor =
        IDLE_RPM +
        this.smoothThrottle * 1450 * (1 - THREE.MathUtils.smoothstep(speedKmh, 0, 20));
      const loadBoost = this.smoothThrottle * 420 + this.driftFactor * this.smoothThrottle * 650;
      const targetRpm = Math.max(
        launchSlipFloor,
        IDLE_RPM + loadBoost * 0.45,
        engineRpmFromSpeed + loadBoost * 0.25,
      );

      this.currentRpm = THREE.MathUtils.clamp(
        THREE.MathUtils.damp(this.currentRpm, targetRpm, this.shiftBlendTimer > 0 ? 11.5 : 8.2, dt),
        IDLE_RPM,
        REDLINE_RPM,
      );

      if (this.shiftCooldown <= 0) {
        const throttleShiftOffset = THREE.MathUtils.lerp(-950, 180, this.smoothThrottle);
        const upshiftRpm = (this.currentGear >= 3 ? 4150 : 4450) + throttleShiftOffset;
        const downshiftRpm = 1480 + this.smoothThrottle * 850;
        if (this.currentRpm > upshiftRpm && this.currentGear < GEAR_RATIOS.length && this.smoothThrottle > 0.12) {
          this.currentGear++;
          this.shiftCooldown = 0.40;
          this.shiftBlendTimer = 0.18;
        } else if (this.currentRpm < downshiftRpm && this.currentGear > 1) {
          this.currentGear--;
          this.shiftCooldown = 0.34;
          this.shiftBlendTimer = 0.20;
        }
      }
    }

    // 5. Diesel Low-End Torque Curve & Smooth Shift Blending
    const rpmNorm = THREE.MathUtils.clamp(
      (this.currentRpm - IDLE_RPM) / (REDLINE_RPM - IDLE_RPM),
      0,
      1,
    );
    const torqueCurve = 0.84 + 0.34 * Math.sin(Math.pow(rpmNorm, 0.78) * Math.PI * 0.90);
    const targetGearRatio =
      this.gearMode === 'R' ? 3.55 : GEAR_RATIOS[Math.max(0, this.currentGear - 1)];
    this.effectiveGearRatio =
      this.gearMode === 'D'
        ? THREE.MathUtils.damp(this.effectiveGearRatio, targetGearRatio, 11.0, dt)
        : targetGearRatio;
    const activeGearRatio = this.effectiveGearRatio;
    const shiftProgress = 1.0 - THREE.MathUtils.clamp(this.shiftBlendTimer / 0.18, 0, 1);
    const shiftTorqueScale =
      this.shiftBlendTimer > 0 ? 1.0 - 0.30 * Math.sin(shiftProgress * Math.PI) : 1.0;

    const launchRamp = THREE.MathUtils.smoothstep(speedKmh, 0, 10) * 0.22 + 0.78;
    // Authentic vintage diesel off-road top speed taper (~148-154 km/h)
    const highSpeedTaper = 1.0 - THREE.MathUtils.smoothstep(speedKmh, 138, 156) * 0.65;

    const progressiveThrottle = this.smoothThrottle * (0.52 + 0.48 * this.smoothThrottle);
    const progressiveBrake = this.smoothBrake * (0.56 + 0.44 * this.smoothBrake);

    let driveForceTotal = 0;
    let isBrakingFlag = false;

    if (this.gearMode === 'P') {
      isBrakingFlag = inputs.brake > 0.05 || this.smoothBrake > 0.04 || inputs.handbrake;
      driveForceTotal = 0;
    } else if (this.gearMode === 'R') {
      const forwardStopBlend = THREE.MathUtils.smoothstep(forwardSpeed, 0.05, 0.55);
      const revSpeedTaper = 1.0 - THREE.MathUtils.smoothstep(-forwardSpeed, 11.5, 14.0);
      const brakeDrive = -progressiveBrake * 14500 * forwardStopBlend;
      const revDrive =
        -progressiveBrake *
        6800 *
        this.reverseEngageBlend *
        revSpeedTaper *
        (1 - forwardStopBlend);
      driveForceTotal = brakeDrive + revDrive;
      isBrakingFlag = forwardSpeed > 0.15 && (inputs.brake > 0.05 || this.smoothBrake > 0.04);
    } else if (this.gearMode === 'D') {
      if (progressiveThrottle > 0.0005) {
        const tcsScale =
          this.tractionControl && !inputs.handbrake && this.driftFactor > 0.24
            ? 1.0 - THREE.MathUtils.clamp((this.driftFactor - 0.24) * 0.45, 0, 0.28)
            : 1.0;
        const rawDrive =
          progressiveThrottle *
          6850 *
          torqueCurve *
          (activeGearRatio / 2.26) *
          (FINAL_DRIVE / 4.10) *
          launchRamp *
          highSpeedTaper *
          shiftTorqueScale *
          tcsScale;
        driveForceTotal = Math.min(rawDrive, 12800);
      }
      if (this.smoothBrake > 0.02 || inputs.brake > 0.05) {
        isBrakingFlag = true;
      }
    } else if (this.smoothBrake > 0.02 || inputs.brake > 0.05) {
      isBrakingFlag = true;
    }

    if (inputs.handbrake) {
      isBrakingFlag = true;
    }

    // 6. Four-Wheel Raycast Suspension with Ground-Only Filtering & Asymmetric Damping (zero-alloc)
    const compressions = this.compressions;
    const springForces = this.springForces;
    const groundedFlags = this.groundedFlags;

    const RAY_START_OFFSET = 0.22;
    this._rayDir.x = -_up.x;
    this._rayDir.y = -_up.y;
    this._rayDir.z = -_up.z;
    const maxRayDist = RAY_START_OFFSET + SUSPENSION_REST + WHEEL_RADIUS + 0.06;

    const ray = this.wheelRay;
    const fbRay = this.fallbackRay;
    ray.dir.x = this._rayDir.x;
    ray.dir.y = this._rayDir.y;
    ray.dir.z = this._rayDir.z;
    fbRay.dir.x = this._rayDir.x;
    fbRay.dir.y = this._rayDir.y;
    fbRay.dir.z = this._rayDir.z;

    for (let i = 0; i < 4; i++) {
      compressions[i] = 0;
      springForces[i] = 0;
      groundedFlags[i] = false;

      const mount = WHEEL_MOUNTS[i];
      _wheelWorldPos.set(mount[0], mount[1] + RAY_START_OFFSET, mount[2]).applyQuaternion(_quat);
      _wheelWorldPos.x += bodyPos.x;
      _wheelWorldPos.y += bodyPos.y;
      _wheelWorldPos.z += bodyPos.z;

      ray.origin.x = _wheelWorldPos.x;
      ray.origin.y = _wheelWorldPos.y;
      ray.origin.z = _wheelWorldPos.z;

      let hit = this.world.castRay(
        ray,
        maxRayDist,
        true,
        this.rapier.QueryFilterFlags.EXCLUDE_SENSORS,
        undefined,
        undefined,
        this.chassisBody,
        this.groundRayFilter,
      );

      if (hit && !this.groundRayFilter(hit.collider)) {
        hit = null;
      }

      const prevToi = SUSPENSION_REST + WHEEL_RADIUS - this.prevCompressions[i];
      let rawToi = hit ? hit.timeOfImpact - RAY_START_OFFSET : Infinity;
      const needsSeamFallback =
        !hit ||
        (this.prevCompressions[i] > 0.02 && rawToi > prevToi + 0.032);

      if (needsSeamFallback) {
        for (let fIdx = 0; fIdx < 2; fIdx++) {
          const offsetDist = fIdx === 0 ? 0.13 : -0.13;
          fbRay.origin.x = _wheelWorldPos.x + _forward.x * offsetDist;
          fbRay.origin.y = _wheelWorldPos.y + _forward.y * offsetDist;
          fbRay.origin.z = _wheelWorldPos.z + _forward.z * offsetDist;
          const fbHit = this.world.castRay(
            fbRay,
            maxRayDist,
            true,
            this.rapier.QueryFilterFlags.EXCLUDE_SENSORS,
            undefined,
            undefined,
            this.chassisBody,
            this.groundRayFilter,
          );
          if (fbHit && this.groundRayFilter(fbHit.collider)) {
            const fbToi = fbHit.timeOfImpact - RAY_START_OFFSET;
            if (!hit || fbToi < rawToi) {
              hit = fbHit;
              rawToi = fbToi;
            }
          }
        }
      }

      if (hit && rawToi <= SUSPENSION_REST + WHEEL_RADIUS) {
        const clampedToi = Math.max(WHEEL_RADIUS - 0.03, rawToi);
        const compression = THREE.MathUtils.clamp(
          SUSPENSION_REST + WHEEL_RADIUS - rawToi,
          0,
          SUSPENSION_REST + 0.08,
        );
        const rawCompVel = THREE.MathUtils.clamp(
          (compression - this.prevCompressions[i]) / dt,
          -4.8,
          4.8,
        );
        // Clean 120Hz low-pass smooths terrain triangle quantization without phase-lag bounce
        const compVel = this.filteredCompVels[i] * 0.35 + rawCompVel * 0.65;
        this.filteredCompVels[i] = compVel;

        const damperRate =
          compVel >= 0 ? SUSPENSION_BUMP_DAMPING : SUSPENSION_REBOUND_DAMPING;
        const bumpStopExcess = Math.max(0, compression - SUSPENSION_REST);
        const bumpStopForce =
          bumpStopExcess > 0
            ? bumpStopExcess * 42000 + bumpStopExcess * bumpStopExcess * 240000
            : 0;

        const springF = THREE.MathUtils.clamp(
          compression * SUSPENSION_STIFFNESS + bumpStopForce + compVel * damperRate,
          0,
          MAX_SUSPENSION_FORCE,
        );

        compressions[i] = Math.min(compression, SUSPENSION_REST);
        springForces[i] = springF;
        groundedFlags[i] = true;
        this.prevCompressions[i] = compression;

        this.currSuspOffsets[i] = THREE.MathUtils.clamp(
          -(clampedToi - WHEEL_RADIUS),
          -SUSPENSION_REST,
          0.03,
        );
        this.telemetry.wheels[i].grounded = true;
      } else {
        this.prevCompressions[i] = 0;
        this.filteredCompVels[i] = 0;
        this.currSuspOffsets[i] = -SUSPENSION_REST;
        this.telemetry.wheels[i].grounded = false;
      }
    }

    // Anti-roll bars resist excessive body roll while preserving realistic corner lean
    const frontAntiRoll = (compressions[0] - compressions[1]) * ANTI_ROLL_STIFFNESS;
    const rearAntiRoll = (compressions[2] - compressions[3]) * ANTI_ROLL_STIFFNESS;
    if (groundedFlags[0]) springForces[0] = Math.max(0, springForces[0] + frontAntiRoll);
    if (groundedFlags[1]) springForces[1] = Math.max(0, springForces[1] - frontAntiRoll);
    if (groundedFlags[2]) springForces[2] = Math.max(0, springForces[2] + rearAntiRoll);
    if (groundedFlags[3]) springForces[3] = Math.max(0, springForces[3] - rearAntiRoll);

    let maxSlip = 0;

    // 7. Apply Suspension, Longitudinal, Rolling Resistance & Pacejka Lateral Tire Forces
    for (let i = 0; i < 4; i++) {
      const isFront = i < 2;
      const isLeft = i === 0 || i === 2;
      const mount = WHEEL_MOUNTS[i];

      // Subtle Ackermann geometry: inner wheel turns ~8% sharper than outer wheel
      let wheelSteer = 0;
      if (isFront && Math.abs(this.steerAngle) > 0.0002) {
        const turningLeft = this.steerAngle > 0;
        const isInner = (turningLeft && isLeft) || (!turningLeft && !isLeft);
        wheelSteer = this.steerAngle * (isInner ? 1.08 : 0.92);
      }
      this.currWheelSteerAngles[i] = wheelSteer;

      const isRearLocked = inputs.handbrake && !isFront;
      if (!groundedFlags[i]) {
        if (!isRearLocked && this.gearMode !== 'P') {
          this.currSpinAngles[i] -= (forwardSpeed / WHEEL_RADIUS) * dt;
        }
        this.telemetry.wheels[i].slip = 0;
        continue;
      }

      // Apply forces at tire ground contact patch below COM (drives dive, squat & corner roll)
      _contactPoint.set(mount[0], CONTACT_PATCH_LOCAL_Y, mount[2]).applyQuaternion(_quat);
      _contactPoint.x += bodyPos.x;
      _contactPoint.y += bodyPos.y;
      _contactPoint.z += bodyPos.z;
      this._tmpPoint.x = _contactPoint.x;
      this._tmpPoint.y = _contactPoint.y;
      this._tmpPoint.z = _contactPoint.z;

      // Vertical suspension force
      _forceVec.copy(_up).multiplyScalar(springForces[i]);
      this._tmpForce.x = _forceVec.x;
      this._tmpForce.y = _forceVec.y;
      this._tmpForce.z = _forceVec.z;
      this.chassisBody.addForceAtPoint(this._tmpForce, this._tmpPoint, true);

      _wheelForward.copy(_forward).applyAxisAngle(_up, wheelSteer).normalize();
      _wheelRight.copy(_right).applyAxisAngle(_up, wheelSteer).normalize();

      const wheelVel = this.chassisBody.velocityAtPoint(this._tmpPoint);

      const vLong =
        wheelVel.x * _wheelForward.x +
        wheelVel.y * _wheelForward.y +
        wheelVel.z * _wheelForward.z;
      const vLat =
        wheelVel.x * _wheelRight.x +
        wheelVel.y * _wheelRight.y +
        wheelVel.z * _wheelRight.z;

      // Terrain-aware surface detection: paved road > laterite dirt trail > meadow grass > steep rocky slope
      const wheelRoadOffset = Math.abs(roadQuery.signedLateral + mount[0]);
      const onPavedRoad =
        roadQuery.distance <= roadQuery.halfWidth + 1.1 &&
        wheelRoadOffset <= roadQuery.halfWidth + 0.55;
      const onDirtTrail =
        !onPavedRoad && (terrainSample.isDirtTrail || terrainSample.trailFactor > 0.42);
      const steepRockDrop =
        !onPavedRoad && !onDirtTrail
          ? THREE.MathUtils.smoothstep(terrainSlope, 0.45, 0.72)
          : 0;

      const surfaceGripMul = onPavedRoad
        ? 1.06
        : onDirtTrail
          ? 0.98
          : THREE.MathUtils.lerp(0.90, 0.48, steepRockDrop);
      const rollingResCoeff = onPavedRoad
        ? 0.014
        : onDirtTrail
          ? 0.025
          : THREE.MathUtils.lerp(0.034, 0.072, steepRockDrop);

      // Wheel spin synchronized to actual wheel longitudinal velocity
      if (!isRearLocked && this.gearMode !== 'P') {
        const absMod =
          isBrakingFlag && this.smoothBrake > 0.35 && Math.abs(vLong) > 1.5
            ? 0.72
            : 1.0;
        const driftSpinBoost =
          !isFront && this.smoothThrottle > 0.4 && this.driftFactor > 0.2
            ? 1.24
            : 1.0;
        this.currSpinAngles[i] -= ((vLong * absMod * driftSpinBoost) / WHEEL_RADIUS) * dt;
      }

      // Longitudinal traction / braking force (42% front / 58% rear 4x4 split sums to 1.00)
      let fLong = 0;
      if (this.gearMode === 'P') {
        fLong = -THREE.MathUtils.clamp(vLong * 2600, -4500, 4500);
      } else if (this.gearMode === 'R') {
        fLong = driveForceTotal * 0.25;
      } else if (driveForceTotal > 0) {
        fLong = driveForceTotal * (isFront ? 0.21 : 0.29);
      }

      // Progressive hydraulic brakes (60% front / 40% rear)
      if (this.gearMode !== 'R' && this.gearMode !== 'P' && progressiveBrake > 0.001) {
        const brakeStrength = 14800 * (isFront ? 0.30 : 0.20) * progressiveBrake;
        const absV = Math.abs(vLong);
        const stopTaper = THREE.MathUtils.lerp(
          0.22,
          1.0,
          THREE.MathUtils.smoothstep(absV, 0.15, 2.2),
        );
        const velSign = THREE.MathUtils.clamp(vLong / 0.32, -1, 1);
        fLong -= velSign * brakeStrength * stopTaper;
      }

      // Handbrake locks rear wheels
      if (isRearLocked) {
        fLong = -THREE.MathUtils.clamp(vLong * 2400, -6400, 6400);
      }

      const normalLoad = Math.max(1350, springForces[i]);

      // Tire traction limit along longitudinal drive axis prevents unrealistic climbing on sheer rock (> 28 deg)
      if (this.gearMode === 'D' && fLong > 0) {
        const longTractionCap = normalLoad * (onDirtTrail ? 1.05 : 0.94) * surfaceGripMul;
        if (fLong > longTractionCap) {
          fLong = longTractionCap;
        }
      }

      // Continuous surface-dependent rolling resistance
      if (Math.abs(vLong) > 0.05 && this.gearMode !== 'P') {
        fLong -= Math.sign(vLong) * normalLoad * rollingResCoeff;
      }

      // Natural engine braking proportional to active gear smoothly fading in when coasting off-throttle
      const coastFactor =
        THREE.MathUtils.clamp(1.0 - this.smoothThrottle * 3.5, 0, 1) *
        THREE.MathUtils.clamp(1.0 - this.smoothBrake * 3.5, 0, 1) *
        (inputs.handbrake ? 0 : 1);
      if (coastFactor > 0.001 && this.gearMode !== 'P') {
        const speedFade = THREE.MathUtils.smoothstep(Math.abs(vLong), 0.25, 2.2);
        const gearFactor = this.gearMode === 'N' ? 0.22 : activeGearRatio / 2.26;
        fLong -= vLong * (20 + 34 * gearFactor) * coastFactor * speedFade;
      }

      // Discrete-time longitudinal velocity-cancellation clamp prevents sign-flip chatter on stop/coast
      // (Never clamp active uphill/reverse drive torque when launching against a small rollback velocity!)
      const isActiveForwardLaunch =
        this.gearMode === 'D' && driveForceTotal > 1 && !isBrakingFlag && !isRearLocked;
      const isActiveReverseLaunch =
        this.gearMode === 'R' && driveForceTotal < -1 && !inputs.handbrake;
      if (!isActiveForwardLaunch && !isActiveReverseLaunch && fLong * vLong < 0) {
        const maxStopLong = (0.76 * (CHASSIS_MASS * 0.25) * Math.abs(vLong)) / dt;
        if (Math.abs(fLong) > maxStopLong) {
          fLong = Math.sign(fLong) * maxStopLong;
        }
      }

      // Load- & speed-sensitive Pacejka lateral tire force tuned for high-profile AT tires
      const loadRatio = THREE.MathUtils.clamp(normalLoad / 4218, 0.45, 1.45);
      const loadSensitivity = 1.0 - (loadRatio - 1.0) * 0.10;
      const highSpeedGripAssist = 1.0 + speedRatio * 0.06;
      const baseLatGrip =
        (isFront ? 1.48 : 1.46 * this.rearGripScale) *
        highSpeedGripAssist *
        loadSensitivity;
      const gripCoeff = baseLatGrip * surfaceGripMul;
      const totalWheelSpeed = Math.hypot(vLong, vLat);

      const crawlGain = THREE.MathUtils.smoothstep(totalWheelSpeed, 0.02, 0.55) * 0.85 + 0.15;
      const lowSpeedLat = THREE.MathUtils.clamp(
        -vLat * normalLoad * 1.05 * crawlGain,
        -normalLoad * gripCoeff,
        normalLoad * gripCoeff,
      );

      const slipAngle = Math.atan2(vLat, Math.max(1.35, Math.abs(vLong)));
      const pacejkaLat = Math.sin(1.32 * Math.atan(5.6 * slipAngle));
      const highSpeedLat = -pacejkaLat * normalLoad * gripCoeff;

      const pacejkaBlend = THREE.MathUtils.smoothstep(totalWheelSpeed, 0.65, 2.4);
      let fLat = THREE.MathUtils.lerp(lowSpeedLat, highSpeedLat, pacejkaBlend);

      // Discrete-time lateral velocity-cancellation cap eliminates 30Hz tire force oscillation
      const cornerMassLat = Math.min(
        CHASSIS_MASS * 0.25,
        YAW_INERTIA / (4 * mount[2] * mount[2]),
      );
      const maxStopLat = (0.72 * cornerMassLat * Math.abs(vLat)) / dt;
      if (fLat * vLat < 0 && Math.abs(fLat) > maxStopLat) {
        fLat = Math.sign(fLat) * maxStopLat;
      }

      const slipRatio =
        pacejkaBlend * THREE.MathUtils.clamp((Math.abs(slipAngle) - 0.07) / 0.38, 0, 1);

      // Friction circle coupling prevents unrealistic combined longitudinal + lateral excess
      const maxTireForce = normalLoad * Math.max(gripCoeff, 1.46 * surfaceGripMul);
      const combinedMag = Math.hypot(fLong, fLat);
      if (combinedMag > maxTireForce && combinedMag > 1) {
        const scale = maxTireForce / combinedMag;
        fLong *= scale;
        fLat *= scale;
      }

      if (slipRatio > maxSlip) maxSlip = slipRatio;
      this.telemetry.wheels[i].slip = slipRatio;

      _forceVec
        .set(0, 0, 0)
        .addScaledVector(_wheelForward, fLong)
        .addScaledVector(_wheelRight, fLat);

      this._tmpForce.x = _forceVec.x;
      this._tmpForce.y = _forceVec.y;
      this._tmpForce.z = _forceVec.z;
      this.chassisBody.addForceAtPoint(this._tmpForce, this._tmpPoint, true);
    }

    // 8. Bluff-body Aerodynamic Drag & Subtle Yaw Stability Control
    const aeroDrag = -0.58 * speedMs * forwardSpeed;
    const downforce = -0.35 * speedMs * speedMs;
    this._tmpForce.x = _forward.x * aeroDrag + _up.x * downforce;
    this._tmpForce.y = _forward.y * aeroDrag + _up.y * downforce;
    this._tmpForce.z = _forward.z * aeroDrag + _up.z * downforce;
    this.chassisBody.addForce(this._tmpForce, true);

    // Smooth continuous cornering yaw stability & straight-line directional composure
    const speedStabBlend = THREE.MathUtils.smoothstep(speedKmh, 12, 30);
    const handbrakeStabFade = inputs.handbrake
      ? 0
      : THREE.MathUtils.smoothstep(this.rearGripScale, 0.55, 0.96);
    if (this.stabilityControl && speedStabBlend > 0.001 && handbrakeStabFade > 0.001) {
      const straightBlend =
        1.0 - THREE.MathUtils.smoothstep(Math.abs(this.steerAngle), 0.012, 0.048);
      const slipStabBlend = THREE.MathUtils.smoothstep(maxSlip, 0.08, 0.28);
      const straightCoeff = (1350 + speedRatio * 950) * straightBlend;
      const slipCoeff = (3100 + speedRatio * 2000) * slipStabBlend;
      const yawDampCoeff = Math.max(straightCoeff, slipCoeff) * speedStabBlend * handbrakeStabFade;
      if (yawDampCoeff > 1) {
        this._tmpTorque.x = 0;
        this._tmpTorque.y = -angVel.y * yawDampCoeff;
        this._tmpTorque.z = 0;
        this.chassisBody.addTorque(this._tmpTorque, true);
      }
    }

    // Gentle upright recovery torque when leaning past normal corner roll
    if (_up.y < 0.72) {
      this._tmpTorque.x = _up.z * 3200;
      this._tmpTorque.y = 0;
      this._tmpTorque.z = -_up.x * 3200;
      this.chassisBody.addTorque(this._tmpTorque, true);
    }

    // Controlled automatic upright recovery if overturned and stuck at low speed
    let groundedCount = 0;
    for (let i = 0; i < 4; i++) {
      if (groundedFlags[i]) groundedCount++;
    }
    this.preStepGrounded = groundedCount;
    if (_up.y < 0.38 && speedMs < 1.3) {
      this.overturnedTimer += dt;
      if (this.overturnedTimer >= 1.35) {
        const yaw = Math.atan2(-_forward.x, -_forward.z);
        const halfYaw = yaw * 0.5;
        const safeY = Math.max(bodyPos.y, getTerrainHeight(bodyPos.x, bodyPos.z)) + 0.55;
        this.chassisBody.setTranslation({ x: bodyPos.x, y: safeY, z: bodyPos.z }, true);
        this.chassisBody.setRotation(
          { x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) },
          true,
        );
        this._tmpVel.x = 0;
        this._tmpVel.y = 0;
        this._tmpVel.z = 0;
        this.chassisBody.setLinvel(this._tmpVel, true);
        this.chassisBody.setAngvel(this._tmpVel, true);
        this.overturnedTimer = 0;
      }
    } else {
      this.overturnedTimer = 0;
    }

    // Gentle parked / handbrake hill-hold on slopes without abrupt snapping
    if (
      (this.gearMode === 'P' || inputs.handbrake) &&
      groundedCount >= 2 &&
      speedMs < 0.35 &&
      noPedals
    ) {
      const holdDamp = Math.exp(-28.0 * dt);
      this._tmpVel.x = linVel.x * holdDamp;
      this._tmpVel.y = linVel.y;
      this._tmpVel.z = linVel.z * holdDamp;
      this.chassisBody.setLinvel(this._tmpVel, true);
    }

    // Cool down soft-obstacle, collision & impact feedback timers
    this.collisionCooldown = Math.max(0, this.collisionCooldown - dt);
    this.impactIntensity = Math.max(0, this.impactIntensity - dt * 3.8);
    if (this.softHitCooldowns.size > 0) {
      for (const [h, rem] of this.softHitCooldowns.entries()) {
        if (rem - dt <= 0) this.softHitCooldowns.delete(h);
        else this.softHitCooldowns.set(h, rem - dt);
      }
    }

    this.driftFactor = THREE.MathUtils.damp(this.driftFactor, maxSlip, 7.5, dt);

    // 9. Update Telemetry Snapshot
    if (speedMs < 0.08 || (isStopped && noPedals)) {
      this.smoothedSpeedKmh = THREE.MathUtils.damp(this.smoothedSpeedKmh, 0, 20.0, dt);
      if (this.smoothedSpeedKmh < 0.15) {
        this.smoothedSpeedKmh = 0;
      }
    } else {
      this.smoothedSpeedKmh = THREE.MathUtils.damp(this.smoothedSpeedKmh, trueSpeedKmh, 20.0, dt);
    }

    const displaySpeedKmh = this.smoothedSpeedKmh < 0.25 ? 0 : Math.round(this.smoothedSpeedKmh);
    this.telemetry.speedKmh = displaySpeedKmh;
    this.telemetry.speedMph = Math.round(displaySpeedKmh * 0.621371);
    this.telemetry.rpm = Math.round(this.currentRpm);
    this.telemetry.gearMode = this.gearMode;
    this.telemetry.gear =
      this.gearMode === 'R'
        ? -1
        : this.gearMode === 'P' || this.gearMode === 'N'
          ? 0
          : this.currentGear;
    this.telemetry.throttle = this.smoothThrottle;
    this.telemetry.brake = this.smoothBrake;
    this.telemetry.handbrake = inputs.handbrake;
    this.telemetry.steering = this.smoothSteerInput;
    this.telemetry.steerAngle = this.steerAngle;
    this.telemetry.isReversing = this.gearMode === 'R' || (forwardSpeed < -0.35 && speedMs > 0.25);
    this.telemetry.isBraking = isBrakingFlag;
    this.telemetry.driftFactor = this.driftFactor;
    this.telemetry.regionName = this.regionNameCache;
    this.telemetry.velocity[0] = linVel.x;
    this.telemetry.velocity[1] = linVel.y;
    this.telemetry.velocity[2] = linVel.z;
    this.telemetry.longitudinalG = this.smoothedLongG;
    this.telemetry.lateralG = this.smoothedLatG;
    this.telemetry.impactIntensity = this.impactIntensity;
  }

  private applyPostStepCollisionGuard(dt: number) {
    // 1. Soft roadside obstacles (small signposts/milestones): gentle speed scrub & yaw nudge, never launch
    if (this.softObstacleHandles.size > 0) {
      let softHitCount = 0;
      this.world.intersectionPairsWith(this.chassisCollider, (otherCol) => {
        const h = otherCol.handle;
        if (!this.softObstacleHandles.has(h) || this.softHitCooldowns.has(h)) return;
        this.softHitCooldowns.set(h, 0.75);
        softHitCount++;
      });
      if (softHitCount > 0) {
        const v = this.chassisBody.linvel();
        const av = this.chassisBody.angvel();
        this.chassisBody.setLinvel(
          { x: v.x * 0.91, y: Math.min(v.y, 0.15), z: v.z * 0.91 },
          true,
        );
        this.chassisBody.setAngvel(
          { x: av.x * 0.5, y: THREE.MathUtils.clamp(av.y + 0.14, -2.5, 2.5), z: av.z * 0.5 },
          true,
        );
      }
    }

    // 2. Check active solid obstacle contacts (guardrails, trees, buildings, traffic, toll islands)
    let hasSolidObstacleContact = false;
    if (this.groundHandles.size > 0) {
      const checkPair = (otherCol: RAPIER.Collider) => {
        const h = otherCol.handle;
        if (!this.groundHandles.has(h) && !this.softObstacleHandles.has(h)) {
          hasSolidObstacleContact = true;
        }
      };
      this.world.contactPairsWith(this.chassisCollider, checkPair);
      if (!hasSolidObstacleContact) {
        this.world.contactPairsWith(this.bumperCollider, checkPair);
      }
      if (!hasSolidObstacleContact) {
        this.world.contactPairsWith(this.cabinCollider, checkPair);
      }
    }

    // 3. Post-step impact velocity & angular rate clamping (eliminates unnatural launching & tumbling)
    const lv = this.chassisBody.linvel();
    const av = this.chassisBody.angvel();
    const r = this.chassisBody.rotation();
    _quat.set(r.x, r.y, r.z, r.w);
    _right.set(1, 0, 0).applyQuaternion(_quat).normalize();
    _up.set(0, 1, 0).applyQuaternion(_quat).normalize();
    _forward.set(0, 0, -1).applyQuaternion(_quat).normalize();

    const dvX = lv.x - this.preStepVel.x;
    const dvY = lv.y - this.preStepVel.y;
    const dvZ = lv.z - this.preStepVel.z;
    const dvHoriz = Math.hypot(dvX, dvZ);
    const spikeHorizThresh = Math.max(0.45, 45.0 * dt);
    const spikeUpThresh = Math.max(0.75, 75.0 * dt);
    const impactTriggerThresh = Math.max(1.2, 108.0 * dt);
    const isCollisionSpike =
      hasSolidObstacleContact || dvHoriz > spikeHorizThresh || dvY > spikeUpThresh;

    let vx = lv.x;
    let vy = lv.y;
    let vz = lv.z;
    let changedVel = false;

    // Suppress collision-induced upward velocity spikes so cars stay planted during side, barrier, tree & traffic hits
    if (isCollisionSpike || this.collisionCooldown > 0) {
      const maxAllowedUp =
        this.preStepGrounded > 0
          ? Math.max(0.42, this.preStepVel.y + 0.24)
          : hasSolidObstacleContact
            ? Math.max(0.45, this.preStepVel.y + 0.22)
            : 4.5;
      if (vy > maxAllowedUp) {
        vy = maxAllowedUp;
        changedVel = true;
      }
      if (dvHoriz > impactTriggerThresh) {
        this.collisionCooldown = 0.16;
        // Proportional engine RPM dip & restrained camera/visual impact intensity
        const impactRatio = THREE.MathUtils.clamp((dvHoriz - impactTriggerThresh) / 14.0, 0.08, 0.65);
        this.currentRpm = Math.max(IDLE_RPM, this.currentRpm * (1 - impactRatio * 0.55));
        this.shiftBlendTimer = Math.max(this.shiftBlendTimer, 0.18);
        this.impactIntensity = Math.max(
          this.impactIntensity,
          THREE.MathUtils.clamp((dvHoriz - impactTriggerThresh) / 14.0, 0.15, 1.0),
        );
      } else if (hasSolidObstacleContact) {
        this.collisionCooldown = Math.max(this.collisionCooldown, 0.08);
      }
    }

    // Global vertical & horizontal safety velocity bounds (allows smooth high-speed mountain climbing)
    if (vy > 11.5) {
      vy = 11.5;
      changedVel = true;
    } else if (vy < -28) {
      vy = -28;
      changedVel = true;
    }

    const horizSpeed = Math.hypot(vx, vz);
    if (horizSpeed > 85) {
      const s = 85 / horizSpeed;
      vx *= s;
      vz *= s;
      changedVel = true;
    }

    if (changedVel) {
      this._tmpVel.x = vx;
      this._tmpVel.y = vy;
      this._tmpVel.z = vz;
      this.chassisBody.setLinvel(this._tmpVel, true);
    }

    // Clamp pitch/roll & yaw rates in chassis local frame to prevent tumbling launches
    let pitchRate = av.x * _right.x + av.y * _right.y + av.z * _right.z;
    let yawRate = av.x * _up.x + av.y * _up.y + av.z * _up.z;
    let rollRate = av.x * _forward.x + av.y * _forward.y + av.z * _forward.z;

    const maxPitchRoll = isCollisionSpike ? 1.15 : 1.75;
    const maxYaw = isCollisionSpike ? 3.1 : 3.6;

    let changedAng = false;
    if (isCollisionSpike) {
      const spikeAngDamp = Math.exp(-44.0 * dt);
      pitchRate *= spikeAngDamp;
      rollRate *= spikeAngDamp;
      changedAng = true;
    }
    if (Math.abs(pitchRate) > maxPitchRoll) {
      pitchRate = Math.sign(pitchRate) * maxPitchRoll;
      changedAng = true;
    }
    if (Math.abs(rollRate) > maxPitchRoll) {
      rollRate = Math.sign(rollRate) * maxPitchRoll;
      changedAng = true;
    }
    if (Math.abs(yawRate) > maxYaw) {
      yawRate = Math.sign(yawRate) * maxYaw;
      changedAng = true;
    }

    // Gently damp residual horizontal roll/pitch when mostly upright on ground
    if (this.preStepGrounded >= 3 && _up.y > 0.88) {
      const stab = Math.exp(-3.2 * dt);
      pitchRate *= stab;
      rollRate *= stab;
      changedAng = true;
    }

    if (changedAng) {
      this._tmpAngVel.x = _right.x * pitchRate + _up.x * yawRate + _forward.x * rollRate;
      this._tmpAngVel.y = _right.y * pitchRate + _up.y * yawRate + _forward.y * rollRate;
      this._tmpAngVel.z = _right.z * pitchRate + _up.z * yawRate + _forward.z * rollRate;
      this.chassisBody.setAngvel(this._tmpAngVel, true);
    }
  }
}
