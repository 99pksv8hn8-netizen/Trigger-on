import { it, expect } from "vitest";
import { CELL, THICK, faceBox } from "../../src/client/geom";

const C0 = { x: 0, y: 0, z: 0 };

it("床はマスの底にあり、水平に広い", () => {
  expect(faceBox(C0, "floor")).toEqual({
    pos: { x: 1.6, y: 0, z: 1.6 },
    size: { x: CELL, y: THICK, z: CELL },
  });
});

it("北の壁は -Z 側にあり、Z だけ薄い", () => {
  expect(faceBox(C0, "n")).toEqual({
    pos: { x: 1.6, y: 1.6, z: 0 },
    size: { x: CELL, y: CELL, z: THICK },
  });
});

it("南の壁は +Z 側", () => {
  expect(faceBox(C0, "s").pos).toEqual({ x: 1.6, y: 1.6, z: 3.2 });
});

it("東の壁は +X 側にあり、X だけ薄い", () => {
  expect(faceBox(C0, "e")).toEqual({
    pos: { x: 3.2, y: 1.6, z: 1.6 },
    size: { x: THICK, y: CELL, z: CELL },
  });
});

it("西の壁は -X 側", () => {
  expect(faceBox(C0, "w").pos).toEqual({ x: 0, y: 1.6, z: 1.6 });
});

it("階が上がると高さだけ上がる", () => {
  const a = faceBox({ x: 0, y: 0, z: 0 }, "floor");
  const b = faceBox({ x: 0, y: 3, z: 0 }, "floor");
  expect(b.pos.y - a.pos.y).toBe(3 * CELL);
  expect(b.pos.x).toBe(a.pos.x);
  expect(b.pos.z).toBe(a.pos.z);
});

it("隣り合うマスの壁は同じ場所に来ない", () => {
  const north = faceBox({ x: 0, y: 0, z: 0 }, "n");
  const southOfNeighbour = faceBox({ x: 0, y: 0, z: -1 }, "s");
  expect(north.pos).toEqual(southOfNeighbour.pos);
});

it("負のマスでも中心は半マスずれる", () => {
  expect(faceBox({ x: -1, y: 0, z: -1 }, "floor").pos).toEqual({ x: -1.6, y: 0, z: -1.6 });
});
