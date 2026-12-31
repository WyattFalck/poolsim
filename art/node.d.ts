// The few parts of Node that art/bake.ts uses.
declare module "node:fs" { export function readFileSync(path: string): Uint8Array; export function readdirSync(path: string): string[]; export function writeFileSync(path: string, data: Uint8Array): void }
declare module "node:zlib" { export function gunzipSync(data: Uint8Array): Uint8Array; export function gzipSync(data: Uint8Array, options?: { level: number }): Uint8Array }
declare const process: { argv: string[] };
