import personSource from "./person.glsl?raw";
import { M } from "./place";
import cueSource from "./cue.glsl?raw";
import wearSource from "./wear.glsl?raw";

const FLAT = "in vec2 p; void main() { gl_Position = vec4(p, 0, 1); }";
const KINDS = Object.entries(M).map(([k, v]) => `const int ${k} = ${v};`).join(" ");
/** A shader program and where its settings are. */
export class Program {
  private at = new Map<string, WebGLUniformLocation | null>();
  private done = false; private shaders: WebGLShader[] = [];
  readonly p: WebGLProgram;
  /** Starts the browser compiling it, which can take seconds; ask `ready` before use. */
  constructor(private gl: WebGL2RenderingContext, source: string, private first: (p: Program) => void, corner = FLAT, inputs = ["p"]) {
    const p = this.p = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, corner], [gl.FRAGMENT_SHADER, source.replace("#include person", () => personSource).replace("#include kinds", KINDS).replace("#include wear", () => wearSource).replace("#include cue", () => cueSource)]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, "#version 300 es\n" + text); gl.compileShader(s); gl.attachShader(p, s); this.shaders.push(s);
    }
    inputs.forEach((name, i) => gl.bindAttribLocation(p, i, name)); gl.linkProgram(p);
  }
  get ready(): boolean {
    if (this.done) return true;
    const gl = this.gl, later = gl.getExtension("KHR_parallel_shader_compile");
    if (later && !gl.getProgramParameter(this.p, later.COMPLETION_STATUS_KHR)) return false;
    if (!gl.getProgramParameter(this.p, gl.LINK_STATUS)) throw new Error(this.shaders.map((s) => gl.getShaderInfoLog(s)).join("") || gl.getProgramInfoLog(this.p) || "link");
    this.done = true; gl.useProgram(this.p); this.first(this);
    return true;
  }
  u(name: string) {
    if (!this.at.has(name)) this.at.set(name, this.gl.getUniformLocation(this.p, name));
    return this.at.get(name)!;
  }
}
