import { MAX_LEVEL, isFace, keyOf, type Cell, type Face } from "./grid";
import { inCity, type Building } from "./city";

/** 盤に置かれた一枚。seat は誰が建てたか、at は建てた人の時計での時刻。 */
export type Piece = { cell: Cell; face: Face; seat: number; at: number };

/** key（grid.keyOf）から一枚への対応。 */
export type Occupancy = Map<string, Piece>;

export type Why = "taken" | "too-high" | "below-ground" | "out-of-bounds" | "bad-face" | "in-city" | "downed";

export type PlaceResult = { ok: true } | { ok: false; why: Why };

const OK: PlaceResult = { ok: true };
const no = (why: Why): PlaceResult => ({ ok: false, why });

const isCellInt = (v: number) => Number.isInteger(v);

/**
 * 置けるかどうかだけを見る。盤は変えない。
 * city を渡すと、街の建物の中には置けなくなる。屋根の上は置ける。
 */
export function canPlace(
  occ: Occupancy,
  cell: Cell,
  face: Face,
  half: number,
  city?: Building[],
): PlaceResult {
  if (!isFace(face)) return no("bad-face");
  if (!isCellInt(cell.x) || !isCellInt(cell.y) || !isCellInt(cell.z)) return no("out-of-bounds");
  if (cell.y < 0) return no("below-ground");
  if (cell.y >= MAX_LEVEL) return no("too-high");
  if (cell.x < -half || cell.x >= half) return no("out-of-bounds");
  if (cell.z < -half || cell.z >= half) return no("out-of-bounds");
  if (city && inCity(city, cell)) return no("in-city");
  if (occ.has(keyOf(cell, face))) return no("taken");
  return OK;
}

/** 置けるなら盤に入れる。却下のときは盤を一切変えない。 */
export function place(occ: Occupancy, p: Piece, half: number, city?: Building[]): PlaceResult {
  const r = canPlace(occ, p.cell, p.face, half, city);
  if (!r.ok) return r;
  occ.set(keyOf(p.cell, p.face), p);
  return OK;
}
