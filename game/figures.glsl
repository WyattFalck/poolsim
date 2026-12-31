// Lights a modelled person, or what they hold, as game/people.glsl lights the traced ones.
precision highp float;
precision highp int;
in vec3 at, normal; in vec2 uv; flat in int piece;
uniform sampler2D skin, bumps, deep; uniform highp sampler2DShadow dark; uniform mat4 sunward;
uniform vec3 eye, cloth, air, sun, tint, flesh; uniform vec4 lampA, lampB; uniform vec2 size;
uniform float strength, key, frame; uniform bool host, plain, sheer; uniform vec3 propA, propB;
layout(location = 0) out vec4 color;
layout(location = 1) out vec4 where_;
const float W = 2.24, H = 1.12;
const vec3 WARM = vec3(1.0, 0.8, 0.55), SUN = vec3(0.5505, 0.7865, 0.2800);
uniform sampler2D stick;
#include cue
float speck(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

void main() {
  float far = distance(at, eye); if (far > texelFetch(deep, ivec2(gl_FragCoord.xy), 0).r) discard;
  vec3 d = (at - eye) / far, n = normalize(normal), c; float shine = 0.03, rough = 0.62, soft = 0.0, px = length(fwidth(at)); vec3 round_ = n;
  if (piece < 3) {
    vec4 t = texture(skin, uv); c = t.rgb * t.rgb * (0.68 * t.rgb + 0.32);                       // to true brightness
    if (piece == 2) { if (t.a < 0.25 + 0.5 * speck(gl_FragCoord.xy + 5.588238 * mod(frame, 8.0))) discard; shine = 0.020; rough = 0.50; }
    float like = distance(t.rgb / (dot(t.rgb, vec3(1)) + 0.05), flesh); bool bare = piece == 1 || like < 0.055 && dot(t.rgb, vec3(1)) > 0.35 * dot(vec3(1), vec3(1)) * 0.5;
    if (piece < 2) {
      vec3 dx = dFdx(at), dy = dFdy(at); vec2 ux = dFdx(uv), uy = dFdy(uv); float det = ux.x * uy.y - ux.y * uy.x;
      vec3 T = (dx * uy.y - dy * ux.y) * sign(det), B = (dy * ux.x - dx * uy.x) * sign(det); T -= n * dot(n, T); B -= n * dot(n, B); float l = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
      vec3 m = texture(bumps, uv).xyz * 2.0 - 1.0; m.xy *= 1.15; n = normalize(T * l * m.x + B * l * m.y + n * max(m.z, 0.2));
    }
    if (bare) { soft = 1.0; shine = 0.022; rough = 0.52; c = mix(vec3(dot(c, vec3(0.30, 0.59, 0.11))), c, 0.84); } else if (piece == 0) c *= tint;
    if (dot(round_, d) > 0.0) n = -n;                                                              // the back of a sleeve or a lock of hair
    if (dot(n, d) > 0.0) n = normalize(n - 1.02 * dot(n, d) * d);
  } else if (piece == 3) {
    vec3 w = normalize(propB - propA), u = normalize(cross(w, abs(w.z) < 0.98 ? vec3(0, 0, 1) : vec3(1, 0, 0))), v = cross(w, u); Cue q = cueAt(stick, clamp(dot(at - propA, w), 0.0, CUE_LONG), atan(dot(at - propA, v), dot(at - propA, u)) / 6.2831853, n, w, px);
    c = q.color; n = q.n; shine = 0.06 * q.polish; rough = mix(0.6, 0.18, q.polish);
  }
  else if (piece == 4) { float h = dot(at - propA, normalize(propB - propA)); c = h > 0.128 ? vec3(0.72, 0.66, 0.52) : h < 0.010 ? vec3(0.25, 0.22, 0.18) : mix(vec3(0.42, 0.17, 0.020), vec3(0.62, 0.30, 0.045), h / 0.13); shine = 0.10; rough = 0.10; }
  else { c = vec3(0.35, 0.33, 0.30); shine = 0.5; rough = 0.2; }

  float lit = 1.0; { vec4 q = sunward * vec4(at + round_ * 0.012, 1.0); vec3 s = q.xyz * 0.5 + 0.5; if (all(lessThan(abs(q.xyz), vec3(0.98)))) { float e = speck(gl_FragCoord.xy + 5.588238 * mod(frame, 8.0)) * 6.2832; lit = 0.0; for (int i = 0; i < 6; i++) { float a = e + float(i) * 2.4, r = sqrt((float(i) + 0.5) / 6.0) * 0.0065; lit += texture(dark, vec3(s.xy + r * vec2(cos(a), sin(a)), s.z - 0.004)); } lit /= 6.0; } }
  vec3 light = vec3(0), gleam = vec3(0); float seep = 0.30 * soft; int lamps = host ? 3 : 2;
  for (int i = 0; i < lamps; i++) {
    vec4 l = host ? vec4(W * (i == 0 ? 0.18 : i == 1 ? 0.5 : 0.82), H * 0.5, 1.02, 0.40) : i == 0 ? lampA : lampB; vec3 v = l.xyz - at; float r2 = dot(v, v); v /= sqrt(r2);
    float power = l.w / (r2 + (host ? 0.15 : 0.35)) * (host ? smoothstep(-0.25, 0.5, v.z) : 1.0), shade = host || i == 0 ? mix(0.16, 1.0, lit) : 0.85, k = dot(n, v);
    light += WARM * power * (shade * max(0.0, (k + seep) / (1.0 + seep)) * mix(vec3(1), vec3(1.12, 0.92, 0.86), soft * smoothstep(0.5, -0.1, k)) + 0.05);
    vec3 h = normalize(v - d); float e = 2.0 / (rough * rough * rough * rough + 0.002); gleam += WARM * power * shade * shine * (e + 2.0) * 0.16 * pow(max(0.0, dot(n, h)), e) * step(0.0, k);
  }
  if (piece == 2) gleam = min(gleam * 0.7, vec3(0.035)); else if (piece == 1) gleam = min(gleam, vec3(0.10));
  light += sun * max(0.0, (dot(n, SUN) + seep) / (1.0 + seep)) * (sun.x > 0.0 ? lit : 1.0); float open = mix(0.62, 1.0, 0.5 + 0.5 * lit); light += air * open * (0.68 + 0.32 * n.z);
  if (host) { vec2 q = max(abs(at.xy - vec2(W, H) * 0.5) - vec2(W, H) * 0.5, 0.0); light += cloth * 0.55 * max(0.0, 0.5 - 0.5 * n.z) * exp(-dot(q, q) * 3.0) * smoothstep(-0.75, 0.05, at.z); }
  float edge = pow(1.0 - max(0.0, -dot(n, d)), 4.0); c = (c * light + gleam + (air + light * 0.15) * edge * (0.04 + shine) * open) * 1.25 * key;
  where_ = vec4(far, 1.0, 0.0, 1.0) * strength; if (plain) { color = vec4(min(c, vec3(mix(0.4, 3.0, strength * strength))), 1.0) * strength; return; }
  c = pow(clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0), vec3(1.0 / 2.2)); color = vec4(c, 1.0) * strength;
}
