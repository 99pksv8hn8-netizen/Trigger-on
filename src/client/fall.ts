/**
 * 縦の動き。落ちる、乗る、跳ぶ。
 *
 * 設計書の方式Bのとおり、動きは各自の画面が持つ。サーバーは結果の居場所を受け取るだけ。
 * 床は下から通り抜けられる（一方通行）。横は壁が止めるので、
 * 建物の中に入ってしまうことはない。
 */

/** 落ちる速さの増えかた（m/秒²）。本物の四倍。ふわふわすると戦いにならない。 */
export const GRAVITY = 40;

/**
 * 跳ぶときの初速（m/秒）。3.6m ほど上がり、空にいるのは 0.85 秒。
 * 一階ぶん（3.2m）を少し越える高さにしてある。
 * 建てた床には跳んで乗れるが、二階建ての屋根（6.4m）には一跳びでは届かない。
 * 上に行きたければ建てる、という設計書の筋をここで守っている。
 */
export const JUMP_V = 17;

/** これ以上は速く落ちない（m/秒）。 */
export const TERMINAL = 45;

/** 足がこのぶんだけ面に近ければ、乗っているとみなす（m）。 */
const SNAP = 0.06;

export type Vert = { y: number; vy: number; ground: boolean };

/** 地面にいるときだけ跳べる。 */
export function jump(v: Vert): Vert {
  return v.ground ? { y: v.y, vy: JUMP_V, ground: false } : v;
}

/**
 * 一歩ぶん進める。
 * 下りているあいだは、またいだ面で止まる。上っているあいだは何も止めない。
 */
export function drop(v: Vert, dt: number, heights: number[]): Vert {
  const vy = Math.max(-TERMINAL, v.vy - GRAVITY * dt);
  const next = v.y + vy * dt;

  if (vy > 0) return { y: next, vy, ground: false };

  // 足の高さから next までのあいだにある面のうち、一番高いもの
  let land: number | null = null;
  for (const h of heights) {
    if (h > v.y + SNAP) continue;
    if (h < next) continue;
    if (land === null || h > land) land = h;
  }
  if (land === null) return { y: next, vy, ground: false };
  return { y: land, vy: 0, ground: true };
}
