import { it, expect } from "vitest";
import { onRay, BODY_H, type Mark } from "../../src/shared/aim";

const o = { x: 0, y: 1.5, z: 0 };
const fwd = { x: 0, y: 0, z: -1 };          // -Z 向き
/** y は足元の高さ。 */
const mark = (seat: number, x: number, z: number, y = 0): Mark => ({ seat, x, y, z });

it("まっすぐ前の相手に当たる", () => {
  expect(onRay(o, fwd, [mark(3, 0, -10)], 50, 0.6, () => true)?.seat).toBe(3);
});

it("誰もいなければ当たらない", () => {
  expect(onRay(o, fwd, [], 50, 0.6, () => true)).toBe(null);
});

it("後ろの相手には当たらない", () => {
  expect(onRay(o, fwd, [mark(3, 0, 10)], 50, 0.6, () => true)).toBe(null);
});

it("射程の外には当たらない", () => {
  expect(onRay(o, fwd, [mark(3, 0, -60)], 50, 0.6, () => true)).toBe(null);
});

it("少し横にずれていても、太さの内なら当たる", () => {
  expect(onRay(o, fwd, [mark(3, 0.4, -10)], 50, 0.6, () => true)?.seat).toBe(3);
});

it("太さの外なら当たらない", () => {
  expect(onRay(o, fwd, [mark(3, 1.4, -10)], 50, 0.6, () => true)).toBe(null);
});

it("手前の相手に当たる", () => {
  const hit = onRay(o, fwd, [mark(1, 0, -30), mark(2, 0, -8)], 50, 0.6, () => true);
  expect(hit?.seat).toBe(2);
});

it("壁に遮られていれば当たらない", () => {
  expect(onRay(o, fwd, [mark(3, 0, -10)], 50, 0.6, () => false)).toBe(null);
});

it("遮られている相手は飛ばして、その奥の見えている相手に当たる", () => {
  const seen = (m: Mark) => m.seat !== 2;
  const hit = onRay(o, fwd, [mark(1, 0, -30), mark(2, 0, -8)], 50, 0.6, seen);
  expect(hit?.seat).toBe(1);
});

it("当たった場所と距離も返す", () => {
  const hit = onRay(o, fwd, [mark(3, 0, -10)], 50, 0.6, () => true);
  expect(hit?.far).toBeCloseTo(10, 1);
  expect(hit?.at.z).toBeCloseTo(-10, 1);
  expect(hit?.at.y).toBeCloseTo(1.5, 1);
});

it("屋根の上の相手も狙える", () => {
  const up = { x: 0, y: 0.6, z: -0.8 };
  // 8m 先、6.4m（二階建ての屋根）の高さに立っている
  expect(onRay(o, up, [mark(3, 0, -8, 6.4)], 50, 0.6, () => true)?.seat).toBe(3);
});

it("屋根の上から撃ち下ろせる", () => {
  const high = { x: 0, y: 6.4 + 1.7, z: 0 };
  const down = { x: 0, y: -0.5, z: -1 };
  expect(onRay(high, down, [mark(3, 0, -12)], 50, 0.6, () => true)?.seat).toBe(3);
});

it("頭の上をかすめただけなら当たらない", () => {
  expect(onRay(o, fwd, [mark(3, 0, -10, -3)], 50, 0.6, () => true)).toBe(null);
});

it("体の高さぶんの縦幅がある", () => {
  expect(BODY_H).toBeGreaterThan(1.5);
});

it("並び順に関わらず、いつも手前の相手に当たる", () => {
  // 手前を先に渡しても、奥に上書きされない
  const hit = onRay(o, fwd, [mark(2, 0, -8), mark(1, 0, -30)], 50, 0.6, () => true);
  expect(hit?.seat).toBe(2);
});
