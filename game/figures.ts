/* Draws the modelled people, from the Microsoft Rocketbox library: see game/assets/people/NOTICE.txt. */
import { Figure, type Bone, type Move } from "./figure";
import type { Person, Vec } from "./people";
import { Program } from "./program";
import type { Camera } from "./scenery";
import { CUES, loadPaint } from "./cue";
import figuresSource from "./figures.glsl?raw";

const FILES = import.meta.glob<string>("./assets/people/*.{body,webp}", { eager: true, query: "?url", import: "default" });
const BONES = 76, UNIT = { skin: 12, bumps: 13, dark: 14, stick: 15 } as const, SHADE = 768;
const CORNER = `in vec3 p; in vec2 t; in vec3 n; in uvec4 who; in vec4 much; out vec3 at, normal; out vec2 uv; flat out int piece;
uniform vec4 bone[${BONES * 3}]; uniform vec3 eye, right, up, ahead, propA, propB; uniform vec2 lens, shift, thick; uniform int part; uniform bool shading; uniform mat4 sunward;
void main() {
  piece = part; uv = t;
  if (part < 3) {
    vec4 a = vec4(0), b = vec4(0), c = vec4(0); for (int i = 0; i < 4; i++) { int k = int(who[i]) * 3; a += bone[k] * much[i]; b += bone[k + 1] * much[i]; c += bone[k + 2] * much[i]; }
    vec4 q = vec4(p * ${(32767 / 14000).toFixed(6)}, 1.0); at = vec3(dot(a, q), dot(b, q), dot(c, q)); normal = vec3(dot(a.xyz, n), dot(b.xyz, n), dot(c.xyz, n));
  } else {                                                    // a stick: round, thinner at one end
    vec3 w = normalize(propB - propA), u = normalize(cross(w, abs(w.z) < 0.9 ? vec3(0, 0, 1) : vec3(1, 0, 0))), v = cross(w, u); vec3 o = u * p.x + v * p.y;
    at = mix(propA, propB, p.z) + o * mix(thick.x, thick.y, p.z); normal = n.z == 0.0 ? o : w * n.z;
  }
  if (shading) { gl_Position = sunward * vec4(at, 1.0); return; }
  vec3 v = at - eye; float w = dot(v, ahead); gl_Position = vec4((dot(v, right) - shift.x * w) / lens.x, (dot(v, up) - shift.y * w) / lens.y, w * 1.0010005 - 0.10005, w);
}`;
interface Body { figure: Figure; array: WebGLVertexArrayObject; parts: number[]; skins: WebGLTexture[]; bumps: (WebGLTexture | null)[]; flesh: Vec; ready: boolean }

export class Figures {
  private paint: WebGLTexture; private bodies = new Map<string, Body | null>(); private look: Program; private shade: Program; private stick: WebGLVertexArrayObject; private sticks = 0;
  private dark: { f: WebGLFramebuffer; t: WebGLTexture }; private flat = new Float32Array(BONES * 12);
  constructor(private gl: WebGL2RenderingContext) {
    const inputs = ["p", "t", "n", "who", "much"];
    this.look = new Program(gl, figuresSource, (p) => { gl.uniform1i(p.u("skin"), UNIT.skin); gl.uniform1i(p.u("bumps"), UNIT.bumps); gl.uniform1i(p.u("dark"), UNIT.dark); gl.uniform1i(p.u("stick"), UNIT.stick); gl.uniform1i(p.u("deep"), 7); }, CORNER, inputs);
    this.shade = new Program(gl, "precision highp float; void main() {}", () => {}, CORNER, inputs);
    const f = gl.createFramebuffer(), t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + UNIT.dark); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADE, SHADE);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null); this.dark = { f, t };
    gl.activeTexture(gl.TEXTURE0 + UNIT.stick); gl.bindTexture(gl.TEXTURE_2D, this.paint = gl.createTexture()); loadPaint(gl, CUES.House);
    // a round stick of length and thickness 1
    const v: number[] = [], N = 20, ring = (a: number, z: number, n: number, r = 1) => v.push(r * Math.cos(a), r * Math.sin(a), z, n);
    for (let i = 0; i < N; i++) { const a = i / N * 2 * Math.PI, b = (i + 1) / N * 2 * Math.PI; for (const [x, z] of [[a, 0], [b, 0], [b, 1], [a, 0], [b, 1], [a, 1]]) ring(x, z, 0); for (const z of [0, 1]) { ring(a, z, z * 2 - 1); ring(b, z, z * 2 - 1); ring(0, z, z * 2 - 1, 0); } }
    this.stick = gl.createVertexArray(); this.sticks = v.length / 4; gl.bindVertexArray(this.stick); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from(v.flatMap((_, i) => i % 4 ? [] : [v[i], v[i + 1], v[i + 2], 0, 0, v[i + 3]])), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 24, 12); gl.vertexAttribI4ui(3, 0, 0, 0, 0); gl.bindVertexArray(null);
  }
  /** Whether this body can be drawn; asks for it if not. */
  has(name: string | undefined): name is string {
    if (!name) return false; if (!this.bodies.has(name)) { this.bodies.set(name, null); this.load(name).catch((e) => console.warn(e)); }
    return !!this.bodies.get(name)?.ready && this.look.ready && this.shade.ready;
  }
  private async load(name: string) {
    const gl = this.gl, url = (n: string) => FILES[`./assets/people/${name}${n}`], raw = await new Response((await fetch(url(".body"))).body!.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    const long = new DataView(raw).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, long))) as { bones: [string, number, number, number, number][]; verts: number; parts: number[] }, from = 4 + long;
    const pictures = await Promise.all(["-body", "-head", "-hair", "-body-bumps", "-head-bumps"].map(async (n) => (url(n + ".webp") ? createImageBitmap(await (await fetch(url(n + ".webp"))).blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" }) : null)));
    const array = gl.createVertexArray(), sharp = gl.getExtension("EXT_texture_filter_anisotropic"); gl.bindVertexArray(array); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(raw, from, head.verts * 24), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(raw, from + head.verts * 24), gl.STATIC_DRAW); for (let i = 0; i < 5; i++) gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(0, 3, gl.SHORT, true, 24, 0); gl.vertexAttribPointer(1, 2, gl.UNSIGNED_SHORT, true, 24, 8); gl.vertexAttribPointer(2, 3, gl.BYTE, true, 24, 12); gl.vertexAttribIPointer(3, 4, gl.UNSIGNED_BYTE, 24, 16); gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, 24, 20); gl.bindVertexArray(null);
    const made = pictures.map((p) => {
      if (!p) return null; const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + UNIT.skin); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, p); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4); return t;
    });
    const c = new OffscreenCanvas(1, 1).getContext("2d")!, face = pictures[1]!; c.drawImage(face, face.width * 0.44, face.height * 0.30, face.width * 0.12, face.height * 0.12, 0, 0, 1, 1); const q = c.getImageData(0, 0, 1, 1).data, sum = (q[0] + q[1] + q[2]) + 0.05 * 255;
    pictures.forEach((p) => p?.close());
    this.bodies.set(name, { figure: new Figure(head.bones.map(([n, parent, ...at]): Bone => ({ name: n, parent, at: at as Vec }))), array, parts: head.parts, skins: made.slice(0, 3) as WebGLTexture[], bumps: [made[3], made[4], null], flesh: [q[0] / sum, q[1] / sum, q[2] / sum], ready: true });
  }

  /** Draw one person into the bound picture, which must have distances of its own; they are cleared first. */
  draw(p: Person, name: string, c: Camera, more: { target: WebGLFramebuffer | null; w: number; h: number; cloth: readonly number[]; air: Vec; sun: Vec; host: boolean; plain: boolean; strength: number; key: number; frame: number; box: [number, number, number, number] }) {
    const gl = this.gl, b = this.bodies.get(name)!, { moves, held } = b.figure.pose(p), chest: Vec = [p.pose.x, p.pose.y, 0.05];
    moves.forEach((m: Move, i) => { for (let r = 0; r < 3; r++) this.flat.set([m[0][r], m[1][r], m[2][r], m[3][r]], i * 12 + r * 4); });
    // Shadows are thrown by the strongest light: the sun, the nearest table lamp, or the nearest lamp.
    const l: Vec = more.sun[0] > 0 ? [chest[0] + 5.5, chest[1] + 7.9, 2.8] : more.host ? [Math.max(0.40, Math.min(1.84, chest[0])), 0.56, 1.02] : [p.light[0], p.light[1], Math.max(p.light[2], 0.9)];
    const to = [l[0] - chest[0], l[1] - chest[1], Math.max(0.35, l[2] - chest[2])] as Vec, n = Math.hypot(...to), z = to.map((v) => v / n) as Vec, h = Math.hypot(z[0], z[1]) || 1, x: Vec = h < 0.05 ? [1, 0, 0] : [-z[1] / h, z[0] / h, 0], y: Vec = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    const middle: Vec = [chest[0] + 0.2 * Math.cos(p.pose.dir), chest[1] + 0.2 * Math.sin(p.pose.dir), 0.12], k = 1 / 1.25, dot = (v: Vec) => v[0] * middle[0] + v[1] * middle[1] + v[2] * middle[2], sunward = [x[0] * k, y[0] * k, -z[0] * k, 0, x[1] * k, y[1] * k, -z[1] * k, 0, x[2] * k, y[2] * k, -z[2] * k, 0, -dot(x) * k, -dot(y) * k, dot(z) * k, 1];
    const sticks = held ? [held] : [];
    const pass = (f: Program, shading: boolean) => {
      gl.uniform4fv(f.u("bone"), this.flat); gl.uniform1i(f.u("shading"), Number(shading)); gl.uniformMatrix4fv(f.u("sunward"), false, sunward); gl.bindVertexArray(b.array);
      for (let i = 0, from = 0; i < 3; from += b.parts[i++]) {
        if (!b.parts[i] || shading && i === 2) continue; gl.uniform1i(f.u("part"), i);
        if (!shading) { gl.activeTexture(gl.TEXTURE0 + UNIT.skin); gl.bindTexture(gl.TEXTURE_2D, b.skins[i]); gl.activeTexture(gl.TEXTURE0 + UNIT.bumps); gl.bindTexture(gl.TEXTURE_2D, b.bumps[i] ?? b.bumps[0]); }
        gl.drawElements(gl.TRIANGLES, b.parts[i], gl.UNSIGNED_SHORT, from * 2);
      }
      gl.bindVertexArray(this.stick);
      for (const s of sticks) { gl.uniform1i(f.u("part"), s.kind === "cue" ? 3 : s.kind === "glass" ? 4 : 5); gl.uniform3fv(f.u("propA"), s.a); gl.uniform3fv(f.u("propB"), s.b); gl.uniform2fv(f.u("thick"), s.kind === "cue" ? [0.0068, 0.0150] : s.kind === "glass" ? [0.029, 0.034] : [0.003, 0.007]); gl.drawArrays(gl.TRIANGLES, 0, this.sticks); }
      gl.bindVertexArray(null);
    };
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0 + UNIT.dark); gl.bindTexture(gl.TEXTURE_2D, null); gl.bindFramebuffer(gl.FRAMEBUFFER, this.dark.f); gl.viewport(0, 0, SHADE, SHADE); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(this.shade.p); pass(this.shade, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, more.target); gl.viewport(0, 0, more.w, more.h); gl.enable(gl.SCISSOR_TEST); gl.scissor(...more.box); gl.clear(gl.DEPTH_BUFFER_BIT); gl.activeTexture(gl.TEXTURE0 + UNIT.dark); gl.bindTexture(gl.TEXTURE_2D, this.dark.t);
    gl.activeTexture(gl.TEXTURE0 + UNIT.stick); gl.bindTexture(gl.TEXTURE_2D, this.paint);      // the film stage uses that unit too
    const f = this.look; gl.useProgram(f.p); for (const q of ["eye", "right", "up", "ahead"] as const) gl.uniform3fv(f.u(q), c[q]); gl.uniform2f(f.u("lens"), c.lens[0], c.lens[1]); gl.uniform2fv(f.u("shift"), c.shift ?? [0, 0]);
    for (const q of ["cloth", "air", "sun"] as const) gl.uniform3fv(f.u(q), more[q]); gl.uniform3fv(f.u("tint"), p.outfit.tint ?? [1, 1, 1]); gl.uniform3fv(f.u("flesh"), b.flesh); gl.uniform4fv(f.u("lampA"), p.light); gl.uniform4fv(f.u("lampB"), p.light2 ?? [0, 0, 2, 0]);
    gl.uniform1i(f.u("host"), Number(more.host)); gl.uniform1i(f.u("plain"), Number(more.plain)); for (const q of ["strength", "key", "frame"] as const) gl.uniform1f(f.u(q), more[q]);
    if (more.strength < 1) { gl.colorMask(false, false, false, false); pass(f, false); gl.colorMask(true, true, true, true); }      // so that you do not see their insides
    gl.enable(gl.BLEND); pass(f, false); gl.disable(gl.DEPTH_TEST); gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }
}
