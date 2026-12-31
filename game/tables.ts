/* Table styles: how each one looks and how balls behave on it. The pictures are
 * game/assets/tables/<name>.jpg, rendered from art/scene.glsl in this order. */
import { PHYS } from "./physics";

type Surface = Partial<Pick<typeof PHYS, "MU_SLIDE" | "MU_ROLL" | "SPIN_DECAY" | "MU_RAIL">>;
interface TableInfo {
  name: string; note: string; surface: Surface;
  cloth: readonly [number, number, number];     // colour the balls reflect, linear light
}

const tables = {
  blue: { name: "Blue", note: "Regular cloth", surface: {}, cloth: [0.012, 0.13, 0.28] },
  green: { name: "Tournament", note: "Fast cloth", surface: { MU_ROLL: 0.008, MU_SLIDE: 0.17 }, cloth: [0.012, 0.16, 0.06] },
  ice: { name: "Ice", note: "Very slippery", surface: { MU_ROLL: 0.005, MU_SLIDE: 0.025, SPIN_DECAY: 2, MU_RAIL: 0.06 }, cloth: [0.10, 0.25, 0.36] },
} satisfies Record<string, TableInfo>;

export type TableStyle = keyof typeof tables;
export const TABLES: Record<TableStyle, TableInfo> = tables;
export const isTable = (v: unknown): v is TableStyle => typeof v === "string" && Object.hasOwn(tables, v);

const { MU_SLIDE, MU_ROLL, SPIN_DECAY, MU_RAIL } = PHYS;
/** Make the physics, the computer's planning included, behave like this table. */
export const setSurface = (t: TableStyle) => { Object.assign(PHYS, { MU_SLIDE, MU_ROLL, SPIN_DECAY, MU_RAIL }, TABLES[t].surface); };
