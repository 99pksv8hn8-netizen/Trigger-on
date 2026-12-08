import { it, expect } from "vitest";
import { slide, type Solid } from "../../src/client/move";
import { CELL } from "../../src/client/geom";
import type { Cell, Face } from "../../src/shared/grid";

/** 指定した面だけが塞がっている盤。 */
const wall = (...faces: [Cell, Face][]): Solid => {
  const set = new Set(faces.map(([c, f]) => `${c.x},${c.y},${c.z},${f}`));
  return (cell, face) => set.has(`${cell.x},${cell.y},${cell.z},${face}`);
};
const none: Solid = () => false;

const R = 0.42;

it("何も無ければそのまま進む", () => {
  expect(slide({ x: 1.6, z: 1.6 }, { x: 1, z: 0 }, none, R, 0)).toEqual({ x: 2.6, z: 1.6 });
});

it("北の壁は -Z 方向への進入を止める", () => {
  // セル(0,0,0) の北面 = z=0 の壁。北（-Z）へ歩いても抜けられない。
  const w = wall([{ x: 0, y: 0, z: 0 }, "n"]);
  const out = slide({ x: 1.6, z: 1.0 }, { x: 0, z: -2 }, w, R, 0);
  expect(out.z).toBeGreaterThanOrEqual(R - 0.001);
});

it("壁に沿って横には滑れる", () => {
  // 北の壁に向かって斜めに進むと、Z は止まるが X は進む
  const w = wall([{ x: 0, y: 0, z: 0 }, "n"]);
  const out = slide({ x: 1.6, z: 1.0 }, { x: 1, z: -2 }, w, R, 0);
  expect(out.x).toBeGreaterThan(1.6);
  expect(out.z).toBeGreaterThanOrEqual(R - 0.001);
});

it("壁の裏側からも止まる", () => {
  const w = wall([{ x: 0, y: 0, z: 0 }, "n"]);
  const out = slide({ x: 1.6, z: -1.0 }, { x: 0, z: 2 }, w, R, 0);
  expect(out.z).toBeLessThanOrEqual(-R + 0.001);
});

it("東の壁は +X 方向への進入を止める", () => {
  const w = wall([{ x: 0, y: 0, z: 0 }, "e"]);
  const out = slide({ x: 2.6, z: 1.6 }, { x: 2, z: 0 }, w, R, 0);
  expect(out.x).toBeLessThanOrEqual(CELL - R + 0.001);
});

it("別の階の壁は効かない", () => {
  const w = wall([{ x: 0, y: 3, z: 0 }, "n"]);
  expect(slide({ x: 1.6, z: 1.0 }, { x: 0, z: -2 }, w, R, 0).z).toBeLessThan(0);
});

it("自分が2階にいるなら2階の壁が効く", () => {
  const w = wall([{ x: 0, y: 2, z: 0 }, "n"]);
  const out = slide({ x: 1.6, z: 1.0 }, { x: 0, z: -2 }, w, R, 2);
  expect(out.z).toBeGreaterThanOrEqual(R - 0.001);
});

it("床は横移動を邪魔しない", () => {
  const w = wall([{ x: 0, y: 0, z: 0 }, "floor"]);
  expect(slide({ x: 1.6, z: 1.6 }, { x: 1, z: 0 }, w, R, 0)).toEqual({ x: 2.6, z: 1.6 });
});

it("動かないときは何も起きない", () => {
  const w = wall([{ x: 0, y: 0, z: 0 }, "n"]);
  expect(slide({ x: 1.6, z: 1.6 }, { x: 0, z: 0 }, w, R, 0)).toEqual({ x: 1.6, z: 1.6 });
});

it("壁で囲まれたマスの中では出られない", () => {
  const c = { x: 0, y: 0, z: 0 };
  const w = wall([c, "n"], [c, "s"], [c, "e"], [c, "w"]);
  for (const d of [{ x: 9, z: 0 }, { x: -9, z: 0 }, { x: 0, z: 9 }, { x: 0, z: -9 }]) {
    const out = slide({ x: 1.6, z: 1.6 }, d, w, R, 0);
    expect(out.x).toBeGreaterThan(R - 0.001);
    expect(out.x).toBeLessThan(CELL - R + 0.001);
    expect(out.z).toBeGreaterThan(R - 0.001);
    expect(out.z).toBeLessThan(CELL - R + 0.001);
  }
});
