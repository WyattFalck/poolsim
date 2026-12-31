/* Small things in the air: dust in the lamplight, snow over the lake, and the chalk that flies off a hard hit. */
export const MOTES = `in vec2 p; uniform vec3 eye, right, up, ahead; uniform vec2 lens, shift, full; uniform float time; uniform int snow, dust; uniform vec4 hit, blow; uniform vec4 lamp[9]; out vec4 tint; out float far;
float h(float n) { return fract(sin(n * 127.1) * 43758.5453); }
void main() {
  int i = gl_InstanceID; float k = float(i) + 1.0, wide, power; vec3 at, c; vec3 s = vec3(h(k), h(k + 0.37), h(k + 0.71));
  if (i < dust) {
    if (snow == 1) {
      vec3 b = vec3(14.0, 14.0, 7.0); at = eye + mod(s * b + vec3(0.55, 0.25, -0.55 - 0.35 * s.x) * time + vec3(sin(time * 0.9 + k), cos(time * 0.7 + k * 1.3), 0.0) * 0.12 - eye, b) - b * 0.5; if (at.z < -0.79 || at.x > -0.2 && at.x < 2.44 && at.y > -0.2 && at.y < 1.32 && at.z < 0.6) at.z = -99.0; wide = 0.0035 + 0.003 * s.y; power = 0.55; c = vec3(0.85, 0.9, 1.0);
    } else {
      vec3 b = vec3(7.0, 6.0, 1.9); at = vec3(-2.2, -2.4, -0.4) + mod(s * b + vec3(sin(time * 0.11 + k), cos(time * 0.13 + k * 1.7), 0.0) * 0.35 + vec3(0.0, 0.0, -0.012 * time * (0.5 + s.x)), b); wide = 0.0011 + 0.0011 * s.z; power = 0.0; c = vec3(1.0, 0.82, 0.58);
      for (int j = 0; j < 9; j++) { vec3 v = at - lamp[j].xyz; float r2 = dot(v, v); power += lamp[j].w * smoothstep(0.35, 0.75, -v.z / sqrt(r2 + 1e-5)) / (r2 + 0.08); } power *= 0.30 + 0.70 * pow(0.5 + 0.5 * sin(time * (0.6 + s.y) + k * 3.0), 3.0);
    }
  } else {
    float t = blow.w, slow = (1.0 - exp(-t * 7.0)) / 7.0, a = 6.2831853 * s.x; vec3 go = vec3(blow.xy, 0.0) * (0.25 + 0.9 * s.y) + vec3(cos(a), sin(a), 0.55 + s.z) * 0.38; at = hit.xyz + go * slow * hit.w * 1.6 + vec3(0.0, 0.0, -0.045 * t * t); at.z = max(at.z, 0.001);
    wide = 0.0025 + 0.018 * t * (0.4 + s.y); power = 0.16 * hit.w * exp(-t * 3.2) * step(0.0, t) * step(t, 1.6); c = vec3(0.42, 0.68, 0.95);
  }
  vec3 v = at - eye; float w = dot(v, ahead); far = length(v); float px = wide / max(w, 0.01) / lens.y * full.y * 0.5, big = max(px, 0.9); power *= min(1.0, px * px / (big * big)) * smoothstep(0.25, 0.6, w);
  tint = vec4(c * power, 1.0); if (w < 0.1 || power < 0.0005) { gl_Position = vec4(2.0, 2.0, 0.0, 1.0); return; }
  gl_Position = vec4((vec2(dot(v, right), dot(v, up)) / w - shift) / lens + p * big * 2.0 / full, 0.0, 1.0); corner = p;
}`.replace("out float far;", "out float far; out vec2 corner;");
export const MOTE = `precision highp float; precision highp int; in vec4 tint; in float far; in vec2 corner; uniform sampler2D deep, who; layout(location = 0) out vec4 color;
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy); vec2 w = texelFetch(who, q, 0).rg; float d = texelFetch(deep, q, 0).r; if (w.g > 0.5) d = min(d, w.r / w.g); if (far > d) discard;
  color = vec4(tint.rgb * exp(-dot(corner, corner) * 2.2), 0.0);
}`;
