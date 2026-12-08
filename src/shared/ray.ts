import { CELL, type Cell, type Face } from "./grid";

/**
 * 壁ごしに届くかを調べる。狙撃と弾の当たり判定の土台。
 *
 * マス目の境目を一つずつ越えながら、越える面が塞がっていないかを見る。
 * 面の持ち主の決まりは建築と同じで、
 * マス c の "e" と、その東隣の "w" は同じ境目を指す。
 */

export type Vec3 = { x: number; y: number; z: number };
export type Blocked = (cell: Cell, face: Face) => boolean;

/** 行き過ぎを防ぐ上限。盤は 32 マス四方なので、これだけあれば足りる。 */
const MAX_STEPS = 400;

/** その境目が塞がっているか。どちら側の面でも塞がっていれば通れない。 */
function shut(b: Blocked, from: Cell, to: Cell, axis: "x" | "y" | "z", plus: boolean): boolean {
  if (axis === "y") {
    // 上下は床で仕切られる。床は上のマスが持つ。
    return plus ? b(to, "floor") : b(from, "floor");
  }
  if (axis === "x") {
    return plus ? b(from, "e") || b(to, "w") : b(from, "w") || b(to, "e");
  }
  return plus ? b(from, "s") || b(to, "n") : b(from, "n") || b(to, "s");
}

/** from から to まで、壁に遮られずに届くか。 */
export function clearPath(from: Vec3, to: Vec3, blocked: Blocked): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const far = Math.hypot(dx, dy, dz);
  if (far < 1e-9) return true;

  const cell: Cell = {
    x: Math.floor(from.x / CELL),
    y: Math.floor(from.y / CELL),
    z: Math.floor(from.z / CELL),
  };
  const last = {
    x: Math.floor(to.x / CELL),
    y: Math.floor(to.y / CELL),
    z: Math.floor(to.z / CELL),
  };

  const step = { x: Math.sign(dx), y: Math.sign(dy), z: Math.sign(dz) };

  // 次の境目までの長さと、境目ひとつぶんの長さ（進む向きの単位で測る）
  const nextEdge = (pos: number, c: number, s: number): number => {
    if (s === 0) return Infinity;
    const edge = s > 0 ? (c + 1) * CELL : c * CELL;
    return edge - pos;
  };
  const tMax = {
    x: step.x === 0 ? Infinity : nextEdge(from.x, cell.x, step.x) / dx,
    y: step.y === 0 ? Infinity : nextEdge(from.y, cell.y, step.y) / dy,
    z: step.z === 0 ? Infinity : nextEdge(from.z, cell.z, step.z) / dz,
  };
  const tDelta = {
    x: step.x === 0 ? Infinity : CELL / Math.abs(dx),
    y: step.y === 0 ? Infinity : CELL / Math.abs(dy),
    z: step.z === 0 ? Infinity : CELL / Math.abs(dz),
  };

  for (let i = 0; i < MAX_STEPS; i++) {
    if (cell.x === last.x && cell.y === last.y && cell.z === last.z) return true;

    // いちばん近い境目を選ぶ。t は 0〜1 で、1 を越えたら着いている。
    // （下の「着いたら終わり」でたいてい先に抜けるが、
    //   角をちょうど通る時の丸め誤差への備えとして残してある）
    const axis: "x" | "y" | "z" =
      tMax.x <= tMax.y && tMax.x <= tMax.z ? "x" : tMax.y <= tMax.z ? "y" : "z";
    if (tMax[axis] > 1) return true;

    const next: Cell = { ...cell };
    next[axis] += step[axis];
    if (shut(blocked, cell, next, axis, step[axis] > 0)) return false;

    cell[axis] = next[axis];
    tMax[axis] += tDelta[axis];
  }
  return true;
}
