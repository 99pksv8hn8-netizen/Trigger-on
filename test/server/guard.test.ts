import { it, expect } from "vitest";
import {
  SHIELD_MS, SHIELD_COOL_MS, SHIELD_ARC, canGuard, guardOf, guards,
} from "../../src/shared/guard";

const me = { x: 0, z: 0 };
// yaw 0 は -Z を向く。正面は -Z 側。
const front = { x: 0, z: -2 };
const back = { x: 0, z: 2 };

it("出したては前を守る", () => {
  const g = guardOf(0, 1000);
  expect(guards(g, me, front, 1000)).toBe(true);
});

it("後ろからは守れない", () => {
  expect(guards(guardOf(0, 1000), me, back, 1000)).toBe(false);
});

it("真横も守れない", () => {
  expect(guards(guardOf(0, 1000), me, { x: 2, z: 0 }, 1000)).toBe(false);
});

it("斜め前なら守れる", () => {
  expect(guards(guardOf(0, 1000), me, { x: 1, z: -1.6 }, 1000)).toBe(true);
});

it("時間が切れたら守れない", () => {
  const g = guardOf(0, 1000);
  expect(guards(g, me, front, 1000 + SHIELD_MS - 1)).toBe(true);
  expect(guards(g, me, front, 1000 + SHIELD_MS)).toBe(false);
});

it("出していなければ守れない", () => {
  expect(guards(null, me, front, 1000)).toBe(false);
});

it("向いた方向に出る", () => {
  const g = guardOf(Math.PI / 2, 0); // -X を向く
  expect(guards(g, me, { x: -2, z: 0 }, 0)).toBe(true);
  expect(guards(g, me, { x: 2, z: 0 }, 0)).toBe(false);
});

it("重なっている相手からは守れない（抜かれる）", () => {
  expect(guards(guardOf(0, 0), me, { x: 0, z: 0 }, 0)).toBe(false);
});

it("続けては出せない", () => {
  expect(canGuard(0, SHIELD_COOL_MS - 1)).toBe(false);
  expect(canGuard(0, SHIELD_COOL_MS)).toBe(true);
  expect(canGuard(null, 0)).toBe(true);
});

it("守れる角度は半周より狭い", () => {
  expect(SHIELD_ARC).toBeLessThan(Math.PI / 2);
  expect(SHIELD_ARC).toBeGreaterThan(Math.PI / 6);
});

it("出ている時間より次までのほうが長い", () => {
  expect(SHIELD_MS).toBeLessThan(SHIELD_COOL_MS);
});
