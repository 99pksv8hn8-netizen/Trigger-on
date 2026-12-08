import { it, expect } from "vitest";
import { TRION, BACK_MS, GONE_MS, fresh, hurt, backAt, isDown } from "../../src/shared/fight";

it("はじめは満タンで立っている", () => {
  const f = fresh();
  expect(f.hp).toBe(TRION);
  expect(isDown(f)).toBe(false);
});

it("削られるぶんだけ減る", () => {
  const { f } = hurt(fresh(), 30, 1000);
  expect(f.hp).toBe(TRION - 30);
  expect(isDown(f)).toBe(false);
});

it("ゼロまで削られたら退避する", () => {
  const r = hurt({ hp: 20, downAt: null }, 25, 9000);
  expect(r.downed).toBe(true);
  expect(r.f.hp).toBe(0);
  expect(r.f.downAt).toBe(9000);
  expect(isDown(r.f)).toBe(true);
});

it("ちょうどゼロでも退避する", () => {
  expect(hurt({ hp: 20, downAt: null }, 20, 5).downed).toBe(true);
});

it("退避したあとは何度斬られても何も起きない", () => {
  const down = hurt({ hp: 10, downAt: null }, 10, 100).f;
  const again = hurt(down, 50, 200);
  expect(again.downed).toBe(false);
  expect(again.f.downAt).toBe(100);
  expect(again.f.hp).toBe(0);
});

it("削りが0以下なら何も起きない", () => {
  const f = fresh();
  expect(hurt(f, 0, 1).f).toEqual(f);
  expect(hurt(f, -5, 1).f).toEqual(f);
});

it("戻ってくる時刻は退避してから決まった時間あと", () => {
  const down = hurt({ hp: 1, downAt: null }, 1, 7000).f;
  expect(backAt(down)).toBe(7000 + BACK_MS);
});

it("立っている人に戻る時刻は無い", () => {
  expect(backAt(fresh())).toBe(null);
});

it("光が消えるのは戻ってくるより早い", () => {
  expect(GONE_MS).toBeLessThan(BACK_MS);
});
