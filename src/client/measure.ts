/**
 * 片道の測り方。
 *
 * offset は「自分のローカル時刻に足すとサーバー時刻になる値」（clock.ts）。
 * 建てる側と受ける側は別々の端末で、どちらの時計も信用できない。
 * そこで、建てる側が送る時刻を先にサーバー時刻へ直しておく。
 * こうすると、引き算の両辺が同じ時計の上に乗る。
 */

/** 建てる側：指を離した自分の時刻を、サーバー時刻に直して送る。 */
export function stampAt(localNow: number, offset: number): number {
  return localNow + offset;
}

/** 受ける側：描いた自分の時刻をサーバー時刻に直し、建てられた時刻を引く。 */
export function oneWayMs(paintedLocal: number, offset: number, atServer: number): number {
  return paintedLocal + offset - atServer;
}
