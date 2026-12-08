import { it, expect } from "vitest";
import { ALL_TRIGGERS, SLOTS, defaultSet, isValid, toggle, label } from "../../src/client/loadout";

it("技は全部そろっている", () => {
  expect(ALL_TRIGGERS.length).toBeGreaterThanOrEqual(7);
  expect(ALL_TRIGGERS.map((t) => t.id)).toContain("swing");
  expect(ALL_TRIGGERS.map((t) => t.id)).toContain("snipe");
});

it("どの技にも日本語の名前と説明がある", () => {
  for (const t of ALL_TRIGGERS) {
    expect(t.name.length).toBeGreaterThan(0);
    expect(t.hint.length).toBeGreaterThan(0);
  }
});

it("最初の構成はちょうど枠のぶんだけ", () => {
  expect(defaultSet().length).toBe(SLOTS);
  expect(isValid(defaultSet())).toBe(true);
});

it("枠からあふれる構成は使えない", () => {
  const over = ALL_TRIGGERS.slice(0, SLOTS + 1).map((t) => t.id);
  expect(isValid(over)).toBe(false);
});

it("空っぽの構成は使えない", () => {
  expect(isValid([])).toBe(false);
});

it("知らない技が入っていれば使えない", () => {
  expect(isValid(["swing", "nanikore"])).toBe(false);
});

it("入っている技を押すと外れる", () => {
  const set = ["swing", "guard"];
  expect(toggle(set, "guard")).toEqual(["swing"]);
});

it("入っていない技を押すと入る", () => {
  expect(toggle(["swing"], "snipe")).toEqual(["swing", "snipe"]);
});

it("枠がいっぱいなら、それ以上は入らない", () => {
  const full = defaultSet();
  const extra = ALL_TRIGGERS.find((t) => !full.includes(t.id));
  expect(toggle(full, extra!.id)).toEqual(full);
});

it("名前が引ける", () => {
  expect(label("swing").length).toBeGreaterThan(0);
  expect(label("nanikore")).toBe("");
});
