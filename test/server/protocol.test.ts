import { it, expect } from "vitest";
import { MAX_MSG, decodeClient, encode, type ServerMsg } from "../../src/shared/protocol";

it("正しい build は通る", () => {
  const m = { t: "build", seq: 1, cell: { x: 0, y: 0, z: 0 }, face: "n", at: 123, synced: true };
  expect(decodeClient(JSON.stringify(m))).toEqual(m);
});

it("正しい ping は通る", () => {
  const m = { t: "ping", id: 7, c0: 1234.5 };
  expect(decodeClient(JSON.stringify(m))).toEqual(m);
});

it("知らない種類は null", () => {
  expect(decodeClient('{"t":"explode"}')).toBeNull();
});

it("壊れた JSON は null", () => {
  expect(decodeClient("{{{")).toBeNull();
  expect(decodeClient("")).toBeNull();
});

it("数字のはずが文字列なら null", () => {
  expect(decodeClient('{"t":"build","seq":"1","cell":{"x":0,"y":0,"z":0},"face":"n","at":0,"synced":true}')).toBeNull();
});

it("synced が無い、または真偽でないなら null", () => {
  expect(decodeClient('{"t":"build","seq":1,"cell":{"x":0,"y":0,"z":0},"face":"n","at":0}')).toBeNull();
  expect(decodeClient('{"t":"build","seq":1,"cell":{"x":0,"y":0,"z":0},"face":"n","at":0,"synced":"yes"}')).toBeNull();
});

it("NaN や Infinity は null", () => {
  expect(decodeClient('{"t":"build","seq":1,"cell":{"x":1e999,"y":0,"z":0},"face":"n","at":0,"synced":true}')).toBeNull();
  expect(decodeClient('{"t":"ping","id":1,"c0":1e999}')).toBeNull();
});

it("面が知らない値なら null", () => {
  expect(decodeClient('{"t":"build","seq":1,"cell":{"x":0,"y":0,"z":0},"face":"up","at":0,"synced":true}')).toBeNull();
});

it("cell が無いと null", () => {
  expect(decodeClient('{"t":"build","seq":1,"at":0,"face":"n","synced":true}')).toBeNull();
  expect(decodeClient('{"t":"build","seq":1,"cell":null,"face":"n","at":0,"synced":true}')).toBeNull();
  expect(decodeClient('{"t":"build","seq":1,"cell":[1,2,3],"face":"n","at":0,"synced":true}')).toBeNull();
});

it("64KB を超える入力は中身を見ずに null", () => {
  const big = JSON.stringify({ t: "ping", id: 1, c0: 0, pad: "x".repeat(MAX_MSG) });
  expect(big.length).toBeGreaterThan(MAX_MSG);
  expect(decodeClient(big)).toBeNull();
});

it("バイナリは null", () => {
  expect(decodeClient(new ArrayBuffer(8))).toBeNull();
});

it("null や数値そのものは null", () => {
  expect(decodeClient(null)).toBeNull();
  expect(decodeClient(42)).toBeNull();
  expect(decodeClient(undefined)).toBeNull();
  expect(decodeClient('"just a string"')).toBeNull();
  expect(decodeClient("[]")).toBeNull();
});

it("encode は JSON の文字列を返す", () => {
  const m: ServerMsg = { t: "joined", seat: 3 };
  expect(JSON.parse(encode(m))).toEqual(m);
});

it("encode した built が往復する", () => {
  const m: ServerMsg = {
    t: "built", seat: 1, cell: { x: 2, y: 3, z: 4 }, face: "floor", at: 99, clamped: true, synced: true,
  };
  expect(JSON.parse(encode(m))).toEqual(m);
});

it("swing を受け取る", () => {
  expect(decodeClient(JSON.stringify({ t: "swing", seq: 4, at: 1234 })))
    .toEqual({ t: "swing", seq: 4, at: 1234 });
});

it("壊れた swing は捨てる", () => {
  expect(decodeClient(JSON.stringify({ t: "swing", seq: "4", at: 1 }))).toBe(null);
  expect(decodeClient(JSON.stringify({ t: "swing", seq: 1 }))).toBe(null);
  expect(decodeClient(JSON.stringify({ t: "swing", seq: 1, at: Infinity }))).toBe(null);
});
