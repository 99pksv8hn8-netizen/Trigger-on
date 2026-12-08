import { it, expect } from "vitest";
import {
  BLADE, BLADE_ARC, SWING_MS, REAP, REAP_ARC, REAP_MS, REAP_BITE,
  inArc, canSwing, canReap,
} from "../../src/shared/reach";

// yaw 0 は -Z 向き（画面と同じ決まり）
const me = { x: 0, z: 0 };

it("目の前の近い相手には当たる", () => {
  expect(inArc(me, 0, { x: 0, z: -1.5 }, BLADE, BLADE_ARC)).toBe(true);
});

it("遠すぎると当たらない", () => {
  expect(inArc(me, 0, { x: 0, z: -(BLADE + 0.3) }, BLADE, BLADE_ARC)).toBe(false);
});

it("ちょうど刃の長さなら当たる", () => {
  expect(inArc(me, 0, { x: 0, z: -BLADE }, BLADE, BLADE_ARC)).toBe(true);
});

it("後ろには当たらない", () => {
  expect(inArc(me, 0, { x: 0, z: 1.2 }, BLADE, BLADE_ARC)).toBe(false);
});

it("真横には当たらない", () => {
  expect(inArc(me, 0, { x: 1.2, z: 0 }, BLADE, BLADE_ARC)).toBe(false);
});

it("少し斜めなら当たる", () => {
  expect(inArc(me, 0, { x: 0.5, z: -1.2 }, BLADE, BLADE_ARC)).toBe(true);
  expect(inArc(me, 0, { x: -0.5, z: -1.2 }, BLADE, BLADE_ARC)).toBe(true);
});

it("向きを変えればそちらに当たる", () => {
  expect(inArc(me, Math.PI / 2, { x: -1.5, z: 0 }, BLADE, BLADE_ARC)).toBe(true);
  expect(inArc(me, Math.PI / 2, { x: 1.5, z: 0 }, BLADE, BLADE_ARC)).toBe(false);
});

it("重なっていても当たる", () => {
  expect(inArc(me, 0, { x: 0, z: 0 }, BLADE, BLADE_ARC)).toBe(true);
});

it("連続では振れない", () => {
  expect(canSwing(0, SWING_MS - 1)).toBe(false);
  expect(canSwing(0, SWING_MS)).toBe(true);
});

it("一度も振っていなければ振れる", () => {
  expect(canSwing(null, 0)).toBe(true);
});

it("薙ぎ払いは普通の斬りより遠くまで届く", () => {
  expect(REAP).toBeGreaterThan(BLADE * 3);
});

it("薙ぎ払いは普通の斬りより横に広い", () => {
  expect(REAP_ARC).toBeGreaterThan(BLADE_ARC);
});

it("薙ぎ払いの範囲は同じ形で測れる", () => {
  expect(inArc(me, 0, { x: 0, z: -8 }, REAP, REAP_ARC)).toBe(true);
  expect(inArc(me, 0, { x: 0, z: -8 }, BLADE, BLADE_ARC)).toBe(false);
  expect(inArc(me, 0, { x: 0, z: 8 }, REAP, REAP_ARC)).toBe(false);
});

it("薙ぎ払いは普通の斬りより待たされる", () => {
  expect(REAP_MS).toBeGreaterThan(SWING_MS * 5);
});

it("薙ぎ払いは二発で退避する重さ", () => {
  expect(REAP_BITE * 2).toBeGreaterThanOrEqual(100);
  expect(REAP_BITE).toBeLessThan(100);
});

it("薙ぎ払いも連続では振れない", () => {
  expect(canReap(0, REAP_MS - 1)).toBe(false);
  expect(canReap(0, REAP_MS)).toBe(true);
  expect(canReap(null, 0)).toBe(true);
});
