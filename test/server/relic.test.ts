import { it, expect } from "vitest";
import {
  RELIC_WAIT_MS, RELIC_REACH, WAVE_RANGE, WAVE_SPEED, WAVE_HALF, WAVE_BITE, WAVE_COOL_MS,
  relicSpot, inWave, type Wave,
} from "../../src/shared/relic";
import { CELL, HALF } from "../../src/shared/grid";
import { cityOf, inCity, onRoad } from "../../src/shared/city";

it("落ちる場所は街の道の上（建物の中には埋まらない）", () => {
  const city = cityOf();
  for (let i = 0; i < 20; i++) {
    const p = relicSpot(i);
    const cx = Math.floor(p.x / CELL);
    const cz = Math.floor(p.z / CELL);
    expect(inCity(city, { x: cx, y: 0, z: cz })).toBe(false);
    expect(onRoad(cx) || onRoad(cz)).toBe(true);
    expect(Math.abs(p.x)).toBeLessThan(HALF * CELL);
    expect(Math.abs(p.z)).toBeLessThan(HALF * CELL);
  }
});

it("同じ試合なら落ちる場所は決まっている", () => {
  expect(relicSpot(7)).toEqual(relicSpot(7));
});

it("試合ごとに落ちる場所が変わる", () => {
  const spots = new Set([0, 1, 2, 3, 4].map((i) => JSON.stringify(relicSpot(i))));
  expect(spots.size).toBeGreaterThan(1);
});

const wave = (over: Partial<Wave> = {}): Wave => ({
  id: 1, seat: 0, x: 0, y: 1.5, z: 0, dx: 0, dz: -1, born: 0, gone: 0, hit: [], ...over,
});

it("斬撃の前にいる相手に当たる", () => {
  const w = { ...wave(), gone: 10 };
  expect(inWave(w, { x: 0, y: 0.6, z: -10 })).toBe(true);
});

it("まだ届いていない相手には当たらない", () => {
  const w = { ...wave(), gone: 3 };
  expect(inWave(w, { x: 0, y: 0.6, z: -10 })).toBe(false);
});

it("通り過ぎた相手には当たらない（先端だけが斬る）", () => {
  const w = { ...wave(), gone: 30 };
  expect(inWave(w, { x: 0, y: 0.6, z: -10 })).toBe(false);
});

it("横幅の内なら当たる", () => {
  const w = { ...wave(), gone: 10 };
  expect(inWave(w, { x: WAVE_HALF * 0.8, y: 0.6, z: -10 })).toBe(true);
  expect(inWave(w, { x: WAVE_HALF + 1, y: 0.6, z: -10 })).toBe(false);
});

it("高さが離れていれば当たらない", () => {
  const w = { ...wave(), gone: 10 };
  expect(inWave(w, { x: 0, y: 20, z: -10 })).toBe(false);
});

it("一度当たった相手には二度当たらない", () => {
  const w = { ...wave(), gone: 10, hit: [3] };
  expect(inWave(w, { x: 0, y: 0.6, z: -10 }, 3)).toBe(false);
  expect(inWave(w, { x: 0, y: 0.6, z: -10 }, 4)).toBe(true);
});

it("斬撃は普通の斬りよりずっと遠くまで行く", () => {
  expect(WAVE_RANGE).toBeGreaterThan(30);
  expect(WAVE_SPEED).toBeGreaterThan(10);
});

it("二発で退避する重さ", () => {
  expect(WAVE_BITE * 2).toBeGreaterThanOrEqual(100);
});

it("拾える近さと、落ちるまでの時間が決まっている", () => {
  expect(RELIC_REACH).toBeGreaterThan(1);
  expect(RELIC_WAIT_MS).toBeGreaterThan(10000);
  expect(WAVE_COOL_MS).toBeGreaterThan(1000);
});
