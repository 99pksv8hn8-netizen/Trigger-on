import { it, expect } from "vitest";
import { Roll } from "../../src/client/latency";
import { hudLines, OVER_MS } from "../../src/client/hud";

const state = (roll: Roll, over = {}) => ({
  fps: 60,
  hp: 100,
  downUntil: null as number | null,
  phase: "戦闘",
  alive: 3,
  startsIn: 0,
  zone: 40,
  burning: false,
  status: "つながった" as const, seat: 0, rtt: 42, offset: -3, players: 2, roll, ...over,
});

const find = (lines: ReturnType<typeof hudLines>, label: string) =>
  lines.find((l) => l.label === label)!;

it("標本が無いうちは片道を「—」と出す", () => {
  const l = hudLines(state(new Roll(8)));
  expect(find(l, "建築の片道").value).toContain("—");
});

it("往復と時計のずれをミリ秒で出す", () => {
  const l = hudLines(state(new Roll(8)));
  expect(find(l, "往復").value).toBe("42 ms");
  expect(find(l, "時計のずれ").value).toBe("-3 ms");
});

it("片道に last と p50 と p95 と n が出る", () => {
  const r = new Roll(128);
  for (let i = 1; i <= 100; i++) r.push(i);
  const v = find(hudLines(state(r)), "建築の片道").value;
  expect(v).toContain("last 100 ms");
  expect(v).toContain("p50 51 ms");
  expect(v).toContain("p95 95 ms");
  expect(v).toContain("n=100");
});

it("p95 が 100ms 以内なら警告しない", () => {
  const r = new Roll(128);
  for (let i = 0; i < 20; i++) r.push(60);
  expect(find(hudLines(state(r)), "建築の片道").warn).toBe(false);
});

it("p95 が 100ms を超えたら警告する", () => {
  const r = new Roll(128);
  for (let i = 0; i < 20; i++) r.push(OVER_MS + 1);
  expect(find(hudLines(state(r)), "建築の片道").warn).toBe(true);
});

it("捨てた標本の数を出す", () => {
  const r = new Roll(8);
  r.drop();
  r.drop();
  expect(find(hudLines(state(r)), "捨てた標本").value).toBe("2");
});

it("繋がっていないときは状態を警告として出す", () => {
  const l = hudLines(state(new Roll(8), { status: "切れた" as const }));
  expect(find(l, "状態").value).toBe("切れた");
  expect(find(l, "状態").warn).toBe(true);
});

it("繋がっているときは状態を警告にしない", () => {
  expect(find(hudLines(state(new Roll(8))), "状態").warn).toBe(false);
});

it("描画の速さを出す", () => {
  const l = hudLines(state(new Roll(8), { fps: 60 }));
  expect(find(l, "描画").value).toBe("60 fps");
});

it("描画が止まっていたら警告する", () => {
  // 手前にない窓はここが 1 fps まで落ちる。測定がまるごと嘘になるので目立たせる。
  expect(find(hudLines(state(new Roll(8), { fps: 1 })), "描画").warn).toBe(true);
  expect(find(hudLines(state(new Roll(8), { fps: 60 })), "描画").warn).toBe(false);
});

it("描画が止まっているあいだは片道の欄にその理由を出す", () => {
  const r = new Roll(8);
  r.push(50);
  const v = find(hudLines(state(r, { fps: 1 })), "建築の片道").value;
  expect(v).toContain("描画が止まっています");
});

it("体力は数と帯で出る", () => {
  const l = hudLines({ ...state(new Roll(8)), hp: 66, downUntil: null });
  const row = l.find((r) => r.label === "トリオン");
  expect(row?.value).toContain("66");
  expect(row?.warn).toBe(false);
});

it("体力が残り少ないと警告の色になる", () => {
  expect(hudLines({ ...state(new Roll(8)), hp: 25, downUntil: null }).find((r) => r.label === "トリオン")?.warn).toBe(true);
});

it("退避中は残り時間が出て、体力の行は消える", () => {
  const l = hudLines({ ...state(new Roll(8)), hp: 0, downUntil: 4200 });
  expect(l.find((r) => r.label === "トリオン")).toBeUndefined();
  const row = l.find((r) => r.label === "退避中");
  expect(row?.value).toContain("5");
  expect(row?.warn).toBe(true);
});

it("戻る時刻を過ぎていたら 0 秒と出す", () => {
  const row = hudLines({ ...state(new Roll(8)), hp: 0, downUntil: -500 }).find((r) => r.label === "退避中");
  expect(row?.value).toContain("0");
});
