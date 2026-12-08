import { keyOf, type Cell, type Face } from "../shared/grid";
import type { Occupancy, Piece } from "../shared/build";

/** 画面に対してやること。main.ts がこれをそのまま scene に流す。 */
export type Effect =
  | { do: "nothing" }
  | { do: "clear" }
  | { do: "add"; cell: Cell; face: Face; mine: boolean }
  | { do: "recolor"; cell: Cell; face: Face; mine: boolean }
  | { do: "remove"; cell: Cell; face: Face };

const NOTHING: Effect = { do: "nothing" };

type Held = { piece: Piece; confirmed: boolean };

/**
 * クライアントが思っている盤。
 *
 * 自分の建築は、サーバーの返事を待たずに先に入れる（confirmed: false）。
 * サーバーが確定したら confirmed: true にする。
 *
 * 肝は「却下は、まだ確定していない自分のものだけを消す」こと。
 * 同じ面を取り合って負けたとき、却下より先に勝った相手の建築が届く。
 * そこで無条件に消すと、勝った相手の壁が自分の画面からだけ消えて、
 * そのマスが永久に穴になる。
 */
export class ClientBoard {
  readonly #held = new Map<string, Held>();
  readonly #pending = new Map<number, string>();
  #seat: number | null = null;

  /** canPlace に渡すための、サーバーの盤の形。 */
  get occ(): Occupancy {
    const m: Occupancy = new Map();
    for (const [k, h] of this.#held) m.set(k, h.piece);
    return m;
  }

  get seat(): number | null {
    return this.#seat;
  }

  /** まだサーバーの返事が来ていない自分の建築の数。 */
  get pending(): number {
    return this.#pending.size;
  }

  has(cell: Cell, face: Face): boolean {
    return this.#held.has(keyOf(cell, face));
  }

  mine(cell: Cell, face: Face): boolean {
    const h = this.#held.get(keyOf(cell, face));
    return h !== undefined && h.piece.seat === this.#seat;
  }

  /** welcome：画面を全部消してから、サーバーの盤を入れ直す。 */
  reset(pieces: Piece[], seat: number): Effect[] {
    this.#held.clear();
    this.#pending.clear();
    this.#seat = seat;
    const out: Effect[] = [{ do: "clear" }];
    for (const p of pieces) {
      this.#held.set(keyOf(p.cell, p.face), { piece: p, confirmed: true });
      out.push({ do: "add", cell: p.cell, face: p.face, mine: p.seat === seat });
    }
    return out;
  }

  /** 自分が建てた。サーバーを待たずに画面へ出す。 */
  optimistic(cell: Cell, face: Face, at: number, seq: number): Effect {
    const k = keyOf(cell, face);
    if (this.#held.has(k)) return NOTHING;
    this.#held.set(k, { piece: { cell, face, seat: this.#seat ?? -1, at }, confirmed: false });
    this.#pending.set(seq, k);
    return { do: "add", cell, face, mine: true };
  }

  /** サーバーが建築を確定した。 */
  confirm(p: Piece): Effect {
    const k = keyOf(p.cell, p.face);
    const mine = p.seat === this.#seat;
    const was = this.#held.get(k);
    this.#held.set(k, { piece: p, confirmed: true });
    // 自分のものが通ったなら、もう返事を待たなくていい。
    if (mine) {
      for (const [seq, key] of this.#pending) {
        if (key === k) this.#pending.delete(seq);
      }
    }
    if (was === undefined) return { do: "add", cell: p.cell, face: p.face, mine };
    // 先に出していたものが、実は相手のものだった（取り合いに負けた）
    const wasMine = was.piece.seat === this.#seat;
    if (wasMine !== mine) return { do: "recolor", cell: p.cell, face: p.face, mine };
    return NOTHING;
  }

  /** サーバーが却下した。確定済みのものには触らない。 */
  reject(seq: number): Effect {
    const k = this.#pending.get(seq);
    if (k === undefined) return NOTHING;
    this.#pending.delete(seq);
    const h = this.#held.get(k);
    if (h === undefined || h.confirmed) return NOTHING;
    this.#held.delete(k);
    return { do: "remove", cell: h.piece.cell, face: h.piece.face };
  }

  /** 薙ぎ払いなどで壁が斬り落とされた。盤からも消す。 */
  forget(cell: Cell, face: Face): Effect {
    const k = keyOf(cell, face);
    if (!this.#held.has(k)) return NOTHING;
    this.#held.delete(k);
    return { do: "remove", cell, face };
  }
}
