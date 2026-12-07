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
export const FOG_BASE_COLOR = '#b7d0e1';

/**
 * Shared GLSL helpers for distance-delayed, elevation-aware & region-coherent
 * atmospheric depth. Keeps 0..52m foreground road & signs completely crisp while
 * smoothly layering river valley mist, hillside atmospheric perspective, and
 * distant Himalayan ridge separation without abrupt region boundaries.
 */
export const ATMOS_HAZE_GLSL_PARS = /* glsl */ `
const vec3 ATMOS_SUN_DIR = ${SUN_DIR_GLSL};

vec3 applyAtmosphericHaze(vec3 baseCol, vec3 worldPos, float fogDens, float farBoost) {
  vec3 viewVec = worldPos - cameraPosition;
  float dist = length(viewVec);
  vec3 viewDir = viewVec / max(dist, 0.001);

  float sunAlign = max(0.0, dot(viewDir, ATMOS_SUN_DIR));
  float upElev = clamp(viewDir.y, 0.0, 0.48);

  // Smooth continuous regional weights in world XZ (zero hard edges across borders)
  float mountainMask = smoothstep(-340.0, -760.0, worldPos.z) * smoothstep(14.0, 32.0, worldPos.y);
  float teaMask = smoothstep(-140.0, -340.0, worldPos.x)
    * smoothstep(-200.0, -420.0, worldPos.z)
    * (1.0 - smoothstep(-820.0, -1040.0, worldPos.z));
  float riverBasinMask = (1.0 - smoothstep(11.5, 22.0, worldPos.y))
    * smoothstep(-20.0, 140.0, worldPos.z)
    * (1.0 - smoothstep(520.0, 740.0, worldPos.z));
  float highwayMask = smoothstep(520.0, 820.0, worldPos.x)
    * smoothstep(-460.0, -240.0, worldPos.z)
    * (1.0 - smoothstep(820.0, 1020.0, worldPos.z));
  float townMask = (1.0 - smoothstep(320.0, 560.0, abs(worldPos.x - 40.0)))
    * smoothstep(580.0, 780.0, worldPos.z);

  // Regional haze density scaling: clear road visibility in Town/NH-37, deeper ridge perspective in Hills/River
  float regionDensMult = 1.0;
  regionDensMult = mix(regionDensMult, 1.06, teaMask * 0.7);
  regionDensMult = mix(regionDensMult, 1.14, riverBasinMask * 0.85);
  regionDensMult = mix(regionDensMult, 1.22, mountainMask);
  regionDensMult = mix(regionDensMult, 0.84, highwayMask);
  regionDensMult = mix(regionDensMult, 0.74, townMask);

  // Synchronized with SkyAndLighting SKY_FRAG horizon palette
  vec3 coolHorizon = vec3(0.69, 0.80, 0.88);
  vec3 warmHorizon = vec3(0.95, 0.83, 0.67);
  vec3 zenithTint = vec3(0.42, 0.64, 0.84);
  vec3 valleyCoolTint = vec3(0.62, 0.76, 0.86);

  vec3 hazeCol = mix(coolHorizon, warmHorizon, pow(sunAlign, 2.0) * 0.66);
  // Countryside & tea lowlands receive a slightly warmer golden atmospheric perspective
  vec3 lowlandWarm = mix(hazeCol, vec3(0.84, 0.85, 0.79), 0.16 * (1.0 - mountainMask) * (1.0 - riverBasinMask));
  hazeCol = mix(lowlandWarm, mix(hazeCol, valleyCoolTint, 0.28), clamp(mountainMask * 0.65 + riverBasinMask * 0.55, 0.0, 1.0));
  hazeCol = mix(hazeCol, zenithTint, smoothstep(0.04, 0.36, upElev) * 0.34);

  // Preserve crystal-clear foreground driving sightlines (0..52m completely untouched; wider in town/highway)
  float clearStart = mix(50.0, 66.0, max(highwayMask, townMask));
  float clearEnd = mix(145.0, 175.0, max(highwayMask, townMask));
  float nearClear = smoothstep(clearStart, clearEnd, dist);
  float dShift = max(0.0, dist - (clearStart - 4.0));

  float effDens = fogDens * regionDensMult;
  float expAerial = 1.0 - exp(-effDens * effDens * dShift * dShift * (1.18 + farBoost));

  // Low river gorges & valley floors hold soft cool moisture mist at mid-far range
  float valleyLow = 1.0 - smoothstep(9.0, 88.0, worldPos.y);
  float riverBoost = 1.0 + riverBasinMask * 0.32;
  float valleyMist = nearClear * (1.0 - exp(-dShift * 0.00054 * riverBoost)) * valleyLow * 0.34 * mix(1.0, 0.55, townMask);

  // Subtle mountain saddle mist separating mid-hills from distant Himalayan ranges
  float saddleBand = exp(-pow((worldPos.y - 46.0) / 26.0, 2.0)) * mountainMask;
  float ridgeDepthMist = nearClear * smoothstep(210.0, 920.0, dist) * saddleBand * 0.24;

  // Gentle golden Mie forward-scatter toward late-afternoon sun
  float sunMistLift = pow(sunAlign, 3.0) * nearClear * (1.0 - exp(-dShift * 0.00046)) * 0.19;

  float hazeAmt = clamp(max(expAerial * nearClear, valleyMist + ridgeDepthMist) + sunMistLift, 0.0, 0.94);
  return mix(baseCol, hazeCol, hazeAmt);
}
`;
