import { it, expect } from "vitest";
import { DELAY_MS, Lerper } from "../../src/client/lerp";

const s = (t: number, x: number, yaw = 0) => ({ t, x, y: 0, z: 0, yaw });

it("何も入っていなければ null", () => {
  expect(new Lerper().at(0)).toBeNull();
});

it("一つだけならそれを返す", () => {
  const l = new Lerper();
  l.push(s(100, 5));
  expect(l.at(100 + DELAY_MS)?.x).toBe(5);
});

it("二つの間をなめらかに繋ぐ", () => {
  const l = new Lerper();
  l.push(s(0, 0));
  l.push(s(100, 10));
  expect(l.at(50 + DELAY_MS)?.x).toBeCloseTo(5, 6);
  expect(l.at(25 + DELAY_MS)?.x).toBeCloseTo(2.5, 6);
});

it("古いほうより前なら古いほうで止まる", () => {
  const l = new Lerper();
  l.push(s(100, 7));
  l.push(s(200, 9));
  expect(l.at(0)?.x).toBe(7);
});

it("新しいほうより後なら新しいほうで止まる", () => {
  const l = new Lerper();
  l.push(s(0, 0));
  l.push(s(100, 10));
  expect(l.at(9999)?.x).toBe(10);
});

it("向きは短いほうに回る", () => {
  const l = new Lerper();
  l.push(s(0, 0, Math.PI - 0.1));
  l.push(s(100, 0, -Math.PI + 0.1));
  const mid = l.at(50 + DELAY_MS);
  // 境目をまたぐので、0 の側でなく ±π の側を通るのが正しい
  expect(Math.abs(mid!.yaw)).toBeGreaterThan(Math.PI - 0.2);
});

it("向きが近いときは普通に間を取る", () => {
  const l = new Lerper();
  l.push(s(0, 0, 0));
  l.push(s(100, 0, 1));
  expect(l.at(50 + DELAY_MS)?.yaw).toBeCloseTo(0.5, 6);
});

it("届く順が前後しても壊れない", () => {
  const l = new Lerper();
  l.push(s(200, 20));
  l.push(s(100, 10)); // 遅れて届いた古いもの
  expect(l.at(200 + DELAY_MS)?.x).toBe(20);
});

it("同じ時刻が二度来ても割り算が壊れない", () => {
  const l = new Lerper();
  l.push(s(100, 1));
  l.push(s(100, 2));
  expect(Number.isFinite(l.at(100 + DELAY_MS)?.x ?? NaN)).toBe(true);
});
