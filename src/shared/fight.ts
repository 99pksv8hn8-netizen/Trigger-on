/**
 * 体力と、やられたときの退避。
 * 判定はぜんぶサーバーが持つ（設計書の方式B）。画面は結果を見せるだけ。
 */

/** 体力の満タン。 */
export const TRION = 100;

/** やられてから光が消えるまで（ミリ秒）。 */
export const GONE_MS = 1400;

/** やられてから戻ってくるまで（ミリ秒）。 */
export const BACK_MS = 6000;

export type Fighter = { hp: number; downAt: number | null };

export function fresh(): Fighter {
  return { hp: TRION, downAt: null };
}

export function isDown(f: Fighter): boolean {
  return f.downAt !== null;
}

/**
 * 削る。ゼロまで削られたらその場で退避する。
 * すでに退避している人には何も起きない（二重に倒せない）。
 */
export function hurt(f: Fighter, amount: number, now: number): { f: Fighter; downed: boolean } {
  if (isDown(f) || !(amount > 0)) return { f, downed: false };
  const hp = Math.max(0, f.hp - amount);
  if (hp > 0) return { f: { hp, downAt: null }, downed: false };
  return { f: { hp: 0, downAt: now }, downed: true };
}

/** 戻ってこられる時刻。立っている人には無い。 */
export function backAt(f: Fighter): number | null {
  return f.downAt === null ? null : f.downAt + BACK_MS;
}
