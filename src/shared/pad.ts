/**
 * グラスホッパー。足元に置く板。踏むと高く跳ぶ。
 * 置くのと消すのはサーバー。踏んだときに体が跳ねるのは画面側（動きは各自が持つ決まり）。
 */

export type Pad = {
  id: number;
  /** 置いた人の席。 */
  seat: number;
  /** 板の場所。y は板の高さ（足を置く面）。 */
  x: number; y: number; z: number;
  born: number;
};

/** 板の効く広さ（m）。 */
export const PAD_REACH = 1.3;

/** 板が消えるまで（ミリ秒）。 */
export const PAD_LIFE_MS = 22000;

/** 次に置けるまで（ミリ秒）。 */
export const PAD_COOL_MS = 4200;

/** 跳ぶ初速（m/秒）。重力 40 で、上がる高さはおよそ 7.5m。 */
export const PAD_LIFT = 24.5;

/** 足がこのぶんだけ板に近ければ乗っているとみなす（m）。 */
const SNAP = 0.35;

/** まだ生きている板だけを残す。 */
export function livePads(pads: Pad[], now: number): Pad[] {
  return pads.filter((p) => now - p.born <= PAD_LIFE_MS);
}

/** いま踏んでいる板。踏んでいなければ null。 */
export function onPad(
  pads: Pad[],
  at: { x: number; y: number; z: number },
  now: number,
): Pad | null {
  for (const p of pads) {
    if (now - p.born > PAD_LIFE_MS) continue;
    if (Math.abs(at.y - p.y) > SNAP) continue;
    if (Math.hypot(at.x - p.x, at.z - p.z) > PAD_REACH) continue;
    return p;
  }
  return null;
}
