import * as THREE from 'three';

/**
 * Shared atmospheric & solar constants synchronized across Sky, Terrain,
 * Water, Roads, Distant Mountains, and Forest Foliage shaders.
 * Late-afternoon Eastern Himalayan sun angle (~20.7 deg elevation).
 */
export const SUN_OFFSET = new THREE.Vector3(116, 56, -92);
export const SUN_DIR = SUN_OFFSET.clone().normalize();

// Precomputed normalized SUN_DIR components for GLSL shaders
export const SUN_DIR_GLSL = `vec3(${SUN_DIR.x.toFixed(6)}, ${SUN_DIR.y.toFixed(6)}, ${SUN_DIR.z.toFixed(6)})`;

/**
 * Synchronized Sky & Horizon Fog Hex Colors (sRGB)
 */
export const SKY_BG_COLOR = '#b7d7e8';
export const FOG_BASE_COLOR = '#b5cfe0';

/**
 * Shared GLSL helpers for distance-delayed, elevation-aware atmospheric haze.
 * Keeps 0..55m foreground razor-sharp while blending distant valleys and mountain ridges
 * seamlessly into the sun-scattered horizon sky.
 */
export const ATMOS_HAZE_GLSL_PARS = /* glsl */ `
const vec3 ATMOS_SUN_DIR = ${SUN_DIR_GLSL};

vec3 applyAtmosphericHaze(vec3 baseCol, vec3 worldPos, float fogDens, float farBoost) {
  vec3 viewVec = worldPos - cameraPosition;
  float dist = length(viewVec);
  vec3 viewDir = viewVec / max(dist, 0.001);

  float sunAlign = max(0.0, dot(viewDir, ATMOS_SUN_DIR));
  float upElev = clamp(viewDir.y, 0.0, 0.45);

  // Matches SkyAndLighting SKY_FRAG horizon transition (cool azure away, warm champagne toward sun)
  vec3 coolHorizon = vec3(0.69, 0.80, 0.88);
  vec3 warmHorizon = vec3(0.95, 0.83, 0.67);
  vec3 zenithTint = vec3(0.42, 0.64, 0.84);
  vec3 hazeCol = mix(coolHorizon, warmHorizon, pow(sunAlign, 2.0) * 0.68);
  hazeCol = mix(hazeCol, zenithTint, smoothstep(0.04, 0.35, upElev) * 0.35);

  // Keep nearby road, signs, trees, and vehicle completely crisp
  float nearClear = smoothstep(46.0, 138.0, dist);
  float dShift = max(0.0, dist - 42.0);
  float expAerial = 1.0 - exp(-fogDens * fogDens * dShift * dShift * (1.22 + farBoost));

  // Low river gorges & valley floors hold slightly denser cool moisture mist than exposed upper ridges
  float valleyLow = 1.0 - smoothstep(8.0, 92.0, worldPos.y);
  float valleyMist = nearClear * (1.0 - exp(-dShift * 0.00056)) * valleyLow * 0.36;

  // Soft golden forward-scatter mist boost when looking toward the afternoon sun
  float sunMistLift = pow(sunAlign, 3.0) * nearClear * (1.0 - exp(-dShift * 0.00048)) * 0.20;

  float hazeAmt = clamp(max(expAerial * nearClear, valleyMist) + sunMistLift, 0.0, 0.94);
  return mix(baseCol, hazeCol, hazeAmt);
}
`;
