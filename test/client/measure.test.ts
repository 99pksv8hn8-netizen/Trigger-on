import { it, expect } from "vitest";
import { oneWayMs, stampAt } from "../../src/client/measure";

/**
 * offset は「自分のローカル時刻に足すとサーバー時刻になる値」。
 * 三者の時計がどれだけずれていても、測った片道は真の値でなければならない。
 */
const TRUE = 58;

const chain = (offsetBuilder: number, offsetReceiver: number): number => {
  const serverAtBuild = 1_000_000;
  const builderLocal = serverAtBuild - offsetBuilder;
  const at = stampAt(builderLocal, offsetBuilder);
  const painted = serverAtBuild + TRUE - offsetReceiver;
  return oneWayMs(painted, offsetReceiver, at);
};

it("時計が全部合っていれば真の片道が出る", () => {
  expect(chain(0, 0)).toBe(TRUE);
});

it("受け取る側の時計がずれていても真の片道が出る", () => {
  expect(chain(0, 300)).toBe(TRUE);
  expect(chain(0, -1200)).toBe(TRUE);
});

it("建てた人の時計がずれていても真の片道が出る", () => {
  // ここが肝。直す前は、このずれがそのまま数字に乗っていた。
  expect(chain(90, 0)).toBe(TRUE);
  expect(chain(-90, 0)).toBe(TRUE);
  expect(chain(500, 0)).toBe(TRUE);
});

it("三者ともずれていても真の片道が出る", () => {
  expect(chain(90, 300)).toBe(TRUE);
  expect(chain(-250, -40)).toBe(TRUE);
});

it("stampAt はローカル時刻をサーバー時刻に直す", () => {
  expect(stampAt(1000, 250)).toBe(1250);
  expect(stampAt(1000, -250)).toBe(750);
});
