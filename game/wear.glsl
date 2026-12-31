/** Signs of use, shared by everything hard: fine scratches, chipped paint and varnish, and the gaps between parts. px: how wide a pixel is there, in metres. */
float wearHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float wearNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0); return mix(mix(wearHash(i), wearHash(i + e.yx), f.x), mix(wearHash(i + e.xy), wearHash(i + e.yy), f.x), f.y); }
/** Fine scratches lying every which way, up to about ten centimetres long. */
float scratches(vec2 u, float px) {
  if (px > 0.0035) return 0.0; float s = 0.0;
  for (int i = zero; i < 4; i++) {
    float a = float(i) * 0.83 + 0.21, c = cos(a), n = sin(a); vec2 q = vec2(c * u.x + n * u.y, c * u.y - n * u.x) * vec2(i < 2 ? 9.0 : 21.0, i < 2 ? 150.0 : 260.0), k = floor(q), f = fract(q) - 0.5; float h = wearHash(k + float(i) * 37.0); if (h < 0.80) continue;
    float off = abs(f.y - (h - 0.9) * 3.0 * f.x - 0.25 * (wearHash(k + 5.0) - 0.5)) / (i < 2 ? 150.0 : 260.0), w = 0.00012 + 0.00022 * wearHash(k + 9.0);
    s = max(s, smoothstep(w + px * 0.8, w * 0.3, off) * smoothstep(0.5, 0.25, abs(f.x)) * min(1.0, w / (px * 0.5 + 1e-6)) * (0.4 + 0.6 * wearHash(k + 3.0)));
  }
  return s;
}
/** Chips knocked out of a finish: x how far inside a chip, y the dark lip round it. much: 0 none to 1 battered. */
vec2 chips(vec2 u, float much, float px) {
  if (much <= 0.0) return vec2(0.0); float n = 0.62 * wearNoise(u * 46.0) + 0.38 * wearNoise(u * 131.0 + 7.0), t = mix(0.96, 0.60, much), e = 0.02 + px * 60.0;
  return vec2(smoothstep(t, t + e, n), smoothstep(t - 0.05 - e, t - 0.01, n) * (1.0 - smoothstep(t, t + e, n)));
}
/** A gap w wide between two parts, d from its middle: how dark it is. */
float gapAt(float d, float w, float px) { return smoothstep(w * 0.5 + px * 0.7, w * 0.25 - px * 0.2, abs(d)) * min(1.0, w / (px * 0.7 + 1e-6)); }
