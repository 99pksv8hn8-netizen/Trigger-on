import { it, expect } from "vitest";
import { RAMPART_WIDE, RAMPART_HIGH, RAMPART_COOL_MS, rampart, canRaise } from "../../src/shared/rampart";

const me = { x: 0, y: 0, z: 0 };

it("一度に立つ枚数は幅かける高さ", () => {
  expect(rampart(me, "n").length).toBe(RAMPART_WIDE * RAMPART_HIGH);
});

it("全部おなじ向きの面になる", () => {
  for (const p of rampart(me, "e")) expect(p.face).toBe("e");
});

it("北向きなら左右に広がる", () => {
  const xs = new Set(rampart(me, "n").map((p) => p.cell.x));
  expect([...xs].sort((a, b) => a - b)).toEqual([-1, 0, 1]);
  expect(new Set(rampart(me, "n").map((p) => p.cell.z))).toEqual(new Set([0]));
});

it("東向きなら前後に広がる", () => {
  const zs = new Set(rampart(me, "e").map((p) => p.cell.z));
  expect([...zs].sort((a, b) => a - b)).toEqual([-1, 0, 1]);
  expect(new Set(rampart(me, "e").map((p) => p.cell.x))).toEqual(new Set([0]));
});

it("自分の階から上に積む", () => {
  const ys = new Set(rampart({ x: 0, y: 3, z: 0 }, "n").map((p) => p.cell.y));
  expect([...ys].sort((a, b) => a - b)).toEqual([3, 4]);
});

it("床では立たない", () => {
  expect(rampart(me, "floor")).toEqual([]);
});

it("同じ場所が二度出てこない", () => {
  const keys = rampart(me, "w").map((p) => `${p.cell.x},${p.cell.y},${p.cell.z},${p.face}`);
  expect(new Set(keys).size).toBe(keys.length);
});

it("続けては立てられない", () => {
  expect(canRaise(0, RAMPART_COOL_MS - 1)).toBe(false);
  expect(canRaise(0, RAMPART_COOL_MS)).toBe(true);
  expect(canRaise(null, 0)).toBe(true);
});
