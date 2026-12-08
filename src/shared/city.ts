import { CELL, HALF, type Cell, type Face } from "./grid";

/** 建物が建つ筋の幅（マス）。 */
export const BLOCK = 4;

/** 道の幅（マス）。CELL=3.2m なので 2 マスで約6.4m、ちょうど二車線。 */
export const ROAD = 2;

const PERIOD = BLOCK + ROAD;

/** 一棟。x,z は南西の角のマス、w,d は広さ、levels は階数。 */
export type Building = { x: number; z: number; w: number; d: number; levels: number };

function lane(v: number): number {
  return ((v % PERIOD) + PERIOD) % PERIOD;
}

/** この筋は道か。 */
export function onRoad(v: number): boolean {
  return lane(v) >= BLOCK;
}

/** 盤の中にある「建てられる筋」を拾う。 */
type Stripe = { start: number; len: number };

function stripes(): Stripe[] {
  const out: Stripe[] = [];
  let start: number | null = null;
  for (let v = -HALF; v < HALF; v++) {
    if (!onRoad(v)) {
      if (start === null) start = v;
    } else if (start !== null) {
      out.push({ start, len: v - start });
      start = null;
    }
  }
  if (start !== null) out.push({ start, len: HALF - start });
  return out;
}

/** 同じ入力なら必ず同じ数。乱数は使わない（サーバーと画面で街を一致させるため）。 */
function hash(a: number, b: number, salt: number): number {
  let h = (a * 73856093) ^ (b * 19349663) ^ (salt * 83492791);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

/** 一区画だけ空けて公園にする。街の真ん中を丸ごと空けると広すぎる。 */
function middle(s: Stripe): boolean {
  return s.start === 0;
}

/** 道のまん中を通る線の位置（m）。街灯も白線も出現位置もここを使う。 */
export function roadCentres(): number[] {
  const out: number[] = [];
  for (let v = -HALF; v < HALF; v++) {
    if (onRoad(v) && !onRoad(v - 1)) out.push((v + 1) * CELL);
  }
  return out;
}

/** 筋をさらに二マスずつの区画に割る。家が一軒ずつ建つ単位。 */
function lots(s: Stripe): Stripe[] {
  const out: Stripe[] = [];
  for (let v = s.start; v < s.start + s.len; v += 2) {
    out.push({ start: v, len: Math.min(2, s.start + s.len - v) });
  }
  return out;
}

/**
 * 街を作る。何度呼んでも同じ街。
 * 筋と筋のあいだは必ず道なので、建物が道をふさぐことはない。
 * ほとんどは二階建ての家。ときどき区画ひとつぶんの高い建物が建つ。
 */
export function cityOf(): Building[] {
  const xs = stripes();
  const zs = stripes();
  const out: Building[] = [];

  for (const sx of xs) {
    for (const sz of zs) {
      if (middle(sx) && middle(sz)) continue; // 中央広場

      // 一割くらいは区画まるごとの高い建物にする。これがマンションや高層ビル。
      if (sx.len >= 4 && sz.len >= 4 && hash(sx.start * 7, sz.start * 13, 11) % 100 < 26) {
        const r = hash(sx.start, sz.start, 6) % 100;
        out.push({
          x: sx.start, z: sz.start, w: sx.len, d: sz.len,
          levels: r < 35 ? 9 : r < 70 ? 7 : 5,
        });
        continue;
      }

      for (const lx of lots(sx)) {
        for (const lz of lots(sz)) {
          const h = hash(lx.start * 31 + lz.start, lz.start * 17 + lx.start, 7);
          if (h % 100 < 14) continue; // 空き地。街に隙間がないと息が詰まる。
          const r = (h >>> 8) % 100;
          const levels = r < 6 ? 5 : r < 22 ? 3 : 2;
          out.push({ x: lx.start, z: lz.start, w: lx.len, d: lz.len, levels });
        }
      }
    }
  }
  return out;
}

/** そのマスは建物の中か。屋根の高さ（y === levels）は中ではない。 */
export function inCity(city: Building[], cell: Cell): boolean {
  if (cell.y < 0) return false;
  for (const b of city) {
    if (
      cell.x >= b.x && cell.x < b.x + b.w &&
      cell.z >= b.z && cell.z < b.z + b.d &&
      cell.y < b.levels
    ) return true;
  }
  return false;
}

/**
 * 街の壁。面の片側だけが建物の中なら、そこが外壁になる。
 * floor は建物の屋根のときだけ塞がる。
 */
export function citySolid(city: Building[]): (cell: Cell, face: Face) => boolean {
  const filled = new Set<string>();
  for (const b of city) {
    for (let x = b.x; x < b.x + b.w; x++) {
      for (let z = b.z; z < b.z + b.d; z++) {
        for (let y = 0; y < b.levels; y++) filled.add(`${x},${y},${z}`);
      }
    }
  }
  const at = (x: number, y: number, z: number) => filled.has(`${x},${y},${z}`);

  return (cell, face) => {
    const { x, y, z } = cell;
    const here = at(x, y, z);
    switch (face) {
      case "n": return here !== at(x, y, z - 1);
      case "s": return here !== at(x, y, z + 1);
      case "w": return here !== at(x - 1, y, z);
      case "e": return here !== at(x + 1, y, z);
      case "floor": return !here && at(x, y - 1, z);
    }
  };
}
