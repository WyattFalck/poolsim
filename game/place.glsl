// The solid room, lake or arena (game/place.ts): materials for every surface, lit by the light worked out beforehand,
// with shine from the nearest lamps, reflections of the surroundings, and soft shadows under whoever is walking about.
precision highp float;
precision highp int;
precision highp usampler2D;
in vec3 at, normal, light;
flat in ivec2 kind;
uniform vec3 eye;
uniform float time, fine;           // fine: how wide a pixel is at distance 1
uniform sampler2D signs;
uniform samplerCube env;
uniform int zero;                   // always 0: keeps the compiler from writing loops out, which takes it many seconds
uniform float mirror;               // 0 while the surroundings are being pictured
uniform int feet;
uniform vec4 foot[40];              // where shoes are, and how high
uniform int beadCount;
uniform vec4 beads[32];
uniform int glows;
uniform vec4 glow[24];              // lamps, for shine: place and strength
uniform vec3 hue[24];
layout(location = 0) out vec4 color;
const float W = 2.24, H = 1.12, D = 0.05, R = 0.028575, PI = 3.14159265, FLOOR = -0.8;
const vec2 MID = vec2(1.12, 0.56);
const vec3 SUN = vec3(0.5505, 0.7865, 0.2800);
#include kinds
#include wear
uniform float dim, key;             // how bright the room is, and the pool tables
float px;
float sat(float x) { return clamp(x, 0.0, 1.0); }
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = zero; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }


vec2 fold(vec2 p) { return vec2(min(p.x, W - p.x), min(p.y, H - p.y)); }
float holes(vec2 q) { return min(length(q + 0.02) - 0.066, length(q - vec2(W * 0.5, -0.04)) - 0.056); }
/** Distance to the cushions seen from above, negative inside: each is the space between its nose and its two cut ends. */
float cushion(vec2 q) {
  float corner = 0.6157, side = 0.2419;                       // how far the ends lean, as sines
  float long_ = max(q.y, max((0.088 - q.x) * corner + q.y * 0.788, (q.x - W * 0.5 + 0.065) * 0.9703 + q.y * side)), end = max(q.x, (0.088 - q.y) * corner + q.x * 0.788);
  return min(long_, end);
}

vec3 woodgrain(vec2 p, float id, vec3 dark, vec3 light) {     // p.x runs along the grain
  p += id * 13.7; float near = 1.0 / (1.0 + px * px * 160000.0);
  float warp = fbm(vec2(p.x * 1.6, p.y * 9.0)), ring = 0.5 + 0.5 * sin((p.y * 46.0 + warp * 9.0) * 2.4) ; ring = mix(0.5, ring, 1.0 / (1.0 + px * px * 9000.0));
  float fine = mix(0.5, noise(vec2(p.x * 22.0, p.y * 900.0)), near), pore = near * smoothstep(0.62, 0.9, noise(vec2(p.x * 40.0, p.y * 1500.0)));
  return mix(dark, light, clamp(ring * 0.55 + warp * 0.45 + (fine - 0.5) * 0.35, 0.0, 1.0)) * (1.0 - 0.45 * pore) * (0.85 + 0.3 * hash(id));
}

// A dartboard: twenty beds, the double and treble rings, and the bull
vec3 dartboard(vec2 p) {
  float d = length(p), a = atan(p.x, p.y) / (2.0 * PI) * 20.0 + 0.5; bool odd = mod(floor(a), 2.0) > 0.5;
  vec3 red = vec3(0.45, 0.02, 0.015), green = vec3(0.01, 0.16, 0.05), black = vec3(0.012), cream = vec3(0.62, 0.50, 0.30);
  if (d < 0.0075) return red;
  if (d < 0.017) return green;
  if (d > 0.172) return d > 0.18 && d < 0.212 && abs(fract(a) - 0.5) < 0.26 && hash(floor(p * 160.0)) > 0.35 ? vec3(0.6) : black;
  bool ringed = d > 0.160 || (d > 0.097 && d < 0.109);
  return ringed ? (odd ? green : red) : odd ? cream : black;
}
// Framed prints: balls and stripes in a few poster colours
vec3 poster(vec2 p, float k) {
  vec3 inks[4] = vec3[4](vec3(0.55, 0.42, 0.24), vec3(0.42, 0.06, 0.03), vec3(0.03, 0.16, 0.24), vec3(0.50, 0.28, 0.04));
  int i = int(k); vec3 back = inks[i % 4], c = back * (0.75 + 0.5 * fbm(p * 14.0 + k * 9.0));
  float d = length(p - vec2(0.0, 0.03)), ball = 0.15 + 0.03 * mod(k, 3.0);
  vec3 ink = i % 4 == 0 ? vec3(0.02) : vec3(0.70, 0.62, 0.46);
  if (d < ball) { c = ink; if (d < ball * 0.45) c = i % 4 == 0 ? vec3(0.70, 0.62, 0.46) : vec3(0.02); }
  if (abs(p.y + 0.24) < 0.022 || (abs(p.y + 0.285) < 0.008 && abs(p.x) < 0.15)) c = ink;
  if (i % 2 == 1 && abs(abs(p.x) - 0.21) < 0.006) c = ink;
  return c;
}


vec3 ice(vec2 p, out float gloss) {
  float r = length(p - MID), k = 1.0 / (1.0 + px * px * 300.0), deep = fbm(p * 0.9), vein = abs(fbm(p * 0.7 + 9.0) - 0.48), thin = abs(fbm(p * 2.3 + 31.0) - 0.5);
  vec3 c = mix(vec3(0.085, 0.19, 0.27), vec3(0.24, 0.38, 0.47), smoothstep(0.25, 0.75, deep));
  float w = px * 0.7, white = 0.7 * smoothstep(0.012 + w, 0.0, vein) + 0.35 * k * smoothstep(0.010 + w, 0.0, thin);
  for (int i = zero; i < 14; i++) { float a = hash(float(i) + 3.0) * 6.28, rr = 3.0 + 9.0 * hash(float(i) + 9.0); vec2 o = MID + vec2(cos(a), sin(a)) * (2.0 + 12.0 * hash(float(i) + 30.0)); white += 0.45 * smoothstep(0.016 + px, 0.004, abs(length(p - o) - rr)) * step(3.0, float(i) + 3.0) / (1.0 + px * 60.0); }
  float snow = smoothstep(0.50, 0.70, fbm(p * vec2(0.13, 0.22) + 2.0) + 0.3 * smoothstep(14.0, 60.0, r) - 0.15 * smoothstep(9.0, 4.0, r)) * (0.75 + 0.25 * noise(p * 5.0));
  gloss = 1.0 - 0.9 * snow; return mix(mix(c, vec3(0.55, 0.66, 0.74), min(white, 0.8)), vec3(0.78, 0.82, 0.88), snow);
}
vec3 sky(vec3 d) {
  float up = max(d.z, 0.0), s = max(dot(d, SUN), 0.0);
  vec3 c = mix(vec3(0.62, 0.47, 0.40), vec3(0.10, 0.20, 0.42), pow(clamp(up * 2.4, 0.0, 1.0), 0.55)) + vec3(0.9, 0.42, 0.16) * (0.35 * pow(s, 6.0) + 0.7 * pow(s, 60.0)) + vec3(6.0, 4.0, 2.4) * smoothstep(0.99965, 0.9998, s);
  vec2 q = d.xy / (d.z + 0.12) + time * 0.002; float cloud = smoothstep(0.50, 0.85, fbm(q * vec2(0.9, 1.9) + 4.0)) * smoothstep(0.02, 0.2, d.z);
  return mix(c, vec3(0.92, 0.62, 0.52), cloud * 0.55) * 0.30;
}
vec3 bumpy(vec3 n, vec2 u, float f, float k) { return normalize(n + k / (1.0 + px * f) * (vec3(noise(u * f), noise(u * f + 7.0), noise(u * f + 21.0)) - 0.5)); }

void main() {
  vec3 p = at, n = normalize(normal), v = eye - p; float far = length(v); v /= far; px = fine * far; int m = kind.x, id = kind.y;
  if (m == SKY) { color = vec4(sky(-v) * dim, 9000.0); return; }
  if (dot(n, v) < 0.0 && m != ROCK && m != ICE && m != PINE) n = -n;
  vec3 c = vec3(0.3), emit = vec3(0), l = light; float shine = 0.0, rough = 0.4, metal = 0.0;       // shine: how much is mirrored head on
  float cell = id == 1 && (m <= CUP || m == BASE) ? -3.3 : id == 2 && (m <= CUP || m == BASE) ? 3.4 : 0.0; vec3 t = p - vec3(0.0, cell, 0.0);
  vec2 wp = vec2(0.0); float wi = 0.0; vec3 wd = vec3(0.0), wl = vec3(0.0), grain = vec3(0.0);        // the wood, if it is wood
  if (m == RAIL) { vec2 q = fold(t.xy); bool end = q.x < q.y; float side = end ? (t.x < W * 0.5 ? 1.0 : 2.0) : (t.y < H * 0.5 ? 3.0 : 4.0); wp = end ? t.yx : t.xy; wi = side; wd = vec3(0.050, 0.012, 0.005); wl = vec3(0.23, 0.066, 0.020); }
  if (m == PLANKS) { float b = floor(p.y / 0.13), e = floor((p.x + hash(b) * 1.7) / 1.7), k = b * 17.0 + e; wp = p.xy; wi = hash(k) * 40.0; wd = vec3(0.045, 0.018, 0.009); wl = vec3(0.20, 0.090, 0.040); }
  if (m == WALL) { vec2 raw = abs(n.x) > 0.5 ? p.yz : p.xz; float b = floor(raw.x / 0.16); wp = raw.yx; wi = hash(b) * 9.0; wd = vec3(0.040, 0.013, 0.007); wl = vec3(0.16, 0.056, 0.022); }
  if (m == PANEL) { wp = abs(n.x) > 0.5 ? p.zy : p.zx; wi = floor(p.y / 0.31) + float(id); wd = vec3(0.036, 0.012, 0.006); wl = vec3(0.16, 0.056, 0.021); }
  if (m == COUNTER) { wp = id == 2 ? p.xy : abs(n.z) > 0.5 ? p.yx : vec2(p.x + p.y, p.z); wi = 2.0; wd = vec3(0.055, 0.016, 0.007); wl = vec3(0.24, 0.082, 0.028); }
  if (m == SHELF) { wp = p.yx + p.z; wi = 5.0; wd = vec3(0.05, 0.02, 0.01); wl = vec3(0.2, 0.08, 0.03); }
  if (m == BASE) { wp = id == 9 ? (abs(n.x) > 0.5 ? p.yz : p.xz) : vec2(t.x + t.y, t.z); wi = 6.0; wd = vec3(0.034, 0.011, 0.005); wl = vec3(0.14, 0.042, 0.016); }
  if (m == JUKE) { wp = p.zx; wi = 3.0; wd = vec3(0.06, 0.016, 0.007); wl = vec3(0.26, 0.08, 0.026); }
  if (m == DOOR && id == 1) { wp = p.zx; wi = floor((p.x + p.y) * 5.0); wd = vec3(0.07, 0.03, 0.014); wl = vec3(0.22, 0.10, 0.045); }
  if (m == DOOR && id != 1) { wp = p.zy; wi = 8.0; wd = vec3(0.05, 0.015, 0.007); wl = vec3(0.20, 0.062, 0.022); }
  if (m == LOG) { wp = vec2(p.x + p.y, p.z * 1.5); wi = 4.0; wd = vec3(0.07, 0.034, 0.016); wl = vec3(0.24, 0.125, 0.060); }
  if (wl.x > 0.0) grain = woodgrain(wp, wi, wd, wl);
  if (m == CLOTH || m == CUSHION) {
    if (m == CLOTH && holes(fold(t.xy)) < 0.0) discard;
    float nap = fbm(t.xy * vec2(60.0, 90.0)), wear = fbm(t.xy * 5.0); c = (id == 1 ? vec3(0.012, 0.150, 0.050) : vec3(0.260, 0.020, 0.022)) * (0.85 + 0.3 * nap) * (0.86 + 0.28 * wear);
    float e = cushion(fold(t.xy)); if (m == CLOTH) { c *= 1.0 - 0.6 * exp(-max(e, 0.0) / 0.012); c = mix(c, vec3(0.4), 0.3 * smoothstep(0.0016 + px, 0.0008, abs(t.x - W * 0.25))); if (length(t.xy - vec2(W * 0.75, H * 0.5)) < 0.007) c *= 0.1;
      for (int i = 0; i < beadCount; i++) { vec2 k = p.xy - beads[i].xy; float r = length(k); if (r < 0.09) l *= (1.0 - 0.75 * exp(-r * r / 0.0007)) * (1.0 - 0.25 * smoothstep(0.075, 0.03, length(k - vec2(sign(t.x - W * 0.5) * 0.018, 0.0)))); } }
  } if (m == RAIL) {
    vec2 q = fold(t.xy); if (holes(q) < 0.0) discard; bool end = q.x < q.y; float side = end ? (t.x < W * 0.5 ? 1.0 : 2.0) : (t.y < H * 0.5 ? 3.0 : 4.0);
    c = grain; c *= 0.25 + 0.75 * smoothstep(0.0, 0.002 + px, abs(q.x - q.y));
    vec2 g = vec2(min(abs(q.x - W / 8.0), min(abs(q.x - W / 4.0), abs(q.x - W * 3.0 / 8.0))), q.y + 0.098), g2 = vec2(min(abs(q.y - H / 4.0), abs(q.y - H / 2.0)), q.x + 0.098);
    if (p.z > 0.035) c = mix(c, vec3(0.72, 0.69, 0.60), smoothstep(0.0095 + px, 0.0088 - px, min(abs(g.x) * 0.75 + abs(g.y) * 1.3, abs(g2.x) * 0.75 + abs(g2.y) * 1.3))); shine = 0.045; rough = 0.16;
  } if (m == CUP) c = vec3(0.03, 0.022, 0.015) * exp(min(p.z, 0.0) * 18.0);
  if (m == PLANKS) {
    float b = floor(p.y / 0.13), e = floor((p.x + hash(b) * 1.7) / 1.7), k = b * 17.0 + e; c = grain * (0.65 + 0.6 * hash(k + 3.0));
    float gap = min(abs(fract(p.y / 0.13 + 0.5) - 0.5) * 0.13, abs(fract((p.x + hash(b) * 1.7) / 1.7 + 0.5) - 0.5) * 1.7); c *= 0.2 + 0.8 * smoothstep(0.0005, 0.0025 + px, gap);
    shine = 0.05; rough = 0.20 + 0.25 * fbm(p.xy * 6.0); n = bumpy(n, p.xy, 24.0, 0.007);
  } if (m == WALL) {
    vec2 u = abs(n.x) > 0.5 ? p.yz : p.xz; vec2 raw = u; float row = floor(u.y / 0.075); u.x += 0.115 * mod(row, 2.0); vec2 k = vec2(floor(u.x / 0.23), row), f = abs(fract(vec2(u.x / 0.23, u.y / 0.075)) - 0.5) * vec2(0.23, 0.075);
    float edge = min(0.115 - f.x, 0.0375 - f.y), mortar = smoothstep(0.004 - px, 0.008 + px, edge);
    c = mix(vec3(0.11, 0.095, 0.08), mix(vec3(0.15, 0.042, 0.022), vec3(0.27, 0.098, 0.052), hash(k)) * (0.6 + 0.7 * fbm(u * 40.0)), mortar);
    vec2 g = (fract(vec2(u.x / 0.23, u.y / 0.075)) - 0.5) * vec2(0.23, 0.075); float lip = smoothstep(0.010, 0.004, edge) / (1.0 + px * 300.0); vec2 slope = 0.115 - abs(g.x) < 0.0375 - abs(g.y) ? vec2(sign(g.x), 0.0) : vec2(0.0, sign(g.y));
    l *= 1.0 + lip * 0.55 * slope.y; n = bumpy(n, u, 90.0, 0.35);
    if (id == 0 && p.z < 0.06) { float b = floor(raw.x / 0.16), e = abs(fract(raw.x / 0.16) - 0.5) * 0.16; c = grain * (0.25 + 0.75 * smoothstep(0.080, 0.074 - px, e)); shine = 0.04; rough = 0.35; }
  } if (m == PANEL) { c = grain; shine = 0.04; rough = 0.25; }
  if (m == COUNTER) { c = grain; shine = 0.055; rough = id == 1 ? 0.25 : 0.10; }
  if (m == SHELF) { c = grain; if (id == 1) { c *= 0.5; } }
  if (m == STRIP) emit = id == 1 ? vec3(0.20, 0.30, 0.55) : vec3(1.0, 0.55, 0.20) * 3.0;
  if (m == GLASS) {
    float h = hash(float(id) * 2.3); vec3 tint = id == 900 ? vec3(0.5) : h < 0.45 ? vec3(0.42, 0.15, 0.025) : h < 0.62 ? vec3(0.03, 0.17, 0.045) : h < 0.85 ? vec3(0.26, 0.27, 0.26) : vec3(0.32, 0.03, 0.015);
    float rim = pow(1.0 - sat(dot(n, v)), 2.0); if (id == 900) { if (rim < 0.22 && fract(p.z * 0.0) < 1.0) discard; c = vec3(0.35) * rim; } else { c = tint * (0.45 + 0.55 * rim); emit = tint * l * 0.9 * (1.0 - rim); } shine = 0.06; rough = 0.05;
  } if (m == LABEL) { float h = hash(float(id) * 1.9); c = id == 3 ? vec3(0.45, 0.36, 0.22) : h < 0.4 ? vec3(0.62, 0.55, 0.40) : h < 0.6 ? vec3(0.02) : h < 0.8 ? vec3(0.35, 0.03, 0.02) : vec3(0.03, 0.10, 0.06); if (id > 3 && fract(p.z * 40.0 + h) > 0.8) c = mix(c, vec3(0.5, 0.38, 0.15), 0.6); }
  if (m == SEAT) { c = vec3(0.19, 0.020, 0.013) * (0.8 + 0.4 * fbm(p.xy * 60.0 + p.z * 40.0)); shine = 0.045; rough = 0.3; }
  if (m == METAL) { c = id == 2 ? vec3(0.32, 0.33, 0.36) : vec3(0.72, 0.55, 0.32); metal = 1.0; shine = 0.7; rough = 0.2; }
  if (m == GLOBE) emit = id == 1 ? vec3(1.0, 0.62, 0.28) * 2.6 : vec3(1.0, 0.70, 0.40) * 3.2 * (0.55 + 0.45 * sat(dot(n, v)));
  if (m == NEON) { vec3 q = id == 0 ? vec3(1.0, 0.07, 0.05) : id == 1 ? vec3(0.08, 0.42, 1.0) : id == 2 ? vec3(1.0, 0.42, 0.05) : vec3(0.1, 1.0, 0.35); emit = mix(q * 2.2, vec3(1.0, 0.95, 0.9) * 3.0, 0.55 * pow(sat(dot(n, v)), 3.0)); }
  if (m == ROOF) c = vec3(0.075, 0.058, 0.048) * (0.8 + 0.4 * fbm(p.xy * 8.0));
  if (m == CUE) { float h = sat((p.z + 0.05) / 1.42); c = h > 0.985 ? vec3(0.8, 0.78, 0.7) : h > 0.42 ? vec3(0.62, 0.40, 0.18) : h > 0.40 ? vec3(0.6, 0.4, 0.1) : id % 3 == 0 ? vec3(0.17, 0.02, 0.012) : id % 3 == 1 ? vec3(0.02) : vec3(0.03, 0.05, 0.16); shine = 0.05; rough = 0.12; }
  if (m == BASE) { c = grain; shine = 0.04; rough = 0.3; }
  if (m == DART) c = dartboard(vec2(p.y - (id == 0 ? -0.35 : 1.55), p.z - 0.93) * vec2(-1.0, 1.0));
  if (m == SLATE) {
    vec2 q = vec2(p.y - 0.60, p.z - 0.98); c = vec3(0.016, 0.018, 0.018) * (0.7 + 0.8 * fbm(q * 12.0)); float row = floor((0.30 - q.y) / 0.062), in_ = fract((0.30 - q.y) / 0.062); vec2 k = floor(q / 0.0125);
    if ((row >= 0.0 && row < 9.0 && in_ > 0.25 && in_ < 0.8 && abs(abs(q.x) - 0.115) < 0.055 * (0.7 + 0.5 * hash(row + sign(q.x) * 20.0)) && hash(k) > 0.45) || abs(q.x) < 0.0025 || abs(q.y - 0.305) < 0.0025) c = vec3(0.45);
  } if (m == FRAME) { c = vec3(0.050, 0.020, 0.010); shine = 0.04; rough = 0.2; }
  if (m == PICTURE) { vec2 q = id > 5 ? vec2(p.y - 3.3 - 0.95 * float(id - 6), p.z - 0.95) : vec2((p.x - (id < 3 ? -0.55 + 1.05 * float(id) : 0.75 + 1.05 * float(5 - id))), p.z - 0.98); c = poster(id > 2 && id < 6 ? q * vec2(-1.0, 1.0) : q, float(id)); shine = 0.05; rough = 0.06; }
  if (m == DRINK) { c = id == 1 ? vec3(0.78, 0.70, 0.54) : vec3(0.55, 0.24, 0.03); if (id == 0) emit = c * l * 0.8; shine = 0.04; }
  if (m == JUKE) { c = grain; shine = 0.05; rough = 0.12; }
  if (m == GLOW) { float h = p.z - FLOOR; if (id == 0) emit = mix(vec3(1.0, 0.35, 0.05), mix(vec3(0.9, 0.06, 0.25), vec3(0.1, 0.35, 1.0), 0.5 + 0.5 * sin(h * 4.0 - time * 1.3)), smoothstep(0.35, 0.9, h)) * 2.6; else { float row = floor(h / 0.035); emit = vec3(1.0, 0.72, 0.38) * (fract(h / 0.035) > 0.3 && hash(vec2(row, floor(p.x / 0.02))) > 0.3 ? 0.35 : 1.1); } }
  if (m == DOOR) {
    if (id == 1) { c = grain; }
    else { vec2 q = abs(vec2(p.y + 3.35, abs(p.z - 0.26) - 0.50)); float in_ = max(q.x - 0.30, q.y - 0.36); c = grain * (0.35 + 0.65 * smoothstep(0.004, 0.016, abs(in_))); shine = 0.04; }
  } if (m == EXIT) {
    vec2 q = vec2(p.y + 3.35, p.z - 1.56); c = vec3(0); float a0 = q.x / 0.078 + 2.0, k = floor(a0); vec2 e = vec2((fract(a0) - 0.5) * 0.078, q.y); float w = 0.007; vec2 a = abs(e); bool on = false;
    if (a.y < 0.045 && a.x < 0.026) { if (k == 3.0) on = a.x < w || e.y > 0.045 - 2.0 * w; else if (k == 2.0) on = a.x < w; else if (k == 1.0) on = abs(a.x - a.y * 0.58) < w; else if (k == 0.0) on = e.x < -0.026 + 2.0 * w || a.y > 0.045 - 2.0 * w || a.y < w; } emit = on ? vec3(0.8, 1.0, 0.85) * 1.6 : vec3(0.0, 0.36, 0.12);
  } if (m == SHADE && id == 2) {                                        // stained glass: pool balls on blue between bands of ruby, amber and green, held in lead
    vec2 o = p.xy - vec2(p.x < W * 0.34 ? W * 0.18 : p.x < W * 0.66 ? W * 0.5 : W * 0.82, H * 0.5 + (p.y < -1.4 ? -3.3 : p.y > 2.5 ? 3.4 : 0.0)); float a = atan(o.y, o.x) / (2.0 * PI) + 0.5, h = p.z - 0.98, r = max(length(o), 0.03), lead = 1.0, w = 0.0019 + px * 0.4; vec3 tint;
    vec3 ruby = vec3(0.78, 0.015, 0.010), amber = vec3(1.0, 0.40, 0.035), green = vec3(0.015, 0.36, 0.07), cobalt = vec3(0.012, 0.055, 0.50), cream = vec3(1.0, 0.72, 0.36);
    if (h < 0.035) { float k = a * 24.0; tint = mod(floor(k), 2.0) < 0.5 ? ruby : amber; lead = min(abs(fract(k + 0.5) - 0.5) / 24.0 * 2.0 * PI * r, min(h, 0.035 - h)); float d = abs(fract(k) - 0.5) * 2.0 * PI * r / 24.0 + abs(h - 0.0175); if (d < 0.0125) tint = cream; lead = min(lead, abs(d - 0.0125) * 0.7); }
    else if (h < 0.092) {
      float k = a * 10.0, i = floor(k); vec2 q = vec2((fract(k) - 0.5) * 2.0 * PI * r / 10.0, (h - 0.0635) * 1.12); float d = length(q); vec3 set[5] = vec3[5](amber, cobalt * 1.3, ruby, vec3(0.30, 0.02, 0.42), green * 1.3); tint = d < 0.0095 ? cream * 1.1 : d < 0.0245 ? set[int(mod(i, 5.0))] : (q.y > 0.0) == (q.x > 0.0) ? cobalt : vec3(0.02, 0.22, 0.42);
      lead = min(abs(d - 0.0245), min(abs(d - 0.0095), min(h - 0.035, 0.092 - h))); if (d > 0.0245) lead = min(lead, min(min(abs(q.x), abs(q.y)), abs(fract(k + 0.5) - 0.5) / 10.0 * 2.0 * PI * r));
    } else { float k = a * 20.0 + (h > 0.135 ? 0.5 : 0.0); tint = h > 0.135 ? amber : mod(floor(k), 2.0) < 0.5 ? green : cream * vec3(1.0, 0.85, 0.6); lead = min(abs(fract(k + 0.5) - 0.5) / 20.0 * 2.0 * PI * r, min(abs(h - 0.092), abs(h - 0.135))); }
    float streak = fbm(vec2(a * 70.0, h * 60.0)), solid = smoothstep(w, w * 0.6, lead); c = mix(tint * 0.10, vec3(0.055, 0.050, 0.045), solid); emit = tint * (1.0 - solid) * (0.35 + 1.1 * streak) * (0.75 + 0.55 * exp(-pow((h - 0.05) / 0.05, 2.0))) * 1.15; n = bumpy(n, vec2(a * 6.0, h * 5.0), 9.0, 0.12 * (1.0 - solid)); shine = 0.07; rough = 0.14;
  } else if (m == SHADE) { c = id == 1 ? vec3(0.8, 0.74, 0.6) : vec3(0.008, 0.070, 0.036); if (id == 1) { if (mirror > 0.0) emit = vec3(0.9, 0.7, 0.45) * 0.8; else c = vec3(0.03); } shine = id == 1 ? 0.0 : 0.06; rough = 0.12; }
  if (m == LAMP) emit = n.z < 0.0 ? vec3(1.0, 0.82, 0.58) * (mirror > 0.0 ? 9.0 : 0.4) : vec3(0.3, 0.24, 0.15);         // whatever mirrors the lamps adds them itself
  if (m == MAT) c = vec3(0.020, 0.021, 0.022) * (0.7 + 0.6 * noise(p.xy * 300.0));
  if (m == CARPET) {
    float d = max(abs(p.x - MID.x) - 2.6, abs(p.y - MID.y) - 1.9); vec2 g = fract(p.xy * 2.2) - 0.5; c = mix(vec3(0.010, 0.024, 0.072), vec3(0.013, 0.030, 0.088), step(0.0, g.x * g.y)) * (0.7 + 0.6 * mix(0.5, noise(p.xy * 420.0), 1.0 / (1.0 + px * 400.0))); if (abs(d) < 0.03) c = vec3(0.42, 0.30, 0.10);
  } if (m == STEP) { c = id == 1 ? vec3(0.018, 0.020, 0.030) : vec3(0.030, 0.032, 0.044); }
  if (m == CHAIR) { c = vec3(0.022, 0.044, 0.15) * (0.85 + 0.3 * noise(p.xy * 90.0 + p.z * 70.0)); shine = 0.03; rough = 0.5; }
  if (m == BOARD || m == SCREEN) {
    vec2 q = p.xy - MID; float along = id == 0 ? q.y : id == 1 ? -q.y : id == 2 ? -q.x : q.x; c = vec3(0.01); bool face = abs(n.z) < 0.5;
    if (m == BOARD && face) { float b = floor(along / 3.2), z = (p.z - FLOOR) / 0.72; vec2 uv = vec2(along / 3.2 - b, 1.0 - z); float ink = textureLod(signs, vec2(uv.x, (clamp(uv.y, 0.02, 0.98) + mod(b + float(id), 2.0)) / 4.0), max(0.0, log2(px * 640.0))).a * step(-1.5, b) * step(b, 0.5); emit = mix(mix(vec3(0.004, 0.02, 0.10), vec3(0.012, 0.06, 0.26), z), vec3(0.55, 0.52, 0.42), ink) * 0.45; shine = 0.04; rough = 0.2; }
    if (m == SCREEN && face) { vec2 uv = vec2(along / 4.6 + 0.5, (3.17 - p.z) / 1.24); float ink = textureLod(signs, vec2(uv.x, (uv.y < 0.5 ? uv.y * 2.0 + 2.0 : uv.y * 2.0 + 2.0) / 4.0), max(0.0, log2(px * 640.0))).a; emit = mix(mix(vec3(0.02, 0.10, 0.34), vec3(0.10, 0.02, 0.22), uv.x + uv.y * 0.3 + 0.2 * sin(time * 0.4 + uv.x * 3.0)), vec3(1.0, 0.85, 0.5), ink) * 0.7; if (abs(uv.x - 0.5) > 0.49 || abs(uv.y - 0.5) > 0.47) emit = vec3(0.9, 0.6, 0.2) * 0.6; }
  } if (m == CROWD) {
    float k = float(id / 4); int part = id % 4; vec3 skins[4] = vec3[4](vec3(0.52, 0.30, 0.20), vec3(0.40, 0.21, 0.12), vec3(0.20, 0.09, 0.045), vec3(0.60, 0.38, 0.27)); float h = hash(k * 2.9), g = hash(k * 4.3); vec3 skin = skins[int(hash(k * 6.1) * 3.99)];
    vec3 shirt = 0.5 + 0.5 * cos(6.283 * (h + vec3(0.0, 0.33, 0.67))); shirt = mix(vec3(dot(shirt, vec3(0.33))), shirt, 0.38) * (g < 0.45 ? 0.07 : g < 0.8 ? 0.22 : 0.55);
    c = part == 0 ? shirt : part == 1 ? (h < 0.6 ? vec3(0.02, 0.025, 0.05) : vec3(0.09, 0.07, 0.05)) : part == 2 ? skin : g < 0.25 ? vec3(0.16, 0.085, 0.03) : g < 0.33 ? vec3(0.3, 0.29, 0.28) : vec3(0.018, 0.012, 0.008); if (part < 2) c *= 0.75 + 0.5 * noise(p.xy * 38.0 + p.z * 29.0);
  } if (m == SPOT) emit = vec3(1.0, 0.93, 0.82) * 4.0;
  if (m == ICE) { float g; c = ice(p.xy, g); shine = 0.035 * g; rough = 0.12; n = bumpy(n, p.xy, 6.0, 0.025); }
  if (m == SNOW) { c = vec3(0.80, 0.83, 0.88) * (0.92 + 0.12 * fbm(p.xy * 5.0 + p.z * 3.0)); n = bumpy(n, p.xy + p.z, 14.0, 0.25); }
  if (m == PINE) { float k = noise(p.xy * 3.1 + p.z * 5.0), s = noise(p.xy * 23.0 + p.z * 31.0) / (1.0 + px * 25.0); c = mix(vec3(0.014, 0.036, 0.022) * (0.6 + 0.9 * s), vec3(0.62, 0.68, 0.76), sat(0.15 + 0.85 * smoothstep(0.35, 0.75, k)) * smoothstep(0.05, 0.55, n.z + 0.25 * k)); }
  if (m == ROCK) {
    vec3 q = p; n = normalize(n + 0.55 * smoothstep(120.0, 400.0, length(p.xy)) * (vec3(fbm(q.xy * 0.045), fbm(q.xy * 0.045 + 31.0), 0.5) - 0.5) * vec3(1.0, 1.0, 0.0)); float r = length(p.xy), snow = smoothstep(0.48, 0.70, n.z + 0.30 * (fbm(p.xy * 0.03) - 0.5) + 0.0005 * p.z); c = r < 260.0 ? vec3(0.78, 0.81, 0.87) : mix(vec3(0.085, 0.076, 0.080) * (0.5 + 1.0 * fbm(vec2(p.x + p.y, p.z * 2.0) * 0.05)), vec3(0.80, 0.83, 0.88), snow);
    l *= mix(1.0, 0.75 + 0.6 * sat(dot(n, SUN)), 0.7);
  } if (m == LOG) { c = grain; if (n.z > 0.75) c = mix(c, vec3(0.75, 0.79, 0.85), 0.75); }
  if (m == WINDOW) { vec2 q = fract(vec2((p.x + p.y) * 1.6, p.z * 2.6)); emit = vec3(1.0, 0.56, 0.22) * (0.8 + 0.3 * fbm(p.xy * 3.0 + p.z)) * (min(q.x, q.y) < 0.09 ? 0.08 : 1.5); }
  if (m == BLACK) { c = id == 3 ? vec3(0.10, 0.10, 0.11) * (0.6 + 0.8 * fbm(p.xy * 9.0 + p.z * 9.0)) : id == 1 ? vec3(0.030, 0.020, 0.015) : vec3(0.014); shine = id == 1 ? 0.05 : 0.02; }
  if (m == RED) { c = id == 4 ? vec3(0.65, 0.20, 0.02) : id == 0 ? vec3(0.02, 0.10, 0.04) : id == 2 ? vec3(0.5, 0.35, 0.05) : vec3(0.36, 0.02, 0.018); shine = id == 1 ? 0.0 : 0.05; }
  if (m == FLAME) { float k = noise(vec2(atan(p.y, p.x) * 3.0, p.z * 5.0 - time * 3.5)); if (k < (p.z - FLOOR) * 0.55) discard; emit = mix(vec3(3.2, 1.6, 0.35), vec3(2.0, 0.35, 0.03), sat((p.z - FLOOR) * 1.1)); }

  // Wear: scratches in the finish, chips out of edges and corners, and the gaps between parts
  if (m == RAIL || m == BASE || m == COUNTER || m == PANEL || m == DOOR || m == FRAME || m == JUKE || m == METAL || m == BOARD || m == STEP || m == SEAT || m == SHADE && id == 0) {
    vec2 u = abs(n.z) > 0.7 ? p.xy : abs(n.x) > abs(n.y) ? p.yz : p.xz; float s = scratches(u, px), high = p.z - FLOOR, much = 0.0, slit = 0.0; bool planed = max(abs(n.x), max(abs(n.y), abs(n.z))) < 0.80 && m != METAL && m != SEAT && m != SHADE; vec3 under = vec3(0.25, 0.135, 0.062);
    if (m == RAIL) { vec2 q = fold(t.xy), e = abs(t.xy - MID) - vec2(W, H) * 0.5; much = 0.05 + 0.53 * smoothstep(0.128, 0.139, max(e.x, e.y)) * max(smoothstep(0.036, 0.044, p.z), smoothstep(-0.018, -0.029, p.z)); slit = max(gapAt((q.x - q.y) * 0.7071, 0.0016, px) * step(q.x, 0.16), q.y < 0.0 ? gapAt(q.x - W * 0.25, 0.0012, px) : 0.0); }
    if (m == BASE && id < 3) { vec2 e = abs(t.xy - MID) - vec2(W, H) * 0.5; much = 0.06 + 0.42 * smoothstep(0.16, 0.0, high) + (planed ? 0.35 : 0.0); if (p.z > -0.225 && p.z < -0.083) { float k = e.y > e.x ? abs(fract((t.x + 0.05) / ((W + 0.10) / 4.0) + 0.5) - 0.5) * (W + 0.10) / 4.0 : abs(fract((t.y + 0.05) / ((H + 0.10) / 2.0) + 0.5) - 0.5) * (H + 0.10) / 2.0; slit = gapAt(k, 0.0065, px); } }
    if (m == COUNTER) { much = (planed ? 0.5 : 0.06) + (id == 1 && high < 0.14 ? 0.35 : 0.0); if (id == 0) slit = gapAt(abs(fract(p.y / 1.38 + 0.5) - 0.5) * 1.38, 0.0014, px); if (id == 1) slit = gapAt(abs(fract((p.x + p.y) / 2.1 + 0.5) - 0.5) * 2.1, 0.0014, px); }
    if (m == PANEL) much = 0.08 + 0.45 * smoothstep(0.30, 0.0, high) + (planed ? 0.35 : 0.0); if (m == DOOR) much = 0.10 + 0.5 * smoothstep(0.35, 0.0, high); if (m == FRAME) much = planed ? 0.40 : 0.10;
    if (m == JUKE) { much = 0.45 * smoothstep(0.30, 0.0, high); slit = max(gapAt(high - 0.36, 0.0025, px), gapAt(high - 0.88, 0.0025, px)); }
    if (m == BOARD) { much = 0.30 * smoothstep(0.12, 0.0, high) + 0.25 * smoothstep(0.66, 0.71, high); under = vec3(0.30, 0.31, 0.33); float a = abs(n.x) > abs(n.y) ? p.y - MID.y : p.x - MID.x; slit = gapAt(abs(fract(a / 1.6) - 0.5) * 1.6, 0.0045, px); vec2 b = vec2(abs(abs(fract(a / 1.6) - 0.5) * 1.6 - 0.035), min(abs(high - 0.06), abs(high - 0.66))); float bolt = length(b); if (bolt < 0.0075) { emit *= 0.1; c = vec3(0.35) * (bolt < 0.0025 ? 0.3 : 1.0); } }
    if (m == STEP && id == 0) { much = 0.25; under = vec3(0.14, 0.14, 0.15); } if (m == SHADE) { much = 0.22; under = vec3(0.35, 0.34, 0.31); }
    if (m == SEAT) { c *= 1.0 - 0.35 * smoothstep(0.45, 0.62, wearNoise(p.xy * 60.0 + wearNoise(p.xy * 21.0) * 3.0)) / (1.0 + px * 300.0); s *= 0.4; }
    if (m == METAL) { float tarnish = fbm(u * 26.0 + p.z * 9.0); c *= 0.70 + 0.45 * tarnish; rough += 0.18 * (1.0 - tarnish) + 0.12 * s; c *= 1.0 - 0.20 * s; }
    else {
      vec2 k = chips(u + p.z * 0.37, much, px); c = mix(c * (1.0 - 0.65 * k.y), under * (0.75 + 0.5 * wearNoise(u * 300.0)), k.x); emit *= 1.0 - 0.8 * k.x; shine *= 1.0 - 0.9 * k.x;
      c = mix(c, c * 1.7 + 0.012, 0.55 * s); rough += 0.10 * s; if (planed) c *= 1.25;                      // rubbed paler along its edges
    }
    n = normalize(n + 0.10 * s * vec3(wearHash(floor(u * 90.0)) - 0.5, wearHash(floor(u * 90.0) + 3.0) - 0.5, 0.0)); c *= 1.0 - 0.92 * slit; emit *= 1.0 - 0.95 * slit; shine *= 1.0 - slit;
  }

  // people standing here take some of the light away
  if (n.z > 0.7 && p.z < FLOOR + 0.05) for (int i = 0; i < feet; i++) { vec3 q = p - vec3(foot[i].xy, FLOOR); float d = dot(q.xy, q.xy), up = max(foot[i].z, 0.0); if (d < 0.6) l *= (1.0 - 0.60 * exp(-d / (0.012 + up * 0.10)) / (1.0 + up * 7.0)) * (1.0 - 0.20 * exp(-d / 0.10)); }
  vec3 result = c * l * (1.0 - metal) + emit;
  if (shine > 0.0) {
    bool low = n.z > 0.7 && p.z < FLOOR + 0.05; vec3 r = reflect(-v, n); float f = metal > 0.5 ? 0.75 : shine + (1.0 - shine) * pow(1.0 - sat(dot(n, v)), 5.0) * (1.0 - rough) * 0.75, wide = rough * rough + 0.0015; vec3 tint = metal > 0.5 ? c : vec3(1), back = vec3(0); float open = min(1.0, 0.25 + 3.0 * dot(l, vec3(0.33)));
    if (mirror > 0.0) { vec3 o = p - vec3(MID, 0.45), k = (mix(vec3(-3.7, -4.6, -0.8), vec3(6.0, 5.4, 2.3), step(0.0, r)) - p) / (r + vec3(1e-6)); float far_ = m == ICE ? 60.0 : min(min(k.x, k.y), k.z); back = textureLod(env, o + r * max(far_, 0.0), rough * 5.5).rgb; }
    result += tint * f * back * (m == PLANKS ? 0.8 : 1.0);
    for (int i = 0; i < glows; i++) { vec3 k = glow[i].xyz - p; float d = length(k), a = dot(r, k / d); if (a < 0.6) continue; float clear = 1.0;
      if (low && r.z > 0.02) { vec2 h = p.xy + r.xy * (-0.1 - p.z) / r.z - MID; for (int j = 0; j < 3; j++) { vec2 b = abs(h - vec2(0.0, j == 0 ? 0.0 : j == 1 ? -3.3 : 3.4)) - vec2(1.26, 0.70); if (j == 0 || m == PLANKS) clear *= smoothstep(-0.05, 0.10, length(max(b, 0.0)) + min(max(b.x, b.y), 0.0)); } } float s = wide + 0.0035 / (d * d), g = 1.0 - a; result += tint * f * hue[i] * glow[i].w * clear * open * min(2.5, 0.010 / s) * exp(-g / s) / (0.4 + d * d * 0.3); }
  }
  if (m == ROCK || m == PINE || m == ICE || m == SNOW || m == LOG) result = mix(result, vec3(0.115, 0.115, 0.145), 1.0 - exp(-max(far - 30.0, 0.0) / 3600.0));
  bool lit = m == CLOTH || m == CUSHION || m == RAIL || m == CUP; float glows_ = m == SHADE && id == 2 || m == LAMP ? 1.0 : m == GLOBE || m == NEON || m == STRIP || m == GLOW || m == FLAME || m == SPOT || m == SCREEN || m == WINDOW ? sqrt(dim) : 0.0;
  color = vec4(min(result * (lit ? key : glows_ > 0.0 ? glows_ : dim), vec3(14.0)), far);
}
