/**
 * トリガー構成。持っている技のなかから、試合に持ち込む分を選ぶ。
 *
 * 技そのものはサーバーが全部知っている。ここで決めるのは
 * 「どれを手元のボタンに並べるか」だけなので、
 * 外した技を無理に使おうとしても何も起きない（画面が送らない）。
 */

export type Trigger = {
  id: string;
  name: string;
  /** 一行の説明。選ぶときに読む。 */
  hint: string;
  /** パソコンのキー。 */
  key: string;
};

/** 持ち込める数。 */
export const SLOTS = 4;

export const ALL_TRIGGERS: Trigger[] = [
  { id: "swing", name: "斬り", hint: "目の前を素早く斬る。近づいての撃ち合いの軸", key: "左クリック" },
  { id: "reap", name: "薙ぎ払い", hint: "刃を伸ばして9m先まで薙ぐ。建てた壁も斬り落とす", key: "Z" },
  { id: "guard", name: "盾", hint: "目の前に一瞬だけ板を出す。前からの攻撃を止める", key: "Shift" },
  { id: "rampart", name: "壁起こし", hint: "一マス先に壁が一度にせり上がる", key: "R" },
  { id: "pad", name: "跳板", hint: "足元に板を置く。踏むと屋根まで跳べる", key: "G" },
  { id: "bullet", name: "弾", hint: "曲がって相手を追いかける弾", key: "X" },
  { id: "snipe", name: "狙撃", hint: "70m先まで一撃。壁ごしには当たらない", key: "C" },
];

const KNOWN = new Set(ALL_TRIGGERS.map((t) => t.id));

/** 最初の構成。近づいても離れても戦えるように選んである。 */
export function defaultSet(): string[] {
  return ["swing", "guard", "rampart", "bullet"];
}

/** その構成は使えるか。 */
export function isValid(set: string[]): boolean {
  if (set.length === 0 || set.length > SLOTS) return false;
  if (new Set(set).size !== set.length) return false;
  return set.every((id) => KNOWN.has(id));
}

/** 押した技を入れる、または外す。枠がいっぱいなら何も起きない。 */
export function toggle(set: string[], id: string): string[] {
  if (!KNOWN.has(id)) return set;
  if (set.includes(id)) return set.filter((v) => v !== id);
  if (set.length >= SLOTS) return set;
  return [...set, id];
}

/** 技の名前。知らない技なら空。 */
export function label(id: string): string {
  return ALL_TRIGGERS.find((t) => t.id === id)?.name ?? "";
}
