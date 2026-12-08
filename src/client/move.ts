import type { Cell, Face } from "../shared/grid";
import { CELL } from "./geom";

/** そのマスのその面が塞がっているか。 */
export type Solid = (cell: Cell, face: Face) => boolean;

export type Pos2 = { x: number; z: number };

const idx = (v: number) => Math.floor(v / CELL);

/**
 * 面は隣り合うマスで共有される。
 * セル(0,0,0)の南面と、セル(0,0,1)の北面は同じ板。
 * どちらで置かれていても止まらないといけないので、両方を見る。
 */
function wallAtZ(plane: number, xLo: number, xHi: number, level: number, solid: Solid): boolean {
  const k = Math.round(plane / CELL);
  for (let cx = idx(xLo); cx <= idx(xHi); cx++) {
    if (solid({ x: cx, y: level, z: k }, "n")) return true;
    if (solid({ x: cx, y: level, z: k - 1 }, "s")) return true;
  }
  return false;
}

function wallAtX(plane: number, zLo: number, zHi: number, level: number, solid: Solid): boolean {
  const k = Math.round(plane / CELL);
  for (let cz = idx(zLo); cz <= idx(zHi); cz++) {
    if (solid({ x: k, y: level, z: cz }, "w")) return true;
    if (solid({ x: k - 1, y: level, z: cz }, "e")) return true;
  }
  return false;
}

/**
 * 一つの軸だけ進める。途中の面を順に見て、最初に塞がっている所で止める。
 * 体は半径 r の円として扱うので、面にめり込まず手前で止まる。
 */
function sweep(from: number, to: number, r: number, blocked: (plane: number) => boolean): number {
  if (to === from) return from;

  if (to > from) {
    const lead0 = from + r;
    const lead1 = to + r;
    for (let k = Math.floor(lead0 / CELL) + 1; k * CELL <= lead1; k++) {
      if (blocked(k * CELL)) return k * CELL - r;
    }
    return to;
  }

  const lead0 = from - r;
  const lead1 = to - r;
  for (let k = Math.ceil(lead0 / CELL) - 1; k * CELL >= lead1; k--) {
    if (blocked(k * CELL)) return k * CELL + r;
  }
  return to;
}

/**
 * 壁に当たったら止まり、当たった壁に沿っては滑る。
 *
 * 軸ごとに別々に進めるのがこつ。まとめて進めると、斜めに壁へ当たったとき
 * その場に貼り付いて動けなくなる。X を先に進めてから Z を進めると、
 * 片方が止まってももう片方は生きるので、壁ぞいに走れる。
 */
export function slide(pos: Pos2, delta: Pos2, solid: Solid, radius: number, level: number): Pos2 {
  const x = sweep(pos.x, pos.x + delta.x, radius, (plane) =>
    wallAtX(plane, pos.z - radius, pos.z + radius, level, solid));

  const z = sweep(pos.z, pos.z + delta.z, radius, (plane) =>
    wallAtZ(plane, x - radius, x + radius, level, solid));

  return { x, z };
}
