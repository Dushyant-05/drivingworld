export type GameMode = 'menu' | 'playing';

export type CameraMode = 'chase' | 'hood';

export type SpeedUnit = 'kmh' | 'mph';

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

export type GearboxState = 'P' | 'R' | 'N' | 'D';

export interface GameSettings {
  graphicsQuality: GraphicsQuality;
  audioEnabled: boolean;
  audioVolume: number;
  cameraSensitivity: number;
  speedUnit: SpeedUnit;
  paintColor: string;
}

export interface WheelTelemetry {
  suspensionOffset: number; // vertical offset in meters from mount point
  spinAngle: number; // accumulated roll angle in radians
  steerAngle: number; // steering angle in radians (front wheels)
  grounded: boolean;
  slip: number;
}

export interface VehicleTelemetry {
  speedKmh: number;
  speedMph: number;
  rpm: number; // 900 - 8000
  maxRpm: number;
  gearMode: GearboxState; // P, R, N, D
  gear: number; // -1 = R, 0 = P/N, 1..6 = forward step inside D
  throttle: number; // 0..1
  brake: number; // 0..1
  handbrake: boolean;
  steering: number; // smooth normalized -1..1
  steerAngle: number; // actual front wheel angle (radians)
  isReversing: boolean;
  isBraking: boolean;
  driftFactor: number; // 0..1
  regionName: string;
  position: [number, number, number];
  quaternion: [number, number, number, number];
  velocity: [number, number, number];
  longitudinalG: number;
  lateralG: number;
  impactIntensity: number;
  wheels: [WheelTelemetry, WheelTelemetry, WheelTelemetry, WheelTelemetry]; // FL, FR, RL, RR
}

export interface ControlInputs {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (right) .. +1 (left)
  handbrake: boolean;
  resetPressed: boolean;
}
