/* Where the furniture of the bar stands: shared by the model of it and by the people who use it. */
export interface Spot { x: number; y: number }
export const PUBS: Spot[] = [{ x: 4.35, y: -1.75 }, { x: 4.55, y: 2.95 }, { x: -1.15, y: -3.55 }], LANES = [-0.35, 1.55], SIDE_TABLES = [-3.3, 3.4];
export const PUB_SEATS = PUBS.flatMap((p, i) => [0, 1, 2].map((k) => { const a = k * 2 * Math.PI / 3 + Math.PI / 3 - 0.5 * i; return { x: p.x + 0.62 * Math.cos(a), y: p.y + 0.62 * Math.sin(a), pub: i }; }));
export const ORDER_SEATS: Spot[] = [0, 1, 2, 3, 4, 5, 6].map((k) => ({ x: -1.62, y: -2.2 + 0.39 + 0.78 * k }));
/** How far along the room the faces of the dartboards are. */
export const BOARD = 5.918;
