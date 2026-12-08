/**
 * 撃ちもの。狙撃（当たりが一瞬で決まる）と、射手の弾（飛んでいく）。
 * どちらもサーバーが当たりを決める。
 */

/** 狙撃の射程（m）。盤の端から端が約 102m なので、半分より少し長い。 */
export const SNIPE_RANGE = 70;

/** 狙撃の太さ（m）。遠いほど当てにくい、にはしていない。 */
export const SNIPE_RADIUS = 0.55;

/** 狙撃の削り。二発で退避する重さ。 */
export const SNIPE_BITE = 58;

/** 狙撃の次の一発まで（ミリ秒）。重い一撃なので長い。 */
export const SNIPE_COOL_MS = 3200;

/** 弾の速さ（m/秒）。 */
export const BULLET_SPEED = 22;

/** 弾の生きている時間（ミリ秒）。 */
export const BULLET_LIFE_MS = 2600;

/** 弾の太さ（m）。 */
export const BULLET_RADIUS = 0.42;

/** 弾の削り。四発で退避する。 */
export const BULLET_BITE = 26;

/** 弾の次の一発まで（ミリ秒）。 */
export const BULLET_COOL_MS = 520;

/**
 * 弾が曲がる強さ（1秒あたり、向きを相手のほうへ寄せる割合）。
 * 速さ 22 に対して、曲がれる輪の半径はおよそ 3.4m。
 * これより弱いと、横に動いた相手に曲がりきれず「追いかける弾」にならない。
 */
export const BULLET_TURN = 6.5;

/** 弾が追いかける相手を探す角度。これより外は追わない。 */
export const BULLET_LOCK = Math.PI / 3;

/** 弾が追いかける相手を探す距離（m）。 */
export const BULLET_LOCK_RANGE = 44;

/** 次に撃てるか。 */
export function ready(last: number | null, now: number, cool: number): boolean {
  return last === null || now - last >= cool;
}
