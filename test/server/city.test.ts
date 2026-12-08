import { it, expect } from "vitest";
import { BLOCK, ROAD, cityOf, citySolid, inCity } from "../../src/shared/city";
import { HALF } from "../../src/shared/grid";
import { canPlace, place } from "../../src/shared/build";

const city = cityOf();

it("建物が何棟か建っている", () => {
  expect(city.length).toBeGreaterThan(8);
});

it("何度呼んでも同じ街になる（サーバーと画面で一致させるため）", () => {
  const a = cityOf();
  const b = cityOf();
  expect(JSON.stringify(a)).toBe(JSON.stringify(b));
});

it("建物は盤の中に収まっている", () => {
  for (const b of city) {
    expect(b.x).toBeGreaterThanOrEqual(-HALF);
    expect(b.z).toBeGreaterThanOrEqual(-HALF);
    expect(b.x + b.w).toBeLessThanOrEqual(HALF);
    expect(b.z + b.d).toBeLessThanOrEqual(HALF);
    expect(b.levels).toBeGreaterThan(0);
  }
});

it("建物どうしが重ならない", () => {
  for (let i = 0; i < city.length; i++) {
    for (let j = i + 1; j < city.length; j++) {
      const a = city[i]!;
      const b = city[j]!;
      const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.z + a.d <= b.z || b.z + b.d <= a.z;
      expect(apart).toBe(true);
    }
  }
});

it("道は空いている", () => {
  // 道の筋（ROAD 本ぶん）には建物が無い
  const onRoad = (v: number) => ((v % (BLOCK + ROAD)) + BLOCK + ROAD) % (BLOCK + ROAD) >= BLOCK;
  for (const b of city) {
    for (let x = b.x; x < b.x + b.w; x++) expect(onRoad(x)).toBe(false);
    for (let z = b.z; z < b.z + b.d; z++) expect(onRoad(z)).toBe(false);
  }
});

it("建物の中は中、外は外", () => {
  const b = city[0]!;
  expect(inCity(city, { x: b.x, y: 0, z: b.z })).toBe(true);
  expect(inCity(city, { x: b.x, y: b.levels, z: b.z })).toBe(false); // 屋根の上は外
  expect(inCity(city, { x: b.x - 1, y: 0, z: b.z })).toBe(false);
});

it("建物の外周の面が壁になる", () => {
  const solid = citySolid(city);
  const b = city[0]!;
  // 西の端のマスの西面は、外と中の境目なので塞がっている
  expect(solid({ x: b.x, y: 0, z: b.z }, "w")).toBe(true);
  // 建物の中どうしの境目は壁にならない（通り抜けられる必要はないが、面としては要らない）
  if (b.w > 1) expect(solid({ x: b.x + 1, y: 0, z: b.z }, "w")).toBe(false);
});

it("屋根の高さより上には壁が無い", () => {
  const solid = citySolid(city);
  const b = city[0]!;
  expect(solid({ x: b.x, y: b.levels, z: b.z }, "w")).toBe(false);
});

it("道の真ん中には壁が無い", () => {
  const solid = citySolid(city);
  const road = BLOCK; // 最初の道の筋
  for (const f of ["n", "e", "s", "w"] as const) {
    expect(solid({ x: road, y: 0, z: road }, f)).toBe(false);
  }
});

it("建物の中には建てられない", () => {
  const b = city[0]!;
  const r = canPlace(new Map(), { x: b.x, y: 0, z: b.z }, "n", HALF, city);
  expect(r).toEqual({ ok: false, why: "in-city" });
});

it("建物の外なら建てられる", () => {
  const r = canPlace(new Map(), { x: BLOCK, y: 0, z: BLOCK }, "n", HALF, city);
  expect(r.ok).toBe(true);
});

it("屋根の上には建てられる", () => {
  const b = city[0]!;
  const r = canPlace(new Map(), { x: b.x, y: b.levels, z: b.z }, "n", HALF, city);
  expect(r.ok).toBe(true);
});

it("街を渡さなければ今までどおり建てられる", () => {
  const b = city[0]!;
  expect(canPlace(new Map(), { x: b.x, y: 0, z: b.z }, "n", HALF).ok).toBe(true);
});

it("place も街の中を断る", () => {
  const b = city[0]!;
  const occ = new Map();
  const r = place(occ, { cell: { x: b.x, y: 0, z: b.z }, face: "n", seat: 1, at: 0 }, HALF, city);
  expect(r).toEqual({ ok: false, why: "in-city" });
  expect(occ.size).toBe(0);
});

it("道のマスはいつでも建てられる（試験が頼りにしている決まり）", () => {
  for (const v of [-8, -7, -2, -1, 4, 5, 10, 11]) {
    expect(inCity(city, { x: v, y: 0, z: v })).toBe(false);
  }
});
