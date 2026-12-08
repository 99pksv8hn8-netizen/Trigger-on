import { it, expect } from "vitest";
import { ready, SNIPE_COOL_MS, BULLET_COOL_MS, SNIPE_BITE, BULLET_BITE } from "../../src/shared/shot";
import { TRION } from "../../src/shared/fight";

it("一発目はいつでも撃てる", () => {
  expect(ready(null, 0, SNIPE_COOL_MS)).toBe(true);
});

it("待ち時間のあいだは撃てない", () => {
  expect(ready(0, SNIPE_COOL_MS - 1, SNIPE_COOL_MS)).toBe(false);
  expect(ready(0, SNIPE_COOL_MS, SNIPE_COOL_MS)).toBe(true);
});

it("狙撃は二発で退避する重さ", () => {
  expect(SNIPE_BITE * 2).toBeGreaterThanOrEqual(TRION);
  expect(SNIPE_BITE).toBeLessThan(TRION);
});

it("弾は四発で退避する重さ", () => {
  expect(BULLET_BITE * 4).toBeGreaterThanOrEqual(TRION);
  expect(BULLET_BITE * 3).toBeLessThan(TRION);
});

it("狙撃のほうが弾より間が空く", () => {
  expect(SNIPE_COOL_MS).toBeGreaterThan(BULLET_COOL_MS);
});
