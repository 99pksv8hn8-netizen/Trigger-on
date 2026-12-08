import { BULLET_LOCK, BULLET_LOCK_RANGE, BULLET_SPEED, BULLET_TURN } from "./shot";

/** これより横へ外れたら追うのをやめる（cos 70度）。 */
const KEEP_CHASE = Math.cos(Math.PI * 70 / 180);
import type { Vec3 } from "./ray";
import type { Mark } from "./aim";

/**
 * 射手の弾。まっすぐ出て、相手のほうへ曲がりながら追いかける。
 * 動かすのはサーバー。画面は配られた場所を見せるだけ。
 */

export type Bullet = {
  id: number;
  /** 撃った人の席。自分の弾には当たらない。 */
  seat: number;
  x: number; y: number; z: number;
  /** 進む向き。長さは常に 1。 */
  dx: number; dy: number; dz: number;
  /** 生まれた時刻。寿命を測るのに使う。 */
  born: number;
};

/**
 * 追いかける相手を選ぶ。前のほうにいて、近い人。
 * 撃ったあとに選び直さないので、出した瞬間の狙いが効く。
 */
export function aimAt(from: Vec3, dir: Vec3, marks: Mark[]): Mark | null {
  const len = Math.hypot(dir.x, dir.y, dir.z);
  if (len < 1e-9) return null;
  const ux = dir.x / len;
  const uy = dir.y / len;
  const uz = dir.z / len;
  const limit = Math.cos(BULLET_LOCK);

  let best: Mark | null = null;
  let bestFar = Infinity;
  for (const m of marks) {
    const px = m.x - from.x;
    const py = m.y + 1 - from.y;
    const pz = m.z - from.z;
    const far = Math.hypot(px, py, pz);
    if (far < 1e-6 || far > BULLET_LOCK_RANGE) continue;
    if ((px * ux + py * uy + pz * uz) / far < limit) continue;
    if (far >= bestFar) continue;
    best = m;
    bestFar = far;
  }
  return best;
}

/**
 * 一歩ぶん進める。追う相手がいれば、そのぶんだけ向きを寄せる。
 * 向きの長さは 1 のまま保つ（保たないと速さが変わってしまう）。
 */
export function fly(b: Bullet, dt: number, target: Vec3 | null): Bullet {
  // 入ってきた向きが 1 でないこともあるので、ここで揃える
  const n0 = Math.hypot(b.dx, b.dy, b.dz) || 1;
  let dx = b.dx / n0;
  let dy = b.dy / n0;
  let dz = b.dz / n0;

  if (target !== null) {
    const wx = target.x - b.x;
    const wy = target.y - b.y;
    const wz = target.z - b.z;
    const far = Math.hypot(wx, wy, wz);
    // 追い越したらもう曲がらない。U ターンされると避けようがなくなる。
    const ahead = (wx * dx + wy * dy + wz * dz) / (far || 1);
    if (far > 1e-6 && ahead >= KEEP_CHASE) {
      // 相手の向きへ、決めた割合だけ寄せる
      const k = Math.min(1, BULLET_TURN * dt);
      dx += (wx / far - dx) * k;
      dy += (wy / far - dy) * k;
      dz += (wz / far - dz) * k;
      const len = Math.hypot(dx, dy, dz) || 1;
      dx /= len;
      dy /= len;
      dz /= len;
    }
  }

  const step = BULLET_SPEED * dt;
  return {
    ...b,
    x: b.x + dx * step,
    y: b.y + dy * step,
    z: b.z + dz * step,
    dx, dy, dz,
  };
}
