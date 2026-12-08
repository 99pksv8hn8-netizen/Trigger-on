import { it, expect } from "vitest";
import { Roll, isSmooth } from "../../src/client/latency";

it("1〜100 を入れると中央値は 50 前後", () => {
  const r = new Roll(128);
  for (let i = 1; i <= 100; i++) r.push(i);
  expect(r.p(0.5)).toBeGreaterThanOrEqual(50);
  expect(r.p(0.5)).toBeLessThanOrEqual(51);
  expect(r.p(0.95)).toBeGreaterThanOrEqual(95);
});

it("容量を超えると古いものから落ちる", () => {
  const r = new Roll(3);
  [1, 2, 3, 4].forEach((v) => r.push(v));
  expect(r.n).toBe(3);
  expect(r.p(0)).toBe(2);
});

it("空なら null", () => {
  expect(new Roll(8).p(0.5)).toBeNull();
  expect(new Roll(8).last).toBeNull();
});

it("last は最後に入れた値", () => {
  const r = new Roll(8);
  r.push(7);
  r.push(9);
  expect(r.last).toBe(9);
});

it("入れた順に関わらず百分位は同じ", () => {
  const a = new Roll(16);
  const b = new Roll(16);
  [5, 1, 9, 3, 7].forEach((v) => a.push(v));
  [9, 7, 5, 3, 1].forEach((v) => b.push(v));
  expect(a.p(0.5)).toBe(b.p(0.5));
  expect(a.p(1)).toBe(9);
  expect(a.p(0)).toBe(1);
});

it("一つだけならどの百分位でもその値", () => {
  const r = new Roll(8);
  r.push(42);
  expect(r.p(0)).toBe(42);
  expect(r.p(0.5)).toBe(42);
  expect(r.p(1)).toBe(42);
});

it("壊れた値は積まない", () => {
  const r = new Roll(8);
  r.push(NaN);
  r.push(Infinity);
  expect(r.n).toBe(0);
  expect(r.last).toBeNull();
});

it("捨てた数を数える", () => {
  const r = new Roll(8);
  expect(r.dropped).toBe(0);
  r.drop();
  r.drop();
  expect(r.dropped).toBe(2);
  expect(r.n).toBe(0);
});

import { countable } from "../../src/client/latency";

const base = { mine: false, clamped: false, clockReady: true, hidden: false, synced: true, smooth: true };

it("他人が建てたもので、時刻が信用でき、画面が見えているときだけ数える", () => {
  expect(countable(base)).toBe(true);
});

it("自分が建てたものは数えない", () => {
  expect(countable({ ...base, mine: true })).toBe(false);
});

it("サーバーが時刻を置き換えたものは数えない", () => {
  expect(countable({ ...base, clamped: true })).toBe(false);
});

it("時計合わせが済むまでは数えない", () => {
  expect(countable({ ...base, clockReady: false })).toBe(false);
});

it("画面が裏に回っているあいだは数えない", () => {
  // 裏のタブは requestAnimationFrame が止まるので、測ると遅れが実際より大きく出る
  expect(countable({ ...base, hidden: true })).toBe(false);
});

it("マイナスの片道は積まずに捨てる", () => {
  // 物理的にありえない値。積むと p95 を下げて偽の合格を作る。
  const r = new Roll(8);
  r.push(-12);
  expect(r.n).toBe(0);
  expect(r.dropped).toBe(1);
});

it("0 は積む", () => {
  const r = new Roll(8);
  r.push(0);
  expect(r.n).toBe(1);
});

it("時計が合っていない人の建築は数えない", () => {
  expect(countable({ ...base, synced: false })).toBe(false);
  expect(countable({ ...base, synced: true })).toBe(true);
});

it("描画が止まっているあいだの標本は数えない", () => {
  // 並べて見えている裏の窓は hidden にならないのに、
  // ブラウザが描画を秒1回以下まで落とす。そこで測ると遅れが実際より何倍も大きく出る。
  expect(countable({ ...base, smooth: false })).toBe(false);
  expect(countable({ ...base, smooth: true })).toBe(true);
});

it("フレームの間隔が空きすぎていたら、描画は滑らかでない", () => {
  expect(isSmooth(16)).toBe(true);
  expect(isSmooth(33)).toBe(true);
  expect(isSmooth(100)).toBe(true);
  expect(isSmooth(121)).toBe(false);
  expect(isSmooth(1000)).toBe(false);
});

it("最初のフレームは判断できないので滑らかでない扱い", () => {
  expect(isSmooth(null)).toBe(false);
});
