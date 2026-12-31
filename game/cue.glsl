// What a cue is made of, for wherever one is drawn. s: metres from the tip; a: how far round it, 0 to 1; px: the size of a pixel there.
const float CUE_LONG = 1.47, CUE_THIN = 0.0068, CUE_THICK = 0.0150;
struct Cue { vec3 color, n; float polish; };
/** n: straight out from it here; along: towards the butt. */
Cue cueAt(sampler2D paint, float s, float a, vec3 n, vec3 along, float px) {
  float h = s / CUE_LONG; Cue c; c.color = pow(textureLod(paint, vec2(h, a), clamp(log2(px * 700.0), 0.0, 4.0)).rgb, vec3(2.2));
  float wrap = step(0.711, h) * step(h, 0.879), near = smoothstep(0.0016, 0.0004, px), turn = (s + a * 0.0018) * 6.2832 / 0.0018;
  c.color *= 1.0 - wrap * near * 0.35 * (0.5 - 0.5 * cos(turn)); n = normalize(n + along * wrap * near * 0.45 * sin(turn));          // linen thread, wound round
  float seam = 1.0; for (int i = 0; i < 6; i++) { float at = float[6](0.026, 0.530, 0.542, 0.710, 0.880, 0.985)[i]; seam = min(seam, smoothstep(0.0, max(0.0009, px), abs(s - at * CUE_LONG))); }
  c.color *= mix(1.0 - 0.6 * min(1.0, 0.0012 / max(px, 1e-5)), 1.0, seam);
  c.polish = h < 0.008 || h > 0.985 ? 0.05 : 1.0 - 0.85 * wrap; c.n = n; return c;
}
