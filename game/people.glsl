// Draws one person into the finished view, in front of or behind whatever is there.
precision highp float;
precision highp int;
#include person
uniform bool host;               // the opponent, by the lamps of the player's table; the others have the two lamps nearest them
uniform vec3 eye, right, up, ahead, cloth;
uniform vec2 lens, size, shift;
uniform bool plain;              // leave it in true brightness, for the film stage
uniform sampler2D deep;
uniform vec3 air, sun;           // light from all round, and daylight
uniform float strength, key;       // key: how brightly they are lit
layout(location = 0) out vec4 color;
layout(location = 1) out vec4 where_;       // how far off, for the film stage
const float W = 2.24, H = 1.12;
const vec3 WARM = vec3(1.0, 0.8, 0.55), SUN = vec3(0.5505, 0.7865, 0.2800);

void main() {
  vec2 v = (2.0 * gl_FragCoord.xy / size - 1.0) * lens + shift; vec3 o = eye, d = normalize(ahead + right * v.x + up * v.y); float wide = 2.0 * lens.y / size.y;
  summon();
  float mid = dot(J[1].xyz - o, d), t = max(0.42, mid - 1.6), end = mid + 1.6, near = 1e9, at = t; if (J[25].w > 0.5) end = max(end, 9.0);
  end = min(end, texelFetch(deep, ivec2(gl_FragCoord.xy), 0).r); if (t >= end) discard;
  // One loop asks for every distance, because each place that calls person() makes the browser take seconds longer to
  // get this ready. First it walks along the ray; then it feels round the place it found: 0 what it is, 1-4 which way
  // it faces, 5 how open it is, 6-7 whether daylight gets there, 8 on two for each lamp.
  int stage = -1, m = 0, lamps = host ? 3 : 2, last = 8 + 2 * lamps; vec3 p = vec3(0), q = o + d * t, n = vec3(0), lampAt[3], dirs[3]; float px = 0.0, a = 0.0, felt[14], power[3]; for (int i = zero; i < 14; i++) felt[i] = 1.0;
  for (int i = zero; i < 100; i++) {
    float h = person(q);
    if (stage < 0) {
      float s = h / (wide * t); bool hit = h < max(0.0006, 0.35 * wide * t); if (s < near) { near = s; at = t; } if (hit) { near = 0.0; at = t; }
      t += max(h * 0.88, 0.0015); q = o + d * t;
      if (hit || t >= end || i > 74) { a = clamp(1.1 - near * 0.8, 0.0, 1.0); if (a <= 0.0) break; stage = 0; p = o + d * at; px = wide * at; q = p; }
      continue;
    }
    float e = max(0.0009, px * 0.7); if (stage == 0) m = part; else if (stage < 5) n += h * (2.0 * vec3(((stage + 2) >> 1) & 1, ((stage - 1) >> 1) & 1, (stage - 1) & 1) - 1.0); else felt[stage] = h;
    if (stage == 4) {
      n = normalize(n); if (dot(n, d) > 0.0) n = normalize(n - 1.02 * dot(n, d) * d);
      for (int k = zero; k < 3; k++) { vec4 l = host ? vec4(W * (k == 0 ? 0.18 : k == 1 ? 0.5 : 0.82), H * 0.5, 1.02, 0.40) : k == 0 ? J[24] : J[26]; vec3 v = l.xyz - p; float r2 = dot(v, v); dirs[k] = v / sqrt(r2); power[k] = l.w / (r2 + (host ? 0.15 : 0.35)) * (host ? smoothstep(-0.25, 0.5, dirs[k].z) : 1.0); }
    }
    stage++; if (stage == 6 && sun.x <= 0.0) stage = 8; if (stage >= last) break;
    if (stage < 5) q = p + e * (2.0 * vec3(((stage + 2) >> 1) & 1, ((stage - 1) >> 1) & 1, (stage - 1) & 1) - 1.0);
    else if (stage == 5) q = p + n * 0.08; else if (stage < 8) q = p + SUN * (stage == 6 ? 0.10 : 0.24); else { int k = (stage - 8) / 2; q = p + dirs[k] * (stage % 2 == 0 ? 0.11 : 0.045) + n * 0.004; }
  }
  if (a <= 0.0) discard;
  if (m == HAIR_) { vec3 h = faceward(p); float s = atan(h.x, h.z + 0.02) * 46.0; n = normalize(n + 0.55 / (1.0 + px * 900.0) * J[27].xyz * (noise3(vec3(s, h.y * 26.0, h.z * 9.0)) + 0.6 * noise3(vec3(s * 2.7, h.y * 40.0, 3.0)) - 0.8)); }
  Look k = attire(p, m, px); vec3 light = vec3(0), gleam = vec3(0); float seep = 0.28 * k.soft;
  for (int i = zero; i < lamps; i++) {
    float shade = (0.35 + 0.65 * smoothstep(-0.02, 0.09, felt[8 + 2 * i] + 0.01)) * smoothstep(-0.02, 0.06, felt[9 + 2 * i] + 0.012), c = dot(n, dirs[i]);
    light += WARM * power[i] * shade * (max(0.0, (c + seep) / (1.0 + seep)) * mix(vec3(1), vec3(1.10, 0.92, 0.88), k.soft * smoothstep(0.5, -0.1, c)) + 0.05);
    vec3 h = normalize(dirs[i] - d); float e = 2.0 / (k.rough * k.rough * k.rough * k.rough + 0.002); gleam += WARM * power[i] * shade * k.shine * (e + 2.0) * 0.16 * pow(max(0.0, dot(n, h)), e) * step(0.0, c);
  }
  if (m == HAIR_) gleam = min(gleam * 0.5, vec3(0.22));
  float open = 0.40 + 0.60 * smoothstep(-0.01, 0.075, felt[5]); light += sun * smoothstep(-0.02, 0.05, felt[6] + 0.01) * smoothstep(-0.02, 0.05, felt[7] + 0.01) * max(0.0, (dot(n, SUN) + seep) / (1.0 + seep));
  light += air * open * (0.68 + 0.32 * n.z);
  if (host) { vec2 q = max(abs(p.xy - vec2(W, H) * 0.5) - vec2(W, H) * 0.5, 0.0); light += cloth * 0.55 * open * max(0.0, 0.5 - 0.5 * n.z) * exp(-dot(q, q) * 3.0) * smoothstep(-0.75, 0.05, p.z); }
  float edge = pow(1.0 - max(0.0, -dot(n, d)), 4.0); vec3 c = k.color * light + gleam + (air + light * 0.15) * edge * (0.05 + k.shine) * open;
  c *= 1.25 * key; where_ = vec4(at, 1.0, 0.0, 1.0) * a * strength; where_.a = a * strength; if (plain) { color = vec4(min(c, vec3(mix(0.4, 3.0, strength * strength))) * a, a) * strength; return; }
  c = pow(clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0), vec3(1.0 / 2.2)); vec2 w = gl_FragCoord.xy / size - 0.5; c *= 1.0 - 0.45 * dot(w, w);
  color = vec4(c * a, a) * strength;
}
