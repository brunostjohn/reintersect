import type { DitherPattern } from "./types";

export const DITHER_MAX_AVOID = 8;

export const DITHER_PATTERN_CODES: Record<DitherPattern, number> = {
  bayer8: 1,
  bayer4: 2,
  lines: 3,
  dots: 4,
};

export const DITHER_VERTEX_SHADER = `#version 300 es
void main() {
  vec2 position = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

export const DITHER_GLSL_COMMON = `
float bayer8(ivec2 cell) {
  int x = cell.x & 7;
  int y = cell.y & 7;
  int q = x ^ y;
  int value = ((q & 1) << 5) | ((y & 1) << 4) | ((q & 2) << 2) | ((y & 2) << 1) | ((q & 4) >> 1) | ((y & 4) >> 2);
  return (float(value) + 0.5) / 64.0;
}

float bayer4(ivec2 cell) {
  int x = cell.x & 3;
  int y = cell.y & 3;
  int q = x ^ y;
  int value = ((q & 1) << 3) | ((y & 1) << 2) | (q & 2) | ((y & 2) >> 1);
  return (float(value) + 0.5) / 16.0;
}

float threshold(ivec2 cell) {
  if (u_pattern < 1.5) return bayer8(cell);
  if (u_pattern < 2.5) return bayer4(cell / 2);
  float grain = 0.35 * bayer8(cell);
  if (u_pattern < 3.5) return max(abs(fract(float(cell.y) / 6.0) * 2.0 - 1.0), grain);
  vec2 blockCentre = fract(vec2(cell) / 6.0) - 0.5;
  return max(clamp(length(blockCentre) * 2.0, 0.0, 1.0), grain);
}

float hash(vec2 point) {
  vec3 q = fract(vec3(point.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float noise(vec2 point) {
  vec2 i = floor(point);
  vec2 f = fract(point);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 point) {
  float value = 0.5 * noise(point);
  value += 0.25 * noise(point * 2.03 + 7.1);
  value += 0.125 * noise(point * 4.07 + 3.3);
  return value / 0.875;
}
`;

export const DITHER_FRAGMENT_SHADER = `#version 300 es
precision highp float;

const int MAX_AVOID = 8;

uniform vec2 u_resolution;
uniform float u_cell;
uniform vec4 u_frame;
uniform vec4 u_avoid[MAX_AVOID];
uniform int u_avoidCount;
uniform float u_feather;
uniform float u_pattern;
uniform float u_origin;
uniform vec2 u_radius;
uniform float u_intensity;
uniform float u_noiseScale;
uniform vec2 u_drift;
uniform float u_time;
uniform float u_gain;
uniform float u_bright;
uniform vec4 u_inkDeep;
uniform vec4 u_inkBright;
uniform float u_order;
uniform vec2 u_find;
uniform vec2 u_findShape;

out vec4 outColor;
${DITHER_GLSL_COMMON}
const float NOISE_PERIOD = 0.4;
const float FIND_CORE = 0.3;
const vec2 SETTLE_SEED = vec2(71.0, 113.0);

const float NOISE_MIN_LEVEL = 0.004;

float noiseThreshold(ivec2 cell) {
  vec2 point = vec2(cell);
  float epoch = mod(floor(u_time / NOISE_PERIOD + hash(point + 41.0)), 251.0);
  return hash(point + epoch * vec2(17.13, 9.71));
}

float findBand(vec2 px, vec2 frameSize) {
  if (u_find.y <= 0.0) return 0.0;
  float centre = u_frame.x + u_find.x * frameSize.x;
  float offset = abs(px.x - centre) / max(u_findShape.x * frameSize.x, 1.0);
  return u_find.y * (1.0 - smoothstep(FIND_CORE, 1.0, offset));
}

float clearance(vec2 px) {
  float keep = 1.0;
  for (int i = 0; i < MAX_AVOID; i++) {
    if (i >= u_avoidCount) break;
    vec4 rect = u_avoid[i];
    vec2 centre = 0.5 * (rect.xy + rect.zw);
    vec2 extent = 0.5 * (rect.zw - rect.xy);
    vec2 d = abs(px - centre) - extent;
    float distance = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
    keep *= smoothstep(0.0, u_feather, distance);
  }
  return keep;
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, u_resolution.y - gl_FragCoord.y) * u_cell;
  vec2 frameSize = u_frame.zw - u_frame.xy;
  vec2 origin = vec2(u_frame.x + u_origin * frameSize.x, u_frame.y);
  vec2 radius = vec2(u_radius.x * frameSize.x, min(u_radius.y * frameSize.y, max(u_frame.y, 1.0)));
  float glow = (1.0 - smoothstep(0.0, 1.0, length((px - origin) / radius))) * step(px.y, u_frame.y);
  if (glow <= 0.0) {
    outColor = vec4(0.0);
    return;
  }
  float breath = mix(0.82, 1.0, fbm(px * u_noiseScale + u_drift * u_time));
  float keep = clearance(px);
  float density = u_gain * u_intensity * pow(glow, 1.4) * breath * keep;
  float band = findBand(px, frameSize);
  float rise = 1.0 - smoothstep(0.0, 1.0, (u_frame.y - px.y) / radius.y);
  float lift = band * rise * smoothstep(0.0, 0.08, glow);
  density = max(density, u_findShape.y * u_intensity * pow(lift, 1.4) * breath * keep);
  ivec2 cell = ivec2(gl_FragCoord.xy);
  bool ordered = u_order >= 1.0 || hash(vec2(cell) + SETTLE_SEED) < max(u_order, band);
  float level = ordered ? threshold(cell) : max(noiseThreshold(cell), NOISE_MIN_LEVEL);
  float deep = step(level, density);
  float bright = step(level, density - u_bright);
  outColor = mix(u_inkDeep * deep, u_inkBright, bright);
}
`;
