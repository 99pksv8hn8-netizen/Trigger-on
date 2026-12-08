/**
 * 斬れる範囲。サーバーが「誰に当たったか」を決めるために使う。
 * 高さは見ない（同じ階にいる人どうしの話なので、平面で足りる）。
 */

export type Spot2 = { x: number; z: number };

/** 刃の届く長さ（m）。 */
export const BLADE = 2.6;

/** 刃の広がり。向いている先から左右それぞれこの角度まで（ラジアン）。 */
export const BLADE_ARC = Math.PI / 4;

/** 振ってから次に振れるまで（ミリ秒）。 */
export const SWING_MS = 420;

/** 削る量。三発で退避する重さにしてある。 */
export const BLADE_BITE = 34;

/**
 * 相手が刃の範囲に入っているか。
 * yaw 0 は -Z 向き。向いている先は (-sin, -cos)。
 */
export function inArc(from: Spot2, yaw: number, to: Spot2, reach: number, arc: number): boolean {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d > reach) return false;
  if (d < 1e-6) return true; // 重なっている
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  return (dx * fx + dz * fz) / d >= Math.cos(arc);
}

/** 前に振った時刻から、いま振れるか。 */
export function canSwing(last: number | null, now: number): boolean {
  return last === null || now - last >= SWING_MS;
}

/**
 * 薙ぎ払い。刃を伸ばして、遠くまで横に薙ぐ一撃。
 * 届く範囲が広い代わりに、次まで長く待つ。
 * 薙いだ先にある「建てた壁」は斬り落とされる（街の建物は斬れない）。
 */

/** 届く長さ（m）。普通の斬りの三倍以上。 */
export const REAP = 9;

/** 広がり。左右それぞれこの角度まで。普通の斬りより広い。 */
export const REAP_ARC = Math.PI / 3.6;

/** 次に薙げるまで（ミリ秒）。 */
export const REAP_MS = 5200;

/** 削る量。二発で退避する重さ。 */
export const REAP_BITE = 52;

/** 次に薙げるか。 */
export function canReap(last: number | null, now: number): boolean {
  return last === null || now - last >= REAP_MS;
}
