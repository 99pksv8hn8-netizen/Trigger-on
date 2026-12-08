import type { Vec3 } from "./ray";

/**
 * 光線の上にいる相手を探す。狙撃と弾に使う。
 *
 * 相手は「足元から頭までの縦の線」として扱う。球ひとつにすると、
 * 屋根の上から撃ち下ろしたときに当たらなくなる。
 * 頭と胴は分けない。遅れのあるネットワーク越しでそこまで細かくすると理不尽になる。
 */

/** 体の高さ（m）。当たり判定の縦の長さ。 */
export const BODY_H = 1.75;

/** y は足元の高さ。 */
export type Mark = { seat: number; x: number; y: number; z: number };

export type Hit = {
  seat: number;
  /** 撃った所からの距離（m）。 */
  far: number;
  /** 当たった場所。 */
  at: Vec3;
};

/**
 * 手前にいる相手から順に見て、最初に当たった人を返す。
 * seen は「その相手まで壁に遮られずに届くか」。遮られていれば飛ばして奥を見る。
 */
export function onRay(
  from: Vec3,
  dir: Vec3,
  marks: Mark[],
  range: number,
  radius: number,
  seen: (m: Mark) => boolean,
): Hit | null {
  const len = Math.hypot(dir.x, dir.y, dir.z);
  if (len < 1e-9) return null;
  const ux = dir.x / len;
  const uy = dir.y / len;
  const uz = dir.z / len;

  let best: Hit | null = null;
  for (const m of marks) {
    // 光線と、相手の縦の線の、いちばん近づくところを探す
    const wx = from.x - m.x;
    const wy = from.y - m.y;
    const wz = from.z - m.z;

    const b = uy * BODY_H;              // 向き同士の内積
    const c = BODY_H * BODY_H;
    const d = ux * wx + uy * wy + uz * wz;
    const e = BODY_H * wy;
    const denom = c - b * b;            // a = 1（単位ベクトルなので）

    let s = denom > 1e-9 ? (e - b * d) / denom : 0;
    s = Math.max(0, Math.min(1, s));
    let t = b * s - d;
    if (t <= 0 || t > range) continue;

    const px = from.x + ux * t;
    const py = from.y + uy * t;
    const pz = from.z + uz * t;
    const gap = Math.hypot(px - m.x, py - (m.y + BODY_H * s), pz - m.z);
    if (gap > radius) continue;

    if (best !== null && t >= best.far) continue;
    if (!seen(m)) continue;

    best = { seat: m.seat, far: t, at: { x: px, y: py, z: pz } };
  }
  return best;
}
