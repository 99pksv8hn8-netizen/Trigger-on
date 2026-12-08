import { it, expect } from "vitest";
import { GRAVITY, JUMP_V, TERMINAL, drop, jump } from "../../src/client/fall";

const air = (y: number, vy = 0) => ({ y, vy, ground: false });

it("何も無ければ落ちる", () => {
  const v = drop(air(10), 0.1, []);
  expect(v.vy).toBeCloseTo(-GRAVITY * 0.1, 6);
  expect(v.y).toBeLessThan(10);
  expect(v.ground).toBe(false);
});

it("地面に着いたら止まる", () => {
  const v = drop(air(0.2, -5), 0.1, [0]);
  expect(v.y).toBe(0);
  expect(v.vy).toBe(0);
  expect(v.ground).toBe(true);
});

it("地面の上では落ち続けない", () => {
  let v = { y: 0, vy: 0, ground: true };
  for (let i = 0; i < 20; i++) v = drop(v, 1 / 60, [0]);
  expect(v.y).toBe(0);
  expect(v.ground).toBe(true);
});

it("屋根に乗れる", () => {
  const v = drop(air(6.6, -4), 0.1, [0, 6.4]);
  expect(v.y).toBe(6.4);
  expect(v.ground).toBe(true);
});

it("足より上の面には乗らない。まだ落ちている途中", () => {
  const v = drop(air(1, -1), 0.05, [0, 6.4]);
  expect(v.ground).toBe(false);
  expect(v.y).toBeLessThan(1);
  expect(v.y).toBeGreaterThan(0);
});

it("一番高い足場に乗る", () => {
  const v = drop(air(9.8, -6), 0.1, [0, 3.2, 6.4, 9.6]);
  expect(v.y).toBe(9.6);
});

it("跳ぶのは地面にいるときだけ", () => {
  expect(jump({ y: 0, vy: 0, ground: true }).vy).toBe(JUMP_V);
  expect(jump(air(3, -2)).vy).toBe(-2);
});

it("跳んだ直後は地面から離れる", () => {
  expect(jump({ y: 0, vy: 0, ground: true }).ground).toBe(false);
});

it("上がっている途中は床をすり抜ける（下から乗れるように）", () => {
  const v = drop({ y: 3.0, vy: 10, ground: false }, 0.1, [0, 3.2]);
  expect(v.y).toBeGreaterThan(3.2);
  expect(v.ground).toBe(false);
});

it("落ちる速さには限りがある", () => {
  let v = air(1000, -TERMINAL);
  v = drop(v, 1, []);
  expect(v.vy).toBe(-TERMINAL);
});

it("またいだぶんは飛び越さない。速く落ちても床で止まる", () => {
  const v = drop(air(3.3, -30), 0.1, [0, 3.2]);
  expect(v.y).toBe(3.2);
  expect(v.ground).toBe(true);
});
