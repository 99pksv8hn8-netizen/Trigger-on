import { CELL, MAX_LEVEL, type Cell } from "../shared/grid";
import type { Building } from "../shared/city";

/**
 * その場所で足を乗せられる面の高さを並べる。
 * 地面、街の建物の屋根、自分たちが建てた床。
 */
export function surfacesAt(
  x: number,
  z: number,
  city: Building[],
  hasFloor: (cell: Cell) => boolean,
): number[] {
  const cx = Math.floor(x / CELL);
  const cz = Math.floor(z / CELL);
  const out = new Set<number>([0]);

  for (const b of city) {
    if (cx >= b.x && cx < b.x + b.w && cz >= b.z && cz < b.z + b.d) {
      out.add(b.levels * CELL);
    }
  }

  for (let y = 1; y < MAX_LEVEL; y++) {
    if (hasFloor({ x: cx, y, z: cz })) out.add(y * CELL);
  }

  return [...out];
}
