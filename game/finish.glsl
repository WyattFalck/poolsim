// What happens to the view between tracing it and showing it, as in a film camera. One pass to each #if:
// AIR   half size: how closed in a place is, what a shiny floor mirrors, and lamplight caught in the air
// JOIN  puts those into the picture
// STEADY  builds each picture on the ones before it, so edges, soft shadows and faint noise become smooth
// LENS  throws the far background slightly out of focus
// DOWN, UP  spread the glow of bright things
// SHOW  exposure, film curve, sharpness, grain
precision highp float;
precision highp int;
uniform sampler2D view, deep, who, one, two, past;
uniform vec2 size;               // of the picture being made
uniform vec2 full;               // of the whole view
uniform vec3 eye, right, up, ahead;
uniform vec2 lens, shift;        // shift: how far this picture is moved, by less than a pixel, in the units of lens
uniform float time, frame;
uniform int zero;                // always 0: keeps the compiler from writing loops out
layout(location = 0) out vec4 color;
layout(location = 1) out vec4 other;
const float PI = 3.14159265, FLOOR = -0.8;
const vec2 MID = vec2(1.12, 0.56);
float sat(float x) { return clamp(x, 0.0, 1.0); }
float light(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float hash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
/** Noise that is even over neighbouring pixels, and over time. */
float dither(vec2 p, float k) { return fract(52.9829189 * fract(dot(p + 5.588238 * mod(frame, 64.0), vec2(0.06711056, 0.00583715))) + k); }
/** How far away the thing at this pixel is: the room and table, or a person in front of them. */
float dist(ivec2 q) { vec2 w = texelFetch(who, q, 0).rg; float d = texelFetch(deep, q, 0).r; return w.g > 0.5 ? min(d, w.r / w.g) : d; }
vec3 ray(vec2 uv) { vec2 v = (2.0 * uv - 1.0) * lens + shift; return normalize(ahead + right * v.x + up * v.y); }
/** Where a place shows on the screen. */
vec2 screen(vec3 p) { vec3 v = p - eye; float w = max(dot(v, ahead), 1e-4); return (vec2(dot(v, right), dot(v, up)) / w - shift) / lens * 0.5 + 0.5; }

#ifdef AIR
uniform int steps, beams;
uniform vec4 beam[24], aim[24];  // lamps: place and strength; which way they shine, and how narrowly (under -1: all round)
uniform vec3 hue[24];
uniform float thick, gloss, rough;       // of the air; of the floor
float puffs(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0);
  return mix(mix(mix(hash(i), hash(i + e.yxx), f.x), mix(hash(i + e.xyx), hash(i + e.yyx), f.x), f.y), mix(mix(hash(i + e.xxy), hash(i + e.yxy), f.x), mix(hash(i + e.xyy), hash(i + e.yyy), f.x), f.y), f.z);
}
void main() {
  ivec2 q = min(ivec2(gl_FragCoord.xy) * 2, ivec2(full) - 1); vec2 uv = (vec2(q) + 0.5) / full; vec3 rd = ray(uv); float far = dist(q); vec3 p = eye + rd * far;
  float open = 1.0; vec4 mirrored = vec4(0.0); float n0 = dither(gl_FragCoord.xy, 0.0), n1 = dither(gl_FragCoord.yx + 17.0, 0.37);
  if (far < 30.0) {
    ivec2 lo = ivec2(1), hi = ivec2(full) - 2; ivec2 a = clamp(q + ivec2(1, 0), lo, hi), b = clamp(q - ivec2(1, 0), lo, hi), c = clamp(q + ivec2(0, 1), lo, hi), d = clamp(q - ivec2(0, 1), lo, hi);
    vec3 pa = eye + ray((vec2(a) + 0.5) / full) * dist(a) - p, pb = p - eye - ray((vec2(b) + 0.5) / full) * dist(b), pc = eye + ray((vec2(c) + 0.5) / full) * dist(c) - p, pd = p - eye - ray((vec2(d) + 0.5) / full) * dist(d);
    vec3 n = normalize(cross(dot(pa, pa) < dot(pb, pb) ? pa : pb, dot(pc, pc) < dot(pd, pd) ? pc : pd)); if (dot(n, rd) > 0.0) n = -n;
    float reach = 0.20, wide = reach / (far * lens.y * 2.0), shut = 0.0; int many = steps > 10 ? 10 : 6;
    for (int i = zero; i < many; i++) {
      float k = (float(i) + n0) / float(many), t = 6.2831853 * (float(i) * 0.381966 + n1); vec2 to = uv + vec2(cos(t) * lens.y / lens.x, sin(t)) * wide * k; if (any(lessThan(to, vec2(0.0))) || any(greaterThan(to, vec2(1.0)))) continue;
      vec3 v = eye + ray(to) * dist(ivec2(to * full)) - p; float r2 = dot(v, v); shut += max(0.0, dot(v, n) / sqrt(r2 + 1e-6) - 0.12) * sat(1.0 - r2 / (reach * reach)) * (0.4 + 1.2 * k);
    }
    open = sat(1.0 - 1.5 * shut / float(many));
    // A polished floor, or ice: follow the ray that bounces off it until it goes behind something on the screen.
    if (gloss > 0.0 && abs(p.z - FLOOR) < 0.004 + far * 0.002) {
      vec3 m = normalize(vec3((vec2(n0, n1) - 0.5) * rough, 1.0)), r = reflect(rd, m); r.z = abs(r.z); float t = 0.02 + 0.05 * n1, was = 0.0, hit = -1.0;
      for (int i = zero; i < steps * 2; i++) {
        vec3 s = p + r * t; vec2 at = screen(s); if (any(lessThan(at, vec2(0.0))) || any(greaterThan(at, vec2(1.0))) || dot(s - eye, ahead) < 0.1) break;
        float gap = distance(s, eye) - dist(ivec2(at * full));
        if (gap > 0.0 && gap < 0.10 + (t - was) * 1.5) { hit = t; break; }
        was = t; t = t * 1.16 + 0.025; if (t > 9.0) break;
      }
      if (hit > 0.0) {
        for (int i = zero; i < 5; i++) { float m_ = 0.5 * (was + hit); vec3 s = p + r * m_; if (distance(s, eye) > dist(ivec2(screen(s) * full))) hit = m_; else was = m_; }
        vec2 at = screen(p + r * hit); vec2 e = smoothstep(vec2(0.0), vec2(0.06), at) * smoothstep(vec2(0.0), vec2(0.06), 1.0 - at);
        float f = gloss * (0.06 + 0.94 * pow(1.0 - sat(r.z), 5.0)) * e.x * e.y; mirrored = vec4(min(textureLod(view, at, 0.0).rgb, vec3(1.1)) * f, f);
      }
    }
  }
  // Lamplight on smoke and dust between here and there.
  vec3 glow = vec3(0.0); float end = min(far, 11.0), step_ = end / float(steps);
  for (int i = zero; i < steps; i++) {
    float t = (float(i) + n0) * step_; vec3 s = eye + rd * t, sum = vec3(0.0);
    for (int k = zero; k < beams; k++) {
      vec3 v = s - beam[k].xyz; float r2 = dot(v, v), c = aim[k].w < -1.0 ? 1.0 : smoothstep(aim[k].w, mix(aim[k].w, 1.0, 0.45), dot(v, aim[k].xyz) / sqrt(r2 + 1e-5));
      sum += hue[k] * beam[k].w * c / (r2 + 0.03);
    }
    float smoke = 0.35 + 1.3 * puffs(s * vec3(2.2, 2.2, 3.4) + vec3(time * 0.05, time * 0.03, -time * 0.07)) * puffs(s * 5.3 + vec3(-time * 0.06, time * 0.04, -time * 0.10)); glow += sum * smoke;
  }
  color = mirrored; other = vec4(glow * step_ * thick, open);
}
#endif

#ifdef JOIN
float gleams(ivec2 b, ivec2 top) { float s = 0.0; for (int i = zero; i < 4; i++) s += texelFetch(one, clamp(b + ivec2(i < 2 ? i * 4 - 2 : 0, i < 2 ? 0 : i * 6 - 15), ivec2(0), top), 0).a; return s; }
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy); vec3 c = texelFetch(view, q, 0).rgb; float far = dist(q); vec2 h = gl_FragCoord.xy * 0.5 - 0.5, f = fract(h); ivec2 base = ivec2(floor(h)), top = textureSize(one, 0) - 1;
  vec4 a = vec4(0.0), b = vec4(0.0); float sum = 0.0;
  for (int i = zero; i < 4; i++) {        // from the four half-size pixels around, those as far away as this one
    ivec2 o = ivec2(i & 1, i >> 1), s = clamp(base + o, ivec2(0), top); float d = dist(min(s * 2, ivec2(full) - 1)), w = mix(1.0 - f.x, f.x, float(o.x)) * mix(1.0 - f.y, f.y, float(o.y)) * exp(-abs(d - far) / (0.02 * far + 0.002)) + 1e-5;
    a += texelFetch(one, s, 0) * w; b += texelFetch(two, s, 0) * w; sum += w;
  }
  a /= sum; b /= sum;
  if (a.a > 0.0 || gleams(base, top) > 0.0) {      // a polished floor is never a perfect mirror
    a = vec4(0.0); sum = 0.0; vec2 spin = vec2(dither(gl_FragCoord.xy, 0.0), dither(gl_FragCoord.yx, 0.5)) - 0.5;
    for (int i = zero; i < 16; i++) { ivec2 s = clamp(base + ivec2((vec2(i & 3, i >> 2) - 1.5 + spin) * vec2(1.3, 2.2)), ivec2(0), top); float w = exp(-abs(dist(min(s * 2, ivec2(full) - 1)) - far) / (0.06 * far)); a += texelFetch(one, s, 0) * w; sum += w; }
    a /= max(sum, 1e-4);
  }
  float bright = sat(light(c) * 0.8); c *= mix(b.a, 1.0, bright);
  color = vec4(c * (1.0 - a.a) + a.rgb + b.rgb, 1.0);
}
#endif

#ifdef STEADY
uniform vec3 eye0, right0, up0, ahead0;      // the camera when the last picture was made
uniform vec2 lens0;
uniform float fresh;
vec3 tame(vec3 c) { return c / (1.0 + light(c)); }
vec3 wild(vec3 c) { return c / max(1.0 - light(c), 0.02); }
vec3 split(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); }
vec3 whole(vec3 c) { return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
/** The last picture between its pixels, keeping its sharpness. */
vec3 recall(vec2 uv) {
  vec2 p = uv * size, c = floor(p - 0.5) + 0.5, f = p - c, w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w12 = w1 + w2, t0 = (c - 1.0) / size, t3 = (c + 2.0) / size, t12 = (c + w2 / w12) / size;
  vec4 s = vec4(textureLod(past, vec2(t12.x, t0.y), 0.0).rgb, 1.0) * w12.x * w0.y + vec4(textureLod(past, vec2(t0.x, t12.y), 0.0).rgb, 1.0) * w0.x * w12.y + vec4(textureLod(past, t12, 0.0).rgb, 1.0) * w12.x * w12.y + vec4(textureLod(past, vec2(t3.x, t12.y), 0.0).rgb, 1.0) * w3.x * w12.y + vec4(textureLod(past, vec2(t12.x, t3.y), 0.0).rgb, 1.0) * w12.x * w3.y;
  return max(s.rgb / s.a, vec3(0.0));
}
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy), top = ivec2(size) - 1; vec3 now = vec3(0.0), m = vec3(0.0), m2 = vec3(0.0); float far = 1e9;
  for (int i = zero; i < 9; i++) {
    ivec2 o = ivec2(i % 3 - 1, i / 3 - 1), s = clamp(q + o, ivec2(0), top); vec3 c = split(tame(texelFetch(view, s, 0).rgb)); if (i == 4) now = c; m += c; m2 += c * c; far = min(far, dist(s));
  }
  m /= 9.0; vec3 wide = sqrt(max(m2 / 9.0 - m * m, vec3(0.0))) * 1.15 + 0.0008; vec2 uv = gl_FragCoord.xy / size; vec2 plain = (2.0 * uv - 1.0) * lens; vec3 v = eye + normalize(ahead + right * plain.x + up * plain.y) * far - eye0; float w = dot(v, ahead0); vec2 was = vec2(dot(v, right0), dot(v, up0)) / max(w, 1e-4) / lens0 * 0.5 + 0.5;
  float keep = fresh > 0.5 || w < 0.05 || any(lessThan(was, vec2(0.0))) || any(greaterThan(was, vec2(1.0))) ? 0.0 : mix(0.93, 0.80, sat(length((was - uv) * size) / 24.0));
  vec3 old = split(tame(recall(was))), d = old - m, k = abs(d) / wide; float over = max(k.x, max(k.y, k.z)); if (over > 1.0) old = m + d / over;
  color = vec4(wild(whole(mix(now, old, keep))), 1.0);
}
#endif

#ifdef LENS
uniform float sharp, most;       // everything nearer than `sharp` is in focus; the widest blur, in pixels
float blur(float far) { return far < 0.42 ? 0.35 * most * sat((0.42 - far) / 0.25) : most * sat(1.35 * (far - sharp) / max(far, 0.1)); }
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy); vec3 c = texelFetch(view, q, 0).rgb; float far = dist(q), r = blur(far); vec4 sum = vec4(c, 1.0);
  if (r > 0.6) for (int i = zero; i < 28; i++) {
    float t = float(i) * 2.3999632 + 6.2831853 * dither(gl_FragCoord.xy, 0.0), k = sqrt((float(i) + 0.5) / 28.0); vec2 at = gl_FragCoord.xy + vec2(cos(t), sin(t)) * k * r; ivec2 s = clamp(ivec2(at), ivec2(0), ivec2(size) - 1);
    float b = blur(dist(s)), w = sat(b - k * r + 1.0); vec3 x = texelFetch(view, s, 0).rgb; w *= 1.0 + 1.5 * sat(light(x) - 0.8); sum += vec4(x, 1.0) * w;                 // bright points open into discs
  }
  color = vec4(sum.rgb / sum.a, 1.0);
}
#endif

#ifdef DOWN
uniform float first;
void main() {
  vec2 uv = gl_FragCoord.xy / size, e = 1.0 / vec2(textureSize(view, 0)); vec4 s = vec4(0.0);
  for (int i = zero; i < 5; i++) { vec2 o = i == 4 ? vec2(0.0) : vec2(i % 2 == 0 ? -1 : 1, i < 2 ? -1 : 1) * 1.1; vec3 c = min(textureLod(view, uv + o * e, 0.0).rgb, vec3(24.0)); float w = first > 0.5 ? 1.0 / (1.0 + light(c)) : 1.0; if (first > 0.5) c *= smoothstep(0.35, 1.6, light(c)); s += vec4(c, 1.0) * w; }
  color = vec4(s.rgb / s.a, 1.0);
}
#endif

#ifdef UP
uniform float share;
void main() {
  vec2 uv = gl_FragCoord.xy / size, e = 1.2 / vec2(textureSize(view, 0)); vec3 s = vec3(0.0);
  for (int i = zero; i < 9; i++) { ivec2 o = ivec2(i % 3 - 1, i / 3 - 1); s += textureLod(view, uv + vec2(o) * e, 0.0).rgb * float((2 - abs(o.x)) * (2 - abs(o.y))); }
  color = vec4(s / 16.0 * share, 1.0);
}
#endif

#ifdef SHOW
uniform float glow, crisp;
vec3 film(vec3 x) { return pow(clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0), vec3(1.0 / 2.2)); }
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy), top = ivec2(size) - 1; vec2 uv = gl_FragCoord.xy / size, v = uv - 0.5; vec3 g = textureLod(one, uv, 0.0).rgb * glow, c = film(texelFetch(view, q, 0).rgb + g), lo = c, hi = c, sum = vec3(0.0);
  for (int i = zero; i < 4; i++) { vec3 x = film(texelFetch(view, clamp(q + ivec2(i == 0 ? 1 : i == 1 ? -1 : 0, i == 2 ? 1 : i == 3 ? -1 : 0), ivec2(0), top), 0).rgb + g); lo = min(lo, x); hi = max(hi, x); sum += x; }
  c = clamp(c + (c - sum * 0.25) * crisp, lo - 0.02, hi + 0.02);
  float y = light(c); c = mix(vec3(y), c, 1.06); c = mix(c, c * c * (3.0 - 2.0 * c), 0.12);              // a little more colour and contrast
  c *= 1.0 - 0.50 * dot(v, v); c += (hash(vec3(gl_FragCoord.xy, mod(frame, 61.0))) - 0.5) * mix(0.020, 0.008, y);
  color = vec4(c, 1.0);
}
#endif
