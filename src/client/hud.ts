import type { Status } from "./net";
import { SMOOTH_MS, type Roll } from "./latency";
import { TRION } from "../shared/fight";

/** これを割ると色を変えて知らせる。 */
export const LOW_HP = 34;

/** 第1段階の判定基準。片道これを超えたら設計を戻す。 */
export const OVER_MS = 100;

export type HudState = {
  status: Status;
  seat: number | null;
  rtt: number;
  offset: number;
  players: number;
  /** いまの描画の速さ。これが落ちていると測定が嘘になる。 */
  fps: number;
  /** いまのトリオン（体力）。 */
  hp: number;
  /** 退避中なら、戻るまでの残りミリ秒。立っているなら null。 */
  downUntil: number | null;
  /** 試合の段階。 */
  phase: string;
  /** 立っている人数。 */
  alive: number;
  /** 始まるまでの残りミリ秒（始まっていれば 0）。 */
  startsIn: number;
  /** 安全な輪の半径（m）。 */
  zone: number;
  /** 輪の外にいるか。 */
  burning: boolean;
  roll: Roll;
};

export type HudLine = { label: string; value: string; warn: boolean };

const ms = (v: number | null): string => (v === null ? "—" : `${Math.round(v)} ms`);

export function hudLines(s: HudState): HudLine[] {
  const p95 = s.roll.p(0.95);
  const over = p95 !== null && p95 > OVER_MS;
  const stalled = s.fps < 1000 / SMOOTH_MS;

  const oneWay = stalled
    ? "描画が止まっています（この窓では測れません）"
    : s.roll.n === 0
      ? "—"
      : `last ${ms(s.roll.last)}   p50 ${ms(s.roll.p(0.5))}   p95 ${ms(p95)}   (n=${s.roll.n})`;

  // トリオンの残りを帯で見せる。数字だけだと戦いの最中に読めない。
  const bars = 10;
  const full = Math.max(0, Math.min(bars, Math.round((s.hp / TRION) * bars)));
  const gauge = "■".repeat(full) + "□".repeat(bars - full);

  const life: HudLine[] = s.downUntil === null
    ? [{ label: "トリオン", value: `${gauge}  ${Math.max(0, Math.round(s.hp))}`, warn: s.hp < LOW_HP }]
    : [{ label: "退避中", value: `あと ${Math.max(0, Math.ceil(s.downUntil / 1000))} 秒`, warn: true }];

  const match: HudLine[] = s.startsIn > 0
    ? [{ label: "試合", value: `まもなく始まります（あと ${Math.ceil(s.startsIn / 1000)} 秒）`, warn: false }]
    : [{ label: "試合", value: `${s.phase}　残り ${s.alive} 人`, warn: s.phase === "おわり" }];

  const ring: HudLine[] = s.phase === "戦闘"
    ? [{
        label: "安全圏",
        value: s.burning ? "外に出ています。戻ってください" : `半径 ${Math.round(s.zone)} m`,
        warn: s.burning,
      }]
    : [];

  return [
    { label: "状態", value: s.status, warn: s.status !== "つながった" },
    ...match,
    ...ring,
    ...life,
    { label: "席", value: s.seat === null ? "—" : `${s.seat}（${s.players}人）`, warn: false },
    { label: "往復", value: ms(s.rtt), warn: false },
    { label: "時計のずれ", value: ms(s.offset), warn: false },
    { label: "描画", value: `${Math.round(s.fps)} fps`, warn: stalled },
    { label: "建築の片道", value: oneWay, warn: over || stalled },
    { label: "捨てた標本", value: String(s.roll.dropped), warn: false },
  ];
}

/** 画面の左上に出す。等幅、半透明の黒地。 */
export function mountHud(parent: HTMLElement): (s: HudState) => void {
  const box = document.createElement("div");
  box.id = "hud";
  parent.appendChild(box);

  return (s: HudState) => {
    box.innerHTML = "";
    for (const line of hudLines(s)) {
      const row = document.createElement("div");
      row.className = "hud-row" + (line.warn ? " warn" : "");
      const l = document.createElement("span");
      l.className = "hud-label";
      l.textContent = line.label;
      const v = document.createElement("span");
      v.className = "hud-value";
      v.textContent = line.value;
      row.append(l, v);
      box.appendChild(row);
    }
  };
}
