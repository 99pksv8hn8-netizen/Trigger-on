import { it, expect } from "vitest";
import {
  BULLET_SPEED, BULLET_TURN, BULLET_LIFE_MS, BULLET_RADIUS,
} from "../../src/shared/shot";
import { fly, aimAt, type Bullet } from "../../src/shared/bullet";

const b = (over: Partial<Bullet> = {}): Bullet => ({
  id: 1, seat: 0, x: 0, y: 1.5, z: 0,
  dx: 0, dy: 0, dz: -1, born: 0, ...over,
});

it("まっすぐ飛ぶ", () => {
  const n = fly(b(), 0.5, null);
  expect(n.z).toBeCloseTo(-BULLET_SPEED * 0.5, 4);
  expect(n.x).toBeCloseTo(0, 6);
});

it("向きは長さ1のまま", () => {
  const n = fly(b({ dx: 0.3, dy: 0.2, dz: -0.9 }), 0.2, null);
  expect(Math.hypot(n.dx, n.dy, n.dz)).toBeCloseTo(1, 6);
});

it("追う相手がいれば、そちらへ曲がる", () => {
  // 右前にいる相手
  const target = { x: 10, y: 1.5, z: -10 };
  const n = fly(b(), 0.3, target);
  expect(n.dx).toBeGreaterThan(0);          // 右へ向きが寄った
  expect(Math.hypot(n.dx, n.dy, n.dz)).toBeCloseTo(1, 6);
});

it("曲がっても向きは行き過ぎない", () => {
  const target = { x: 0, y: 1.5, z: 10 };   // 真後ろ
  let cur = b();
  for (let i = 0; i < 200; i++) cur = fly(cur, 1 / 60, target);
  expect(Math.hypot(cur.dx, cur.dy, cur.dz)).toBeCloseTo(1, 4);
});

/** 寿命のあいだに、相手の太さの内まで近づけたか。 */
function reaches(target: { x: number; y: number; z: number }, chase: boolean): boolean {
  let cur = b();
  const steps = Math.round((BULLET_LIFE_MS / 1000) * 60);
  for (let i = 0; i < steps; i++) {
    cur = fly(cur, 1 / 60, chase ? target : null);
    if (Math.hypot(cur.x - target.x, cur.y - target.y, cur.z - target.z) <= BULLET_RADIUS) return true;
  }
  return false;
}

it("真正面でない相手にも、曲がって当たる", () => {
  // まっすぐ -Z に撃つ。相手は右前。
  expect(reaches({ x: 6, y: 1.5, z: -10 }, true)).toBe(true);
});

it("曲がらなければ同じ相手には当たらない", () => {
  expect(reaches({ x: 6, y: 1.5, z: -10 }, false)).toBe(false);
});

it("上にいる相手にも曲がる", () => {
  expect(reaches({ x: 0, y: 7.5, z: -12 }, true)).toBe(true);
});

it("真横の相手は狙いに入らない（避けられる余地を残す）", () => {
  // 撃つ向きから 80 度以上ずれている相手は、そもそも追う相手に選ばれない
  expect(aimAt({ x: 0, y: 1.5, z: 0 }, { x: 0, y: 0, z: -1 }, [
    { seat: 1, x: 14, y: 0, z: -2 },
  ])).toBe(null);
});

it("追い越されたらもう曲がらない。避けきれば当たらない", () => {
  // 弾の真後ろにいる相手は追えない
  let cur = b({ x: 0, y: 1.5, z: -20 });
  const behind = { x: 0, y: 1.5, z: 0 };
  const before = cur.dz;
  for (let i = 0; i < 30; i++) cur = fly(cur, 1 / 60, behind);
  expect(cur.dz).toBeCloseTo(before, 6);
  expect(cur.z).toBeLessThan(-20);
});

it("曲がる強さは決め打ちの値を使う", () => {
  expect(BULLET_TURN).toBeGreaterThan(0);
});

it("追う相手を選ぶ：前にいて、近いほう", () => {
  const from = { x: 0, y: 1.5, z: 0 };
  const dir = { x: 0, y: 0, z: -1 };
  const marks = [
    { seat: 1, x: 0, y: 0, z: -30 },
    { seat: 2, x: 2, y: 0, z: -10 },
  ];
  expect(aimAt(from, dir, marks)?.seat).toBe(2);
});

it("後ろにいる相手は追わない", () => {
  const from = { x: 0, y: 1.5, z: 0 };
  const dir = { x: 0, y: 0, z: -1 };
  expect(aimAt(from, dir, [{ seat: 1, x: 0, y: 0, z: 10 }])).toBe(null);
});

it("真横に大きく外れた相手は追わない", () => {
  const from = { x: 0, y: 1.5, z: 0 };
  const dir = { x: 0, y: 0, z: -1 };
  expect(aimAt(from, dir, [{ seat: 1, x: 30, y: 0, z: -2 }])).toBe(null);
});

it("遠すぎる相手は追わない", () => {
  const from = { x: 0, y: 1.5, z: 0 };
  const dir = { x: 0, y: 0, z: -1 };
  expect(aimAt(from, dir, [{ seat: 1, x: 0, y: 0, z: -200 }])).toBe(null);
});

it("誰もいなければ追わない", () => {
  expect(aimAt({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: -1 }, [])).toBe(null);
});
