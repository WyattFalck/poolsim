// Path tracer for the pictures the game uses: the table from straight above, the bar behind
// the menu, and the whole room seen all round from the table (for the view behind the cue). Metres; x and y as in game/physics.ts, z up,
// z = 0 on the cloth. The table's shape matches the cushions and pockets there.
precision highp float;
precision highp int;
uniform vec2 size;
uniform int frame;
uniform bool bar;
uniform int place;            // all round: 0 the bar, 1 a tournament arena, 2 a frozen lake
uniform sampler2D signs;      // lettering for the arena, one line a row
uniform bool around;          // the furnished room; bar is then set too
uniform int style;            // place in TABLES, game/tables.ts
uniform vec4 region;          // table view: x0, y0, width, height in metres
uniform vec3 balls[16];
uniform vec3 axisA[16], axisB[16], axisC[16];
uniform sampler2D digits, words;
out vec4 color;

const float W = 2.24, H = 1.12, R = 0.028575, D = 0.05, PI = 3.14159265;
const float FLOOR = -0.80, CEIL = 2.3, BACK = -3.7;

uint seed;
float rnd() {
  seed = seed * 747796405u + 2891336453u;
  uint w = ((seed >> ((seed >> 28u) + 4u)) ^ seed) * 277803737u;
  return float((w >> 22u) ^ w) / 4294967296.0;
}
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }

float box(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }
float box2(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float cyl(vec3 p, float r, float h, float k) { vec2 q = vec2(length(p.xy) - r, abs(p.z) - h) + k; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - k; }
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

// Materials
const int CLOTH = 1, CUSHION = 2, RAIL = 3, TRIM = 4, CUP = 5, PLANKS = 6, BALL = 7, SHADE = 8, LAMP = 9, WALL = 10,
  PANEL = 11, COUNTER = 12, SHELF = 13, STRIP = 14, GLASS = 15, LABEL = 16, SEAT = 17, METAL = 18, GLOBE = 19, NEON = 20, ROOF = 21, CUE = 22, BASE = 23,
  DART = 24, SLATE = 25, FRAME = 26, PICTURE = 27, DRINK = 28, JUKE = 29, GLOW = 30, DOOR = 31, EXIT = 32,
  CARPET = 33, BOARD = 34, STEP = 35, CROWD = 36, SCREEN = 37, CHAIR = 38;
int mat, which;
float best;
void add(float d, int m) { if (d < best) { best = d; mat = m; } }
void add(float d, int m, int i) { if (d < best) { best = d; mat = m; which = i; } }

const vec3 lampAt[3] = vec3[3](vec3(W * 0.18, H * 0.5, 0.98), vec3(W * 0.5, H * 0.5, 0.98), vec3(W * 0.82, H * 0.5, 0.98));
const float lampR = 0.13;
vec3 globeAt(int i) { return vec3(-2.35, -1.9 + 1.25 * float(i), 1.18); }
const float globeR = 0.075;


// The furnished room: a second and third pool table either side, pub tables, darts
const float NEAR_Y = -3.3, FAR_Y = 3.4, RIGHT = 6.0, WALL0 = -4.6, WALL1 = 5.4;
const vec2 pubAt[3] = vec2[3](vec2(4.35, -1.75), vec2(4.55, 2.95), vec2(-1.15, -3.55));
const vec2 dartAt = vec2(-0.35, 1.55);
bool ghost = false;           // leave out the player's own table and lamps, which the game draws itself
int cellOf(vec3 p) { return !around || place > 0 ? 0 : p.y < -1.09 ? 1 : p.y > 2.26 ? 2 : 0; }
vec3 home(vec3 p) { int c = cellOf(p); p.y -= c == 1 ? NEAR_Y : c == 2 ? FAR_Y : 0.0; return p; }
float nextCell(vec3 p) { return min(abs(p.y + 1.09), abs(p.y - 2.26)) + 0.9; }
vec3 ballAt(int i, int cell) {
  if (cell != 2) return balls[i];
  float k = float(i); return i % 3 == 1 ? vec3(0.0, 0.0, -9.0) : vec3(0.12 + 2.0 * fract(k * 0.618 + 0.13), 0.1 + 0.92 * fract(k * 0.367 + 0.3), R);
}

vec2 fold(vec2 p) { return vec2(min(p.x, W - p.x), min(p.y, H - p.y)); }
float holes(vec2 q) { return min(length(q + 0.02) - 0.066, length(q - vec2(W * 0.5, -0.04)) - 0.056); }

// Distance to the cushions seen from above, negative inside
float cushion(vec2 q) {
  float jc = D * 1.27994, js = D * 0.249328, cc = 0.088, m = 0.065;
  return min(quad(q, vec2(cc - jc, -D), vec2(cc, 0), vec2(W * 0.5 - m, 0), vec2(W * 0.5 - m + js, -D)),
             quad(q, vec2(-D, cc - jc), vec2(0, cc), vec2(0, H), vec2(-D, H)));
}

void table(vec3 p) {
  vec2 q = fold(p.xy), c = p.xy - vec2(W, H) * 0.5;
  float outer = box2(c, vec2(W, H) * 0.5 + 0.14, 0.075);
  if (max(outer, max(p.z - 0.06, -p.z - 0.85)) > 0.25) { add(max(outer, max(p.z - 0.06, -p.z - 0.85)) - 0.02, BASE); return; }
  float hole = holes(q), inner = -min(q.x, q.y) - D;
  // rails
  add(slab(max(outer, max(-inner, -hole)), p.z, -0.03, 0.046, 0.007), RAIL);
  // leather and metal round each pocket
  add(slab(max(abs(hole - 0.010) - 0.010, max(outer + 0.006, -inner)), p.z, 0.0, 0.0495, 0.0035), TRIM);
  // bed, with cups below the pockets
  float bed = slab(outer + 0.02, p.z, -0.24, 0.0, 0.002);
  float cup = max(hole, -p.z - 0.13);
  bed = max(bed, -cup);
  add(bed, hole < 0.002 ? CUP : p.z > -0.004 ? CLOTH : BASE);
  // cushions
  float k = cushion(q);
  float top = 0.0365 + 0.0075 * smoothstep(0.0, 0.034, -k), low = 0.026 - 0.2 * clamp(-k, 0.0, 0.12);
  vec2 w = vec2(k, max(p.z - top, low - p.z)) + 0.003;
  add((min(max(w.x, w.y), 0.0) + length(max(w, 0.0)) - 0.003) * 0.9, CUSHION);
  // legs
  vec3 l = vec3(abs(c) - vec2(W * 0.5 - 0.12, H * 0.5 - 0.08), p.z + 0.52);
  add(box(l, vec3(0.075, 0.075, 0.29), 0.015), BASE);
}

float bottle(vec3 p, float h, float r) {
  float d = length(p.xy);
  float body = box2(vec2(d, p.z - h * 0.31), vec2(r, h * 0.31), 0.008), neck = box2(vec2(d, p.z - h * 0.75), vec2(0.0125, h * 0.25), 0.003);
  float k = clamp(0.5 + 0.5 * (neck - body) / 0.035, 0.0, 1.0);
  return mix(neck, body, k) - 0.035 * k * (1.0 - k);
}

void stool(vec3 s) {
  float b = cyl(s - vec3(0, 0, -0.4), 0.24, 0.5, 0.0);
  if (b > 0.2) { add(b - 0.1, METAL); return; }
  add(cyl(s - vec3(0, 0, 0.02), 0.175, 0.035, 0.03), SEAT);
  add(cyl(s - vec3(0, 0, -0.025), 0.18, 0.012, 0.005), METAL);
  add(cyl(s - vec3(0, 0, -0.4), 0.022, 0.4, 0.003), METAL);
  add(cyl(s - vec3(0, 0, FLOOR + 0.012), 0.2, 0.014, 0.01), METAL);
  add(length(vec2(length(s.xy) - 0.15, s.z + 0.5)) - 0.011, METAL);
}

void furniture(vec3 p) {
  // pub tables, each with three stools, drinks and a globe above
  for (int i = 0; i < 3; i++) {
    vec3 q = p - vec3(pubAt[i], 0.0); float b = cyl(q - vec3(0, 0, 0.35), 0.95, 1.2, 0.0);
    if (b > 0.3) { add(b - 0.1, METAL); continue; }
    add(cyl(q - vec3(0, 0, 0.27), 0.36, 0.018, 0.010), COUNTER);
    add(cyl(q - vec3(0, 0, -0.27), 0.035, 0.53, 0.003), METAL);
    add(cyl(q - vec3(0, 0, FLOOR + 0.015), 0.26, 0.018, 0.012), METAL);
    float a = floor((atan(q.y, q.x) + 0.5 * float(i)) / (2.0 * PI / 3.0)) * (2.0 * PI / 3.0) + PI / 3.0 - 0.5 * float(i);
    stool(q - vec3(0.62 * cos(a), 0.62 * sin(a), 0.0));
    vec3 g = q - vec3(0.17 * cos(a), 0.17 * sin(a), 0.36);
    add(cyl(g, 0.037, 0.075, 0.004), DRINK);
    add(max(q.z > 0.45 ? 9.0 : 0.10, 0.0), METAL);                       // step no further than the next stool
    add(length(q - vec3(0, 0, 1.12)) - globeR, GLOBE);
    add(cyl(q - vec3(0, 0, 1.75), 0.004, 0.55, 0.001), METAL);
  }
  // the darts wall
  if (p.x > RIGHT - 1.2) {
    float x = RIGHT - p.x;
    for (int i = 0; i < 2; i++) {
      vec3 q = vec3(p.y - dartAt[i], p.z - 0.93, x);
      add(box(q - vec3(0, 0.0, 0.01), vec3(0.52, 0.60, 0.018), 0.004), PANEL);
      add(cyl(q - vec3(0, 0, 0.045), 0.335, 0.022, 0.008), SEAT);
      add(cyl(q - vec3(0, 0, 0.060), 0.2255, 0.022, 0.003), DART, i);
      add(length(vec3(q.x, q.y - 0.82, q.z - 0.62)) - 0.045, GLOBE);
      vec2 arm = vec2(q.x, q.y - 0.87); add(max(length(arm) - 0.008, abs(x - 0.31) - 0.31), METAL);
      add(box(vec3(q.x, p.z - FLOOR, x - 1.2), vec3(0.32, 0.006, 1.2), 0.002), SLATE, 1);     // the mat you throw from
    }
    add(box(vec3(p.y - 0.60, p.z - 0.98, x), vec3(0.29, 0.40, 0.02), 0.003), FRAME);
    add(box(vec3(p.y - 0.60, p.z - 0.98, x), vec3(0.26, 0.37, 0.026), 0.001), SLATE, 0);
    vec3 d = vec3(p.y + 3.35, p.z - 0.28, x);
    add(box(d, vec3(0.54, 1.09, 0.035), 0.004), FRAME); add(box(d - vec3(0, -0.02, 0), vec3(0.45, 1.06, 0.05), 0.004), DOOR);
    add(length(d - vec3(0.38, -0.08, 0.09)) - 0.032, METAL);
    add(box(d - vec3(0, 1.28, 0.03), vec3(0.19, 0.085, 0.03), 0.006), EXIT);
    for (int i = 0; i < 2; i++) add(box(vec3(p.y - 3.3 - 0.95 * float(i), p.z - 0.95, x), vec3(0.32, 0.42, 0.02), 0.003), FRAME);
    for (int i = 0; i < 2; i++) add(box(vec3(p.y - 3.3 - 0.95 * float(i), p.z - 0.95, x), vec3(0.28, 0.38, 0.024), 0.001), PICTURE, 6 + i);
  } else add(RIGHT - 1.15 - p.x + 0.06, METAL);
  // cue racks and pictures along both sides
  bool low = p.y < 0.4; float y = low ? p.y - WALL0 : WALL1 - p.y;
  if (y < 0.5) {
    float cx = low ? 3.05 : -0.75; vec3 q = vec3(p.x - cx, p.z - 0.55, y);
    add(box(q - vec3(0, 0.62, 0.02), vec3(0.50, 0.07, 0.03), 0.008), COUNTER); add(box(q - vec3(0, -0.66, 0.05), vec3(0.50, 0.05, 0.06), 0.008), COUNTER);
    add(box(q, vec3(0.46, 0.60, 0.012), 0.002), PANEL);
    float k = clamp(floor(q.x / 0.115 + 0.5), -3.0, 3.0), t = clamp((q.y + 0.60) / 1.42, 0.0, 1.0);
    add((length(vec2(q.x - k * 0.115, q.z - 0.075)) - mix(0.0145, 0.006, t)) * 0.9 + max(0.0, abs(q.y - 0.11) - 0.71), CUE, int((1.0 - t) * 1000.0));
    for (int i = 0; i < 3; i++) {
      float px = (low ? -0.55 : 0.75) + 1.05 * float(i); vec3 f = vec3(p.x - px, p.z - 0.98, y); vec2 half_ = i == 1 ? vec2(0.42, 0.30) : vec2(0.27, 0.36);
      add(box(f, vec3(half_ + 0.035, 0.022), 0.004), FRAME); add(box(f, vec3(half_, 0.026), 0.001), PICTURE, i + (low ? 0 : 3));
    }
    if (low) {                                                             // a neon rack of balls
      vec2 n = vec2(p.x + 2.35, p.z - 0.98); vec2 a = vec2(abs(n.x), n.y + 0.02);
      float tri = max(a.x * 0.866 + a.y * 0.5, -a.y) - 0.20; add(length(vec2(abs(tri) , y - 0.05)) * 0.9 - 0.012, NEON, 2);
      vec2 c = vec2(abs(n.x) - 0.075 * step(n.y, 0.03), n.y - (n.y > 0.03 ? 0.085 : -0.06)); add(length(vec2(length(c) - 0.05, y - 0.05)) - 0.009, NEON, 3);
    }
  } else add(y - 0.42, METAL);
  // the jukebox
  vec3 j = vec3(p.x - 3.55, p.z - FLOOR, WALL1 - 0.33 - p.y); float jb = box(j - vec3(0, 0.75, 0), vec3(0.42, 0.76, 0.32), 0.0);
  if (jb < 0.2) {
    float arch = max(length(vec2(j.x, max(j.y - 1.08, 0.0))) - 0.39, -j.y);
    add(max(arch, abs(j.z) - 0.27) * 0.95, JUKE);
    float a2 = abs(max(length(vec2(j.x, max(j.y - 1.08, 0.0))) - 0.335, 0.30 - j.y)) - 0.018; add(max(a2, abs(j.z - 0.275) - 0.012) * 0.95, GLOW, 0);
    add(box(j - vec3(0, 1.08, 0.27), vec3(0.24, 0.16, 0.012), 0.01), GLOW, 1);
    add(box(j - vec3(0, 0.62, 0.27), vec3(0.25, 0.20, 0.014), 0.01), METAL);
  } else add(jb - 0.1, JUKE);
}

void room(vec3 p) {
  add(p.x - BACK, WALL); add(CEIL - p.z, ROOF);
  add(min(p.y - WALL0, WALL1 - p.y), WALL); add(RIGHT - p.x, WALL);
  if (around) furniture(p);
  // counter
  float cnt = box(p - vec3(-2.35, 0.4, -0.27), vec3(0.24, 3.4, 0.53), 0.01);
  if (cnt < 0.3) {
    vec3 g = p; g.y = mod(p.y, 0.62) - 0.31;
    cnt = max(cnt, -box(g - vec3(-2.10, 0.0, -0.25), vec3(0.02, 0.24, 0.36), 0.01));
    add(cnt, PANEL);
    add(box(p - vec3(-2.33, 0.4, 0.29), vec3(0.34, 3.5, 0.03), 0.014), COUNTER);
    add(length(vec2(p.x + 1.93, p.z + 0.62)) - 0.02, METAL);
  } else add(cnt - 0.1, PANEL);
  // back bar
  float bb = box(p - vec3(BACK + 0.2, 0.55, 0.62), vec3(0.24, 2.75, 1.25), 0.0);
  if (bb < 0.25) {
    float y = p.y - 0.55;
    add(box(vec3(p.x - BACK - 0.16, y, p.z + 0.35), vec3(0.2, 2.75, 0.47), 0.01), PANEL);
    for (int i = 0; i < 3; i++) {
      float z = 0.20 + 0.44 * float(i);
      vec3 s = vec3(p.x - BACK - 0.16, y, p.z - z);
      add(box(s, vec3(0.15, 2.62, 0.014), 0.003), SHELF);
      add(box(s - vec3(-0.12, 0, 0.022), vec3(0.012, 2.6, 0.006), 0.0), STRIP);
      if (s.z > 0.0 && s.z < 0.43) {
        float n = floor(y / 0.112), t = hash(n + 91.0 * float(i));
        vec3 b = vec3(s.x - 0.02 - 0.05 * (hash(n * 3.1 + float(i)) - 0.5), y - (n + 0.5) * 0.112, s.z - 0.015);
        float h = 0.25 + 0.10 * t, r = 0.032 + 0.013 * hash(n * 7.7 + float(i) * 5.0);
        float d = bottle(b, h, r), id = n + 91.0 * float(i);
        if (abs(y) < 2.55) {
          if (b.z > h - 0.028) add(d - 0.001, METAL); else add(abs(d) + 0.0002, GLASS, int(id));
          add(max(max(d - 0.0012, -d - 0.0005), max(abs(b.z - h * 0.32) - h * 0.15, -b.x - 0.004)), LABEL, int(id));
        }
        add(0.056 - abs(b.y) + 0.01, GLASS, int(id));      // step no further than the next bottle
      }
    }
    add(box(vec3(p.x - BACK - 0.16, abs(y) - 2.68, p.z - 0.65), vec3(0.18, 0.06, 0.75), 0.01), PANEL);
    add(box(vec3(p.x - BACK - 0.18, y, p.z - 1.45), vec3(0.22, 2.78, 0.06), 0.015), PANEL);
  } else add(bb - 0.1, PANEL);
  // stools
  vec3 s = p; float sy = clamp(floor((p.y + 2.2) / 0.78), 0.0, 6.0); s.y -= -2.2 + 0.39 + 0.78 * sy; s.x += 1.62;
  stool(s);
  add(max(0.39 - abs(s.y), 0.0) + 0.12, METAL);           // step no further than the next stool
  // globes over the counter
  float gi = clamp(floor((p.y + 1.9) / 1.25 + 0.5), 0.0, 3.0); vec3 g = p - globeAt(int(gi));
  add(length(g) - globeR, GLOBE);
  add(cyl(g - vec3(0, 0, 0.1), 0.022, 0.03, 0.004), METAL);
  add(cyl(g - vec3(0, 0, 0.6), 0.004, 0.52, 0.001), METAL);
  // neon figure of eight
  vec3 e = p - vec3(BACK + 0.06, 3.86, 1.02);
  float up = length(vec2(length(e.yz - vec2(0, 0.155)) - 0.135, e.x)), dn = length(vec2(length(e.yz + vec2(0, 0.165)) - 0.17, e.x));
  add(min(up, dn) - 0.013, NEON, 0);
  add(length(vec2(length(e.yz) - 0.47, e.x)) - 0.011, NEON, 1);
  // lamps over the table, and what lies on it
  int cell = cellOf(p); p = home(p);
  if (ghost && cell == 0) return;
  for (int i = 0; i < 3; i++) {
    vec3 l = p - lampAt[i];
    if (length(l) > 0.9 && l.z < 0.0) continue;
    float r = length(l.xy), t = clamp(l.z / 0.13, 0.0, 1.0), rr = mix(0.185, 0.035, pow(t, 0.8));
    add(max(abs(r - rr) * 0.7 - 0.003, max(l.z - 0.13, -l.z - 0.02)), SHADE);
    add(cyl(l - vec3(0, 0, 0.015), lampR, 0.004, 0.001), LAMP);
    add(cyl(l - vec3(0, 0, 0.15), 0.03, 0.03, 0.006), METAL);
    add(cyl(l - vec3(0, 0, 0.75), 0.004, 0.6, 0.001), METAL);
  }
  // balls and a cue on the table
  if (p.z < 0.3 && p.z > -0.1 && cell == 0) {                    // the game itself plays on the other tables
    for (int i = 0; i < 16; i++) add(length(p - ballAt(i, cell)) - R, BALL, i);
    vec3 a = vec3(1.02, 1.045, 0.0085), b = vec3(2.36, 0.80, 0.066), ab = b - a;
    float t = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
    add((length(p - a - ab * t) - mix(0.006, 0.0145, t)) * 0.95, CUE, int(t * 1000.0));
  }
}

// The arena: a carpet inside a low wall of lit boards, seats full of people on all four sides, a screen above each
const vec2 MID = vec2(W, H) * 0.5, PIT = vec2(3.9, 3.2);
/** Along a side (as read from inside), out from the low wall, and which side. */
vec3 sideOf(vec2 p) {
  vec2 c = p - MID, a = abs(c) - PIT;
  return a.x > a.y ? vec3(c.y * sign(c.x), a.x, c.x > 0.0 ? 0.0 : 1.0) : vec3(-c.x * sign(c.y), a.y, c.y > 0.0 ? 2.0 : 3.0);
}
void arena(vec3 p) {
  add(6.0 - p.z, ROOF); vec3 q = sideOf(p.xy); float d = q.y;
  add(9.0 - d, ROOF);
  add(max(abs(d) - 0.05, p.z - FLOOR - 0.72), BOARD, int(q.z));
  if (d < 0.45) add(0.55 - d, STEP);
  else {
    for (int i = 0; i < 4; i++) add(max(0.9 + 0.95 * float(i) - d, p.z - FLOOR - 0.2 - 0.38 * float(i)), STEP);
    float row = clamp(floor((d - 0.9) / 0.95), 0.0, 3.0), z = p.z - FLOOR - 0.2 - 0.38 * row, half_ = (q.z < 2.0 ? PIT.y : PIT.x) + 0.3;
    float n = floor(q.x / 0.58), k = 1000.0 + n + 100.0 * row + 777.0 * q.z, u = q.x - (n + 0.5) * 0.58, v = d - 0.9 - 0.95 * row - 0.56;
    if (abs((n + 0.5) * 0.58) < half_ && abs((n + 0.5) * 0.58) > 0.45) {
      vec3 c = vec3(u, v, z);
      add(box(c - vec3(0, 0.02, 0.41), vec3(0.24, 0.21, 0.035), 0.02), CHAIR); add(box(c - vec3(0, 0.24, 0.62), vec3(0.24, 0.03, 0.26), 0.02), CHAIR);
      if (hash(k * 1.7) < 0.9) {
        float lean = 0.10 * (hash(k * 3.3) - 0.5), tall = 0.05 * hash(k * 5.1), a = abs(c.x - lean);
        vec3 t = vec3(c.x - lean * clamp((c.z - 0.5) * 2.0, 0.0, 1.0), c.y - 0.10 + 0.16 * clamp((c.z - 0.5) / 0.5, 0.0, 1.0) * hash(k * 7.7), c.z);
        float body = length(vec3(t.x * 0.72, t.y, max(abs(t.z - 0.72) - 0.17, 0.0))) - 0.125;
        body = min(body, length(vec3(abs(t.x) - 0.185, t.y + 0.03, max(abs(t.z - 0.75) - 0.13, 0.0))) - 0.048);
        body = min(body, length(vec3(abs(t.x) - 0.13 , max(abs(t.y + 0.17) - 0.13, 0.0), t.z - 0.60)) - 0.042);
        add(body * 0.8, CROWD, int(k) * 4);
        vec3 l = vec3(abs(c.x) - 0.095, c.y + 0.17, c.z);
        add(min(length(vec3(l.x, max(abs(l.y) - 0.2, 0.0), l.z - 0.50)) - 0.075, length(vec3(l.x, l.y + 0.21, max(abs(l.z - 0.27) - 0.2, 0.0))) - 0.055), CROWD, int(k) * 4 + 1);
        vec3 h = t - vec3(0, -0.02, 1.135 + tall); add(min(length(h * vec3(1.18, 1.0, 0.85)) - 0.10, length(vec3(h.xy, max(abs(h.z + 0.14) - 0.04, 0.0))) - 0.05) * 0.85, CROWD, int(k) * 4 + (h.z - h.y * -0.55 > 0.035 ? 3 : 2));
      }
    }
    add(max(max(min(0.29 - abs(u), 0.475 - abs(d - 0.9 - 0.95 * row - 0.475)), z - 1.36), max(0.85 - d, 0.0)) + 0.06, STEP);        // step no further than the next seat
    add(max(max(abs(d - 5.0) - 0.05, abs(p.z - 2.55) - 0.62), abs(q.x) - 2.3), SCREEN, int(q.z));
  }
  for (int i = 0; i < 2; i++) {                                              // the players' chairs, a small table between them
    vec3 c = p - vec3(-2.25, 0.02 + 1.08 * float(i), FLOOR);
    add(box(c - vec3(0, 0, 0.42), vec3(0.24, 0.25, 0.05), 0.03), CHAIR); add(box(c - vec3(-0.24, 0, 0.70), vec3(0.035, 0.25, 0.27), 0.03), CHAIR);
    add(length(vec2(length(abs(c.xy) - 0.2), max(abs(c.z - 0.2) - 0.2, 0.0))) - 0.014, METAL);
  }
  vec3 c = p - vec3(-2.25, 0.56, FLOOR); add(cyl(c - vec3(0, 0, 0.52), 0.2, 0.012, 0.005), COUNTER); add(cyl(c - vec3(0, 0, 0.26), 0.02, 0.26, 0.002), METAL);
  add(cyl(c - vec3(0.05, 0.08, 0.60), 0.032, 0.07, 0.004), DRINK); add(cyl(c - vec3(0.02, -0.08, 0.60), 0.032, 0.07, 0.004), DRINK);
}

float map(vec3 p) {
  best = 1e9; mat = 0;
  if (!around || place == 0) add(p.z - FLOOR, PLANKS);
  if (around && place == 1) { add(p.z - FLOOR, CARPET); if (!ghost) table(p); arena(p); return best; }
  if (around) add(nextCell(p), BASE);
  if (!ghost || cellOf(p) != 0) table(home(p));
  if (bar) room(p);
  return best;
}
vec3 normal(vec3 p) {
  vec2 e = vec2(0.0003, -0.0003);
  return normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx));
}
float march(vec3 o, vec3 d, float far, int steps) {
  float t = 0.0;
  for (int i = 0; i < steps; i++) {
    float h = map(o + d * t);
    if (h < 0.00025 + 0.00015 * t) return t;
    t += h;
    if (t > far) return -1.0;
  }
  return best < 0.004 ? t : -1.0;
}

struct Surface { vec3 albedo; float rough; float f0; float metal; vec3 emit; float bump; };

vec3 woodgrain(vec2 p, float id, vec3 dark, vec3 light) {     // p.x runs along the grain
  p += id * 13.7;
  float warp = fbm(vec2(p.x * 1.6, p.y * 9.0)), ring = 0.5 + 0.5 * sin((p.y * 46.0 + warp * 9.0) * 2.4);
  float fine = noise(vec2(p.x * 22.0, p.y * 900.0)), pore = smoothstep(0.62, 0.9, noise(vec2(p.x * 40.0, p.y * 1500.0)));
  vec3 c = mix(dark, light, clamp(ring * 0.55 + warp * 0.45 + (fine - 0.5) * 0.35, 0.0, 1.0));
  return c * (1.0 - 0.45 * pore) * (0.85 + 0.3 * hash(id));
}

vec3 ballColor(int i, vec3 n) {
  vec3 c[9] = vec3[9](vec3(0.86, 0.82, 0.70), vec3(0.90, 0.50, 0.012), vec3(0.012, 0.05, 0.40), vec3(0.62, 0.02, 0.012), vec3(0.10, 0.02, 0.24),
    vec3(0.85, 0.17, 0.012), vec3(0.008, 0.19, 0.055), vec3(0.20, 0.012, 0.018), vec3(0.008));
  vec3 ivory = c[0];
  if (i == 0) return ivory;
  float x = dot(n, axisA[i]), y = dot(n, axisB[i]), z = dot(n, axisC[i]);
  vec3 col = i > 8 ? mix(c[i - 8], ivory, smoothstep(0.55, 0.57, abs(z))) : c[i];
  float t = smoothstep(0.87, 0.885, abs(x));
  if (t > 0.0) {
    vec2 uv = clamp(vec2(sign(x) * y, z) / 0.475 * 0.5 + 0.5, 0.01, 0.99);
    float ink = textureLod(digits, (uv + vec2(i % 4, i / 4)) / 4.0, 0.0).a;
    col = mix(col, ivory * (1.0 - 0.97 * ink), t);
  }
  return col;
}

const int GREEN = 1, ICE = 2;

// Ice: the playing surface, and the floor around at a larger scale
Surface ground(vec2 p, inout vec3 n) {
  Surface s = Surface(vec3(0.5), 1.0, 0.0, 0.0, vec3(0), 0.0);
  float deep = fbm(p * 3.5), vein = abs(fbm(p * 2.6 + 9.0) - 0.48), fine = abs(fbm(p * 7.0 + 31.0) - 0.5);
  s.albedo = mix(vec3(0.035, 0.135, 0.235), vec3(0.11, 0.27, 0.39), smoothstep(0.25, 0.75, deep));
  float white = 0.75 * smoothstep(0.010, 0.0, vein) + 0.35 * smoothstep(0.006, 0.0, fine) + 0.25 * smoothstep(0.55, 0.8, fbm(p * 11.0));
  for (int i = 0; i < 26; i++) {                                 // skate marks
    float a = hash(float(i)) * 6.28, r = 0.5 + 2.5 * hash(float(i) + 40.0);
    vec2 c = vec2(W * hash(float(i) + 80.0), H * hash(float(i) + 120.0)) - r * vec2(cos(a), sin(a)), k = p - c;
    float along = abs(atan(k.y, k.x) - atan(sin(a), cos(a)));
    white += 0.30 * smoothstep(0.0011, 0.0003, abs(length(k) - r)) * smoothstep(0.35 / r, 0.1 / r, along);
  }
  s.albedo = mix(s.albedo, vec3(0.42, 0.58, 0.68), clamp(white, 0.0, 0.8));
  s.rough = 0.42; s.f0 = 0.022;
  n = normalize(n + 0.05 * (vec3(noise(p * 60.0), noise(p * 60.0 + 9.0), 0.5) - 0.5));
  return s;
}

// Words in the rails: PoolSim either side of the middle pockets, Eight and Ball either side of the end diamonds
float lettering(vec2 p) {
  vec2 q = fold(p), c = p - vec2(W, H) * 0.5, l; float row = 0.0;
  if (q.y < q.x) l = vec2(abs(c.x) - W * 0.1875, p.y < 0.0 ? p.y + 0.098 : p.y - H - 0.098) * vec2(sign(c.x), 1.0);
  else {
    float side = sign(c.x), along = c.y * side;                    // the left rail reads upwards, the right one down
    row = along < 0.0 ? 1.0 : 2.0;
    l = vec2(abs(along) - H * 0.125, side < 0.0 ? p.x + 0.098 : W + 0.098 - p.x) * vec2(sign(along), 1.0);
  }
  vec2 uv = l / vec2(0.30, 0.075) + 0.5;
  if (any(lessThan(uv, vec2(0.02))) || any(greaterThan(uv, vec2(0.98)))) return 0.0;
  return textureLod(words, vec2(uv.x, (uv.y + row) / 3.0), 0.0).a;
}

// A knotted cord net hanging in a pocket, as a bowl seen from above
vec3 net(vec2 p) {
  vec2 q = fold(p), c = length(q + 0.02) < length(q - vec2(W * 0.5, -0.04)) ? q + 0.02 : q - vec2(W * 0.5, -0.04);
  float size = q.x > 0.3 ? 0.056 : 0.066, d = length(c), x = min(d / size, 0.985);
  float turn = atan(c.y, c.x) / (2.0 * PI), deep = asin(x) / (0.5 * PI);                 // 0 at the bottom, 1 at the rim
  const float N = 12.0, ROWS = 3.0;
  float slope = length(vec2(N / (2.0 * PI * max(d, 0.002)), ROWS / (0.5 * PI * size * sqrt(1.0 - x * x))));
  float bend = pow(deep, 0.85) * ROWS, a = abs(fract(turn * N + bend) - 0.5) / slope, b = abs(fract(turn * N - bend) - 0.5) / slope;
  float cord = 0.0021, line = min(a, b), knot = length(vec2(a, b));
  float on = max(smoothstep(cord, cord * 0.7, line), smoothstep(cord * 2.3, cord * 1.8, knot));
  on = max(on, smoothstep(0.0085, 0.0075, d));                                           // gathered at the bottom
  float around = 1.0 - 0.6 * smoothstep(0.0, cord, line), twist = 0.72 + 0.28 * sin((a < b ? bend - turn * N : bend + turn * N) * 26.0);
  vec3 rope = vec3(0.90, 0.82, 0.66) * around * twist * (0.55 + 0.45 * deep) * 1.5;
  return mix(vec3(0.006, 0.005, 0.005), rope, on);
}

void themedRail(inout Surface s, vec2 q, vec3 p, float g) {
  bool end = q.x < q.y; vec2 along = end ? p.yx : p.xy; float id = end ? 1.0 : 3.0;
  vec3 mark = vec3(0.72, 0.69, 0.60);
  if (style == GREEN) s.albedo = woodgrain(along, id, vec3(0.030, 0.010, 0.005), vec3(0.13, 0.045, 0.017));
  else if (style == ICE) { s.albedo = mix(vec3(0.22, 0.38, 0.50), vec3(0.55, 0.66, 0.73), smoothstep(0.3, 0.7, fbm(p.xy * 16.0))); s.rough = 0.4; mark = vec3(0.03, 0.12, 0.26); }
  s.albedo = mix(s.albedo, mark * (0.75 + 0.4 * noise(p.xy * 260.0)), g);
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

Surface surface(vec3 p, inout vec3 n, int m, int id) {
  int cell = cellOf(p); if (m <= CUP || m == RAIL || m == BALL || m == SHADE) p = home(p);
  Surface s = Surface(vec3(0.5), 0.5, 0.04, 0.0, vec3(0), 0.0);
  if (m == CLOTH || m == CUSHION) {
    float weave = noise(p.xy * 2600.0), nap = fbm(p.xy * vec2(60.0, 90.0)), wear = fbm(p.xy * 5.0);
    s.albedo = vec3(0.009, 0.112, 0.250) * (0.72 + 0.35 * weave + 0.22 * nap) * (0.86 + 0.28 * wear);
    s.rough = 1.0; s.f0 = 0.0;
    n = normalize(n + 0.10 * (vec3(noise(p.xy * 1900.0), noise(p.xy * 1900.0 + 50.0), 0.5) - 0.5));
    if (style == GREEN) s.albedo = vec3(0.010, 0.125, 0.042) * s.albedo.b / 0.250;
    if (style == ICE) {
      s = ground(p.xy, n);
      if (m == CUSHION) s.albedo *= 0.85;
    }
    // Light from above hardly shades the cushions, so their edges are drawn a little stronger than life:
    // a shadow on the bed below the nose, a lit crest, and a dark back where they meet the rail.
    float edge = cushion(fold(p.xy)), shade = 1.0;
    if (m == CLOTH) shade = 1.0 - 0.66 * exp(-max(edge, 0.0) / 0.009) - 0.30 * exp(-max(edge, 0.0) / 0.036);
    else shade = mix(1.0, 1.30, smoothstep(0.001, 0.004, -edge) * smoothstep(0.013, 0.007, -edge)) * (1.0 - 0.42 * smoothstep(0.011, 0.020, -edge)) * (1.0 - 0.35 * smoothstep(0.024, 0.036, -edge));
    s.albedo *= shade;
    if (cell == 1) s.albedo = vec3(0.012, 0.150, 0.050) * s.albedo.b / 0.250;
    if (cell == 2) s.albedo = vec3(0.260, 0.020, 0.022) * s.albedo.b / 0.250;
    if (m == CLOTH) {
      float line = smoothstep(0.0016, 0.0008, abs(p.x - W * 0.25)) * 0.35, spot = smoothstep(0.0075, 0.0068, length(p.xy - vec2(W * 0.75, H * 0.5)));
      float chalk = smoothstep(0.66, 0.9, fbm(p.xy * 17.0 + 4.0)) * 0.035 + smoothstep(0.30, 0.0, abs(p.x - W * 0.25)) * smoothstep(0.55, 0.8, fbm(p.xy * vec2(9.0, 30.0))) * 0.03;
      if (style == ICE) chalk = 0.0;
      vec3 mark = style == ICE ? vec3(0.02, 0.10, 0.30) : vec3(0.34, 0.48, 0.58);
      if (style == GREEN) mark = vec3(0.55, 0.50, 0.42);
      s.albedo = mix(s.albedo, mark, clamp(line * (style == ICE ? 1.7 : 1.0) + chalk, 0.0, 1.0));
      s.albedo = mix(s.albedo, vec3(0.012), spot * 0.85);
    }
  } else if (m == CARPET) {
    float d = max(abs(p.x - MID.x) - 2.6, abs(p.y - MID.y) - 1.9); vec2 g = fract(p.xy * 2.2) - 0.5;
    s.albedo = mix(vec3(0.0050, 0.012, 0.036), vec3(0.0062, 0.015, 0.044), step(0.0, g.x * g.y)) * (0.7 + 0.6 * noise(p.xy * 420.0));
    if (abs(d) < 0.03) s.albedo = vec3(0.42, 0.30, 0.10); s.rough = 1.0; s.f0 = 0.0;
    s.albedo *= smoothstep(0.0, 0.06, box2(abs(p.xy - MID) - vec2(W * 0.5 - 0.12, H * 0.5 - 0.08), vec2(0.075), 0.0)) * 0.95 + 0.05;
  } else if (m == STEP) { s.albedo = vec3(0.022, 0.024, 0.032); s.rough = 0.9; s.f0 = 0.0; }
  else if (m == CHAIR) { s.albedo = vec3(0.018, 0.035, 0.12); s.rough = 0.6; s.f0 = 0.03; }
  else if (m == BOARD || m == SCREEN) {
    vec3 q = sideOf(p.xy); bool face = abs(n.z) < 0.5; s.albedo = vec3(0.01);
    if (m == BOARD && face) {
      float b = floor(q.x / 3.2), z = (p.z - FLOOR) / 0.72; vec2 uv = vec2(q.x / 3.2 - b, 1.0 - z);
      float ink = textureLod(signs, vec2(uv.x, (clamp(uv.y, 0.02, 0.98) + mod(b + q.z, 2.0)) / 4.0), 0.0).a * step(-1.5, b) * step(b, 0.5);
      s.emit = mix(mix(vec3(0.004, 0.02, 0.10), vec3(0.012, 0.06, 0.26), z), vec3(0.55, 0.52, 0.42), ink) * 0.20;
    } else if (m == SCREEN && face) {
      vec2 uv = vec2(q.x / 4.6 + 0.5, (3.17 - p.z) / 1.24); float ink = uv.y < 0.5 ? textureLod(signs, vec2(uv.x, (uv.y * 2.0 + 2.0) / 4.0), 0.0).a : textureLod(signs, vec2(uv.x, (uv.y * 2.0 - 1.0 + 3.0) / 4.0), 0.0).a;
      s.emit = mix(mix(vec3(0.02, 0.10, 0.34), vec3(0.10, 0.02, 0.22), uv.x + uv.y * 0.3), vec3(1.0, 0.85, 0.5), ink) * 0.45;
      if (abs(uv.x - 0.5) > 0.49 || abs(uv.y - 0.5) > 0.47) s.emit = vec3(0.9, 0.6, 0.2) * 0.5;
    }
  } else if (m == CROWD) {
    float k = float(id / 4); int part = id % 4; vec3 skins[4] = vec3[4](vec3(0.52, 0.30, 0.20), vec3(0.40, 0.21, 0.12), vec3(0.20, 0.09, 0.045), vec3(0.60, 0.38, 0.27));
    float h = hash(k * 2.9), g = hash(k * 4.3); vec3 skin = skins[int(hash(k * 6.1) * 3.99)];
    vec3 shirt = 0.5 + 0.5 * cos(6.283 * (h + vec3(0.0, 0.33, 0.67))); shirt = mix(vec3(dot(shirt, vec3(0.33))), shirt, 0.38) * (g < 0.45 ? 0.07 : g < 0.8 ? 0.22 : 0.55);
    s.albedo = part == 0 ? shirt : part == 1 ? (h < 0.6 ? vec3(0.02, 0.025, 0.05) : vec3(0.09, 0.07, 0.05)) : part == 2 ? skin : g < 0.25 ? vec3(0.16, 0.085, 0.03) : g < 0.33 ? vec3(0.3, 0.29, 0.28) : vec3(0.018, 0.012, 0.008);
    s.rough = 0.9; s.f0 = 0.0;
  } else if (m == RAIL) {
    vec2 q = fold(p.xy);
    bool end = q.x < q.y; float side = end ? (p.x < W * 0.5 ? 1.0 : 2.0) : (p.y < H * 0.5 ? 3.0 : 4.0);
    s.albedo = woodgrain(end ? p.yx : p.xy, side, vec3(0.050, 0.012, 0.005), vec3(0.23, 0.066, 0.020));
    float seam = smoothstep(0.0, 0.0011, abs(q.x - q.y)); s.albedo *= 0.25 + 0.75 * seam;
    vec2 g = vec2(min(abs(q.x - W / 8.0), min(abs(q.x - W / 4.0), abs(q.x - W * 3.0 / 8.0))), q.y + 0.098);
    vec2 g2 = vec2(min(abs(q.y - H / 4.0), abs(q.y - H / 2.0)), q.x + 0.098);
    float gem = min(abs(g.x) * 0.75 + abs(g.y) * 1.3, abs(g2.x) * 0.75 + abs(g2.y) * 1.3);
    float ink = p.z > 0.04 ? max(smoothstep(0.0095, 0.0088, gem), lettering(p.xy)) : 0.0;
    s.albedo = mix(s.albedo, vec3(0.72, 0.69, 0.60) * (0.75 + 0.4 * noise(p.xy * 260.0)), ink);
    s.rough = 0.16; s.f0 = 0.045;
    if (style > 0) { themedRail(s, q, p, ink); s.albedo *= 0.35 + 0.65 * seam; }
  } else if (m == TRIM) {
    s.albedo = vec3(0.030, 0.020, 0.015) * (0.6 + 0.8 * fbm(p.xy * 220.0)); s.rough = 0.42; s.f0 = 0.05;
    n = normalize(n + 0.25 * (vec3(noise(p.xy * 420.0), noise(p.xy * 420.0 + 9.0), 0.5) - 0.5));
  } else if (m == CUP) { s.albedo = net(p.xy); s.rough = 0.9; s.f0 = 0.0; }
  else if (m == BASE) { s.albedo = woodgrain(vec2(p.x + p.y, p.z), 6.0, vec3(0.028, 0.008, 0.004), vec3(0.12, 0.034, 0.012)); s.rough = 0.25; }
  else if (m == PLANKS && style == ICE) { s = ground(p.xy * 0.6 + 3.0, n); s.albedo *= 0.55; s.f0 = 0.0; }
  else if (m == PLANKS) {
    float b = floor(p.y / 0.13), e = floor((p.x + hash(b) * 1.7) / 1.7), k = b * 17.0 + e;
    s.albedo = woodgrain(p.xy, hash(k) * 40.0, vec3(0.035, 0.014, 0.007), vec3(0.17, 0.075, 0.032)) * (0.6 + 0.7 * hash(k + 3.0));
    float gap = min(abs(fract(p.y / 0.13 + 0.5) - 0.5) * 0.13, abs(fract((p.x + hash(b) * 1.7) / 1.7 + 0.5) - 0.5) * 1.7);
    s.albedo *= 0.2 + 0.8 * smoothstep(0.0005, 0.0025, gap);
    s.rough = 0.22 + 0.25 * fbm(p.xy * 6.0);
    if (around && cell == 0) s.albedo *= smoothstep(0.0, 0.06, box2(abs(p.xy - vec2(W, H) * 0.5) - vec2(W * 0.5 - 0.12, H * 0.5 - 0.08), vec2(0.075), 0.0)) * 0.95 + 0.05;      // where the player's table stands
  } else if (m == BALL) { s.albedo = ballColor(id, normalize(p - ballAt(id, cell))); s.rough = 0.0; s.f0 = 0.05; }
  else if (m == SHADE) {
    bool inside = dot(n.xy, p.xy - lampAt[p.x < W * 0.34 ? 0 : p.x < W * 0.66 ? 1 : 2].xy) < 0.0;
    s.albedo = inside ? vec3(0.8, 0.74, 0.6) : vec3(0.006, 0.055, 0.028); s.rough = inside ? 0.6 : 0.12; s.f0 = 0.06;
  } else if (m == LAMP) { s.albedo = vec3(0); s.emit = n.z < 0.0 ? vec3(1.0, 0.80, 0.55) : vec3(0.2, 0.16, 0.1); }
  else if (m == WALL) {
    vec2 u = abs(n.x) > 0.5 ? p.yz : p.xz; float row = floor(u.y / 0.075); u.x += 0.115 * mod(row, 2.0);
    vec2 c = vec2(floor(u.x / 0.23), row), f = abs(fract(vec2(u.x / 0.23, u.y / 0.075)) - 0.5) * vec2(0.23, 0.075);
    float mortar = smoothstep(0.004, 0.008, min(0.115 - f.x, 0.0375 - f.y));
    s.albedo = mix(vec3(0.10, 0.085, 0.07), mix(vec3(0.13, 0.035, 0.018), vec3(0.24, 0.085, 0.045), hash(c)) * (0.6 + 0.7 * fbm(u * 40.0)), mortar);
    s.rough = 0.9; s.f0 = 0.02; n = normalize(n + 0.35 * (vec3(noise(u * 90.0), noise(u * 90.0 + 7.0), noise(u * 90.0 + 21.0)) - 0.5));
    if (around && p.z < 0.12 && p.x > BACK + 0.05) {                       // wood panelling on the lower wall
      vec2 v = vec2(u.x - 0.115 * mod(row, 2.0), p.z); float b = floor(v.x / 0.16), g = abs(fract(v.x / 0.16) - 0.5) * 0.16;
      s.albedo = woodgrain(v.yx, hash(b) * 9.0, vec3(0.036, 0.012, 0.006), vec3(0.15, 0.052, 0.020)) * (0.25 + 0.75 * smoothstep(0.080, 0.074, g));
      if (v.y > 0.05) s.albedo = vec3(0.17, 0.060, 0.022) * smoothstep(0.05, 0.058, v.y);
      s.rough = 0.3; s.f0 = 0.04;
    }
  } else if (m == DART) { s.albedo = dartboard(vec2(p.y - dartAt[id], p.z - 0.93) * vec2(-1, 1)); s.rough = 0.9; s.f0 = 0.0; }
  else if (m == SLATE) {
    vec2 q = vec2(p.y - 0.60, p.z - 0.98); s.albedo = vec3(0.016, 0.018, 0.018) * (0.7 + 0.8 * fbm(q * 12.0)); s.rough = 0.9; s.f0 = 0.0;
    if (id == 0) {
      float row = floor((0.30 - q.y) / 0.062), in_ = fract((0.30 - q.y) / 0.062); vec2 cell2 = floor(vec2(q.x, q.y) / 0.0125);
      bool wrote = row >= 0.0 && row < 9.0 && in_ > 0.25 && in_ < 0.8 && abs(abs(q.x) - 0.115) < 0.055 * (0.7 + 0.5 * hash(row + sign(q.x) * 20.0)) && hash(cell2) > 0.45;
      if (wrote || abs(q.x) < 0.0025 || abs(q.y - 0.305) < 0.0025) s.albedo = vec3(0.45);
    }
  } else if (m == FRAME) { s.albedo = vec3(0.045, 0.018, 0.009); s.rough = 0.2; }
  else if (m == PICTURE) {
    vec2 q = id > 5 ? vec2(p.y - 3.3 - 0.95 * float(id - 6), p.z - 0.95) : vec2(p.x - (id < 3 ? -0.55 + 1.05 * float(id) : 0.75 + 1.05 * float(id - 3)), p.z - 0.98);
    s.albedo = poster(q, float(id)); s.rough = 0.1;
  } else if (m == DRINK) { s.albedo = p.z > 0.405 ? vec3(0.75, 0.68, 0.52) : vec3(0.55, 0.24, 0.03); s.rough = 0.1; }
  else if (m == JUKE) { s.albedo = woodgrain(p.zx, 3.0, vec3(0.06, 0.016, 0.007), vec3(0.26, 0.08, 0.026)); s.rough = 0.12; }
  else if (m == GLOW) {
    float h = p.z - FLOOR; s.albedo = vec3(0);
    if (id == 0) s.emit = mix(vec3(1.0, 0.35, 0.05), mix(vec3(0.9, 0.06, 0.25), vec3(0.1, 0.35, 1.0), smoothstep(0.9, 1.4, h)), smoothstep(0.35, 0.9, h)) * 3.2;
    else { float row = floor(h / 0.035); s.emit = vec3(1.0, 0.72, 0.38) * (fract(h / 0.035) > 0.3 && hash(vec2(row, floor(p.x / 0.02))) > 0.3 ? 0.35 : 1.1); }
  } else if (m == DOOR) { vec2 q = abs(vec2(p.y + 3.35, abs(p.z - 0.26) - 0.50)); float in_ = max(q.x - 0.30, q.y - 0.36); s.albedo = woodgrain(p.zy, 8.0, vec3(0.05, 0.015, 0.007), vec3(0.20, 0.062, 0.022)) * (0.35 + 0.65 * smoothstep(0.004, 0.016, abs(in_))); s.rough = 0.25; }
  else if (m == EXIT) {
    vec2 q = vec2(p.y + 3.35, p.z - 1.56); s.albedo = vec3(0); float l = q.x / 0.078 + 2.0, k = floor(l); vec2 c = vec2((fract(l) - 0.5) * 0.078, q.y);      // E X I T, reading from inside the room
    float w = 0.007; vec2 a = abs(c); bool on = false;
    if (a.y < 0.045 && a.x < 0.026) { if (k == 0.0) on = a.x < w || c.y > 0.045 - 2.0 * w; else if (k == 1.0) on = a.x < w; else if (k == 2.0) on = abs(a.x - a.y * 0.58) < w; else if (k == 3.0) on = c.x > 0.026 - 2.0 * w || a.y > 0.045 - 2.0 * w || a.y < w; }
    s.emit = on ? vec3(0.8, 1.0, 0.85) * 2.2 : vec3(0.0, 0.42, 0.14);
  } else if (m == PANEL) { s.albedo = woodgrain(p.zy, floor(p.y / 0.62), vec3(0.030, 0.010, 0.005), vec3(0.14, 0.048, 0.018)); s.rough = 0.22; }
  else if (m == COUNTER) { s.albedo = woodgrain(p.yx, 2.0, vec3(0.05, 0.014, 0.006), vec3(0.22, 0.075, 0.025)); s.rough = 0.07; s.f0 = 0.05; }
  else if (m == SHELF) { s.albedo = woodgrain(p.yx, 5.0, vec3(0.05, 0.02, 0.01), vec3(0.2, 0.08, 0.03)); s.rough = 0.3; }
  else if (m == STRIP) { s.albedo = vec3(0); s.emit = vec3(1.0, 0.55, 0.20) * 9.0; }
  else if (m == LABEL) {
    float h = hash(float(id) * 1.9); s.albedo = h < 0.4 ? vec3(0.62, 0.55, 0.40) : h < 0.6 ? vec3(0.02) : h < 0.8 ? vec3(0.35, 0.03, 0.02) : vec3(0.03, 0.10, 0.06);
    s.rough = 0.6;
  } else if (m == SEAT) { s.albedo = vec3(0.17, 0.018, 0.012); s.rough = 0.3; }
  else if (m == METAL) { s.albedo = vec3(0.72, 0.55, 0.32); s.metal = 1.0; s.rough = 0.18; }
  else if (m == GLOBE) { s.albedo = vec3(0); s.emit = vec3(1.0, 0.66, 0.34) * 7.0; }
  else if (m == NEON) { s.albedo = vec3(0); s.emit = id == 0 ? vec3(1.0, 0.07, 0.05) * 16.0 : id == 1 ? vec3(0.05, 0.38, 1.0) * 10.0 : id == 2 ? vec3(1.0, 0.42, 0.05) * 9.0 : vec3(0.1, 1.0, 0.35) * 6.0; }
  else if (m == ROOF) { s.albedo = vec3(0.05, 0.04, 0.034); s.rough = 0.9; }
  else if (m == CUE) {
    float t = float(id) / 1000.0;
    s.albedo = t < 0.008 ? vec3(0.03, 0.2, 0.4) : t < 0.026 ? vec3(0.8, 0.78, 0.7) : t < 0.6 ? vec3(0.62, 0.40, 0.18) : t < 0.615 ? vec3(0.6, 0.4, 0.1) : t < 0.7 ? vec3(0.17, 0.02, 0.012) : vec3(0.015);
    s.rough = 0.12;
  }
  return s;
}

vec3 cosine(vec3 n) {
  float a = 2.0 * PI * rnd(), z = 2.0 * rnd() - 1.0; vec3 v = vec3(sqrt(1.0 - z * z) * vec2(cos(a), sin(a)), z);
  return normalize(n + v * 0.9999);
}

const vec3 LAMP_L = vec3(1.0, 0.80, 0.55) * 30.0;
vec3 lightAt(int i) {
  if (!around) return i < 3 ? lampAt[i] : globeAt(i - 3);
  if (i < 9) return lampAt[i % 3] + vec3(0, i < 3 ? 0.0 : i < 6 ? NEAR_Y : FAR_Y, 0);
  if (i < 13) return globeAt(i - 9);
  if (i < 16) return vec3(pubAt[i - 13], 1.12);
  return vec3(RIGHT - 0.62, dartAt[i - 16], 1.75);
}
vec3 direct(vec3 p, vec3 n) {
  if (place == 1) {                                                        // the table's lamps, and dim stage lights over the seats
    int k = min(int(rnd() * 8.0), 7); float a = 2.0 * PI * rnd(), rr = sqrt(rnd()), size_ = k < 3 ? lampR : 0.45;
    vec2 at = k == 3 ? vec2(4.0, 0) : k == 4 ? vec2(-4.0, 0) : k == 5 ? vec2(0, 3.4) : vec2(0, -3.4);
    vec3 q = k < 3 ? lampAt[k] : k == 7 ? vec3(MID, 5.0) : vec3(MID + at, 5.2), le = k < 3 ? LAMP_L : k == 7 ? vec3(1.0, 0.9, 0.75) * 40.0 : k < 5 ? vec3(0.55, 0.66, 1.0) * 24.0 : vec3(0.85, 0.70, 1.0) * 24.0;
    q += vec3(size_ * rr * vec2(cos(a), sin(a)), k < 3 ? 0.009 : 0.0); vec3 d = q - p; float l = length(d); d /= l; float c = dot(n, d);
    if (c <= 0.0 || d.z <= 0.0) return vec3(0);
    ghost = k > 2; float t = march(p + n * 0.0015, d, l - 0.004, 130); ghost = false;
    return t > 0.0 && mat != LAMP ? vec3(0) : le * c * d.z * size_ * size_ / (l * l) * 8.0;
  }
  int lights = around ? 18 : bar ? 7 : 3, i = min(int(rnd() * float(lights)), lights - 1); float chance = 1.0 / float(lights);
  if (around) {                                                            // nearer lights more often
    float total = 0.0, kept = 0.0;
    for (int k = 0; k < lights; k++) { vec3 e = lightAt(k) - p; float w = (k < 9 ? 1.6 : 0.4) * (0.15 + max(0.0, dot(n, normalize(e)))) / (0.3 + dot(e, e)) * (k < 9 && e.z < 0.0 ? 0.001 : 1.0); total += w; if (rnd() * total < w) { i = k; kept = w; } }
    chance = kept / total;
  }
  float a = 2.0 * PI * rnd(), r = sqrt(rnd());
  vec3 q, le; float area;
  bool disc = around ? i < 9 : i < 3; float size_ = i > 15 ? 0.045 : globeR;
  if (disc) {
    q = lightAt(i) + vec3(lampR * r * vec2(cos(a), sin(a)), 0.009); le = LAMP_L; area = PI * lampR * lampR;
  } else {
    vec3 c = lightAt(i), w = normalize(p - c), u = normalize(cross(w, vec3(0.3, 0.9, 0.2)));
    q = c + (u * cos(a) + cross(w, u) * sin(a)) * r * size_ + w * size_; le = vec3(1.0, 0.66, 0.34) * (i > 15 ? 110.0 : i > 12 ? 20.0 : 11.0); area = PI * size_ * size_;
  }
  vec3 d = q - p; float l = length(d); d /= l;
  float c = dot(n, d), g = disc ? d.z : 1.0;
  if (c <= 0.0 || g <= 0.0) return vec3(0);
  float t = march(p + n * 0.0015, d, l - 0.004, 110);
  if (t > 0.0 && mat != LAMP && mat != GLOBE) return vec3(0);
  return le * c * g * area / (l * l) / chance / PI;
}

vec3 trace(vec3 o, vec3 d) {
  vec3 sum = vec3(0), thr = vec3(1); bool sharp = true, plain = false;
  for (int b = 0; b < 9; b++) {
    ghost = around && b == 0;
    float t = march(o, d, 14.0 + 12.0 * float(place), 190);
    if (t < 0.0) { sum += thr * vec3(0.05, 0.034, 0.022); break; }       // dim room light for the table view
    if (b == 0) plain = mat == LAMP || mat == GLOBE || mat == STRIP || mat == NEON || mat == GLOW || mat == EXIT || mat == BOARD || mat == SCREEN;
    int m = mat, id = which; vec3 p = o + d * t, n = normal(p); ghost = false;
    if (dot(n, d) > 0.0) n = -n;
    if (m == GLASS) {
      float f = 0.04 + 0.96 * pow(1.0 - abs(dot(n, d)), 5.0);
      if (rnd() < f) { o = p + n * 0.0015; d = reflect(d, n); sharp = true; continue; }
      float h = hash(float(id) * 2.3);
      vec3 tint = h < 0.45 ? vec3(0.86, 0.50, 0.16) : h < 0.62 ? vec3(0.30, 0.62, 0.28) : h < 0.85 ? vec3(0.93, 0.93, 0.90) : vec3(0.75, 0.16, 0.08);
      thr *= tint; d = normalize(d - n * 0.13); o = p + d * 0.0024; continue;
    }
    Surface s = surface(p, n, m, id);
    if (m == LAMP) { if (sharp) sum += thr * s.emit * (b == 0 ? 9.0 : 30.0); break; }
    if (m == GLOBE) { if (sharp) sum += thr * s.emit; break; }
    if (m == STRIP || m == NEON || m == GLOW || m == EXIT || ((m == BOARD || m == SCREEN) && dot(s.emit, vec3(1)) > 0.0)) { sum += thr * s.emit; break; }
    float c = max(0.0, -dot(n, d)), f = s.metal > 0.5 ? 1.0 : s.f0 + (1.0 - s.f0) * pow(1.0 - c, 5.0) * (1.0 - s.rough) * step(0.001, s.f0);
    if (s.f0 > 0.0 && rnd() < f) {
      vec3 h = normalize(n + s.rough * s.rough * 0.9 * (cosine(n) - n * 0.5));
      d = reflect(d, h); if (dot(d, n) <= 0.0) d = reflect(d, n);
      if (s.metal > 0.5) thr *= s.albedo;
      o = p + n * 0.0015; sharp = true; continue;
    }
    thr *= s.albedo;
    sum += thr * direct(p, n);
    o = p + n * 0.0015; d = cosine(n); sharp = false;
    if (b > 2) { float k = clamp(max(thr.r, max(thr.g, thr.b)) * 2.0, 0.05, 1.0); if (rnd() > k) break; thr /= k; }
  }
  return min(sum, vec3(around && !plain ? 1.0 : 4.0));                    // tame stray sparks, but not lights in plain sight
}

// ---- The frozen lake: hills of pines and a ring of mountains, late in the day
const vec3 SUN = vec3(0.5505, 0.7865, 0.2800);
float ridged(vec2 p, int n) { float s = 0.0, a = 0.5, w = 1.0; mat2 m = mat2(0.8, 0.6, -0.6, 0.8); for (int i = 0; i < n; i++) { float v = 1.0 - abs(2.0 * noise(p) - 1.0); v *= v * w; w = clamp(v * 1.6, 0.0, 1.0); s += a * v; a *= 0.48; p = m * p * 2.07 + 11.3; } return s; }
float shore(vec2 p) { float a = atan(p.y, p.x); return 185.0 + 16.0 * sin(a * 2.0 + 1.0) + 9.0 * sin(a * 5.0) + 5.0 * sin(a * 11.0 + 2.0); }
float land(vec2 p, int detail) {
  float r = length(p), out_ = r - shore(p); if (out_ < 0.0) return 0.0;
  float hills = 0.5 + min(out_ * 0.05, 16.0) + 5.0 * noise(p * 0.012) * min(out_ / 80.0, 1.0);
  float m = smoothstep(300.0, 1250.0, r); return min(out_ * 0.6, hills) + (m > 0.0 ? 720.0 * m * ridged(p * 0.00145 + 3.7, detail) : 0.0);
}
int tree;
float ground2(vec2 p, int detail) {
  float h = land(p, detail), r = length(p), out_ = r - shore(p); tree = 0;
  if (out_ < 3.0 || out_ > 420.0) return h;
  float best2 = h; vec2 c = floor(p / 5.0);
  for (int i = 0; i < 9; i++) {
    vec2 k = c + vec2(i % 3 - 1, i / 3 - 1), o = (k + 0.5 + 0.7 * (vec2(hash(k), hash(k + 37.0)) - 0.5)) * 5.0;
    if (noise(k * 0.13) < 0.36) continue;
    float tall = 7.0 + 7.0 * hash(k + 71.0), wide = tall * 0.20, e = length(p - o) / wide; if (e > 1.0) continue;
    float t = h + tall * (1.0 - e) - 0.7 * abs(fract((1.0 - e) * 5.0) - 0.5); if (t > best2) { best2 = t; tree = 1; }
  }
  return best2;
}
vec3 sky(vec3 d) {
  float up = max(d.z, 0.0), s = max(dot(d, SUN), 0.0);
  vec3 c = mix(vec3(0.62, 0.47, 0.40), vec3(0.10, 0.20, 0.42), pow(clamp(up * 2.4, 0.0, 1.0), 0.55)) + vec3(0.9, 0.42, 0.16) * (0.35 * pow(s, 6.0) + 0.7 * pow(s, 60.0));
  vec2 q = d.xy / (d.z + 0.12); float cloud = smoothstep(0.50, 0.85, fbm(q * vec2(0.9, 1.9) + 4.0)) * smoothstep(0.02, 0.2, d.z);
  return mix(c, vec3(0.92, 0.62, 0.52), cloud * 0.55);
}
float hills(vec3 o, vec3 d, float t, float far, int detail) {
  for (int i = 0; i < 420; i++) {
    vec3 p = o + d * t; float h = p.z - ground2(p.xy, detail);
    if (h < 0.0006 * t) return t;
    float r = length(p.xy); t += max(h * (r > 560.0 ? 0.42 : 0.30), 0.0005 * t); if (t > far || p.z > 800.0) return -1.0;
  }
  return t;
}
vec3 lake(vec3 o, vec3 d) {
  o = vec3(o.xy - MID, o.z - FLOOR); vec3 sum = vec3(0), thr = vec3(1);
  for (int b = 0; b < 2; b++) {
    float start = 140.0, flat_ = d.z < 0.0 ? -o.z / d.z : 1e9; vec2 e = (o + d * min(flat_, 1e5)).xy; vec3 p;
    if (flat_ < 1e8 && length(e) < shore(e)) {
      p = vec3(e, 0.0); vec3 n = vec3(0, 0, 1); Surface s = ground(e * 0.30 + 5.0, n); float r = length(e);
      float snow = smoothstep(0.56, 0.72, fbm(e * vec2(0.10, 0.17) + 2.0) + 0.25 * smoothstep(90.0, 190.0, r)); snow *= smoothstep(2.0, 9.0, r) * 0.75 + 0.25 * noise(e * 9.0);
      float rut = 0.0; for (int i = 0; i < 9; i++) { float a = hash(float(i) + 3.0) * 6.28, rr = 3.0 + 9.0 * hash(float(i) + 9.0); vec2 c = vec2(cos(a), sin(a)) * (2.0 + 12.0 * hash(float(i) + 30.0)); rut = max(rut, smoothstep(0.018, 0.005, abs(length(e - c) - rr))); }
      vec3 alb = mix(mix(mix(vec3(dot(s.albedo, vec3(0.33))), s.albedo, 0.62) * 1.35, vec3(0.55, 0.66, 0.74), rut * 0.5), vec3(0.72, 0.76, 0.82), snow);
      alb *= mix(1.0, 0.35, smoothstep(1.25, 0.6, length(e / vec2(1.6, 1.0))));                // under the table
      float lit = hills(p + vec3(0, 0, 0.05), SUN, 90.0, 2600.0, 5) > 0.0 ? 0.0 : 1.0;
      sum += thr * alb * (vec3(0.20, 0.29, 0.44) + lit * vec3(1.35, 0.78, 0.42) * SUN.z * 1.6);
      float f = (0.03 + 0.97 * pow(1.0 - max(-d.z, 0.0), 5.0)) * (1.0 - 0.85 * snow) * 0.75;
      thr *= f; n = normalize(n + 0.030 * (vec3(noise(e * 7.0) , noise(e * 7.0 + 40.0), 0.5) - 0.5) + 0.012 * (cosine(n) - n)); o = p + vec3(0, 0, 0.03); d = reflect(d, n); d.z = abs(d.z) + 0.001; d = normalize(d); continue;
    }
    float t = hills(o, d, start, 3600.0, 8);
    if (t < 0.0) { sum += thr * sky(d); break; }
    p = o + d * t; int wood; float ep = max(0.12, t * 0.0009), h0 = ground2(p.xy, 9); wood = tree;
    vec3 n = normalize(vec3(h0 - ground2(p.xy + vec2(ep, 0), 9), h0 - ground2(p.xy + vec2(0, ep), 9), ep));
    float lit = dot(n, SUN) > 0.0 && hills(p + n * ep * 1.5 + vec3(0, 0, 0.2), SUN, 1.0, 1800.0, 5) < 0.0 ? 1.0 : 0.0;
    float snow = smoothstep(0.50, 0.72, n.z + 0.22 * (noise(p.xy * 0.03) - 0.5) + 0.0005 * p.z); vec3 alb = mix(vec3(0.075, 0.068, 0.070) * (0.6 + 0.8 * noise(p.xy * 0.09 + p.z * 0.11)), vec3(0.80, 0.83, 0.88), snow);
    if (length(p.xy) < 560.0) alb = wood == 1 ? mix(vec3(0.010, 0.026, 0.017), vec3(0.55, 0.60, 0.68), 0.55 * smoothstep(0.45, 0.8, noise(p.xy * 1.7 + p.z * 1.3)) * smoothstep(0.0, 0.5, n.z + 0.2)) : vec3(0.78, 0.81, 0.87);
    vec3 c = alb * (vec3(0.20, 0.28, 0.42) * (0.6 + 0.4 * n.z) + lit * max(dot(n, SUN), 0.0) * vec3(1.65, 0.85, 0.45) * 1.25);
    float haze = 1.0 - exp(-max(t - 60.0, 0.0) / 5200.0); sum += thr * mix(c, vec3(0.42, 0.42, 0.52), haze); break;
  }
  return sum * 0.21;
}

void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  seed = uint(px.x) * 1973u + uint(px.y) * 9277u + uint(frame) * 26699u; rnd(); rnd();
  vec2 u = (gl_FragCoord.xy - 0.5 + vec2(rnd(), rnd())) / size; u.y = 1.0 - u.y;
  vec3 o, d;
  if (around) {                                    // every direction, from 64 degrees down to 40 up: see room() in game/eye.glsl
    float a = 2.0 * PI * (u.x - 0.5), e = radians(40.0 - 104.0 * u.y);
    o = vec3(W * 0.5, H * 0.5, 0.5); d = vec3(cos(a) * cos(e), sin(a) * cos(e), sin(e));
  } else if (bar) {
    vec3 eye = vec3(3.30, 0.86, 0.56), at = vec3(0.0, 0.33, 0.17), f = normalize(at - eye), r = normalize(cross(f, vec3(0, 0, 1))), up = cross(r, f);
    vec2 s = (u * 2.0 - 1.0) * vec2(size.x / size.y, -1.0) * 0.42;
    vec3 aim = eye + (f + r * s.x + up * s.y) * 1.60;                  // focused on the rack
    float a = 2.0 * PI * rnd(), q = sqrt(rnd()) * 0.0075;
    o = eye + r * q * cos(a) + up * q * sin(a); d = normalize(aim - o);
  } else { o = vec3(region.xy + u * region.zw, 0.5); d = vec3(0, 0, -1); }
#ifdef LAKE
  color = vec4(lake(o, d), 1.0);
#else
  color = vec4(trace(o, d), 1.0);
#endif
}
