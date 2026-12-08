import type { Cell, Face } from "./grid";

/**
 * 壁起こし。目の前に壁が一度にせり上がる。
 * 一枚ずつ建てるのと同じ仕組みを使うので、
 * 街の中には立たないし、すでにある壁とも取り合いになる（判定は place が持つ）。
 */

/** 横に何マスぶん。 */
export const RAMPART_WIDE = 3;

/** 縦に何階ぶん。 */
export const RAMPART_HIGH = 2;

/** 次に立てられるまで（ミリ秒）。 */
export const RAMPART_COOL_MS = 5000;

export type Spot = { cell: Cell; face: Face };

export function canRaise(last: number | null, now: number): boolean {
  return last === null || now - last >= RAMPART_COOL_MS;
}

/**
 * 立てる場所を並べる。face は自分のいるマスのどちら側か。
 * 南北の壁なら東西に、東西の壁なら南北に広がる。
 */
export function rampart(at: Cell, face: Face): Spot[] {
  if (face === "floor") return [];
  const sideways = face === "n" || face === "s";
  const out: Spot[] = [];
  const half = (RAMPART_WIDE - 1) / 2;

  for (let i = -half; i <= half; i++) {
    for (let h = 0; h < RAMPART_HIGH; h++) {
      out.push({
        cell: {
          x: at.x + (sideways ? i : 0),
          y: at.y + h,
          z: at.z + (sideways ? 0 : i),
        },
        face,
      });
    }
  }
  return out;
}
