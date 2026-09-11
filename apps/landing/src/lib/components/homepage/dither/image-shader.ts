import { DITHER_GLSL_COMMON } from "./shader";

export const DITHER_IMAGE_FRAGMENT_SHADER = `#version 300 es
precision highp float;

uniform sampler2D u_image;
uniform float u_mode;
uniform vec2 u_resolution;
uniform float u_cell;
uniform float u_pattern;
uniform vec2 u_light;
uniform float u_lightRadius;
uniform float u_inner;
uniform float u_lightGain;
uniform float u_black;
uniform float u_white;
uniform float u_gamma;
uniform float u_gain;
uniform float u_breath;
uniform float u_bright;
uniform float u_high;
uniform float u_noiseScale;
uniform vec2 u_drift;
uniform float u_time;
uniform vec4 u_ground;
uniform vec4 u_inkDeep;
uniform vec4 u_inkBright;
uniform vec4 u_inkHigh;

out vec4 outColor;
${DITHER_GLSL_COMMON}
void main() {
  vec2 uv = vec2(gl_FragCoord.x, u_resolution.y - gl_FragCoord.y) / u_resolution;
  vec2 px = uv * u_resolution * u_cell;
  vec3 rgb = texture(u_image, uv).rgb;
  float value = u_mode < 0.5 ? dot(rgb, vec3(0.2126, 0.7152, 0.0722)) : 1.0;
  float level = pow(clamp((value - u_black) / (u_white - u_black), 0.0, 1.0), u_gamma);
  float breath = mix(u_breath, 1.0, fbm(px * u_noiseScale + u_drift * u_time));
  float key = 1.0 + u_lightGain * (1.0 - smoothstep(u_inner, u_inner + u_lightRadius, distance(px, u_light)));
  float density = u_gain * level * breath * key;
  float t = threshold(ivec2(gl_FragCoord.xy));
  float deep = step(t, density);
  float bright = step(t, density - u_bright);
  float high = step(t, density - u_high);
  outColor = mix(mix(mix(u_ground, u_inkDeep, deep), u_inkBright, bright), u_inkHigh, high);
}
`;
