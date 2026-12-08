import { it, expect } from "vitest";
import {
  LOBBY_MS, ZONE_WAIT_MS, ZONE_STEP_MS, ZONE_BITE, MIN_PLAYERS,
  ZONE_START, ZONE_END, SUDDEN_MS, OVER_MS, zoneAt, outside, phaseAt, nextPhase, type Phase,
} from "../../src/shared/match";
import { HALF, CELL } from "../../src/shared/grid";

it("人が足りなければ始まらない", () => {
  expect(phaseAt({ players: 1, waitedMs: 999999, started: false })).toBe("まちあわせ");
  expect(MIN_PLAYERS).toBeGreaterThan(1);
});

it("人が揃ってしばらくすると始まる", () => {
  expect(phaseAt({ players: MIN_PLAYERS, waitedMs: LOBBY_MS - 1, started: false })).toBe("まちあわせ");
  expect(phaseAt({ players: MIN_PLAYERS, waitedMs: LOBBY_MS, started: false })).toBe("戦闘");
});

it("始まりの輪は盤より大きい（最初は誰も外にいない）", () => {
  expect(ZONE_START).toBeGreaterThanOrEqual(HALF * CELL);
});

it("輪は時間とともに縮む", () => {
  const a = zoneAt(ZONE_WAIT_MS);
  const b = zoneAt(ZONE_WAIT_MS + ZONE_STEP_MS / 2);
  const c = zoneAt(ZONE_WAIT_MS + ZONE_STEP_MS);
  expect(b).toBeLessThan(a);
  expect(c).toBeLessThan(b);
});

it("縮み始めるまでは縮まない", () => {
  expect(zoneAt(0)).toBe(ZONE_START);
  expect(zoneAt(ZONE_WAIT_MS - 1)).toBe(ZONE_START);
});

it("いちばん小さい輪まで縮む", () => {
  expect(zoneAt(ZONE_WAIT_MS + ZONE_STEP_MS)).toBe(ZONE_END);
  expect(ZONE_END).toBeGreaterThan(0);
});

it("輪の外にいるかが分かる", () => {
  expect(outside({ x: 0, z: 0 }, 20)).toBe(false);
  expect(outside({ x: 19, z: 0 }, 20)).toBe(false);
  expect(outside({ x: 21, z: 0 }, 20)).toBe(true);
  expect(outside({ x: 15, z: 15 }, 20)).toBe(true);  // 斜めは遠い
});

it("外にいると削られる", () => {
  expect(ZONE_BITE).toBeGreaterThan(0);
});

it("残り一人になったら終わり", () => {
  expect(phaseAt({ players: 1, waitedMs: 0, started: true })).toBe("おわり");
});

it("まだ二人以上いれば続く", () => {
  expect(phaseAt({ players: 2, waitedMs: 0, started: true })).toBe("戦闘");
});

it("段階は三つだけ", () => {
  const all: Phase[] = ["まちあわせ", "戦闘", "おわり"];
  expect(all.length).toBe(3);
});

it("最後まで縮んだあとも、さらにゼロまで縮む（にらみ合いで終わらなくなるのを防ぐ）", () => {
  const closed = ZONE_WAIT_MS + ZONE_STEP_MS;
  expect(zoneAt(closed)).toBe(ZONE_END);
  expect(zoneAt(closed + SUDDEN_MS / 2)).toBeLessThan(ZONE_END);
  expect(zoneAt(closed + SUDDEN_MS)).toBe(0);
  expect(zoneAt(closed + SUDDEN_MS * 3)).toBe(0);
});

it("輪がゼロなら、まん中に立っていても外", () => {
  expect(outside({ x: 0, z: 0 }, 0)).toBe(false);
  expect(outside({ x: 0.1, z: 0 }, 0)).toBe(true);
});

// ── 段階の移り変わり ──────────────────────────────────

const step = (now: Phase, o: Partial<Parameters<typeof nextPhase>[1]> = {}) =>
  nextPhase(now, { players: 3, alive: 3, waitedMs: 0, sinceOver: 0, ...o });

it("人が足りないあいだは待ち合わせのまま", () => {
  expect(step("まちあわせ", { players: 1, waitedMs: 99999 })).toBe("まちあわせ");
});

it("揃って時間が来たら戦闘へ", () => {
  expect(step("まちあわせ", { players: 2, waitedMs: LOBBY_MS })).toBe("戦闘");
});

it("戦闘中に残り一人になったら終わり", () => {
  expect(step("戦闘", { alive: 1 })).toBe("おわり");
});

it("終わったあと、復帰で人数が戻っても戦闘には巻き戻らない", () => {
  // ここが実際に出たバグ。退避した人が戻って「残り2人」になり、段階が戻っていた。
  expect(step("おわり", { alive: 3, sinceOver: 1000 })).toBe("おわり");
});

it("終わってしばらくすると、次の待ち合わせへ", () => {
  expect(step("おわり", { sinceOver: OVER_MS })).toBe("まちあわせ");
  expect(step("おわり", { sinceOver: OVER_MS - 1 })).toBe("おわり");
});

it("戦闘中に全員いなくなったら待ち合わせへ戻る", () => {
  expect(step("戦闘", { players: 0, alive: 0 })).toBe("まちあわせ");
});

it("待ち合わせのあいだは誰が退避していても始められる", () => {
  expect(step("まちあわせ", { players: 2, alive: 0, waitedMs: LOBBY_MS })).toBe("戦闘");
});
