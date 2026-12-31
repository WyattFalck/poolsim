// The table as a player sees it from behind the cue. The picture taken from above is laid over
// the real shape of the table, which must match game/physics.ts; balls and cue are traced exactly.
precision highp float;
precision highp int;
precision highp sampler2DArray;
uniform vec2 size;
uniform int samples;
uniform vec3 eye, right, up, ahead;
uniform vec2 shift;              // moves the picture by less than a pixel
uniform bool plain;              // leave it in true brightness, for the film stage
uniform float frame, key;        // key: how brightly the table is lit
uniform bool icy;                // the bed is polished ice, not cloth
uniform vec3 speed[17];          // how far each ball moves while the shutter is open
uniform vec2 lens;               // half the view's width and height at distance 1
uniform sampler2D photo, stick, world;           // world: the surroundings from here, and how far away they are
uniform samplerCube env;                         // the surroundings seen from over the table, for reflections
uniform sampler2DArray paint, finish;
uniform vec4 region;             // where the picture lies: x0, y0, width, height
uniform vec3 cloth;
uniform int count;
uniform vec4 balls[17];          // centre, and which ball
uniform vec3 axisA[17], axisB[17], axisC[17];
uniform bool cueOn;
uniform vec3 tip, along;         // the cue: its tip, and the direction to the butt
uniform int lines;
uniform vec4 line[3];
uniform vec4 ring;               // centre, radius, and whether to draw it
uniform vec3 ink;
uniform vec4 walls;              // about where the walls stand: x0, y0, x1, y1
uniform int zero;                // always 0: keeps the compiler from unrolling loops, which takes it many seconds
uniform vec3 air, sun;
uniform vec4 calls[6];           // rings on pockets: centre, radius, strength
layout(location = 0) out vec4 color;
layout(location = 1) out vec4 deep;             // how far away it all is, for drawing the opponent into it

const float W = 2.24, H = 1.12, R = 0.028575, D = 0.05, PI = 3.14159265, LONG = 1.47, FLOOR = -0.8;
const int BED = 1, CUSHION = 2, RAIL = 3, CUP = 4;
const vec3 WARM = vec3(1.0, 0.8, 0.55);
float when = 0.0;                // the moment within the shutter, -0.5 to 0.5
vec3 lampAt(int i) { return vec3(W * (i == 0 ? 0.18 : i == 1 ? 0.5 : 0.82), H * 0.5, 0.98); }
#include wear
#include cue
float sat(float t) { return clamp(t, 0.0, 1.0); }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

float grain(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0); return mix(mix(hash(i), hash(i + e.yx), f.x), mix(hash(i + e.xy), hash(i + e.yy), f.x), f.y); }

float box2(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float slab(float d2, float z, float lo, float hi, float r) {
  vec2 w = vec2(d2, abs(z - 0.5 * (lo + hi)) - 0.5 * (hi - lo)) + r;
  return min(max(w.x, w.y), 0.0) + length(max(w, 0.0)) - r;
}
float quad(vec2 p, vec2 a, vec2 b, vec2 c, vec2 d) {
  vec2 v[4] = vec2[4](a, b, c, d);
  float m = 1e9, s = 1.0;
  for (int i = 0, j = 3; i < 4; j = i, i++) {
    vec2 e = v[j] - v[i], w = p - v[i], k = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
    m = min(m, dot(k, k));
    bvec3 t = bvec3(p.y >= v[i].y, p.y < v[j].y, e.x * w.y > e.y * w.x);
    if (all(t) || all(not(t))) s = -s;
  }
  return s * sqrt(m);
}
vec2 fold(vec2 p) { return vec2(min(p.x, W - p.x), min(p.y, H - p.y)); }
float holes(vec2 q) { return min(length(q + 0.02) - 0.066, length(q - vec2(W * 0.5, -0.04)) - 0.056); }
float cushion(vec2 q) {
  float jc = D * 1.27994, js = D * 0.249328, cc = 0.088, m = 0.065;
  return min(quad(q, vec2(cc - jc, -D), vec2(cc, 0), vec2(W * 0.5 - m, 0), vec2(W * 0.5 - m + js, -D)),
             quad(q, vec2(-D, cc - jc), vec2(0, cc), vec2(0, H), vec2(-D, H)));
}
/** The raised panels round the body of the table: how far from the nearest gap between two, or from their edge. */
float panels(vec3 p) {
  vec2 e = abs(p.xy - vec2(W, H) * 0.5) - vec2(W, H) * 0.5; vec2 k = e.y > e.x ? vec2(p.x, (W + 0.10) / 4.0) : vec2(p.y, (H + 0.10) / 2.0);
  return min(abs(fract((k.x + 0.05) / k.y + 0.5) - 0.5) * k.y, min(p.z + 0.222, -0.086 - p.z)) - 0.003;
}
int mat;
float table(vec3 p) {
  vec2 q = fold(p.xy);
  float outer = box2(p.xy - vec2(W, H) * 0.5, vec2(W, H) * 0.5 + 0.14, 0.075), hole = holes(q), inner = -min(q.x, q.y) - D;
  float best = slab(max(outer, max(-inner, -hole)), p.z, -0.03, 0.046, 0.007), d; mat = RAIL;
  d = slab(max(abs(hole - 0.010) - 0.010, max(outer + 0.006, -inner)), p.z, 0.0, 0.0495, 0.0035); if (d < best) best = d;
  float body = outer + 0.02; if (body < 0.03 && p.z < -0.05) body = (body - 0.008 * smoothstep(0.0, 0.004, panels(p))) * 0.55;
  d = max(slab(body, p.z, -0.24, 0.0, 0.002), -max(hole, -p.z - 0.17)); if (d < best) { best = d; mat = hole < 0.002 ? CUP : BED; }
  // cushions: the top slopes down from the rail to the nose, and the face below it slopes back to the bed
  float k = cushion(q), top = 0.0350 + 0.17 * clamp(-k, 0.0, D), low = 0.0290 - 1.25 * clamp(-k, 0.0, D);
  vec2 w = vec2(k, max(p.z - top, (low - p.z) * 0.62)) + 0.003;
  d = (min(max(w.x, w.y), 0.0) + length(max(w, 0.0)) - 0.003) * 0.9; if (d < best) { best = d; mat = CUSHION; }
  return best;
}

/** The picture's light, before the film curve it was finished with. */
vec3 unfilm(vec3 c) {
  vec3 y = min(pow(c, vec3(2.2)), 0.97), a = 2.51 - 2.43 * y, b = 0.03 - 0.59 * y;
  return (-b + sqrt(b * b + 0.56 * a * y)) / (2.0 * a);
}
vec3 above(vec2 p, float lod) { return unfilm(textureLod(photo, (p - region.xy) / region.zw, lod).rgb); }

/** What a ball or the varnish reflects from the room. */
vec3 room(vec3 o, vec3 d) {
  vec2 k = (mix(walls.xy, walls.zw, step(0.0, d.xy)) - o.xy) / (d.xy + vec2(1e-7)); float t = min(k.x, k.y);
  if (d.z < -0.0001) t = min(t, (FLOOR - o.z) / d.z);
  return textureLod(env, o + d * t - vec3(W * 0.5, H * 0.5, 0.45), 1.0).rgb;
}

float ballHit(vec3 o, vec3 d, vec3 c) {
  vec3 q = c - o; float b = dot(q, d); vec3 k = q - d * b; float h = R * R - dot(k, k);
  return h > 0.0 && b > 0.0 ? b - sqrt(h) : 1e9;
}
vec3 local(int i, vec3 n) { return vec3(dot(axisA[i], n), dot(axisB[i], n), dot(axisC[i], n)); }
vec3 ballUv(int i, vec3 n) { vec3 l = local(i, n); return vec3(atan(l.y, l.x) / (2.0 * PI), acos(clamp(l.z, -1.0, 1.0)) / PI, balls[i].w); }

/** Shadows on the cloth or rails: one per lamp from each ball, a dark patch under it, and the cue's. */
float shadow(vec3 p) {
  float s = 1.0;
  if (p.z > -0.01) for (int i = 0; i < count; i++) {
    vec3 b = balls[i].xyz + speed[i] * when; vec2 k = p.xy - b.xy;
    float high = max(0.0, b.z - R), wide = R * 1.45 + high * 0.25;                       // in the air its shadows slide away and soften
    if (b.z < 0.0 || dot(k, k) > (0.11 + high) * (0.11 + high)) continue;
    float all = 0.05; vec3 each, away[3];
    for (int j = 0; j < 3; j++) { vec3 l = lampAt(j) - b; float r = length(l); l /= r; each[j] = 0.507 * l.z * l.z / (r * r); away[j] = l; all += each[j]; }
    for (int j = 0; j < 3; j++) s *= 1.0 - sat(1.05 * each[j] / all) * (1.0 - smoothstep(0.35, 1.0, length(k + away[j].xy / away[j].z * (R * 1.5 + high)) / wide));
    s *= 1.0 - 0.72 * exp(-high * 60.0) * (1.0 - smoothstep(0.1, 1.05, length(k) / R));
  }
  if (cueOn) {
    vec2 a = tip.xy, e = along.xy * LONG; float t = clamp(dot(p.xy - a, e) / dot(e, e), 0.0, 1.0), high = tip.z + along.z * LONG * t - p.z;
    s *= 1.0 - 0.55 * smoothstep(0.010 + 0.009 * t + high * 0.16, 0.004, length(p.xy - a - e * t)) * step(0.0, high) / (1.0 + high * 6.0);
  }
  return s;
}

/** Aiming lines and pocket rings, drawn on the table. */
vec3 marks(vec3 c, vec3 p, float px) {
  float w = max(0.0016, px * 0.8), on = 0.0;
  if (p.z < 0.01 && p.z > -0.01) {
    for (int i = 0; i < lines; i++) {
      vec2 a = line[i].xy, e = line[i].zw - a; float l = length(p.xy - a - e * clamp(dot(p.xy - a, e) / max(dot(e, e), 1e-9), 0.0, 1.0));
      on = max(on, smoothstep(w * 1.5, w * 0.7, l));
    }
    if (ring.w > 0.0) on = max(on, smoothstep(w * 1.5, w * 0.7, abs(length(p.xy - ring.xy) - ring.z)));
  }
  c = mix(c, ink, on * 0.85);
  if (p.z > 0.040 || abs(p.z) < 0.004) for (int i = 0; i < 6; i++) if (calls[i].w > 0.0) {
    float l = abs(length(p.xy - calls[i].xy) - calls[i].z);
    c = mix(c, vec3(1.6, 0.85, 0.22), sat(calls[i].w) * (smoothstep(max(0.005, px * 1.5), max(0.003, px), l) + 0.35 * exp(-l * 60.0)));
  }
  return c;
}

vec3 ballColor(int i, vec3 p, vec3 rd, float px) {
  vec3 c = balls[i].xyz, n = (p - c) / R, uv = ballUv(i, n);
  float lod = max(0.0, log2(px / R * 512.0 / (2.0 * PI)) - 0.3);
  vec3 base = textureLod(paint, uv, lod).rgb; base *= base;
  vec2 f = textureLod(finish, uv, lod).rg; float metal = f.x * 2.0 - 1.0, shiny = max(0.0, metal);
  vec3 r = reflect(rd, n);
  float lit = 0.05 + 0.04 * n.z, onCloth = 0.06, open = 1.0;
  int seen = -1; float near = 1e9;
  for (int k = 0; k < count; k++) if (k != i) {                       // neighbours: less light between them, and a reflection
    vec3 q = balls[k].xyz - p; float d2 = dot(q, q);
    if (d2 > 0.04) continue;
    open *= 1.0 - 0.75 * sat(dot(n, q) / sqrt(d2)) * R * R / d2;
    float t = ballHit(p, r, balls[k].xyz); if (t < near) { near = t; seen = k; }
  }
  for (int j = 0; j < 3; j++) {
    vec3 l = lampAt(j) - c; float d = length(l); l /= d; float power = 0.507 * l.z / (d * d);
    lit += power * max(0.0, dot(n, l)); onCloth += power * l.z;
  }
  vec3 under = cloth * onCloth * 0.6 * (0.5 - 0.5 * n.z) * smoothstep(-1.3, 0.2, n.z);
  vec3 col = base * (lit * WARM * open + under) * (1.0 - 0.65 * shiny);
  float edge = pow(1.0 - sat(-dot(rd, n)), 5.0), mirror = 0.05 + 0.95 * edge;
  mirror = metal < 0.0 ? mirror * (1.0 + 0.85 * metal) : mix(mirror, max(mirror, 0.72), shiny);
  vec3 env;
  if (seen >= 0) { vec3 m = (p + r * near - balls[seen].xyz) / R; env = textureLod(paint, ballUv(seen, m), 3.0).rgb; env *= env * (0.12 + 0.35 * sat(m.z)); }
  else if (r.z < 0.0) {
    vec2 h = p.xy - r.xy * p.z / r.z; float gap = length(h - c.xy);
    env = all(greaterThan(h, vec2(-0.14))) && all(lessThan(h, vec2(W, H) + 0.14)) ? above(h, 4.0) * smoothstep(0.0, 2.5 * R, gap) : vec3(0.01, 0.006, 0.004);
  } else {
    float k = (0.98 - p.z) / max(r.z, 0.03); vec2 h = p.xy + r.xy * k; env = room(p, r) * 0.7;
    for (int j = 0; j < 3; j++) { float d = length(h - lampAt(j).xy); env += WARM * (22.0 * smoothstep(0.17, 0.12, d) + 1.2 * exp(-d * d / 0.12)); }
  }
  col += env * mirror * mix(vec3(1.0), base, shiny) * (1.0 - 0.45 * shiny);
  if (px < 0.0005) col += (0.05 + 0.25 * lit) * 0.10 * scratches(vec2(uv.x * 2.0 * PI * max(sin(uv.y * PI), 0.2), uv.y * PI) * R * 1.6 + balls[i].w, px);
  col += base * f.y;
  return 1.25 * col * (c.z < R * 0.9 ? exp((c.z - R) * 11.0) : 1.0);         // potted: down in the dark
}

/** Plain cloth for a cushion: a strip of the bed beside it, clear of the string line. */
vec3 strip(vec2 p, float lod) {
  vec2 q = fold(p);
  if (q.x < q.y) p.x += p.x < W * 0.5 ? 0.10 : -0.10;
  else { p.y += p.y < H * 0.5 ? 0.10 : -0.10; if (p.x < W * 0.5) p.x += 0.58; }
  return above(p, lod);
}

vec3 tableColor(vec3 p, vec3 rd, int m, float px) {
  float lod = log2(max(px / region.z * float(textureSize(photo, 0).x) * 1.6, 1.0));
  if (m == BED && p.z > -0.004) {                                    // the picture shows the cushion where it hangs over the cloth
    float k = cushion(fold(p.xy));
    if (k < 0.0) return strip(p.xy, lod) * 0.10;
    vec3 c = above(p.xy, lod); float close = 1.0 / (1.0 + px * px * 2.5e6), lit = 0.0, dark = shadow(p); vec2 f = p.xy * vec2(1500.0, 620.0) + 3.0 * vec2(grain(p.xy * 170.0), grain(p.xy * 150.0 + 9.0));
    if (icy) {                                                       // it mirrors the lamps, the balls and the sky, through a little frost
      c *= dark; vec3 n = normalize(vec3((vec2(grain(p.xy * 9.0), grain(p.xy * 9.0 + 5.0)) - 0.5) * 0.030 + (vec2(grain(p.xy * 260.0), grain(p.xy * 260.0 + 9.0)) - 0.5) * 0.05 * close, 1.0)), r = reflect(rd, n); float f = 0.05 + 0.80 * pow(1.0 - sat(-dot(rd, n)), 5.0), near = 1e9; int hit = -1; vec3 env = room(p, r);
      for (int j = 0; j < 3; j++) { float d = length(p.xy + r.xy * 0.98 / max(r.z, 0.03) - lampAt(j).xy); env += WARM * (9.0 * smoothstep(0.24, 0.10, d) + 0.8 * exp(-d * d / 0.10)); }
      for (int i = 0; i < count; i++) { float t = ballHit(p, r, balls[i].xyz + speed[i] * when); if (t < near) { near = t; hit = i; } }
      if (hit >= 0) { vec3 m = (p + r * near - balls[hit].xyz - speed[hit] * when) / R; env = textureLod(paint, ballUv(hit, m), 3.0).rgb; env *= env * (0.25 + 0.5 * sat(0.5 + 0.5 * m.z)); f = max(f, 0.16); }
      return c * (1.0 - f) + env * f;
    }
    c *= 1.0 + close * 0.55 * (grain(f) - 0.5) + 0.10 * (grain(p.xy * 38.0) - 0.5) + 0.07 * (grain(p.xy * 7.0) - 0.5);
    for (int j = 0; j < 3; j++) { vec3 l = lampAt(j) - p; float d = length(l); l /= d; lit += 0.5 * l.z / (d * d) * (0.35 + 0.65 * pow(sat(dot(-reflect(l, normalize(vec3(rd.xy * 0.4, 1.0))), -rd) * 0.5 + 0.5), 3.0)); }
    c += (cloth * 0.8 + 0.02) * WARM * lit * 0.55 * pow(1.0 - sat(-rd.z), 4.0); c *= dark;
    for (int i = 0; i < count; i++) { vec2 q = p.xy - balls[i].xy - speed[i].xy * when; float d2 = dot(q, q); if (balls[i].z < 0.0 || d2 > 0.012) continue; vec3 b = textureLod(paint, vec3(0.25, 0.5, balls[i].w), 7.0).rgb; c += b * b * WARM * 0.20 * smoothstep(0.012, 0.0, d2) * R * R / (d2 + R * R) * (0.4 + 0.6 * smoothstep(0.3, 1.1, sqrt(d2) / R)); }
    return c;
  }
  vec3 n = vec3(0);
  for (int i = zero; i < 4; i++) { vec3 k = 2.0 * vec3(((i + 3) >> 1) & 1, (i >> 1) & 1, i & 1) - 1.0; n += k * table(p + k * 0.0006); }
  n = normalize(n);
  if (m == CUP) {                                                    // a cord net on the wall of the pocket
    vec2 q = fold(p.xy), c = length(q + 0.02) < length(q - vec2(W * 0.5, -0.04)) ? q + 0.02 : q - vec2(W * 0.5, -0.04);
    float turn = atan(c.y, c.x) / (2.0 * PI) * 14.0, deep = -p.z / 0.030;
    float cord = min(abs(fract(turn + deep * 0.5) - 0.5), abs(fract(turn - deep * 0.5) - 0.5));
    return mix(vec3(0.010, 0.006, 0.004), vec3(0.30, 0.22, 0.13), smoothstep(0.13, 0.05, cord) * 0.9) * exp(p.z * 20.0) * (p.z < -0.165 ? 0.3 : 1.0);
  }
  if (m == RAIL && n.z < 0.6 && p.z < 0.034 && holes(fold(p.xy)) > 0.022 && min(fold(p.xy).x, fold(p.xy).y) > -D - 0.01) return cloth * 0.04;      // in the dark under the cushion
  if (m == BED) {                                                    // the wooden body: long grain under varnish
    vec2 u = vec2(abs(n.y) > 0.5 ? p.x : p.y + 7.0, p.z); float warp = grain(u * vec2(2.2, 16.0)), rings = 0.5 + 0.5 * sin((u.y * 60.0 + warp * 7.0) * 2.6), fibre = grain(u * vec2(34.0, 1100.0)); vec3 r = reflect(rd, n);
    vec3 wood = mix(vec3(0.050, 0.015, 0.007), vec3(0.165, 0.052, 0.020), 0.5 * rings + 0.35 * warp + 0.3 * (fibre - 0.5) / (1.0 + px * 900.0));
    float gap = panels(p), s = scratches(u, px), slit = p.z < -0.05 ? smoothstep(0.0015 + px, -0.001, gap) * step(-0.0055, gap) : 0.0; vec2 k = chips(u, 0.12 + 0.45 * smoothstep(0.006, 0.001, abs(gap - 0.003)) * step(p.z, -0.05), px);
    wood = mix(wood * (1.0 - 0.6 * k.y), vec3(0.27, 0.145, 0.066), k.x); wood = mix(wood, wood * 1.7 + 0.012, 0.5 * s) * (1.0 - 0.9 * slit);
    return wood * (air * (0.9 + 0.6 * max(0.0, 1.0 + p.z * 5.0)) + sun * max(0.0, dot(n, vec3(0.55, 0.79, 0.28))) + 0.05 * WARM) * 1.6 + room(p, r) * (0.03 + 0.5 * pow(1.0 - sat(-dot(rd, n)), 5.0)) * (1.0 - slit) * (1.0 - k.x);
  }
  if (m == CUSHION) {
    float deep = -cushion(fold(p.xy)), flat_ = 0.0, tilted = 0.0;
    for (int j = 0; j < 3; j++) { vec3 l = lampAt(j) - p; float d = length(l), a = 1.0 / (d * d * d); flat_ += l.z * a; tilted += max(0.0, dot(n, l)) * a; }
    float top = pow(tilted / flat_, 1.8) * (1.0 - 0.5 * smoothstep(0.030, 0.050, deep)) * 0.92 + 0.22 * smoothstep(0.009, 0.003, deep);
    float face = 0.13 + 0.24 * smoothstep(0.004, 0.030, p.z);                 // turned away from the lamps, lit by the cloth
    return strip(p.xy, lod) * mix(face, top, smoothstep(0.05, 0.45, n.z)) * shadow(p);
  }
  float flatness = smoothstep(0.35, 0.8, n.z);
  vec3 c = above(p.xy - n.xy * 0.010 * (1.0 - flatness), lod);
  float side = 0.16;
  for (int j = 0; j < 3; j++) { vec3 l = lampAt(j) - p; float d = length(l); side += 0.5 * max(0.0, dot(n, l / d)) / (d * d); }
  c *= mix(min(side, 1.0), 1.0, flatness) * shadow(p);
  if (m == RAIL) {                                                   // varnish, with what years of play have done to it
    vec2 q = fold(p.xy), e = abs(p.xy - vec2(W, H) * 0.5) - vec2(W, H) * 0.5; float s = scratches(p.xy + p.z, px), slit = holes(q) > 0.024 ? gapAt((q.x - q.y) * 0.7071, 0.0016, px) * step(q.x, 0.2) : 0.0, rim = max(e.x, e.y);
    vec2 on = n.z > 0.7 ? p.xy : abs(n.x) > abs(n.y) ? p.yz : p.xz; float edge = smoothstep(0.128, 0.139, rim) * max(smoothstep(0.036, 0.045, p.z), smoothstep(-0.018, -0.029, p.z)), corner = smoothstep(0.05, 0.0, abs(q.x - q.y)) * smoothstep(0.10, 0.139, rim);
    vec2 k = chips(on, 0.05 + 0.53 * edge + 0.20 * corner, px); if (icy) k *= 0.5; c = mix(c * (1.0 - 0.6 * k.y), (icy ? vec3(0.42, 0.50, 0.54) : vec3(0.27, 0.145, 0.066)) * 0.55, k.x); c = mix(c, c * 1.35 + 0.02, 0.45 * s) * (1.0 - 0.85 * slit); n = normalize(n + 0.07 * s * vec3(hash(floor(p.xy * 90.0)) - 0.5, hash(floor(p.xy * 90.0) + 3.0) - 0.5, 0.0));
    vec3 r = reflect(rd, n); float f = (1.0 - 0.9 * k.x) * (1.0 - slit) * 0.035 + 0.6 * pow(1.0 - sat(-dot(rd, n)), 5.0); vec3 env = room(p, r);
    if (r.z > 0.02) { vec2 h = p.xy + r.xy * (0.98 - p.z) / r.z; for (int j = 0; j < 3; j++) env += WARM * 5.0 * smoothstep(0.30, 0.08, length(h - lampAt(j).xy)); }
    c += env * f;
  }
  return c;
}

/** The table's four legs and their feet, or a miss. */
float box(vec3 o, vec3 k, vec3 lo, vec3 hi, out vec3 n) {
  vec3 u = (lo - o) * k, v = (hi - o) * k, a = min(u, v), b = max(u, v); float near = max(a.x, max(a.y, a.z)), far = min(b.x, min(b.y, b.z));
  n = -sign(k) * step(vec3(near), a); return near < far && near > 0.0 ? near : 1e9;
}
vec3 legs(vec3 rd, float pix, inout float t) {
  vec3 k = 1.0 / (rd + vec3(1e-7)), c = vec3(0), n, m;
  for (int i = zero; i < 4; i++) {
    vec2 at = vec2(W, H) * 0.5 + (vec2(W, H) * 0.5 - vec2(0.12, 0.08)) * vec2(i % 2 == 0 ? -1 : 1, i < 2 ? -1 : 1); float near = 1e9;
    for (int j = zero; j < 3; j++) {
      float r = j == 0 ? 0.066 : j == 1 ? 0.088 : 0.092; vec2 z = j == 0 ? vec2(FLOOR + 0.07, -0.23) : j == 1 ? vec2(FLOOR, FLOOR + 0.085) : vec2(-0.32, -0.22);
      float h = box(eye, k, vec3(at - r, z.x), vec3(at + r, z.y), n); if (h < near) { near = h; m = n; }
    }
    if (near >= t) continue;
    t = near; vec3 p = eye + rd * t; vec2 q = abs(p.xy - at); float across = abs(m.x) > 0.5 ? q.y : q.x, high = (p.z - FLOOR) / 0.57;
    float grain_ = 0.75 + 0.5 * hash(floor(vec2((p.x + p.y) * 260.0, p.z * 9.0))), panel = p.z > FLOOR + 0.13 && p.z < -0.37 ? mix(1.0, 0.55, smoothstep(0.004, 0.0, abs(across - 0.042))) : 1.0;
    vec2 u = vec2(abs(m.x) > 0.5 ? p.y : p.x, p.z); float s = scratches(u, pix * t), gone = 0.0; vec2 k = chips(u, 0.06 + 0.42 * smoothstep(0.16, 0.0, p.z - FLOOR) + 0.3 * smoothstep(0.058, 0.066, across) * step(across, 0.0661), pix * t); bool brass = p.z < FLOOR + 0.022;
    vec3 skin = brass ? vec3(0.42, 0.30, 0.15) * (0.7 + 0.5 * grain(u * 40.0)) : mix(vec3(0.115, 0.036, 0.014) * grain_ * panel * (1.0 - 0.6 * k.y), vec3(0.27, 0.145, 0.066), k.x); skin = mix(skin, skin * 1.7 + 0.012, 0.5 * s) * (1.0 - 0.8 * gapAt(p.z - FLOOR - 0.022, 0.002, pix * t));
    c = skin * (air * 2.2 + sun * max(0.0, dot(m, vec3(0.55, 0.79, 0.28))) + vec3(0.20, 0.15, 0.10) * (0.35 + 0.65 * (1.0 - high)) * (0.55 + 0.45 * abs(m.y)));
  }
  return c;
}

/** Everything but the balls and cue along a ray: its colour, and how far away it is. */
vec3 scene(vec3 rd, float pixel, out float far) {
  vec4 beyond = texelFetch(world, ivec2(gl_FragCoord.xy), 0); far = beyond.a;
  if (rd.z > -0.001) return beyond.rgb;
  float t = (0.056 - eye.z) / rd.z, end = -eye.z / rd.z;
  vec3 a = eye + rd * t, b = eye + rd * end;
  vec2 lo = vec2(0.03), hi = vec2(W, H) - 0.03;
  if (all(greaterThan(min(a.xy, b.xy), lo)) && all(lessThan(max(a.xy, b.xy), hi))) {       // plain cloth, the usual case
    far = end; float px = pixel * end; return marks(tableColor(b, rd, BED, px), b, px);
  }
  float stop = (-0.25 - eye.z) / rd.z; vec2 c = vec2(W, H) * 0.5, k = 1.0 / (rd.xy + vec2(1e-7)), u = (c - eye.xy) * k, v = abs(k) * (c + 0.145);
  t = max(t, max(u.x - v.x, u.y - v.y)); stop = min(stop, min(u.x + v.x, u.y + v.y));
  float d = 0.0;
  for (int i = 0; i < 70 && t < stop; i++) {
    vec3 p = eye + rd * t; d = table(p);
    if (d < 0.00025) { int m = mat; far = t; float px = pixel * t; return marks(tableColor(p, rd, m, px), p, px); }
    t += d;
  }
  float leg = 1e9; vec3 wood = legs(rd, pixel, leg);
  if (leg < 1e8) { far = leg; return wood; }
  return beyond.rgb;
}

/** Where a ray meets the cue: a long cone, with a domed leather tip and a rounded rubber end. s: how far from the tip; n: the way its surface faces. */
float cueHit(vec3 rd, out float s, out vec3 n) {
  const float g = (CUE_THICK - CUE_THIN) / CUE_LONG, TIP = 0.0085, END = 0.022; n = vec3(0, 0, 1); s = 0.0;
  // Reckoned from where the ray passes nearest to it, since the cue is so thin for its distance.
  vec3 w = eye - tip; float b = dot(rd, along), k = max(1.0 - b * b, 1e-5), mid = clamp((dot(along, w) - b * dot(rd, w)) / k, 0.0, CUE_LONG), t0 = b * mid - dot(rd, w);
  vec3 o = w + rd * t0; float e = dot(along, o); vec3 q = o - along * e, v = rd - along * b; float r = CUE_THIN + g * e, best = 1e9;
  if (dot(q, q) > 0.0016) return best;
  float A = dot(v, v) - g * g * b * b, B = dot(q, v) - g * b * r, C = dot(q, q) - r * r, D = B * B - A * C;
  if (D > 0.0 && A > 1e-6) { float t = (-B - sqrt(D)) / A, at = e + b * t; if (at > 0.0034 && at < CUE_LONG - 0.0059 && t0 + t > 0.02) { best = t0 + t; s = at; n = normalize(q + v * t - along * g * (r + g * b * t)); } }
  for (int i = 0; i < 2; i++) {
    float size = i == 0 ? TIP : END, place = i == 0 ? TIP : CUE_LONG - END; vec3 x = o - along * place; float B = dot(x, rd), D = B * B - dot(x, x) + size * size; if (D < 0.0) continue;
    float t = -B - sqrt(D), at = e + b * t; if (t0 + t > 0.02 && t0 + t < best && (i == 0 ? at <= 0.0034 : at >= CUE_LONG - 0.0059)) { best = t0 + t; s = at; n = (x + rd * t) / size; }
  }
  return best;
}
vec3 cueColor(vec3 rd, vec3 p, float s, vec3 n, float px) {
  vec3 u = normalize(cross(along, vec3(0, 0, 1))), v = cross(along, u); Cue q = cueAt(stick, clamp(s, 0.0, CUE_LONG), atan(dot(n, v), dot(n, u)) / (2.0 * PI), n, along, px); n = q.n;
  vec3 m = reflect(rd, n), lit = vec3(0.075 + 0.055 * n.z), shine = m.z > 0.0 ? room(p, m) * 0.8 : cloth * 0.12; float f = q.polish * (0.045 + 0.75 * pow(1.0 - sat(-dot(rd, n)), 5.0));
  for (int j = 0; j < 3; j++) { vec3 l = lampAt(j) - p; float d = length(l); l /= d; lit += WARM * 0.66 * max(0.0, l.z) / (d * d) * pow(max(0.0, dot(n, l)), 1.6); vec2 h = p.xy + m.xy * (0.98 - p.z) / max(m.z, 0.03) - lampAt(j).xy; if (m.z > 0.03) shine += WARM * 14.0 * smoothstep(0.19, 0.10, length(h)); }
  // What the cloth throws back up at it, less where its own shadow lies close below.
  vec2 over = max(abs(p.xy - vec2(W, H) * 0.5) - vec2(W, H) * 0.5, 0.0); lit += cloth * 0.35 * (0.5 - 0.5 * n.z) * smoothstep(0.0, 0.05, p.z) * exp(-dot(over, over) * 20.0);
  return q.color * lit * 1.25 + shine * f;
}

float depth = -1.0;
vec3 trace(vec2 at, float pixel) {
  vec3 rd = normalize(ahead + right * at.x + up * at.y); float t, near = 1e9; int hit = -1;
  vec3 c = scene(rd, pixel, t);
  for (int i = 0; i < count; i++) { float k = ballHit(eye, rd, balls[i].xyz + speed[i] * when); if (k < near) { near = k; hit = i; } }
  if (hit >= 0 && near < t) { t = near; c = ballColor(hit, eye + rd * near - speed[hit] * when, rd, pixel * near); }
  if (cueOn) { vec3 n; float s, k = cueHit(rd, s, n); if (k < t) { t = k; c = cueColor(rd, eye + rd * k, s, n, pixel * k); } }
  vec4 before = texelFetch(world, ivec2(gl_FragCoord.xy), 0); if (before.a <= t) { t = before.a; c = before.rgb; } else c *= key;      // something stands in front, or there is only the room
  if (depth < 0.0) depth = t;
  return c;
}

void main() {
  vec2 grid[4] = vec2[4](vec2(-0.125, -0.375), vec2(0.375, -0.125), vec2(0.125, 0.375), vec2(-0.375, 0.125));
  vec3 sum = vec3(0); float weight = 0.0, pixel = 2.0 * lens.y / size.y;
  for (int i = zero; i < samples; i++) {
    vec2 f = gl_FragCoord.xy + (samples == 1 ? vec2(0) : samples == 2 ? grid[i * 2] : grid[i]);
    when = (float(i) + fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * frame, vec2(0.06711056, 0.00583715))))) / float(samples) - 0.5;
    vec3 x = trace((2.0 * f / size - 1.0) * lens + shift, pixel);
    if (plain) { x = min(x, vec3(14.0)); float k = 1.0 / (1.0 + dot(x, vec3(0.3, 0.6, 0.1))); sum += x * k; weight += k; continue; }
    x = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
    sum += pow(clamp(x, 0.0, 1.0), vec3(1.0 / 2.2));
  }
  if (plain) { color = vec4(sum / weight, 1); deep = vec4(depth, 0, 0, 1); return; }
  vec2 v = gl_FragCoord.xy / size - 0.5;
  color = vec4(sum / float(samples) * (1.0 - 0.45 * dot(v, v)) + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1);
  deep = vec4(depth, 0, 0, 1);
}
