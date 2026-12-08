/** 一回の往復から取れた、往復時間とサーバーとの時計のずれ。 */
export type Sample = { rtt: number; offset: number };

/**
 * c0: こちらが ping を出した時刻（こちらの時計）
 * s : サーバーが受け取った時刻（サーバーの時計）
 * c2: pong が返ってきた時刻（こちらの時計）
 */
export function sampleOf(c0: number, s: number, c2: number): Sample {
  return { rtt: c2 - c0, offset: s - (c0 + c2) / 2 };
}

/** 往復が一番短かった標本。行きと帰りの偏りが一番小さいので、ずれの推定が一番正しい。 */
export function best(samples: Sample[]): Sample | null {
  let b: Sample | null = null;
  for (const s of samples) if (b === null || s.rtt < b.rtt) b = s;
  return b;
}

const DEFAULT_CAP = 32;
const READY_AT = 5;

/** 直近の標本を輪で持ち、最小 RTT のものからサーバーとの時計のずれを出す。 */
export class Clock {
  readonly #cap: number;
  readonly #samples: Sample[] = [];
  #i = 0;

  constructor(cap = DEFAULT_CAP) {
    this.#cap = Math.max(1, cap);
  }

  add(c0: number, s: number, c2: number): void {
    if (![c0, s, c2].every(Number.isFinite)) return;
    if (c2 < c0) return; // 計測中に時計が巻き戻った
    const sample = sampleOf(c0, s, c2);
    if (this.#samples.length < this.#cap) this.#samples.push(sample);
    else this.#samples[this.#i] = sample;
    this.#i = (this.#i + 1) % this.#cap;
  }

  get #best(): Sample | null {
    return best(this.#samples);
  }

  /** こちらの時刻に足すとサーバーの時刻になる値。 */
  get offset(): number {
    return this.#best?.offset ?? 0;
  }

  get rtt(): number {
    return this.#best?.rtt ?? 0;
  }

  get ready(): boolean {
    return this.#samples.length >= READY_AT;
  }

  get n(): number {
    return this.#samples.length;
  }
}
