import { it, expect } from "vitest";
import { MAX_SPEED, capped } from "../../src/shared/pace";

const at = (x: number, z: number, t: number) => ({ x, y: 0, z, yaw: 0, t });

it("止まっていれば通る", () => {
  expect(capped(at(0, 0, 0), at(0, 0, 100))).toBe(false);
});

it("普通の速さなら通る", () => {
  // 0.1 秒で 0.7m ＝ 秒速 7m。歩く速さ。
  expect(capped(at(0, 0, 0), at(0.7, 0, 100))).toBe(false);
});

it("速すぎたら弾く", () => {
  // 0.1 秒で 30m ＝ 秒速 300m。瞬間移動。
  expect(capped(at(0, 0, 0), at(30, 0, 100))).toBe(true);
});

it("上限ちょうど手前は通る", () => {
  const d = MAX_SPEED * 0.1 * 0.95;
  expect(capped(at(0, 0, 0), at(d, 0, 100))).toBe(false);
});

it("上限を明らかに超えたら弾く", () => {
  const d = MAX_SPEED * 0.1 * 1.6;
  expect(capped(at(0, 0, 0), at(d, 0, 100))).toBe(true);
});

it("間が空いたぶんは許す", () => {
  // 1 秒空いていれば 1 秒ぶん動けていい
  expect(capped(at(0, 0, 0), at(MAX_SPEED * 0.9, 0, 1000))).toBe(false);
});

it("時間が戻っていたら弾く", () => {
  expect(capped(at(0, 0, 100), at(1, 0, 50))).toBe(true);
});

it("同じ時刻に大きく動いたら弾く", () => {
  expect(capped(at(0, 0, 100), at(50, 0, 100))).toBe(true);
});

it("斜めでも距離で見る", () => {
  const d = (MAX_SPEED * 0.1 * 1.6) / Math.SQRT2;
  expect(capped(at(0, 0, 0), at(d, d, 100))).toBe(true);
});

it("高さの変化は距離に入れない（階を移るため）", () => {
  expect(capped({ x: 0, y: 0, z: 0, yaw: 0, t: 0 }, { x: 0, y: 32, z: 0, yaw: 0, t: 100 })).toBe(false);
});
