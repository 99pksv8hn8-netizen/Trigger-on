import type { Spot2 } from "./reach";

/**
 * シールド。ボタン一つで目の前に一瞬だけ出る板。
 * 出した瞬間の向きで固定されるので、出したあとに振り向いても守る向きは変わらない。
 * 判定はサーバーが持つ。
 */

/** 出ている時間（ミリ秒）。 */
export const SHIELD_MS = 1100;

/** 次に出せるまで（ミリ秒）。出しっぱなしにできないようにするため。 */
export const SHIELD_COOL_MS = 2600;

/** 守れる広さ。向いている先から左右それぞれこの角度まで。 */
export const SHIELD_ARC = Math.PI / 2.6;

export type Guard = { until: number; yaw: number } | null;

export function guardOf(yaw: number, now: number): Guard {
  return { until: now + SHIELD_MS, yaw };
}

/** 前に出した時刻から、いま出せるか。 */
export function canGuard(last: number | null, now: number): boolean {
  return last === null || now - last >= SHIELD_COOL_MS;
}

/**
 * その攻撃を止められるか。
 * at は守る人の居場所、from は攻めてきた人の居場所。
 * 真上から重なられたら向きが決まらないので、止められないことにする。
 */
export function guards(g: Guard, at: Spot2, from: Spot2, now: number): boolean {
  if (g === null || now >= g.until) return false;
  const dx = from.x - at.x;
  const dz = from.z - at.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-6) return false;
  const fx = -Math.sin(g.yaw);
  const fz = -Math.cos(g.yaw);
  return (dx * fx + dz * fz) / d >= Math.cos(SHIELD_ARC);
}
