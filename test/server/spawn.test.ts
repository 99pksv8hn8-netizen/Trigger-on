import { it, expect } from "vitest";
import { spawnOf, SLOTS } from "../../src/shared/spawn";
import { cityOf, inCity, onRoad } from "../../src/shared/city";
import { CELL, HALF, cellOf } from "../../src/shared/grid";

const city = cityOf();

it("席が違えば立ち位置も違う", () => {
  const seen = new Set<string>();
  for (let s = 0; s < SLOTS; s++) {
    const p = spawnOf(s);
    seen.add(`${p.x.toFixed(3)},${p.z.toFixed(3)}`);
  }
  expect(seen.size).toBe(SLOTS);
});

it("降りるのは道の上。建物の中には絶対に出ない", () => {
  for (let s = 0; s < SLOTS; s++) {
    const p = spawnOf(s);
    const c = cellOf(p.x, 0, p.z);
    expect(inCity(city, c)).toBe(false);
    expect(onRoad(c.x) || onRoad(c.z)).toBe(true);
  }
});

it("盤の中に収まる", () => {
  for (let s = 0; s < SLOTS; s++) {
    const p = spawnOf(s);
    expect(Math.abs(p.x)).toBeLessThan(HALF * CELL);
    expect(Math.abs(p.z)).toBeLessThan(HALF * CELL);
  }
});

it("街の真ん中を向いている", () => {
  for (let s = 0; s < SLOTS; s++) {
    const p = spawnOf(s);
    const d = Math.hypot(p.x, p.z);
    const dir = { x: -Math.sin(p.yaw), z: -Math.cos(p.yaw) };
    expect(dir.x * (-p.x / d) + dir.z * (-p.z / d)).toBeCloseTo(1, 6);
  }
});

it("互いに離れて降りる", () => {
  for (let a = 0; a < SLOTS; a++) {
    for (let b = a + 1; b < SLOTS; b++) {
      const p = spawnOf(a);
      const q = spawnOf(b);
      expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(12);
    }
  }
});

it("席が足りなくなっても輪の上に戻る", () => {
  expect(spawnOf(SLOTS + 2)).toEqual(spawnOf(2));
});

it("何度呼んでも同じ場所", () => {
  expect(spawnOf(3)).toEqual(spawnOf(3));
});
