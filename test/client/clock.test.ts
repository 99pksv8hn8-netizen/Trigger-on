import { it, expect } from "vitest";
import { Clock, best, sampleOf } from "../../src/client/clock";

it("往復が対称なら offset は 0", () => {
  expect(sampleOf(0, 50, 100)).toEqual({ rtt: 100, offset: 0 });
});

it("サーバーの時計が 1000 進んでいれば offset は 1000", () => {
  expect(sampleOf(0, 1050, 100).offset).toBe(1000);
});

it("rtt は往復そのもの", () => {
  expect(sampleOf(10, 999, 60).rtt).toBe(50);
});

it("best は rtt が最小の標本を返す", () => {
  const s = [
    { rtt: 200, offset: 5 },
    { rtt: 40, offset: 1 },
    { rtt: 90, offset: 3 },
  ];
  expect(best(s)).toEqual({ rtt: 40, offset: 1 });
});

it("標本が無ければ null", () => {
  expect(best([])).toBeNull();
});

it("標本が5個たまるまで ready は false", () => {
  const c = new Clock();
  for (let i = 0; i < 4; i++) c.add(0, 50, 100);
  expect(c.ready).toBe(false);
  c.add(0, 50, 100);
  expect(c.ready).toBe(true);
});

it("Clock は最小 RTT の標本の offset を採る", () => {
  const c = new Clock();
  c.add(0, 1000, 400); // rtt 400, offset 800
  c.add(0, 1020, 40);  // rtt  40, offset 1000 ← これが採られる
  c.add(0, 1100, 600); // rtt 600, offset 800
  expect(c.rtt).toBe(40);
  expect(c.offset).toBe(1000);
});

it("標本が無いあいだは offset も rtt も 0", () => {
  const c = new Clock();
  expect(c.offset).toBe(0);
  expect(c.rtt).toBe(0);
  expect(c.ready).toBe(false);
});

it("古い標本は落ちるので、回線が良くなれば追従する", () => {
  const c = new Clock(4);
  for (let i = 0; i < 4; i++) c.add(0, 500, 400); // rtt 400
  expect(c.rtt).toBe(400);
  for (let i = 0; i < 4; i++) c.add(0, 1010, 20); // rtt 20 で埋め直す
  expect(c.rtt).toBe(20);
  expect(c.offset).toBe(1000);
});

it("壊れた標本は捨てる", () => {
  const c = new Clock();
  c.add(0, NaN, 100);
  c.add(100, 50, 0); // c2 < c0（時計が巻き戻った）
  expect(c.ready).toBe(false);
  expect(c.offset).toBe(0);
});
