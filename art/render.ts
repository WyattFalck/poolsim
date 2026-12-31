/* Renders the pictures in game/assets. With the dev server running, open
 * /art/index.html?view=bar, ?view=around (&place=1 the arena, 2 the lake) or ?view=table&style=ice, then save the finished image. */
import { TABLES } from "../game/tables";
import { PHYS, rack, type Ball } from "../game/physics";
import source from "./scene.glsl?raw";

const query = new URLSearchParams(location.search), bar = query.get("view") !== "table", around = query.get("view") === "around";
const width = Number(query.get("w") ?? (around ? 4096 : bar ? 1920 : 3200)), samples = Number(query.get("n") ?? 1500);
/** Must match TABLE_IMAGE in game/render.ts: metres left of and above the cloth, then size. */
const region = [-0.88, -0.74, PHYS.W + 1.76, PHYS.H + 1.48];
const height = Math.round(around ? (width * 104) / 360 : bar ? (width * 9) / 16 : (width * region[3]) / region[2]);

const canvas = document.createElement("canvas");
canvas.width = width; canvas.height = height; canvas.style.maxWidth = "100%";
const status = document.createElement("p");
document.body.append(status, canvas);
const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true })!;
gl.getExtension("EXT_color_buffer_float"); gl.getExtension("EXT_float_blend");

function program(fragment: string) {
  const p = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, "in vec2 p; void main() { gl_Position = vec4(p, 0, 1); }"], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, "#version 300 es\n" + text); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? `shader, context lost: ${gl.isContextLost()}`);
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, "p"); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link");
  return p;
}

function digits() {
  const c = document.createElement("canvas"), x = c.getContext("2d")!;
  c.width = c.height = 512; x.textAlign = "center"; x.textBaseline = "middle";
  for (let i = 1; i < 16; i++) {
    x.font = `800 ${i > 9 ? 80 : 96}px "Barlow Semi Condensed", Arial, sans-serif`;
    x.fillText(String(i), (i % 4) * 128 + 64, Math.floor(i / 4) * 128 + 70);
  }
  return c;
}

/** Lettering inlaid in the rails, one word a row. */
function words() {
  const c = document.createElement("canvas"), x = c.getContext("2d")!;
  c.width = 1024; c.height = 768; x.textAlign = "center"; x.textBaseline = "middle";
  x.font = '800 180px "Barlow Semi Condensed", Arial, sans-serif';
  ["PoolSim", "Eight", "Ball"].forEach((w, i) => x.fillText(w, 512, 256 * i + 136));
  return c;
}

/** Boards and screens in the arena, one line a row. */
function signs() {
  const c = document.createElement("canvas"), x = c.getContext("2d")!;
  c.width = 2048; c.height = 1024; x.textAlign = "center"; x.textBaseline = "middle";
  ["POOLSIM OPEN", "WORLD CUE TOUR", "POOLSIM OPEN", "TABLE 1  \u2022  LIVE"].forEach((w, i) => { x.font = `800 ${i === 3 ? 130 : 190}px "Barlow Semi Condensed", Arial, sans-serif`; x.fillText(w, 1024, 256 * i + 138); });
  return c;
}

/** A fixed rack, so every render is the same. */
function placeBalls() {
  let s = 5;
  const balls: Ball[] = rack(() => (s = (s * 16807) % 2147483647) / 2147483647).sort((a, b) => a.id - b.id);
  const cue = balls[0]; cue.x = 1.18; cue.y = 0.46;
  return balls;
}

async function render() {
  await document.fonts.load('800 180px "Barlow Semi Condensed"');
  const tracer = program((query.get("place") === "2" ? "#define LAKE\n" : "") + source);
  const show = program(`precision highp float; uniform sampler2D t; out vec4 c;
    void main() { ivec2 p = ivec2(gl_FragCoord.xy); vec4 s = texelFetch(t, p, 0); vec3 x = s.rgb / s.a, near = vec3(0);
      for (int i = 0; i < 9; i++) if (i != 4) { vec4 k = texelFetch(t, clamp(p + ivec2(i % 3 - 1, i / 3 - 1), ivec2(0), textureSize(t, 0) - 1), 0); near += k.rgb / k.a / 8.0; }
      if (dot(x, vec3(1)) > ${bar ? "1.35" : "3.0"} * dot(near, vec3(1)) && dot(near, vec3(1)) < 1.0) x = near;      // stray bright samples
      x *= ${bar ? "3.0" : "2.0"};
      x = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14); c = vec4(pow(clamp(x, 0.0, 1.0), vec3(1.0 / 2.2)), 1); }`);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const texture = (unit: number) => {
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, unit ? gl.LINEAR : gl.NEAREST);
  };
  texture(1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, digits());
  texture(2); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, words());
  texture(3); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, signs());
  texture(0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, height, 0, gl.RGBA, gl.FLOAT, null);
  const target = gl.createFramebuffer(), sum = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture;
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sum, 0);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.viewport(0, 0, width, height);

  const at = (n: string) => gl.getUniformLocation(tracer, n), balls = placeBalls();
  gl.useProgram(tracer);
  gl.uniform2f(at("size"), width, height); gl.uniform1i(at("bar"), Number(bar)); gl.uniform1i(at("around"), Number(around)); gl.uniform1i(at("place"), Number(query.get("place") ?? 0)); gl.uniform1i(at("signs"), 3); gl.uniform4fv(at("region"), region); gl.uniform1i(at("digits"), 1); gl.uniform1i(at("words"), 2);
  gl.uniform1i(at("style"), bar ? 0 : Math.max(0, Object.keys(TABLES).indexOf(query.get("style") ?? "blue")));
  gl.uniform3fv(at("balls"), balls.flatMap((b) => [b.x, b.y, PHYS.R]));
  ["axisA", "axisB", "axisC"].forEach((n, i) => gl.uniform3fv(at(n), balls.flatMap((b) => b.m.slice(i * 3, i * 3 + 3))));

  const bands = Number(query.get("bands") ?? 6), rest = Number(query.get("rest") ?? 0), pixel = new Uint8Array(4), began = performance.now();
  for (let i = 0; i < samples; i++) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.useProgram(tracer); gl.uniform1i(at("frame"), i); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.enable(gl.SCISSOR_TEST);
    for (let b = 0; b < bands; b++) {            // short draws keep the desktop responsive
      gl.scissor(0, Math.floor((height * b) / bands), width, Math.ceil(height / bands) + (b === bands - 1 ? 1 : 0));
      if (b < bands - 1) gl.scissor(0, Math.floor((height * b) / bands), width, Math.floor((height * (b + 1)) / bands) - Math.floor((height * b) / bands));
      gl.drawArrays(gl.TRIANGLES, 0, 3); gl.flush();
      if (rest) { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, new Float32Array(4)); await new Promise((r) => setTimeout(r, rest)); }      // leave the graphics card to others now and then
    }
    gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
    if (i % 8 && i < samples - 1) continue;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, sum); gl.useProgram(show);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    status.textContent = `${i + 1} of ${samples} samples, ${((performance.now() - began) / 1000).toFixed(0)} s`;
    await new Promise((r) => setTimeout(r));
  }
  if (bar) {                                     // glow round the lights, as a lens gives
    const out = document.createElement("canvas"), x = out.getContext("2d")!;
    out.width = width; out.height = height; x.drawImage(canvas, 0, 0);
    x.globalCompositeOperation = "screen";
    for (const [r, a] of [[0.006, 0.35], [0.03, 0.4]]) {
      x.globalAlpha = a; x.filter = `brightness(0.8) contrast(2.6) blur(${width * r}px)`; x.drawImage(canvas, 0, 0);
    }
    canvas.replaceWith(out);
  }
  document.title = "done";
}
render().catch((e: Error) => { status.textContent = e.message; document.title = "failed"; });
