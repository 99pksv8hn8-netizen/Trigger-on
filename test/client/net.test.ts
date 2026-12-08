import { it, expect, vi, beforeEach, afterEach } from "vitest";
import { backoffMs, connect, type Sock } from "../../src/client/net";
import type { ServerMsg } from "../../src/shared/protocol";

type Handler = (e: { data?: unknown }) => void;

class FakeSock implements Sock {
  static made: FakeSock[] = [];
  sent: string[] = [];
  closed = false;
  #on: Record<string, Handler[]> = {};
  constructor(readonly url: string) {
    FakeSock.made.push(this);
  }
  send(d: string) { this.sent.push(d); }
  close() { this.closed = true; this.fire("close", {}); }
  addEventListener(t: string, fn: Handler) { (this.#on[t] ??= []).push(fn); }
  fire(t: string, e: { data?: unknown }) { for (const fn of this.#on[t] ?? []) fn(e); }
  open() { this.fire("open", {}); }
  deliver(m: ServerMsg | string) { this.fire("message", { data: typeof m === "string" ? m : JSON.stringify(m) }); }
  get msgs() { return this.sent.map((s) => JSON.parse(s)); }
}

let now = 0;
const mk = (url: string) => new FakeSock(url);
const opts = () => ({ mkSock: mk as unknown as (u: string) => Sock, now: () => now });

const handlers = () => ({
  welcome: vi.fn(), built: vi.fn(), reject: vi.fn(),
  joined: vi.fn(), left: vi.fn(), status: vi.fn(), all: vi.fn(), swung: vi.fn(), guard: vi.fn(), blocked: vi.fn(), sniped: vi.fn(), fired: vi.fn(), pop: vi.fn(), padded: vi.fn(), unpad: vi.fn(), match: vi.fn(), begin: vi.fn(), over: vi.fn(), reaped: vi.fn(), broke: vi.fn(), relic: vi.fn(), waved: vi.fn(), hp: vi.fn(), down: vi.fn(), back: vi.fn(),
});

beforeEach(() => { FakeSock.made = []; now = 0; vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const last = () => FakeSock.made[FakeSock.made.length - 1]!;

it("繋がると welcome を渡す", () => {
  const on = handlers();
  connect("ws://x/ws/r", on, opts());
  last().open();
  last().deliver({ t: "welcome", seat: 2, seats: [2], now: 99, pieces: [], hp: 100, pads: [] });
  expect(on.welcome).toHaveBeenCalledWith(expect.objectContaining({ seat: 2 }));
});

it("build の seq は 1 から増える", () => {
  const net = connect("ws://x/ws/r", handlers(), opts());
  last().open();
  expect(net.build({ x: 0, y: 0, z: 0 }, "n", 10, true)).toBe(1);
  expect(net.build({ x: 1, y: 0, z: 0 }, "floor", 20, true)).toBe(2);
  const builds = last().msgs.filter((m) => m.t === "build");
  expect(builds).toHaveLength(2);
  expect(builds[1]).toMatchObject({ seq: 2, cell: { x: 1, y: 0, z: 0 }, face: "floor", at: 20, synced: true });
});

it("built と reject をそれぞれに渡す", () => {
  const on = handlers();
  connect("ws://x/ws/r", on, opts());
  last().open();
  last().deliver({ t: "built", seat: 1, cell: { x: 0, y: 0, z: 0 }, face: "n", at: 5, clamped: false, synced: true });
  last().deliver({ t: "reject", seq: 3, why: "taken" });
  expect(on.built).toHaveBeenCalledTimes(1);
  expect(on.reject).toHaveBeenCalledWith(expect.objectContaining({ seq: 3, why: "taken" }));
});

it("サーバーから壊れたものが来ても落ちない", () => {
  const on = handlers();
  connect("ws://x/ws/r", on, opts());
  last().open();
  expect(() => { last().deliver("{{{"); last().deliver("null"); }).not.toThrow();
  expect(on.built).not.toHaveBeenCalled();
});

it("毎秒 ping を投げ、pong で時計が育つ", () => {
  const net = connect("ws://x/ws/r", handlers(), opts());
  last().open();
  for (let i = 0; i < 5; i++) {
    const before = last().msgs.filter((m) => m.t === "ping").length;
    vi.advanceTimersByTime(1000);
    const pings = last().msgs.filter((m) => m.t === "ping");
    expect(pings.length).toBeGreaterThan(before);
    const p = pings[pings.length - 1]!;
    now += 40;
    last().deliver({ t: "pong", id: p.id, c0: p.c0, s: p.c0 + 20 });
  }
  expect(net.clock.ready).toBe(true);
  expect(net.clock.rtt).toBe(40);
});

it("切れたら status を知らせて、待ってから繋ぎ直す", () => {
  const on = handlers();
  connect("ws://x/ws/r", on, opts());
  last().open();
  expect(FakeSock.made).toHaveLength(1);
  last().fire("close", {});
  expect(on.status).toHaveBeenCalledWith("切れた");
  vi.advanceTimersByTime(backoffMs(0));
  expect(FakeSock.made).toHaveLength(2);
});

it("自分で閉じたら繋ぎ直さない", () => {
  const net = connect("ws://x/ws/r", handlers(), opts());
  last().open();
  net.close();
  vi.advanceTimersByTime(60_000);
  expect(FakeSock.made).toHaveLength(1);
});

it("待ち時間は倍々で、4秒で頭打ち", () => {
  expect(backoffMs(0)).toBe(500);
  expect(backoffMs(1)).toBe(1000);
  expect(backoffMs(2)).toBe(2000);
  expect(backoffMs(3)).toBe(4000);
  expect(backoffMs(9)).toBe(4000);
});
