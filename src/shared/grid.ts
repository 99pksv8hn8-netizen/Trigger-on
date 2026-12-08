/** マスの一辺（m）。設計書で決めてあり、変えない。 */
export const CELL = 3.2;

/** 階の上限。有効な階は 0〜MAX_LEVEL-1。 */
export const MAX_LEVEL = 10;

/** 盤の広さ。中心から HALF マス、つまり 32×32。 */
export const HALF = 16;

/** y は階。0 が地面。 */
export type Cell = { x: number; y: number; z: number };

/** マスのどの面か。壁は四方向、床は水平の面。 */
export type Face = "n" | "e" | "s" | "w" | "floor";

export const FACES = ["n", "e", "s", "w", "floor"] as const satisfies readonly Face[];

const WALLS = ["n", "e", "s", "w"] as const;

export function isFace(v: unknown): v is Face {
  return typeof v === "string" && (FACES as readonly string[]).includes(v);
}

export function cellOf(x: number, y: number, z: number): Cell {
  return {
    x: Math.floor(x / CELL),
    y: Math.floor(y / CELL),
    z: Math.floor(z / CELL),
  };
}

export function centerOf(c: Cell): { x: number; y: number; z: number } {
  const h = CELL / 2;
  return { x: c.x * CELL + h, y: c.y * CELL + h, z: c.z * CELL + h };
}

export function keyOf(c: Cell, f: Face): string {
  return `${c.x},${c.y},${c.z},${f}`;
}

const INT = /^-?\d+$/;

export function parseKey(k: string): { cell: Cell; face: Face } | null {
  const parts = k.split(",");
  if (parts.length !== 4) return null;
  const [xs, ys, zs, fs] = parts as [string, string, string, string];
  if (!INT.test(xs) || !INT.test(ys) || !INT.test(zs)) return null;
  if (!isFace(fs)) return null;
  return { cell: { x: Number(xs), y: Number(ys), z: Number(zs) }, face: fs };
}

type Vec = { x: number; y: number; z: number };

/** 光線が地面（y=0）に当たるマス。上を向いているか遠すぎるなら null。 */
export function groundCell(origin: Vec, dir: Vec, maxDist: number): Cell | null {
  if (!(dir.y < 0)) return null;
  const t = -origin.y / dir.y;
  if (!Number.isFinite(t) || t < 0) return null;
  const len = Math.hypot(dir.x, dir.y, dir.z);
  if (!Number.isFinite(len) || len === 0) return null;
  if (t * len > maxDist) return null;
  const c = cellOf(origin.x + dir.x * t, 0, origin.z + dir.z * t);
  return { x: c.x, y: 0, z: c.z };
}

/** カメラの yaw から、向いている側の壁の面。 */
export function faceFromYaw(yaw: number): Face {
  if (!Number.isFinite(yaw)) return "n";
  let i = Math.round(yaw / (Math.PI / 2)) % 4;
  if (i < 0) i += 4;
  return WALLS[i]!;
}
