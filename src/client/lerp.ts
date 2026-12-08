/**
 * 他人の居場所は、秒15回しか届かない。そのまま描くとカクつくので、
 * 少しだけ過去を描いて、届いた二点の間をなめらかに繋ぐ。
 */

/** どれだけ過去を描くか。配る間隔より少し長く取ると、間が途切れない。 */
export const DELAY_MS = 90;

export type Snap = { t: number; x: number; y: number; z: number; yaw: number };

/** 角度を -π〜π に畳む。 */
const wrap = (a: number): number => {
  const t = (a + Math.PI) % (Math.PI * 2);
  return (t < 0 ? t + Math.PI * 2 : t) - Math.PI;
};

/** 向きの補間。境目をまたぐときは短いほうに回る。 */
const lerpAngle = (a: number, b: number, k: number): number => wrap(a + wrap(b - a) * k);

export class Lerper {
  #old: Snap | null = null;
  #now: Snap | null = null;

  push(s: Snap): void {
    if (this.#now !== null && s.t < this.#now.t) return; // 遅れて届いた古いものは捨てる
    this.#old = this.#now;
    this.#now = s;
  }

  /** 描く時刻を渡すと、そのときの居場所を返す。 */
  at(when: number): Snap | null {
    const now = this.#now;
    if (now === null) return null;
    const old = this.#old;
    const target = when - DELAY_MS;

    if (old === null || target >= now.t) return now;
    if (target <= old.t) return old;

    const span = now.t - old.t;
    if (span <= 0) return now;
    const k = (target - old.t) / span;

    return {
      t: target,
      x: old.x + (now.x - old.x) * k,
      y: old.y + (now.y - old.y) * k,
      z: old.z + (now.z - old.z) * k,
      yaw: lerpAngle(old.yaw, now.yaw, k),
    };
  }
}
