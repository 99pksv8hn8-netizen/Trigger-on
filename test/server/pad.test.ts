import { it, expect } from "vitest";
import { PAD_COOL_MS, PAD_LIFE_MS, PAD_LIFT, PAD_REACH, onPad, livePads, type Pad } from "../../src/shared/pad";
import { CELL } from "../../src/shared/grid";
import { JUMP_V } from "../../src/client/fall";

const pad = (x: number, z: number, y = 0, born = 0): Pad => ({ id: 1, seat: 0, x, y, z, born });

it("板の上に立てば踏んだことになる", () => {
  expect(onPad([pad(0, 0)], { x: 0, y: 0, z: 0 }, 0)).not.toBe(null);
});

it("少し横でも踏める", () => {
  expect(onPad([pad(0, 0)], { x: PAD_REACH * 0.8, y: 0, z: 0 }, 0)).not.toBe(null);
});

it("離れていれば踏まない", () => {
  expect(onPad([pad(0, 0)], { x: PAD_REACH + 0.5, y: 0, z: 0 }, 0)).toBe(null);
});

it("高さが違えば踏まない", () => {
  expect(onPad([pad(0, 0)], { x: 0, y: CELL * 2, z: 0 }, 0)).toBe(null);
});

it("寿命の切れた板は踏めない", () => {
  expect(onPad([pad(0, 0, 0, 0)], { x: 0, y: 0, z: 0 }, PAD_LIFE_MS + 1)).toBe(null);
});

it("寿命の切れた板は消える", () => {
  const pads = [pad(0, 0, 0, 0), { ...pad(5, 5, 0, 9000), id: 2 }];
  const live = livePads(pads, PAD_LIFE_MS + 1);
  expect(live.map((p) => p.id)).toEqual([2]);
});

it("跳ぶ力は普通のジャンプより強い", () => {
  expect(PAD_LIFT).toBeGreaterThan(JUMP_V);
});

it("二階建ての屋根より上まで上がる", () => {
  // 上がる高さ = 初速の二乗 ÷ (2 × 重力)。重力は 40。
  expect((PAD_LIFT * PAD_LIFT) / (2 * 40)).toBeGreaterThan(CELL * 2);
});

it("続けては置けない", () => {
  expect(PAD_COOL_MS).toBeGreaterThan(1000);
});
