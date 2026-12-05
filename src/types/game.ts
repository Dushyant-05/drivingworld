export type GameMode = 'menu' | 'playing';

export type CameraMode = 'chase' | 'driver';

export type SpeedUnit = 'kmh' | 'mph';

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

export type ResolutionScale = 0.75 | 1 | 1.25 | 1.5;

export type FrameRateLimit = 'native' | 60 | 30;

export type TouchControlScale = 'compact' | 'standard' | 'large';

export type GearboxState = 'P' | 'R' | 'N' | 'D';

export interface GameSettings {
  graphicsQuality: GraphicsQuality;
  resolutionScale: ResolutionScale;
  frameRateLimit: FrameRateLimit;
  audioEnabled: boolean;
  audioVolume: number;
  engineVolume: number;
  environmentVolume: number;
  cameraSensitivity: number;
  steeringSensitivity: number;
  touchControlScale: TouchControlScale;
  touchControlOpacity: number;
  speedUnit: SpeedUnit;
  stabilityControl: boolean;
  tractionControl: boolean;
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
  rpm: number; // 800 - 5200
  maxRpm: number;
  gearMode: GearboxState; // P, R, N, D
  gear: number; // -1 = R, 0 = P/N, 1..5 = forward step inside D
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
