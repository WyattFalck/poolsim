/*
 * Shrinks people from the Microsoft Rocketbox library (MIT, https://github.com/microsoft/Microsoft-Rocketbox) for the game.
 *   node art/pack-people.mjs <folder with one folder per person: its .fbx and .tga files> <path to Chrome>
 * Writes game/assets/people/<name>.body (the mesh, packed) and <name>-<part>.webp (its pictures). game/figures.ts reads them.
 */
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { gzipSync, inflateSync } from "node:zlib";

const [from, chrome] = process.argv.slice(2), OUT = join(import.meta.dirname, "../game/assets/people");
const NAMES = { Male_Adult_06: "red", Business_Male_04: "vest", Male_Adult_12: "denim", Male_Adult_05: "gilet", Male_Adult_04: "hoodie", Female_Adult_08: "tee", Female_Adult_07: "cardigan", Business_Female_01: "suit" };

/** A binary FBX file, as a tree of nodes. */
function parse(file) {
  const b = readFileSync(file), big = b.readUInt32LE(23) >= 7500, w = big ? 8 : 4, u = (o) => (big ? Number(b.readBigUInt64LE(o)) : b.readUInt32LE(o));
  const one = { Y: [2, "readInt16LE"], C: [1, "readUInt8"], I: [4, "readInt32LE"], F: [4, "readFloatLE"], D: [8, "readDoubleLE"], L: [8, "readBigInt64LE"] }, many = { d: Float64Array, f: Float32Array, i: Int32Array, l: BigInt64Array, b: Uint8Array };
  const node = (o) => {
    const end = u(o), n = u(o + w), len = b[o + 3 * w]; if (!end) return null;
    const name = b.toString("latin1", o + 3 * w + 1, o + 3 * w + 1 + len), props = [], kids = []; let q = o + 3 * w + 1 + len;
    for (let i = 0; i < n; i++) {
      const t = String.fromCharCode(b[q++]);
      if (one[t]) { const v = b[one[t][1]](q); props.push(typeof v === "bigint" ? Number(v) : v); q += one[t][0]; }
      else if (t === "S" || t === "R") { const l = b.readUInt32LE(q); props.push(t === "S" ? b.toString("latin1", q + 4, q + 4 + l).split("\0")[0] : null); q += 4 + l; }
      else { const packed = b.readUInt32LE(q + 4), l = b.readUInt32LE(q + 8); let d = b.subarray(q + 12, q + 12 + l); q += 12 + l; if (packed) d = inflateSync(d); props.push(new many[t](Uint8Array.from(d).buffer)); }
    }
    while (q < end) { const k = node(q); if (!k) break; kids.push(k); q = k.end; }
    return { name, props, kids, end, get: (n) => kids.find((k) => k.name === n), all: (n) => kids.filter((k) => k.name === n) };
  };
  const top = {}; for (let o = 27; o < b.length - 200; ) { const k = node(o); if (!k) break; top[k.name] = k; o = k.end; } return top;
}
/** From the file's axes (x to their left, y up, z ahead, centimetres) to ahead, right and up in metres. */
const turn = (x, y, z) => [z / 100, -x / 100, y / 100];
/** Bones of the face that never move here follow the head. */
const kept = (n) => !/^Bip01|Footsteps|[Ll]ip|Tongue|Mouth|Masseter|Caninus|BlinkBottom|Cheek|Eyebrow|MNose|MJaw/.test(n);

function mesh(file) {
  const f = parse(file), O = f.Objects, g = O.all("Geometry")[0], links = f.Connections.all("C").map((c) => c.props), model = new Map(O.all("Model").map((m) => [m.props[0], m.props[1].replace("Bip01 ", "")]));
  const up = new Map(links.filter((l) => l[0] === "OO" && model.has(l[1]) && model.has(l[2])).map((l) => [l[1], l[2]])), parent = new Map([...model].map(([id, n]) => [n, model.get(up.get(id))]));
  const at = new Map(), P = g.get("Vertices").props[0], count = P.length / 3, skin = Array.from({ length: count }, () => new Map()); let place = null;
  for (const d of O.all("Deformer").filter((d) => d.props[2] === "Cluster")) {
    const bone = links.filter((l) => l[2] === d.props[0]).map((l) => model.get(l[1])).find(Boolean), T = d.get("TransformLink").props[0]; at.set(bone, turn(T[12], T[13], T[14]));
    // where the mesh stands among the bones: its own matrix there, once undone by the bone's
    if (!place) { const t = d.get("Transform").props[0], m = Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((s, k) => s + t[(i & 12) + k] * T[k * 4 + (i & 3)], 0)); place = (x, y, z) => turn(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]); }
    let to = bone; while (to && !kept(to)) to = parent.get(to); to ??= "Pelvis"; const I = d.get("Indexes")?.props[0] ?? [], K = d.get("Weights")?.props[0] ?? []; I.forEach((v, i) => skin[v].set(to, (skin[v].get(to) ?? 0) + K[i]));
  }
  const bones = [...at.keys()].filter(kept), zero = place(0, 0, 0);
  const layer = (name, values, index, n) => { const l = g.get(name), v = l.get(values).props[0], ix = l.get(index)?.props[0], how = l.get("MappingInformationType").props[0]; return (corner, vert) => { let i = how === "ByPolygonVertex" ? corner : vert; if (ix) i = ix[i]; return Array.from(v.subarray(i * n, i * n + n)); }; };
  const normal = layer("LayerElementNormal", "Normals", "NormalsIndex", 3), uv = layer("LayerElementUV", "UV", "UVIndex", 2), mats = g.get("LayerElementMaterial").get("Materials").props[0];
  const matNames = links.filter((l) => l[0] === "OO").map((l) => O.all("Material").find((m) => m.props[0] === l[1])?.props[1]).filter(Boolean), kind = matNames.map((n) => (/body/.test(n) ? 0 : /head/.test(n) ? 1 : 2));
  const seen = new Map(), verts = [], tris = [[], [], []], ix = g.get("PolygonVertexIndex").props[0];
  for (let c = 0, poly = 0, ring = []; c < ix.length; c++) {
    const v = ix[c] < 0 ? ~ix[c] : ix[c], n = normal(c, v), t = uv(c, v), key = [v, ...n.map((k) => k.toFixed(2)), ...t.map((k) => k.toFixed(5))].join(); let i = seen.get(key);
    if (i === undefined) {
      i = verts.length; seen.set(key, i); const q = place(...n), w = [...skin[v]].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = w.reduce((s, k) => s + k[1], 0);
      verts.push({ p: place(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]), n: q.map((k, j) => k - zero[j]), t, w: w.map(([b, k]) => [bones.indexOf(b), k / sum]) });
    }
    ring.push(i); if (ix[c] < 0) { const m = kind[mats[mats.length === 1 ? 0 : poly]]; for (let k = 2; k < ring.length; k++) tris[m].push(ring[0], ring[k - 1], ring[k]); ring = []; poly++; }
  }
  const above = (n) => { do n = parent.get(n); while (n && !kept(n)); return n; };
  const low = Math.min(...verts.map((v) => v.p[2])), data = Buffer.alloc(verts.length * 24), order = tris.flat();
  verts.forEach((v, i) => {
    const o = i * 24, l = Math.hypot(...v.n) || 1, b = v.w.map((k) => Math.round(k[1] * 255)); b[0] += 255 - b.reduce((s, k) => s + k, 0);
    v.p.forEach((k, j) => data.writeInt16LE(Math.round((k - (j === 2 ? low : 0)) * 14000), o + j * 2)); v.t.forEach((k, j) => data.writeUInt16LE(Math.round(Math.min(1, Math.max(0, j ? 1 - k : k)) * 65535), o + 8 + j * 2));
    v.n.forEach((k, j) => data.writeInt8(Math.round(k / l * 127), o + 12 + j)); v.w.forEach((k, j) => { data[o + 16 + j] = k[0]; data[o + 20 + j] = b[j]; });
  });
  const head = Buffer.from(JSON.stringify({ bones: bones.map((n) => [n, bones.indexOf(above(n)), ...at.get(n).map((k, j) => +(k - (j === 2 ? low : 0)).toFixed(4))]), verts: verts.length, parts: tris.map((t) => t.length) }));
  const size = Buffer.alloc(4); size.writeUInt32LE(head.length); const pad = Buffer.alloc((4 - head.length % 4) % 4, 32); size.writeUInt32LE(head.length + pad.length);
  const wild = verts.filter((v) => v.t.some((k) => k < -0.001 || k > 1.001)).length; console.log(basename(file), verts.length, "corners", order.length / 3, "triangles", bones.length, "bones, tall", Math.max(...verts.map((v) => v.p[2])) - low, "pictures out of range", wild);
  return gzipSync(Buffer.concat([size, head, pad, data, Buffer.from(Uint16Array.from(order).buffer)]), { level: 9 });
}

mkdirSync(OUT, { recursive: true }); const jobs = [];
for (const [folder, name] of Object.entries(NAMES)) {
  const at = join(from, folder), body = mesh(join(at, folder + ".fbx")); writeFileSync(join(OUT, name + ".body"), body);
  for (const file of readdirSync(at).filter((n) => n.endsWith(".tga"))) { const part = /opacity/.test(file) ? "hair" : (/body/.test(file) ? "body" : "head") + (/normal/.test(file) ? "-bumps" : ""); jobs.push({ file: join(at, file), out: `${name}-${part}.webp`, size: part === "hair" ? 512 : 1024, q: /bumps/.test(part) ? 0.86 : 0.84 }); }
}
// Chrome shrinks the pictures: it reads them from here and sends them back.
const page = `<script>(async()=>{const jobs=${JSON.stringify(jobs.map(({ size, q }) => ({ size, q })))};await Promise.all([0,1,2,3].map(async n=>{for(let i=n;i<jobs.length;i+=4){const r=await(await fetch("/tga/"+i)).arrayBuffer(),v=new DataView(r),w=v.getUint16(12,true),h=v.getUint16(14,true),k=v.getUint8(16)/8,down=v.getUint8(17)&32,s=new Uint8Array(r,18+v.getUint8(0)),d=new ImageData(w,h);
for(let y=0;y<h;y++)for(let x=0;x<w;x++){const a=((down?y:h-1-y)*w+x)*k,b=(y*w+x)*4;d.data[b]=s[a+2];d.data[b+1]=s[a+1];d.data[b+2]=s[a];d.data[b+3]=k>3?s[a+3]:255}
const {size,q}=jobs[i],m=await createImageBitmap(d,{resizeWidth:size,resizeHeight:size,resizeQuality:"high"}),c=new OffscreenCanvas(size,size);c.getContext("2d").drawImage(m,0,0);await fetch("/out/"+i,{method:"POST",body:await c.convertToBlob({type:"image/webp",quality:q})})}}));fetch("/done")})()</script>`;
const server = createServer((q, r) => {
  const [, what, i] = q.url.split("/");
  if (what === "tga") r.end(readFileSync(jobs[i].file));
  else if (what === "out") { const got = []; q.on("data", (d) => got.push(d)).on("end", () => { const d = Buffer.concat(got); writeFileSync(join(OUT, jobs[i].out), d); r.end(); }); }
  else if (what === "done") { r.end(); browser.kill(); server.close(); console.log(jobs.length, "pictures"); setTimeout(() => process.exit(), 300); }
  else r.setHeader("content-type", "text/html").end(page);
}).listen(0, "127.0.0.1");
const browser = await new Promise((ok) => server.on("listening", () => ok(spawn(chrome, ["--headless=new", "--user-data-dir=" + mkdtempSync(join(tmpdir(), "pack-")), `http://127.0.0.1:${server.address().port}/`], { stdio: "ignore" }))));
