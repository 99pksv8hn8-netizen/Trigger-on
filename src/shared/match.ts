import { CELL, HALF } from "./grid";

/**
 * 試合の決まり。これが無いと、終わりの無い練習場のまま。
 *
 * 人が揃う → しばらく待つ → 戦闘が始まる → 安全な輪が縮む → 最後に残った人が勝ち。
 */

export type Phase = "まちあわせ" | "戦闘" | "おわり";

/** 始めるのに要る人数。 */
export const MIN_PLAYERS = 2;

/** 人が揃ってから始まるまで（ミリ秒）。入ってくる余裕をとる。 */
export const LOBBY_MS = 20000;

/** 始まってから輪が縮み始めるまで（ミリ秒）。 */
export const ZONE_WAIT_MS = 45000;

/** 輪が縮みきるまでにかかる時間（ミリ秒）。 */
export const ZONE_STEP_MS = 150000;

/** 始まりの輪の半径（m）。盤の角まで含む。 */
export const ZONE_START = HALF * CELL * 1.45;

/** 縮みきったときの輪の半径（m）。 */
export const ZONE_END = 11;

/**
 * 縮みきったあと、輪がゼロになるまでの時間（ミリ秒）。
 * ここが無いと、全員が輪の中でにらみ合ったまま試合が終わらない。
 */
export const SUDDEN_MS = 70000;

/** 輪の外にいるときに毎秒削られる量。 */
export const ZONE_BITE = 9;

/** 決着してから次の待ち合わせに戻るまで（ミリ秒）。 */
export const OVER_MS = 12000;

/** 輪の中心。街のまん中。 */
export const ZONE_AT = { x: 0, z: 0 };

/**
 * いまの段階。
 * players は部屋にいる人の数、waitedMs は人数が揃ってからの待ち時間、
 * started はもう戦闘が始まっているか。
 */
export function phaseAt(o: { players: number; waitedMs: number; started: boolean }): Phase {
  if (!o.started) {
    return o.players >= MIN_PLAYERS && o.waitedMs >= LOBBY_MS ? "戦闘" : "まちあわせ";
  }
  return o.players <= 1 ? "おわり" : "戦闘";
}

/**
 * 戦闘が始まってから since ミリ秒のときの輪の半径（m）。
 * 待つ → 縮む → いちばん小さい輪 → さらにゼロまで縮む。
 */
export function zoneAt(since: number): number {
  if (since < ZONE_WAIT_MS) return ZONE_START;
  const shrink = Math.min(1, (since - ZONE_WAIT_MS) / ZONE_STEP_MS);
  const r = ZONE_START + (ZONE_END - ZONE_START) * shrink;
  if (shrink < 1) return r;
  const extra = since - ZONE_WAIT_MS - ZONE_STEP_MS;
  const t = Math.min(1, extra / SUDDEN_MS);
  return ZONE_END * (1 - t);
}

/** その場所は輪の外か。 */
export function outside(at: { x: number; z: number }, radius: number): boolean {
  return Math.hypot(at.x - ZONE_AT.x, at.z - ZONE_AT.z) > radius;
}

/**
 * 段階の移り変わり。いまの段階から次の段階を決める。
 *
 * 大事なのは「おわり」からは戦闘に戻らないこと。
 * 戻れるようにしていたせいで、決着したあとに退避者が復帰して
 * 人数が増え、試合が巻き戻るバグが出た。
 */
export function nextPhase(
  now: Phase,
  o: { players: number; alive: number; waitedMs: number; sinceOver: number },
): Phase {
  if (now === "おわり") return o.sinceOver >= OVER_MS ? "まちあわせ" : "おわり";
  if (now === "戦闘") {
    if (o.players === 0) return "まちあわせ";
    return o.alive <= 1 ? "おわり" : "戦闘";
  }
  return o.players >= MIN_PLAYERS && o.waitedMs >= LOBBY_MS ? "戦闘" : "まちあわせ";
}
