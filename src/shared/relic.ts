import { roadCentres } from "./city";

/**
 * 街に降りてくる一点ものの武器「飛刃（ひじん）」。
 *
 * 試合の途中で一箇所に落ちる。拾った人はその試合のあいだだけ使える。
 * 倒されたらその場に落ちるので、奪い合いになる。
 * ガチャにしなかったのは、当たった人がいつも強いままだと対戦が壊れるから。
 */

/** 試合が始まってから落ちてくるまで（ミリ秒）。 */
export const RELIC_WAIT_MS = 60000;

/** 拾える近さ（m）。 */
export const RELIC_REACH = 2.2;

/** 飛ぶ斬撃の届く距離（m）。 */
export const WAVE_RANGE = 42;

/** 飛ぶ斬撃の速さ（m/秒）。 */
export const WAVE_SPEED = 34;

/** 飛ぶ斬撃の半分の幅（m）。 */
export const WAVE_HALF = 2.6;

/** 先端の厚み（m）。この帯に入ったものが斬られる。 */
export const WAVE_THICK = 2.2;

/** 上下に届く高さ（m）。 */
export const WAVE_TALL = 2.6;

/** 削る量。二発で退避する。 */
export const WAVE_BITE = 54;

/** 次に撃てるまで（ミリ秒）。 */
export const WAVE_COOL_MS = 2400;

export type Wave = {
  id: number;
  seat: number;
  /** 撃った場所。 */
  x: number; y: number; z: number;
  /** 進む向き（横だけ。長さ 1）。 */
  dx: number; dz: number;
  born: number;
  /** 撃った場所からどれだけ進んだか（m）。 */
  gone: number;
  /** もう斬った相手の席。二度は斬らない。 */
  hit: number[];
};

/** 試合ごとに決まった、落ちてくる場所。道の交差点。 */
export function relicSpot(round: number): { x: number; z: number } {
  const lines = roadCentres();
  const n = lines.length;
  // 中心から離れた交差点のほうが探しがいがあるので、端寄りを選びやすくする
  const i = (round * 7 + 1) % n;
  const j = (round * 3 + 2) % n;
  return { x: lines[i] ?? 0, z: lines[j] ?? 0 };
}

/**
 * その場所が、いまの斬撃の先端の帯に入っているか。
 * at の y は足元の高さ。
 */
export function inWave(w: Wave, at: { x: number; y: number; z: number }, seat?: number): boolean {
  if (seat !== undefined && w.hit.includes(seat)) return false;
  const px = at.x - w.x;
  const pz = at.z - w.z;
  // 進んだ向きにどれだけ、横にどれだけ
  const along = px * w.dx + pz * w.dz;
  const side = Math.abs(px * -w.dz + pz * w.dx);
  if (side > WAVE_HALF) return false;
  if (along > w.gone || along < w.gone - WAVE_THICK) return false;
  // 高さ。体の真ん中あたりで測る。
  return Math.abs(at.y + 0.9 - w.y) <= WAVE_TALL;
}
