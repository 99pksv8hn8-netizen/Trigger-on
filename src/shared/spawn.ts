import { roadCentres } from "./city";

/** 降りられる場所の数。設計書の上限（10人）に合わせる。 */
export const SLOTS = 10;

/**
 * 交差点に降りる。建物の中に出ることは決してない（道は必ず空いているから）。
 * 外側の交差点から順に使うので、最初はみんな離れている。
 */
function spots(): { x: number; z: number }[] {
  const lines = roadCentres();
  const all: { x: number; z: number }[] = [];
  for (const x of lines) for (const z of lines) all.push({ x, z });

  // 街の端に近い順。同じ距離なら座標の順で並べて、毎回同じ結果にする。
  all.sort((a, b) => {
    const d = Math.hypot(b.x, b.z) - Math.hypot(a.x, a.z);
    return d !== 0 ? d : a.x !== b.x ? a.x - b.x : a.z - b.z;
  });

  // 上位から角度順に並べ直すと、席の番号が隣どうしでも場所は隣にならない。
  const pick = all.slice(0, SLOTS);
  pick.sort((a, b) => Math.atan2(a.x, a.z) - Math.atan2(b.x, b.z));
  return pick;
}

const SPOTS = spots();

/** 席ごとの立ち位置と向き。街の真ん中を向いて降りる。 */
export function spawnOf(seat: number): { x: number; z: number; yaw: number } {
  const p = SPOTS[((seat % SLOTS) + SLOTS) % SLOTS] ?? { x: 0, z: 0 };
  return { x: p.x, z: p.z, yaw: Math.atan2(p.x, p.z) };
}
