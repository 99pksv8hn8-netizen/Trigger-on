import { it, expect } from "vitest";
import {
  CELL, MAX_LEVEL, HALF, FACES,
  cellOf, centerOf, keyOf, parseKey, groundCell, faceFromYaw,
  type Face,
} from "../../src/shared/grid";

it("マスの大きさと高さの上限と盤の広さ", () => {
  expect(CELL).toBe(3.2);
  expect(MAX_LEVEL).toBe(10);
  expect(HALF).toBe(16);
});

it("面は床と四方向の五つ", () => {
  expect([...FACES].sort()).toEqual(["e", "floor", "n", "s", "w"]);
});

it("原点まわりのマスは 0", () => {
  expect(cellOf(0, 0, 0)).toEqual({ x: 0, y: 0, z: 0 });
  expect(cellOf(3.1, 0, 3.1)).toEqual({ x: 0, y: 0, z: 0 });
  expect(cellOf(3.3, 0, 0)).toEqual({ x: 1, y: 0, z: 0 });
});

it("負の座標は切り下げる", () => {
  expect(cellOf(-0.1, 0, 0).x).toBe(-1);
});

it("階は 3.2m ごと", () => {
  expect(cellOf(0, 3.3, 0).y).toBe(1);
});

it("中心は角から半マス", () => {
  expect(centerOf({ x: 0, y: 0, z: 0 })).toEqual({ x: 1.6, y: 1.6, z: 1.6 });
});

it("key は往復する", () => {
  const c = { x: -3, y: 2, z: 7 };
  expect(parseKey(keyOf(c, "w"))).toEqual({ cell: c, face: "w" });
});

it("壊れた key は null", () => {
  expect(parseKey("1,2")).toBeNull();
  expect(parseKey("a,b,c,n")).toBeNull();
  expect(parseKey("1,2,3,q")).toBeNull();
  expect(parseKey("1.5,2,3,n")).toBeNull();
});

it("下を向いた光線は地面のマスに当たる", () => {
  expect(groundCell({ x: 1.6, y: 5, z: 1.6 }, { x: 0, y: -1, z: 0 }, 100)).toEqual({ x: 0, y: 0, z: 0 });
});

it("上を向いた光線は当たらない", () => {
  expect(groundCell({ x: 0, y: 5, z: 0 }, { x: 0, y: 1, z: 0 }, 100)).toBeNull();
});

it("遠すぎる光線は当たらない", () => {
  expect(groundCell({ x: 0, y: 5, z: 0 }, { x: 0, y: -0.01, z: 1 }, 10)).toBeNull();
});

it("yaw から向いている面が出る", () => {
  expect(faceFromYaw(0)).toBe("n");
  expect(faceFromYaw(Math.PI / 2)).toBe("e");
  expect(faceFromYaw(Math.PI)).toBe("s");
  expect(faceFromYaw(-Math.PI / 2)).toBe("w");
  expect(faceFromYaw(2 * Math.PI)).toBe("n");
});

it("yaw が境目でも四方向のどれかになる", () => {
  for (let a = -10; a <= 10; a += 0.37) {
    const f: Face = faceFromYaw(a);
    expect(["n", "e", "s", "w"]).toContain(f);
  }
});
