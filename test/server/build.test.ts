import { it, expect } from "vitest";
import { HALF, type Cell, type Face } from "../../src/shared/grid";
import { canPlace, place, type Occupancy, type Piece } from "../../src/shared/build";

const H = HALF;
const p = (cell: Cell, face: Face, seat = 0, at = 0): Piece => ({ cell, face, seat, at });
const occ = (): Occupancy => new Map();

it("空いている面には置ける", () => {
  expect(place(occ(), p({ x: 0, y: 0, z: 0 }, "n"), H)).toEqual({ ok: true });
});

it("同じ面の二度目は taken", () => {
  const o = occ();
  place(o, p({ x: 0, y: 0, z: 0 }, "n", 1), H);
  expect(place(o, p({ x: 0, y: 0, z: 0 }, "n", 2), H)).toEqual({ ok: false, why: "taken" });
});

it("先に置いた人のものが残る", () => {
  const o = occ();
  place(o, p({ x: 0, y: 0, z: 0 }, "n", 1), H);
  place(o, p({ x: 0, y: 0, z: 0 }, "n", 2), H);
  expect([...o.values()][0]!.seat).toBe(1);
});

it("同じマスでも別の面なら置ける", () => {
  const o = occ();
  place(o, p({ x: 0, y: 0, z: 0 }, "n"), H);
  expect(place(o, p({ x: 0, y: 0, z: 0 }, "floor"), H)).toEqual({ ok: true });
  expect(place(o, p({ x: 0, y: 0, z: 0 }, "e"), H)).toEqual({ ok: true });
});

it("9階までは置けて 10階は too-high", () => {
  expect(place(occ(), p({ x: 0, y: 9, z: 0 }, "floor"), H)).toEqual({ ok: true });
  expect(place(occ(), p({ x: 0, y: 10, z: 0 }, "floor"), H)).toEqual({ ok: false, why: "too-high" });
});

it("地面より下は below-ground", () => {
  expect(place(occ(), p({ x: 0, y: -1, z: 0 }, "floor"), H)).toEqual({ ok: false, why: "below-ground" });
});

it("範囲外は out-of-bounds", () => {
  expect(place(occ(), p({ x: 16, y: 0, z: 0 }, "n"), H)).toEqual({ ok: false, why: "out-of-bounds" });
  expect(place(occ(), p({ x: -17, y: 0, z: 0 }, "n"), H)).toEqual({ ok: false, why: "out-of-bounds" });
  expect(place(occ(), p({ x: 0, y: 0, z: 16 }, "n"), H)).toEqual({ ok: false, why: "out-of-bounds" });
});

it("端のマスは置ける", () => {
  expect(place(occ(), p({ x: -16, y: 0, z: 15 }, "n"), H)).toEqual({ ok: true });
});

it("知らない面は bad-face", () => {
  expect(place(occ(), p({ x: 0, y: 0, z: 0 }, "up" as Face), H)).toEqual({ ok: false, why: "bad-face" });
});

it("整数でないマスは out-of-bounds", () => {
  expect(place(occ(), p({ x: 0.5, y: 0, z: 0 }, "n"), H)).toEqual({ ok: false, why: "out-of-bounds" });
  expect(place(occ(), p({ x: NaN, y: 0, z: 0 }, "n"), H)).toEqual({ ok: false, why: "out-of-bounds" });
  expect(place(occ(), p({ x: Infinity, y: 0, z: 0 }, "n"), H)).toEqual({ ok: false, why: "out-of-bounds" });
});

it("却下されたら occ は変わらない", () => {
  const o = occ();
  place(o, p({ x: 0, y: 99, z: 0 }, "floor"), H);
  expect(o.size).toBe(0);
});

it("canPlace は何も入れない", () => {
  const o = occ();
  expect(canPlace(o, { x: 0, y: 0, z: 0 }, "n", H)).toEqual({ ok: true });
  expect(o.size).toBe(0);
});
