// A person, from the skeleton that game/people.ts works out: muscles, clothes with folds and seams, hands with fingers, and a face.
// 0 hips (w girth), 1 chest (w woman), 2 neck (w beard), 3 head (w glasses), then left and right: 4-5 shoulders, 6-7 elbows, 8-9 hands, 10-11 hips, 12-13 knees,
// 14-15 ankles, 16 face (w hair style), 17 top (w kind), 18 trousers (w hat), 19 skin, 20 hair, 21 inner, 22-23 cue (22 w what is held), 24 light, 25 flying dart,
// 26 second light, 27 across the shoulders, 28 (left hand laid flat, seed, eyes shut), 29-30 what the right and left hand are closed round: its direction,
// thumb end first (w half its thickness, 0 for nothing). For a glass or dart 22 is the place it is held and 23 its direction.
uniform sampler2D folk;
uniform int zero;                // always 0: keeps the compiler from writing everything out several times
vec4 J[31];
void summon() { for (int i = zero; i < 31; i++) J[i] = texelFetch(folk, ivec2(i, 0), 0); }
const int SKIN_ = 0, SHIRT_ = 1, LEGS_ = 2, SHOE_ = 3, HAIR_ = 4, WOOD_ = 5, BEER_ = 6, INNER_ = 7, HAT_ = 8, METAL_ = 9, SOLE_ = 10;

float hash1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float hash3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float noise3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0);
  return mix(mix(mix(hash3(i), hash3(i + e.yxx), f.x), mix(hash3(i + e.xyx), hash3(i + e.yyx), f.x), f.y), mix(mix(hash3(i + e.xxy), hash3(i + e.yxy), f.x), mix(hash3(i + e.xyy), hash3(i + e.yyy), f.x), f.y), f.z);
}
float limb(vec3 p, vec3 a, vec3 b, float ra, float rb) { vec3 w = p - a, e = b - a; float h = clamp(dot(w, e) / max(dot(e, e), 1e-6), 0.0, 1.0); return length(w - e * h) - mix(ra, rb, h); }
/** A limb that swells by `more` at `where` along it, as a calf or forearm does. */
float muscle(vec3 p, vec3 a, vec3 b, float ra, float rb, float more, float where) { vec3 w = p - a, e = b - a; float h = clamp(dot(w, e) / max(dot(e, e), 1e-6), 0.0, 1.0), k = (h - where) * 3.2; return (length(w - e * h) - mix(ra, rb, h) - more * exp(-k * k)) * 0.93; }
float melt(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
float carve(float a, float b, float k) { return -melt(-a, b, k); }
float egg(vec3 q, vec3 r) { float a = length(q / r), b = length(q / (r * r)); return a * (a - 1.0) / max(b, 1e-4); }
float block(vec3 q, vec3 b, float r) { q = abs(q) - b + r; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }
vec3 faceward(vec3 p) { vec3 f = J[16].xyz, s = normalize(cross(vec3(0.0, 0.0, 1.0), f)); p -= J[3].xyz; return vec3(dot(p, s), dot(p, f), dot(p, cross(f, s))) / 1.06; }
/** Right, forward and up as the chest sees them, from the middle of the back up. */
vec3 chestward(vec3 p) { vec3 u = normalize(J[2].xyz - J[0].xyz), s = J[27].xyz; p -= J[0].xyz; return vec3(dot(p, s), dot(p, cross(s, u)), dot(p, u)); }

/** The head without its hair: skull, jaw, brow, nose, lips and ears. */
float headShape(vec3 q) {
  float fem = J[1].w, ax = abs(q.x);
  float d = egg(q - vec3(0.0, -0.012, 0.030), vec3(0.074, 0.092, 0.086));
  d = melt(d, egg(q - vec3(0.0, 0.022, -0.030), vec3(0.058 - 0.004 * fem, 0.066, 0.075)), 0.045);                               // face
  d = melt(d, limb(vec3(ax, q.yz), vec3(0.044 - 0.006 * fem, -0.004, -0.058), vec3(0.012, 0.066, -0.088), 0.020, 0.019), 0.035);   // jaw to chin
  d = melt(d, limb(vec3(ax, q.yz), vec3(0.010, 0.082, 0.030), vec3(0.044, 0.060, 0.028), 0.010 - 0.003 * fem, 0.010), 0.028);        // brow
  d = melt(d, length(vec3(ax, q.yz) - vec3(0.043, 0.050, -0.014)) - 0.018, 0.035);                                              // cheekbones
  d = carve(d, length((vec3(ax, q.yz) - vec3(0.031, 0.092, 0.008)) * vec3(1.0, 1.0, 1.35)) - 0.0175, 0.022);                       // sockets
  d = min(d, length(vec3(ax, q.yz) - vec3(0.0305, 0.0690, 0.0075)) - 0.0125);                                                 // eyeballs
  d = melt(d, limb(vec3(ax, q.yz), vec3(0.018, 0.0775, 0.0165), vec3(0.043, 0.0700, 0.0135), 0.0045, 0.0040), 0.006);                 // lids
  float nose = limb(q, vec3(0.0, 0.082, 0.014), vec3(0.0, 0.107, -0.022), 0.0060, 0.0095); nose = melt(nose, length(vec3(ax - 0.010, q.y - 0.095, q.z + 0.026)) - 0.0068, 0.010);
  d = melt(d, nose, 0.016);
  d = melt(d, limb(vec3(ax, q.yz), vec3(0.0, 0.0905, -0.0495), vec3(0.020, 0.0800, -0.0515), 0.0050, 0.0025), 0.008); d = melt(d, limb(vec3(ax, q.yz), vec3(0.0, 0.0890, -0.0605), vec3(0.016, 0.0800, -0.0570), 0.0062, 0.0030), 0.007);
  float ear = max(egg(vec3(ax - 0.076, q.y + 0.010, q.z - 0.002), vec3(0.012, 0.020, 0.032)), -egg(vec3(ax - 0.086, q.y + 0.004, q.z - 0.004), vec3(0.009, 0.011, 0.020)));
  return melt(d, ear, 0.006);
}
float hairShape(vec3 q, int style, float face) {
  float ax = abs(q.x), strand = 0.005 * (noise3(q * vec3(95.0, 45.0, 38.0)) - 0.5), top = style == 2 ? 0.004 : style == 4 ? 0.030 : 0.013;
  float d = egg(q - vec3(0.0, -0.016, 0.034), vec3(0.076, 0.094, 0.088) + top) + strand;
  float line = max(1.05 * q.y - 0.55 * (q.z - 0.030) - 0.040 - 0.018 * smoothstep(0.045, 0.02, ax), -q.z - 0.040 - 0.35 * q.y * step(0.0, -q.y)); line = max(line, 0.9 * (q.y - 0.012) - max(q.z - 0.022, 0.0) * 3.0);
  d = max(d, line);
  if (style == 1) { d = min(d, max(max(limb(q, vec3(0.0, -0.040, 0.04), vec3(0.0, -0.062, -0.215), 0.086, 0.066), q.y - 0.022 - 0.25 * max(-q.z, 0.0)), -face - 0.004) + strand * 1.5); d = melt(d, limb(vec3(ax, q.yz), vec3(0.068, 0.020, 0.055), vec3(0.074, 0.010, -0.10), 0.016, 0.012) + strand, 0.02); }
  if (style == 3) d = min(d, length(q - vec3(0.0, -0.105, 0.075)) - 0.040 + strand * 2.0);
  if (style == 4) d += 0.010 * sin(q.x * 85.0) * sin(q.y * 85.0) * sin(q.z * 85.0) - 0.006;
  return d;
}
/** A hand. a: wrist, b: middle of the palm, right: 1 or -1 for the left; flat_: laid on the table; grip: what it is closed round. */
float handShape(vec3 p, vec3 a, vec3 b, float right, float flat_, vec4 grip) {
  vec3 q = p - b; if (dot(q, q) > 0.04) return length(q) - 0.13;
  // F to the fingertips, T to the thumb's side, P out of the palm
  vec3 F = normalize(b - a), T, P; float r = grip.w; bool lies = flat_ > 0.5, shut = !lies && r > 0.0;
  if (lies) { P = vec3(0.0, 0.0, -1.0); F = normalize(vec3(grip.xy, 0.0) + vec3(1e-5, 0.0, 0.0)); T = right * cross(P, F); }
  else if (shut) { T = grip.xyz; F = normalize(F - T * dot(F, T)); P = right * cross(F, T); }
  else { P = -right * J[27].xyz; P = normalize(P - F * dot(P, F)); T = right * cross(P, F); }                     // at rest the palm faces the thigh
  vec3 v = vec3(dot(q, T), dot(q, F), dot(q, P)); float mid = r + 0.015, round_ = (r + 0.0095) * 1.06;
  float d = block(v, vec3(0.036, 0.042, 0.0135), 0.013); d = melt(d, limb(p, a, b - F * 0.022, 0.024, 0.026), 0.025);
  d = melt(d, length((v - vec3(0.020, -0.014, 0.008)) * vec3(1.0, 0.75, 1.0)) - 0.015, 0.012);                    // the ball of the thumb
  for (int i = zero; i < 4; i++) {
    float k = 1.5 - float(i), len = 0.036 - 0.0035 * abs(k + 0.3) * 2.0, x = k * 0.0185; vec3 k0 = vec3(x, 0.040, 0.0), k1, k2, k3;
    if (shut) { float go = min(0.074 / round_ * len / 0.034, 3.4); vec3 at = vec3(1.0 + go / 3.0, 1.0 + go / 1.5, 1.0 + go), s = sin(at), c = cos(at); k1 = vec3(x, 0.012 + round_ * s.x, mid - round_ * c.x); k2 = vec3(x, 0.012 + round_ * s.y, mid - round_ * c.y); k3 = vec3(x, 0.012 + round_ * s.z, mid - round_ * c.z); }
    else if (lies) { k1 = k0 + vec3(k * 0.007, len, -0.006); k2 = k1 + vec3(k * 0.003, len * 0.55, 0.005); k3 = k2 + vec3(k * 0.002, len * 0.45, 0.010); }
    else { float curl = 1.0 + 0.12 * float(i); k1 = k0 + vec3(0.0, len * 0.92, 0.010 * curl); k2 = k1 + vec3(0.0, len * 0.42, 0.017 * curl); k3 = k2 + vec3(0.0, -0.002, 0.018); }
    d = min(d, melt(melt(limb(v, k0, k1, 0.0098, 0.0088), limb(v, k1, k2, 0.0088, 0.0080), 0.004), limb(v, k2, k3, 0.0080, 0.0070), 0.004));
  }
  vec3 t0 = vec3(0.028, -0.018, 0.004), t1 = vec3(0.041, 0.016, 0.013), t2 = vec3(0.033, 0.042, 0.020);
  if (lies) { t1 = vec3(0.056, 0.014, -0.012); t2 = vec3(0.047, 0.046, -0.023); }
  if (shut) { float w = r + 0.0105, e = 1.25 + min(0.036 / w, 1.5); t1 = vec3(0.036, 0.012 - w * 0.949, mid - w * 0.315); t2 = vec3(0.027, 0.012 - w * sin(e), mid - w * cos(e)); }
  return melt(d, melt(limb(v, t0, t1, 0.0135, 0.0108), limb(v, t1, t2, 0.0108, 0.0084), 0.006), 0.008);
}

int part;
float person(vec3 p) {
  vec3 hip = J[0].xyz, neck = J[2].xyz, side = normalize(J[11].xyz - J[10].xyz), front = vec3(side.y, -side.x, 0.0), c = chestward(p); int top = int(J[17].w + 0.5);
  float g = J[0].w, fem = J[1].w, long_ = distance(hip, neck) / 0.5, best = 1e9, d; bool coat = top == 2;
  // cloth hangs and gathers: folds at the elbows, waist and knees
  float wave = noise3(vec3(c.xy * 9.0, c.z * 16.0) + J[28].y * 7.0) - 0.5, fine = noise3(p * 34.0) - 0.5, fold = 0.013 * wave + 0.0035 * fine;
  // trunk: ribs, belly and hips under the cloth
  vec3 k = c / vec3(1.0, 1.0, long_);
  d = egg(k - vec3(0.0, 0.004, 0.335), vec3(0.166 - 0.018 * fem, 0.112, 0.185) * vec3(g, g, 1.0)); d = melt(d, egg(k - vec3(0.0, 0.012 + 0.10 * max(g - 1.0, 0.0), 0.130), vec3(0.146 - 0.020 * fem, 0.108, 0.190) * vec3(g, g, 1.0)), 0.09);
  d = melt(d, limb(p, J[4].xyz, J[5].xyz, 0.058, 0.058), 0.09); d = melt(d, limb(p, mix(J[4].xyz, neck, 0.35) + vec3(0.0, 0.0, 0.012), neck + vec3(0.0, 0.0, 0.018), 0.036, 0.050), 0.05); d = melt(d, limb(p, mix(J[5].xyz, neck, 0.35) + vec3(0.0, 0.0, 0.012), neck + vec3(0.0, 0.0, 0.018), 0.036, 0.050), 0.05);
  if (fem > 0.5) d = melt(d, length(vec3(abs(k.x) - 0.066, k.y - 0.082, k.z - 0.325)) - 0.056, 0.05);
  float rib = d - (coat ? 0.016 : 0.006) - fold * (coat ? 1.2 : 0.9), low = coat ? -0.10 : top == 3 ? -0.075 : top == 1 ? -0.010 : -0.055;
  d = melt(rib, limb(p, mix(J[10].xyz, hip, 0.2) + vec3(0.0, 0.0, 0.02), mix(J[11].xyz, hip, 0.2) + vec3(0.0, 0.0, 0.02), 0.103 * g + (coat ? 0.014 : 0.004), 0.103 * g + (coat ? 0.014 : 0.004)) - fold, 0.07);
  float whole = d; d = max(d, low - c.z + 0.012 * sin(c.x * 26.0 + J[28].y));                                                                         // hem
  if (coat) d = max(d, 0.010 - max(abs(c.x) - 0.018 - 0.05 * smoothstep(0.30, 0.50, k.z) - 0.02 * smoothstep(0.12, -0.10, k.z), -c.y - 0.0));   // worn open
  if (d < best) { best = d; part = SHIRT_; }
  if (coat || top == 1) { float in_ = melt(rib + (coat ? 0.017 : 0.010), limb(p, J[10].xyz, J[11].xyz, 0.098 * g, 0.098 * g), 0.06); in_ = max(in_, -0.02 - c.z); if (top == 1) in_ = max(whole - 0.007, max(max(-0.045 - c.z - 0.10 * max(0.05 - abs(c.x), 0.0), abs(c.x) - 0.150 * g - 0.05 * smoothstep(0.30, 0.20, k.z)), k.z - 0.47)); if (in_ < best) { best = in_; part = INNER_; } }
  // sleeves and forearms
  for (int i = zero; i < 2; i++) {
    vec3 a = J[4 + i].xyz, b = J[6 + i].xyz, e = J[8 + i].xyz, w = mix(b, e, 0.86); float crease = 0.010 * (noise3(p * vec3(26.0, 26.0, 44.0)) - 0.5) * exp(-dot(p - b, p - b) / 0.012) + 0.6 * fold, thick = (coat ? 0.012 : 0.004) - 0.005 * fem, up = dot(p - a, b - a) / dot(b - a, b - a);
    float bare = min(muscle(p, a, b, 0.047 - 0.007 * fem, 0.038 - 0.005 * fem, 0.006, 0.45), muscle(p, b, w, 0.036 - 0.004 * fem, 0.0245 - 0.002 * fem, 0.007, 0.25)); if (bare < best) { best = bare; part = SKIN_; }
    d = limb(p, a, b, 0.057 + thick, 0.050 + thick) - crease; if (top == 0) d = max(d, (up - 0.62) * 0.29); else d = melt(d, max(limb(p, b, w, 0.049 + thick, 0.034 + thick) - crease, dot(p - w, normalize(w - b))), 0.025);
    if (up < 0.9 || top != 0) { float m = melt(d, best + (part == SHIRT_ ? 0.0 : 1.0), 0.035); if (d < best || part == SHIRT_ && m < best) { best = min(best, m); part = SHIRT_; } }
    d = handShape(p, w, e, i == 0 ? -1.0 : 1.0, i == 0 ? J[28].x : 0.0, J[30 - i]); if (d < best) { best = d; part = SKIN_; }
  }
  // trousers and shoes
  float seat = melt(limb(p, J[10].xyz, J[11].xyz, 0.094 * g, 0.094 * g), egg(p - hip + front * 0.030 - vec3(0.0, 0.0, -0.03), vec3(0.135 * g, 0.125 * g, 0.110)), 0.05);
  for (int i = zero; i < 2; i++) {
    vec3 a = J[10 + i].xyz, b = J[12 + i].xyz, e = J[14 + i].xyz; float crease = 0.012 * (noise3(p * vec3(20.0, 20.0, 34.0)) - 0.5) * (exp(-dot(p - b, p - b) / 0.016) + 0.8 * smoothstep(0.16, 0.0, p.z - e.z) + 0.25);
    d = melt(muscle(p, a, b, 0.092 * mix(1.0, g, 0.6), 0.061, 0.004, 0.3), muscle(p, b, e + vec3(0.0, 0.0, 0.005), 0.060, 0.050, 0.006, 0.3), 0.03) - crease; d = max(d, e.z - 0.028 - p.z); seat = melt(seat, d, 0.035);
    vec3 toe = i == 0 ? front - side * 0.10 : front + side * 0.10; vec3 s = p - e + vec3(0.0, 0.0, 0.075); vec2 q = vec2(dot(s, toe), dot(s, vec3(-toe.y, toe.x, 0.0))); float along = clamp((q.x + 0.075) / 0.275, 0.0, 1.0);
    vec2 w = vec2(max(abs(q.x - 0.062) - 0.085, 0.0), q.y); float plan = length(w) - mix(0.036, 0.046, smoothstep(0.0, 0.7, along)), high = mix(0.095, 0.044, smoothstep(0.30, 0.85, along));
    float sole = max(plan - 0.004, abs(s.z - 0.012) - 0.012), shoe = melt(max(plan, abs(s.z - high * 0.5) - high * 0.5), 1.0, 0.01) ; shoe = max(length(max(vec2(plan + 0.022, abs(s.z - high * 0.5) - high * 0.5 + 0.022), 0.0)) - 0.022, -s.z);
    if (shoe < best) { best = shoe; part = SHOE_; } if (sole < best) { best = sole; part = SOLE_; }
  }
  seat = max(seat, c.z - 0.045); if (seat < best) { best = seat; part = LEGS_; }
  float belt = max(abs(seat + 0.004) - 0.010, abs(c.z - 0.030) - 0.017); if (belt < best) { best = belt; part = SOLE_; }
  // neck, collar and head
  vec3 q = faceward(p); float far = length(q); d = limb(p, neck - vec3(0.0, 0.0, 0.03) , J[3].xyz - vec3(0.0, 0.0, 0.03) - J[16].xyz * 0.018, 0.054 - 0.010 * fem, 0.050 - 0.009 * fem); if (d < best) { best = d; part = SKIN_; }
  if (top > 0) { vec3 u = normalize(neck - hip); float z = dot(p - neck, u); vec3 o = p - neck - u * z; float r = length(o); d = max(abs(r - 0.063 - 0.10 * max(0.03 - z, 0.0)) - 0.004, abs(z - 0.022) - 0.020); d = max(d, 0.012 - max(abs(c.x), 0.02 - c.y)); if (d < best) { best = d; part = top == 1 || coat ? (coat ? SHIRT_ : SHIRT_) : SHIRT_; } }
  if (far < 0.36) {
    float face = headShape(q); d = face * 1.06; if (d < best) { best = d; part = SKIN_; }
    int style = int(J[16].w + 0.5); bool hat = J[18].w > 0.5;
    if (style != 5) { d = hairShape(q, style, face) * 0.85; if (hat) d = max(d, q.z - 0.045); if (d < best) { best = d; part = HAIR_; } }
    if (hat) { d = max(egg(q - vec3(0.0, -0.012, 0.038), vec3(0.090, 0.108, 0.108)), 0.030 + 0.20 * q.y - q.z); d = min(d, max(abs(egg(q - vec3(0.0, -0.012, 0.034), vec3(0.093, 0.111, 0.110))) - 0.006, abs(q.z - 0.050 - 0.20 * q.y) - 0.018)) + 0.0012 * sin(atan(q.x, q.y) * 60.0); if (d < best) { best = d; part = HAT_; } }
    if (J[3].w > 0.5) { vec3 e = vec3(abs(q.x), q.yz); d = length(vec2(length((e.xz - vec2(0.031, 0.006)) * vec2(0.9, 1.1)) - 0.021, e.y - 0.093 + e.x * 0.25)) - 0.0018; d = min(d, limb(e, vec3(0.052, 0.080, 0.012), vec3(0.078, -0.01, 0.014), 0.0016, 0.0016)); d = min(d, limb(e, vec3(0.0, 0.094, 0.010), vec3(0.011, 0.092, 0.010), 0.0016, 0.0016)); if (d < best) { best = d; part = SOLE_; } }
  } else best = min(best, far - 0.20);
  // whatever they hold
  int held = int(J[22].w + 0.5);
  if (held == 1) { d = limb(p, J[22].xyz, J[23].xyz, 0.0068, 0.0150); if (d < best) { best = d; part = WOOD_; } }
  if (held == 2) { vec3 h = p - J[22].xyz; float z = dot(h, J[23].xyz); vec2 w = vec2(length(h - J[23].xyz * z) - 0.031 - 0.02 * z, abs(z - 0.02) - 0.075); d = min(max(w.x, w.y), 0.0) + length(max(w, 0.0)); if (d < best) { best = d; part = BEER_; } }
  if (held == 3) { d = limb(p, J[22].xyz - J[23].xyz * 0.10, J[22].xyz + J[23].xyz * 0.05, 0.003, 0.007); if (d < best) { best = d; part = METAL_; } }
  if (J[25].w > 0.5) { d = limb(p, J[25].xyz, J[25].xyz - vec3(0.14, 0.0, 0.0), 0.004, 0.011); if (d < best) { best = d; part = METAL_; } }
  return best;
}
struct Look { vec3 color; float shine, rough, soft; };          // soft: how far light seeps round edges, as it does in skin
/** What the clothes, hair or face are like at p. Call with `part` as person(p) left it. */
Look attire(vec3 p, int m, float px) {
  Look o = Look(vec3(0.016, 0.012, 0.010), 0.03, 0.4, 0.0); float near = 1.0 / (1.0 + px * 500.0), blot = noise3(p * 30.0);
  if (m == SKIN_) {
    vec3 q = faceward(p), c = J[19].rgb; o.shine = 0.028; o.rough = 0.50; o.soft = 1.0; float light_ = dot(c, vec3(0.33));
    c *= 0.90 + 0.20 * blot; c *= 1.0 + 0.10 * near * (noise3(p * 700.0) - 0.5);
    if (length(q) < 0.17) {
      float ax = abs(q.x);
      c *= mix(vec3(1), vec3(1.16, 0.84, 0.80), 0.75 * exp(-dot(vec3(ax - 0.044, q.y - 0.06, q.z + 0.020), vec3(ax - 0.044, q.y - 0.06, q.z + 0.020)) / 0.0007) + 0.5 * exp(-dot(q - vec3(0.0, 0.108, -0.024), q - vec3(0.0, 0.108, -0.024)) / 0.0002));     // cheeks and nose
      if (q.y > 0.02) {
        float beard = J[2].w; if (beard > 0.0) { float b = smoothstep(-0.022, -0.050, q.z + 0.10 * (ax - 0.02)) * smoothstep(0.0, 0.02, q.y); b = max(b, smoothstep(0.012, 0.006, abs(q.z + 0.040)) * smoothstep(0.030, 0.022, ax)); b *= 1.0 - smoothstep(0.0075, 0.005, abs(q.z + 0.055)) * smoothstep(0.022, 0.018, ax); c = mix(c, J[20].rgb * (0.7 + 0.8 * noise3(q * vec3(500.0, 500.0, 200.0))), b * beard * 0.85); }
        float mouth = q.z + 0.0548, lips = smoothstep(0.0012 + px, -0.0012 - px, abs(mouth) - (mouth > 0.0 ? 0.0052 : 0.0068) * (1.0 - ax * ax / 0.00055)) * smoothstep(0.060, 0.070, q.y); c = mix(c, J[19].rgb * mix(vec3(0.95, 0.52, 0.50), vec3(1.05, 0.38, 0.40), J[1].w), lips * 0.55); c *= 1.0 - 0.75 * lips * smoothstep(0.0020 + px, 0.0006, abs(q.z + 0.0548)); if (lips > 0.5) o.rough = 0.28;
        vec3 e = vec3(ax, q.yz) - vec3(0.0305, 0.0690, 0.0075); if (length(e) < 0.0132) {
          float r = length(e.xz - vec2(sin(J[28].y) * 0.0008, 0.0002)); vec3 iris = hash1(J[28].y + 3.0) < 0.35 && light_ > 0.2 ? vec3(0.06, 0.13, 0.17) : vec3(0.060, 0.028, 0.012);
          vec3 eye = mix(vec3(0.46, 0.43, 0.41), mix(iris, vec3(0.004), smoothstep(0.0028, 0.0020, r)), smoothstep(0.0064 + px * 0.5, 0.0054, r));
          // the lids leave an almond open; the lashes shade its upper edge
          float gap = 0.0052 * (1.0 - J[28].z) * (1.0 - e.x * e.x / 0.000135) - abs(e.z + 0.0006), open = smoothstep(-px * 0.5 - 0.0003, px * 0.5 + 0.0003, gap);
          eye *= 0.45 + 0.55 * smoothstep(0.0, 0.0035, gap); vec3 lid = c * 0.86; lid *= 1.0 - 0.7 * step(0.0, e.z) * smoothstep(-0.0016 - px, 0.0, gap);
          c = mix(lid, eye, open); if (open > 0.5) { o.shine = 0.05; o.rough = 0.12; o.soft = 0.0; } }
        float brow = smoothstep(0.0055, 0.0030, abs(q.z - 0.0315 + 0.16 * abs(ax - 0.028))) * smoothstep(0.050, 0.044, ax) * smoothstep(0.009, 0.014, ax); c = mix(c, J[20].rgb * 0.8, brow * 0.85);
        c *= 1.0 - 0.6 * smoothstep(0.0035, 0.0015, length(vec2(ax - 0.007, q.z + 0.0315))) * step(0.09, q.y);
      }
      if (int(J[16].w + 0.5) == 5 || int(J[16].w + 0.5) == 2) c = mix(c, J[20].rgb, 0.30 * smoothstep(0.02, 0.05, q.z + 0.6 * -q.y));
    }
    o.color = c; return o;
  }
  if (m == HAIR_) { vec3 q = faceward(p); o.color = J[20].rgb * (0.55 + 0.9 * noise3(q * vec3(420.0, 60.0, 60.0)) * near + 0.4 * (1.0 - near)); o.shine = 0.05; o.rough = 0.32; o.soft = 0.2; return o; }
  if (m == SHIRT_) {
    vec3 c = chestward(p), t = J[17].rgb; int top = int(J[17].w + 0.5); float weave = 1.0 + 0.22 * near * (noise3(p * 900.0) - 0.5); o.shine = 0.012; o.rough = 0.8;
    if (top == 3 && J[28].y > 0.5 && mod(J[28].y, 2.0) < 1.0) { vec2 g = abs(fract(vec2(c.x, c.z) * 13.0) - 0.5); t *= 0.62 + 0.38 * (step(0.17, g.x) + step(0.17, g.y)); if (min(abs(g.x - 0.33), abs(g.y - 0.33)) < 0.03) t = mix(t, vec3(0.4, 0.36, 0.28), 0.4); }      // checks
    if (top >= 1 && top != 2 && c.y > 0.0) { if (abs(abs(c.x) - 0.014) < 0.0012 + px * 0.4) t *= 0.6; vec2 b = vec2(c.x, (fract(c.z * 10.0) - 0.5) * 0.1); if (length(b) < 0.0055 && c.z > 0.0) t = mix(t * 1.4, vec3(0.5), 0.4); }
    if (top == 2) { if (abs(c.z + 0.075) < 0.002 || abs(abs(c.x) - 0.10) < 0.0015 && c.z < 0.10 && c.y > 0.0) t *= 0.55; o.shine = 0.022; o.rough = 0.62; }
    o.color = t * weave * (0.88 + 0.24 * blot); return o;
  }
  if (m == INNER_) { vec3 c = chestward(p), t = J[21].rgb; if (int(J[17].w + 0.5) == 1) { float v = 0.215 + abs(c.x) * 3.2; if (c.y > 0.0 && c.z > v) { t = J[17].rgb * (abs(c.x) < 0.014 ? 1.0 : 0.95); if (abs(c.z - 0.435) < 0.016 && abs(c.x) < 0.012 + abs(abs(c.x) - 0.022) * 0.55 && abs(c.x) < 0.052) t = vec3(0.015); } else if (c.y > 0.0 && length(vec2(c.x, (fract(c.z * 14.0) - 0.5) / 14.0)) < 0.006) t = vec3(0.10, 0.08, 0.05); o.shine = 0.04; o.rough = 0.45; } o.color = t * (0.9 + 0.2 * blot); return o; }
  if (m == LEGS_) { vec3 t = J[18].rgb; float denim = step(t.r * 1.5, t.b), worn = denim * 0.75 * (exp(-dot(p - J[12].xyz, p - J[12].xyz) / 0.02) + exp(-dot(p - J[13].xyz, p - J[13].xyz) / 0.02)); t *= (0.85 + 0.3 * blot) * (1.0 + worn) * (1.0 + 0.35 * near * (noise3(p * vec3(800.0, 800.0, 300.0)) - 0.5)); vec3 out_ = normalize(J[11].xyz - J[10].xyz); o.color = t; o.shine = 0.01; o.rough = 0.8; return o; }
  if (m == SHOE_) { float s = hash1(J[28].y * 1.7); o.color = s < 0.4 ? vec3(0.018, 0.013, 0.010) : s < 0.7 ? vec3(0.085, 0.040, 0.018) : vec3(0.32, 0.31, 0.29); o.color *= 0.85 + 0.3 * blot; o.shine = 0.05; o.rough = 0.35; return o; }
  if (m == HAT_) { vec3 q = faceward(p); o.color = mix(J[17].rgb, vec3(0.30), 0.2) * (0.7 + 0.3 * sin(atan(q.x, q.y) * 60.0)); o.shine = 0.0; return o; }
  if (m == WOOD_) { float h = dot(p - J[22].xyz, J[23].xyz - J[22].xyz) / 2.16; o.color = h < 0.008 ? vec3(0.1, 0.25, 0.4) : h < 0.024 ? vec3(0.7, 0.68, 0.6) : h < 0.55 ? vec3(0.52, 0.34, 0.16) : h < 0.57 ? vec3(0.5, 0.35, 0.1) : vec3(0.09, 0.022, 0.012); o.shine = 0.06; o.rough = 0.15; return o; }
  if (m == BEER_) {
    // The beer stays level while the glass tips, up to the lowest point of the rim.
    vec3 u = J[23].xyz; float over = J[22].z + u.z * 0.095 - 0.034 * sqrt(max(0.0, 1.0 - u.z * u.z)), top = min(over, J[22].z + 0.086) - p.z;
    o.color = top < 0.0 ? vec3(0.16, 0.17, 0.17) : top < 0.017 ? vec3(0.75, 0.68, 0.55) : vec3(0.62, 0.27, 0.035); o.shine = 0.06; o.rough = 0.08; o.soft = 1.0; return o; }
  if (m == METAL_) { o.color = vec3(0.35, 0.33, 0.30); o.shine = 0.5; o.rough = 0.2; return o; }
  return o;
}
