import { isFace, type Cell, type Face } from "./grid";
import type { Piece, Why } from "./build";
import type { Pad } from "./pad";
import type { Phase } from "./match";

/** これより大きい入力は中身を見ずに捨てる。 */
export const MAX_MSG = 64 * 1024;

export type ClientMsg =
  | { t: "ping"; id: number; c0: number }
  | { t: "move"; x: number; y: number; z: number; yaw: number }
  | { t: "build"; seq: number; cell: Cell; face: Face; at: number; synced: boolean }
  | { t: "swing"; seq: number; at: number }
  | { t: "shield"; seq: number; at: number }
  // 壁起こし。自分のいるマスと、どちら側に起こすか。
  | { t: "raise"; seq: number; cell: Cell; face: Face; at: number }
  // 狙撃。狙う向きは撃った本人が決めて送る。
  | { t: "snipe"; seq: number; at: number; dx: number; dy: number; dz: number }
  // 射手の弾。狙う向きは撃った本人が決めて送る。
  | { t: "fire"; seq: number; at: number; dx: number; dy: number; dz: number }
  // グラスホッパー。足元に跳ぶ板を置く。
  | { t: "pad"; seq: number; at: number; x: number; y: number; z: number }
  // 薙ぎ払い。刃を伸ばして遠くまで薙ぐ。
  | { t: "reap"; seq: number; at: number }
  // 飛刃を撃つ。
  | { t: "wave"; seq: number; at: number };

export type ServerMsg =
  | { t: "welcome"; seat: number; seats: number[]; now: number; pieces: Piece[]; hp: number; pads: Pad[] }
  | { t: "pong"; id: number; c0: number; s: number }
  | { t: "built"; seat: number; cell: Cell; face: Face; at: number; clamped: boolean; synced: boolean }
  | { t: "reject"; seq: number; why: Why }
  | { t: "joined"; seat: number }
  | { t: "left"; seat: number }
  | { t: "all"; now: number; spots: Spot[]; shots?: Shot[] }
  // 誰かが刃を振った。当たったかどうかとは別で、絵のために配る。
  | { t: "swung"; seat: number; at: number }
  // シールドを出した。出した瞬間の向きで固定される。
  | { t: "guard"; seat: number; at: number; yaw: number }
  // シールドが攻撃を止めた。
  | { t: "blocked"; seat: number; by: number }
  // 誰かが狙撃した。曳光を引くために、撃った所と着いた所を配る。
  | { t: "sniped"; seat: number; at: number; x: number; y: number; z: number;
      tx: number; ty: number; tz: number }
  // 弾を撃った。絵と音のために配る。中身の位置は all に乗る。
  | { t: "fired"; seat: number; at: number; id: number }
  // 弾が消えた。当たったか、壁に当たったか、寿命が尽きたか。
  | { t: "pop"; id: number; x: number; y: number; z: number; hit: boolean }
  // 板が置かれた。
  | { t: "padded"; pad: Pad }
  // 板が消えた。
  | { t: "unpad"; id: number }
  // 試合の様子。段階が変わったときと、ときどき配る。
  | { t: "match"; phase: Phase; zone: number; alive: number; startsIn: number }
  // 試合が始まった。みんな満タンに戻って、出現位置に立つ。
  | { t: "begin"; at: number }
  // 試合が終わった。winner は勝った人の席（引き分けなら -1）。
  | { t: "over"; winner: number; at: number }
  // 誰かが薙ぎ払った。
  | { t: "reaped"; seat: number; at: number }
  // 建てた壁が斬り落とされた。
  | { t: "broke"; cell: Cell; face: Face }
  // 飛刃の居どころ。落ちている場所か、持っている人。両方 null なら、まだ降りていない。
  | { t: "relic"; x: number | null; z: number | null; holder: number | null }
  // 飛刃の斬撃が飛んだ。
  | { t: "waved"; seat: number; id: number; x: number; y: number; z: number;
      dx: number; dz: number; at: number }
  // 体力が変わった。by は削った人の席（自分で減った場合は -1）。
  | { t: "hp"; seat: number; hp: number; by: number }
  // やられて退避した。光って消える場所を渡す。
  | { t: "down"; seat: number; by: number; at: number; x: number; y: number; z: number }
  // 戻ってきた。
  | { t: "back"; seat: number; x: number; y: number; z: number; yaw: number; hp: number };

/** 一人分の居場所。サーバーがまとめて配る。 */
export type Shot = { id: number; seat: number; x: number; y: number; z: number };

export type Spot = { seat: number; x: number; y: number; z: number; yaw: number };

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function asCell(v: unknown): Cell | null {
  if (!isPlainObject(v)) return null;
  if (!num(v["x"]) || !num(v["y"]) || !num(v["z"])) return null;
  return { x: v["x"], y: v["y"], z: v["z"] };
}

/**
 * クライアントから来たものを、信じてよい形に変えて返す。
 * 少しでもおかしければ null。部屋はこれを通さない入力を一切触らない。
 */
export function decodeClient(raw: unknown): ClientMsg | null {
  if (typeof raw !== "string") return null;
  if (raw.length === 0 || raw.length > MAX_MSG) return null;

  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isPlainObject(v)) return null;

  switch (v["t"]) {
    case "ping": {
      if (!num(v["id"]) || !num(v["c0"])) return null;
      return { t: "ping", id: v["id"], c0: v["c0"] };
    }
    case "move": {
      if (!num(v["x"]) || !num(v["y"]) || !num(v["z"]) || !num(v["yaw"])) return null;
      return { t: "move", x: v["x"], y: v["y"], z: v["z"], yaw: v["yaw"] };
    }
    case "build": {
      if (!num(v["seq"]) || !num(v["at"])) return null;
      if (!isFace(v["face"])) return null;
      if (typeof v["synced"] !== "boolean") return null;
      const cell = asCell(v["cell"]);
      if (cell === null) return null;
      return { t: "build", seq: v["seq"], cell, face: v["face"], at: v["at"], synced: v["synced"] };
    }
    case "swing": {
      if (!num(v["seq"]) || !num(v["at"])) return null;
      return { t: "swing", seq: v["seq"], at: v["at"] };
    }
    case "shield": {
      if (!num(v["seq"]) || !num(v["at"])) return null;
      return { t: "shield", seq: v["seq"], at: v["at"] };
    }
    case "snipe": {
      if (!num(v["seq"]) || !num(v["at"])) return null;
      if (!num(v["dx"]) || !num(v["dy"]) || !num(v["dz"])) return null;
      return { t: "snipe", seq: v["seq"], at: v["at"], dx: v["dx"], dy: v["dy"], dz: v["dz"] };
    }
    case "reap": {
      if (!num(v["seq"]) || !num(v["at"])) return null;
      return { t: "reap", seq: v["seq"], at: v["at"] };
    }
    case "wave": {
      if (!num(v["seq"]) || !num(v["at"])) return null;
      return { t: "wave", seq: v["seq"], at: v["at"] };
    }
    case "pad": {
      if (!num(v["seq"]) || !num(v["at"])) return null;
      if (!num(v["x"]) || !num(v["y"]) || !num(v["z"])) return null;
      return { t: "pad", seq: v["seq"], at: v["at"], x: v["x"], y: v["y"], z: v["z"] };
    }
    case "fire": {
      if (!num(v["seq"]) || !num(v["at"])) return null;
      if (!num(v["dx"]) || !num(v["dy"]) || !num(v["dz"])) return null;
      return { t: "fire", seq: v["seq"], at: v["at"], dx: v["dx"], dy: v["dy"], dz: v["dz"] };
    }
    case "raise": {
      if (!num(v["seq"]) || !num(v["at"])) return null;
      if (!isFace(v["face"])) return null;
      const cell = asCell(v["cell"]);
      if (cell === null) return null;
      return { t: "raise", seq: v["seq"], cell, face: v["face"], at: v["at"] };
    }
    default:
      return null;
  }
}

export function encode(m: ServerMsg): string {
  return JSON.stringify(m);
}
