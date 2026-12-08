import { it, expect } from "vitest";
import { surfacesAt } from "../../src/client/stand";
import { drop, jump } from "../../src/client/fall";
import { CELL, MAX_LEVEL } from "../../src/shared/grid";
import type { Building } from "../../src/shared/city";

const none = () => false;
const town: Building[] = [{ x: 0, z: 0, w: 2, d: 2, levels: 3 }];

it("どこでも地面はある", () => {
  expect(surfacesAt(100, 100, [], none)).toContain(0);
});

it("建物の上は屋根の高さに乗れる", () => {
  const h = surfacesAt(CELL * 0.5, CELL * 0.5, town, none);
  expect(h).toContain(3 * CELL);
});

it("建物の外では屋根は出てこない", () => {
  expect(surfacesAt(CELL * 5, CELL * 5, town, none)).toEqual([0]);
});

it("建てた床に乗れる", () => {
  const floors = (c: { x: number; y: number; z: number }) => c.x === 1 && c.z === 1 && c.y === 2;
  const h = surfacesAt(CELL * 1.5, CELL * 1.5, [], floors);
  expect(h).toContain(2 * CELL);
  expect(h).toContain(0);
});

it("同じ柱の床だけ見る", () => {
  const floors = (c: { x: number; y: number; z: number }) => c.x === 9 && c.z === 9 && c.y === 2;
  expect(surfacesAt(CELL * 1.5, CELL * 1.5, [], floors)).toEqual([0]);
});

it("階の上限までしか見ない", () => {
  const floors = () => true;
  const h = surfacesAt(0, 0, [], floors);
  expect(Math.max(...h)).toBe((MAX_LEVEL - 1) * CELL);
});

it("高い順に並んでいない必要はないが、重なりは出さない", () => {
  const floors = (c: { x: number; y: number; z: number }) => c.y === 3;
  const tall: Building[] = [{ x: 0, z: 0, w: 1, d: 1, levels: 3 }];
  const h = surfacesAt(CELL * 0.5, CELL * 0.5, tall, floors);
  expect(h.filter((v) => v === 3 * CELL).length).toBe(1);
});

it("屋根から踏み出すと地面まで落ちる", () => {
  const roof: Building[] = [{ x: 0, z: 0, w: 1, d: 1, levels: 2 }];
  // 屋根の上に立っている
  let v = { y: 2 * CELL, vy: 0, ground: true };
  v = drop(v, 1 / 60, surfacesAt(CELL * 0.5, CELL * 0.5, roof, none));
  expect(v.y).toBe(2 * CELL);

  // 一歩外へ出る
  for (let i = 0; i < 120; i++) {
    v = drop(v, 1 / 60, surfacesAt(CELL * 1.5, CELL * 0.5, roof, none));
  }
  expect(v.y).toBe(0);
  expect(v.ground).toBe(true);
});

it("一跳びで一階ぶん上がれる。二階の屋根には届かない", () => {
  let v = jump({ y: 0, vy: 0, ground: true });
  let top = 0;
  for (let i = 0; i < 240; i++) {
    v = drop(v, 1 / 60, [0]);
    top = Math.max(top, v.y);
  }
  expect(top).toBeGreaterThan(CELL);      // 建てた床に乗れる
  expect(top).toBeLessThan(2 * CELL);     // 屋根までは一跳びでは届かない
  expect(v.y).toBe(0);
});

it("跳んで、建てた床に乗れる", () => {
  const floors = (c: { x: number; y: number; z: number }) => c.y === 1;
  const heights = surfacesAt(0, 0, [], floors);
  let v = jump({ y: 0, vy: 0, ground: true });
  for (let i = 0; i < 240; i++) v = drop(v, 1 / 60, heights);
  expect(v.y).toBe(CELL);
  expect(v.ground).toBe(true);
});

it("空にいる時間は一秒より短い", () => {
  let v = jump({ y: 0, vy: 0, ground: true });
  let n = 0;
  while (!v.ground && n < 600) { v = drop(v, 1 / 120, [0]); n++; }
  expect(n / 120).toBeLessThan(1);
});
