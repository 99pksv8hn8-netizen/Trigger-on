/**
 * 移動はクライアントが決める（設計書のB案）。
 * そのかわり、サーバーが速さに上限をかける。
 * これが無いと、ブラウザをいじるだけで瞬間移動ができてしまう。
 */

/** 走る速さ（m/秒）。実際の移動は 7.5 なので、通信のばらつき分の余裕を足してある。 */
export const MAX_SPEED = 12;

/** これより短い間隔は、1フレームぶんとして扱う。 */
const MIN_GAP_MS = 50;

export type Spot = { x: number; y: number; z: number; yaw: number; t: number };

/**
 * 前の位置から今の位置への移動が、速すぎるか。
 * 高さは数えない。階を移るのは瞬間的でよいので。
 */
export function capped(prev: Spot, next: Spot): boolean {
  const gap = next.t - prev.t;
  if (!Number.isFinite(gap) || gap < 0) return true;

  const dx = next.x - prev.x;
  const dz = next.z - prev.z;
  const dist = Math.hypot(dx, dz);
  if (!Number.isFinite(dist)) return true;

  const seconds = Math.max(gap, MIN_GAP_MS) / 1000;
  return dist > MAX_SPEED * seconds;
}
