import { it, expect } from "vitest";
import { ClientBoard } from "../../src/client/board";
import type { Cell, Face } from "../../src/shared/grid";

const C: Cell = { x: 1, y: 0, z: 1 };
const F: Face = "n";
const ME = 0;
const YOU = 1;

const fresh = () => {
  const b = new ClientBoard();
  b.reset([], ME);
  return b;
};

it("自分が先に出したものは、自分の確定で色が変わらない", () => {
  const b = fresh();
  const seq = 1;
  expect(b.optimistic(C, F, 100, seq)).toEqual({ do: "add", cell: C, face: F, mine: true });
  expect(b.confirm({ cell: C, face: F, seat: ME, at: 100 })).toEqual({ do: "nothing" });
});

it("取り合いに負けても、勝った相手の壁は消えない", () => {
  const b = fresh();
  const seq = 1;
  b.optimistic(C, F, 100, seq);
  // サーバーは相手を先に通した
  expect(b.confirm({ cell: C, face: F, seat: YOU, at: 90 })).toEqual({ do: "recolor", cell: C, face: F, mine: false });
  // そのあとに自分への却下が届く
  expect(b.reject(seq)).toEqual({ do: "nothing" });
  expect(b.has(C, F)).toBe(true);
});

it("確定していない自分の建築は、却下で消える", () => {
  const b = fresh();
  b.optimistic(C, F, 100, 1);
  expect(b.reject(1)).toEqual({ do: "remove", cell: C, face: F });
  expect(b.has(C, F)).toBe(false);
});

it("知らない seq の却下は何もしない", () => {
  const b = fresh();
  expect(b.reject(99)).toEqual({ do: "nothing" });
});

it("同じ seq を二度却下しても一度しか消さない", () => {
  const b = fresh();
  b.optimistic(C, F, 100, 1);
  b.reject(1);
  expect(b.reject(1)).toEqual({ do: "nothing" });
});

it("相手の建築はそのまま入る", () => {
  const b = fresh();
  expect(b.confirm({ cell: C, face: F, seat: YOU, at: 10 })).toEqual({ do: "add", cell: C, face: F, mine: false });
});

it("welcome は画面を全部消してから入れ直す", () => {
  const b = fresh();
  b.optimistic(C, F, 100, 1);
  const effects = b.reset(
    [{ cell: { x: 5, y: 0, z: 5 }, face: "floor", seat: YOU, at: 1 }],
    ME,
  );
  expect(effects[0]).toEqual({ do: "clear" });
  expect(effects[1]).toEqual({ do: "add", cell: { x: 5, y: 0, z: 5 }, face: "floor", mine: false });
  // 繋ぎ直す前に自分だけ出していた壁は残らない
  expect(b.has(C, F)).toBe(false);
});

it("繋ぎ直すと、返事の来なかった建築は忘れる", () => {
  const b = fresh();
  b.optimistic(C, F, 100, 1);
  b.reset([], ME);
  expect(b.reject(1)).toEqual({ do: "nothing" });
});

it("席が変わると、自分のものの判定も変わる", () => {
  const b = new ClientBoard();
  b.reset([{ cell: C, face: F, seat: 3, at: 1 }], 3);
  expect(b.mine(C, F)).toBe(true);
});

it("自分の建築が確定したら、返事待ちから外れる", () => {
  const b = fresh();
  b.optimistic(C, F, 100, 1);
  b.confirm({ cell: C, face: F, seat: ME, at: 100 });
  expect(b.pending).toBe(0);
});

it("建て続けても返事待ちが溜まらない", () => {
  const b = fresh();
  for (let i = 0; i < 20; i++) {
    const c = { x: i, y: 0, z: 0 };
    b.optimistic(c, F, 100, i);
    b.confirm({ cell: c, face: F, seat: ME, at: 100 });
  }
  expect(b.pending).toBe(0);
});

it("斬り落とされた壁は盤から消える", () => {
  const b = new ClientBoard();
  b.reset([], 0);
  b.optimistic({ x: 1, y: 0, z: 1 }, "n", 0, 1);
  b.confirm({ cell: { x: 1, y: 0, z: 1 }, face: "n", seat: 0, at: 0 });
  expect(b.has({ x: 1, y: 0, z: 1 }, "n")).toBe(true);

  expect(b.forget({ x: 1, y: 0, z: 1 }, "n")).toEqual({ do: "remove", cell: { x: 1, y: 0, z: 1 }, face: "n" });
  expect(b.has({ x: 1, y: 0, z: 1 }, "n")).toBe(false);
});

it("もともと無い壁を消しても何も起きない", () => {
  const b = new ClientBoard();
  b.reset([], 0);
  expect(b.forget({ x: 9, y: 0, z: 9 }, "n").do).toBe("nothing");
});
