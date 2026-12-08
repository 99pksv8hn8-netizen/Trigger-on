/**
 * 直近の計測値を輪で持ち、百分位を出す。
 * 信用できない標本（サーバーが時刻を置き換えたもの）は drop() で数だけ数える。
 */
export class Roll {
  readonly #cap: number;
  readonly #buf: number[] = [];
  #i = 0;
  #last: number | null = null;
  #dropped = 0;

  constructor(cap: number) {
    this.#cap = Math.max(1, cap);
  }

  push(ms: number): void {
    if (!Number.isFinite(ms)) return;
    // 片道がマイナスになるのは物理的にありえない。時計合わせが狂っている印。
    // 積むと p95 を下げて偽の合格を作るので、捨てた数として数える。
    if (ms < 0) {
      this.#dropped += 1;
      return;
    }
    if (this.#buf.length < this.#cap) this.#buf.push(ms);
    else this.#buf[this.#i] = ms;
    this.#i = (this.#i + 1) % this.#cap;
    this.#last = ms;
  }

  /** 信用できない標本を一つ捨てた、と数える。 */
  drop(): void {
    this.#dropped += 1;
  }

  /** q は 0〜1。標本が無ければ null。 */
  p(q: number): number | null {
    const n = this.#buf.length;
    if (n === 0) return null;
    const sorted = [...this.#buf].sort((a, b) => a - b);
    const i = Math.min(n - 1, Math.max(0, Math.round(q * (n - 1))));
    return sorted[i]!;
  }

  get n(): number {
    return this.#buf.length;
  }

  get last(): number | null {
    return this.#last;
  }

  get dropped(): number {
    return this.#dropped;
  }
}

/** この標本を片道の計測に数えてよいか。 */
export function countable(c: {
  mine: boolean;
  clamped: boolean;
  clockReady: boolean;
  hidden: boolean;
  /** 建てた人の時計が合っていたか。合っていないと、そのずれが丸ごと数字に乗る。 */
  synced: boolean;
  /** この窓が普通の速さで描けていたか。 */
  smooth: boolean;
}): boolean {
  return !c.mine && !c.clamped && c.clockReady && !c.hidden && c.synced && c.smooth;
}

/** これより長い間が空いたフレームは、普通に描けていない。 */
export const SMOOTH_MS = 120;

/**
 * 描画が普通の速さで回っているか。
 *
 * 裏に回った窓だけでなく、**並べて見えていても手前にない窓**は
 * ブラウザが描画を秒1回以下まで落とす。document.hidden は false のままなので、
 * それでは捕まらない。フレームの間隔そのものを見るのが確実。
 */
export function isSmooth(frameMs: number | null): boolean {
  if (frameMs === null || !Number.isFinite(frameMs)) return false;
  return frameMs <= SMOOTH_MS;
}
