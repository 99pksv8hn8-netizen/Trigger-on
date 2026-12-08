import { it, expect } from "vitest";
import { clearPath } from "../../src/shared/ray";
import { CELL, type Cell, type Face } from "../../src/shared/grid";

const nothing = () => false;
/** 指定のマスの指定の面だけが壁。 */
const only = (x: number, y: number, z: number, f: Face) =>
  (c: Cell, face: Face) => c.x === x && c.y === y && c.z === z && face === f;

// マス 0 の真ん中は CELL*0.5
const m = CELL * 0.5;

it("何も無ければ届く", () => {
  expect(clearPath({ x: m, y: 1.5, z: m }, { x: m + CELL * 4, y: 1.5, z: m }, nothing)).toBe(true);
});

it("同じ場所なら届く", () => {
  expect(clearPath({ x: m, y: 1, z: m }, { x: m, y: 1, z: m }, nothing)).toBe(true);
});

it("目の前の壁に遮られる", () => {
  // マス0 の東面を塞ぐ。東（+X）へ進むと越えられない。
  const wall = only(0, 0, 0, "e");
  expect(clearPath({ x: m, y: 1.5, z: m }, { x: m + CELL * 2, y: 1.5, z: m }, wall)).toBe(false);
});

it("隣のマスの西面でも遮られる（同じ境目）", () => {
  const wall = only(1, 0, 0, "w");
  expect(clearPath({ x: m, y: 1.5, z: m }, { x: m + CELL * 2, y: 1.5, z: m }, wall)).toBe(false);
});

it("逆向きでも同じ境目で遮られる", () => {
  const wall = only(0, 0, 0, "e");
  expect(clearPath({ x: m + CELL * 2, y: 1.5, z: m }, { x: m, y: 1.5, z: m }, wall)).toBe(false);
});

it("壁の手前までなら届く", () => {
  const wall = only(1, 0, 0, "e");
  expect(clearPath({ x: m, y: 1.5, z: m }, { x: m + CELL, y: 1.5, z: m }, wall)).toBe(true);
});

it("別の階の壁には遮られない", () => {
  const wall = only(0, 3, 0, "e");
  expect(clearPath({ x: m, y: 1.5, z: m }, { x: m + CELL * 2, y: 1.5, z: m }, wall)).toBe(true);
});

it("南北の壁も同じように遮る", () => {
  const wall = only(0, 0, 0, "s");
  expect(clearPath({ x: m, y: 1.5, z: m }, { x: m, y: 1.5, z: m + CELL * 2 }, wall)).toBe(false);
  expect(clearPath({ x: m, y: 1.5, z: m }, { x: m, y: 1.5, z: m - CELL * 2 }, wall)).toBe(true);
});

it("床は上下を遮る", () => {
  const floor = only(0, 2, 0, "floor");
  expect(clearPath({ x: m, y: 1.5, z: m }, { x: m, y: CELL * 3, z: m }, floor)).toBe(false);
  expect(clearPath({ x: m, y: CELL * 3, z: m }, { x: m, y: 1.5, z: m }, floor)).toBe(false);
});

it("斜めでも壁をすり抜けない", () => {
  const wall = only(0, 0, 0, "e");
  expect(clearPath({ x: m, y: 1.5, z: m }, { x: m + CELL * 2, y: 1.5, z: m + CELL * 0.3 }, wall)).toBe(false);
});

it("壁の横を回り込む道筋なら届く", () => {
  // マス0 の東面だけを塞ぐ。南隣（z+1）の境目は空いている。
  const wall = only(0, 0, 0, "e");
  expect(clearPath({ x: m, y: 1.5, z: m + CELL }, { x: m + CELL * 2, y: 1.5, z: m + CELL }, wall)).toBe(true);
});

it("とても遠くても何も無ければ届く", () => {
  expect(clearPath({ x: 0, y: 2, z: 0 }, { x: 100, y: 2, z: 100 }, nothing)).toBe(true);
});
