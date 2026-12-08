import { SELF } from "cloudflare:test";
import { it, expect } from "vitest";
import type { ServerMsg, ClientMsg } from "../../src/shared/protocol";

let n = 0;
const freshRoom = () => `r${++n}-${Math.random().toString(36).slice(2, 8)}`;

type Conn = {
  send(m: ClientMsg | string): void;
  next(pred: (m: ServerMsg) => boolean, ms?: number): Promise<ServerMsg>;
  drain(ms: number): Promise<ServerMsg[]>;
  close(): void;
  welcome: Extract<ServerMsg, { t: "welcome" }>;
};

async function connect(room: string): Promise<Conn> {
  const res = await SELF.fetch(`https://example.com/ws/${room}`, {
    headers: { Upgrade: "websocket" },
  });
  const ws = res.webSocket;
  if (!ws) throw new Error(`no websocket (status ${res.status})`);
  ws.accept();

  const inbox: ServerMsg[] = [];
  const waiters: { pred: (m: ServerMsg) => boolean; go: (m: ServerMsg) => void }[] = [];
  ws.addEventListener("message", (e: MessageEvent) => {
    const m = JSON.parse(String(e.data)) as ServerMsg;
    const i = waiters.findIndex((w) => w.pred(m));
    if (i >= 0) waiters.splice(i, 1)[0]!.go(m);
    else inbox.push(m);
  });

  const next = (pred: (m: ServerMsg) => boolean, ms = 2000): Promise<ServerMsg> => {
    const i = inbox.findIndex(pred);
    if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]!);
    return new Promise((go, fail) => {
      const t = setTimeout(() => fail(new Error("待っていたメッセージが来なかった")), ms);
      waiters.push({ pred, go: (m) => { clearTimeout(t); go(m); } });
    });
  };

  const conn: Conn = {
    send: (m) => ws.send(typeof m === "string" ? m : JSON.stringify(m)),
    next,
    drain: async (ms) => {
      await new Promise((r) => setTimeout(r, ms));
      return inbox.splice(0, inbox.length);
    },
    close: () => ws.close(),
    welcome: (await next((m) => m.t === "welcome")) as Extract<ServerMsg, { t: "welcome" }>,
  };
  return conn;
}

const B = (cell: { x: number; y: number; z: number }, face = "n", at = Date.now(), seq = 1): ClientMsg =>
  ({ t: "build", seq, cell, face: face as "n", at, synced: true });

it("二人が繋ぐと違う席と welcome をもらう", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  expect(a.welcome.t).toBe("welcome");
  expect(b.welcome.t).toBe("welcome");
  expect(a.welcome.seat).not.toBe(b.welcome.seat);
  a.close(); b.close();
});

it("建てると本人にも相手にも built が届く", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  a.send(B({ x: 1, y: 0, z: 1 }));
  const ma = await a.next((m) => m.t === "built");
  const mb = await b.next((m) => m.t === "built");
  expect(ma).toMatchObject({ t: "built", seat: a.welcome.seat, cell: { x: 1, y: 0, z: 1 }, face: "n" });
  expect(mb).toMatchObject({ t: "built", seat: a.welcome.seat });
  a.close(); b.close();
});

it("同じ面を二人が狙うと、後のほうが taken で却下される", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  const cell = { x: 2, y: 0, z: 2 };
  a.send(B(cell));
  b.send(B(cell));
  const got = [...(await a.drain(300)), ...(await b.drain(300))];
  expect(got.filter((m) => m.t === "built")).toHaveLength(2); // 1回の建築が2人に届く
  const rejects = got.filter((m) => m.t === "reject");
  expect(rejects).toHaveLength(1);
  expect(rejects[0]).toMatchObject({ t: "reject", why: "taken" });
  a.close(); b.close();
});

it("10階は too-high で却下される", async () => {
  const room = freshRoom();
  const a = await connect(room);
  a.send(B({ x: 0, y: 10, z: 0 }, "floor"));
  expect(await a.next((m) => m.t === "reject")).toMatchObject({ why: "too-high", seq: 1 });
  a.close();
});

it("壊れたメッセージを送っても接続は切れず、次の建築は通る", async () => {
  const room = freshRoom();
  const a = await connect(room);
  a.send("{{{");
  a.send("x".repeat(70000));
  a.send('{"t":"explode"}');
  a.send("[]");
  a.send(B({ x: 3, y: 0, z: 3 }));
  expect(await a.next((m) => m.t === "built")).toMatchObject({ cell: { x: 3, y: 0, z: 3 } });
  a.close();
});

it("あとから繋いだ人の welcome に既存の建築が全部入っている", async () => {
  const room = freshRoom();
  const a = await connect(room);
  for (const z of [0, 1, 2]) {
    a.send(B({ x: 0, y: 0, z }, "n", Date.now(), z + 1));
    await a.next((m) => m.t === "built");
  }
  const c = await connect(room);
  expect(c.welcome.pieces).toHaveLength(3);
  a.close(); c.close();
});

it("遠い過去の at は置き換えられて clamped が立つ", async () => {
  const room = freshRoom();
  const a = await connect(room);
  a.send(B({ x: 4, y: 0, z: 4 }, "n", 0));
  const m = (await a.next((x) => x.t === "built")) as Extract<ServerMsg, { t: "built" }>;
  expect(m.clamped).toBe(true);
  expect(Math.abs(m.at - Date.now())).toBeLessThan(5000);
  a.close();
});

it("窓の中の at はそのまま通る", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const at = Date.now() - 50;
  a.send(B({ x: 5, y: 0, z: 5 }, "n", at));
  const m = (await a.next((x) => x.t === "built")) as Extract<ServerMsg, { t: "built" }>;
  expect(m.clamped).toBe(false);
  expect(m.at).toBe(at);
  a.close();
});

it("ping を送ると pong に c0 がそのまま返る", async () => {
  const room = freshRoom();
  const a = await connect(room);
  a.send({ t: "ping", id: 9, c0: 1234.5 });
  const m = (await a.next((x) => x.t === "pong")) as Extract<ServerMsg, { t: "pong" }>;
  expect(m.id).toBe(9);
  expect(m.c0).toBe(1234.5);
  expect(Number.isFinite(m.s)).toBe(true);
  a.close();
});

it("切れた人の席は空き、残った人に left が届く", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  const seatB = b.welcome.seat;
  b.close();
  expect(await a.next((m) => m.t === "left")).toMatchObject({ t: "left", seat: seatB });
  a.close();
});

it("入ってきた人がいると、先にいた人に joined が届く", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  expect(await a.next((m) => m.t === "joined")).toMatchObject({ t: "joined", seat: b.welcome.seat });
  a.close(); b.close();
});

it("あとから入った人の welcome に、すでにいる人の席が入っている", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  const c = await connect(room);
  expect([...c.welcome.seats].sort()).toEqual([a.welcome.seat, b.welcome.seat, c.welcome.seat].sort());
  a.close(); b.close(); c.close();
});

it("最初の一人の welcome には自分の席だけ入っている", async () => {
  const room = freshRoom();
  const a = await connect(room);
  expect(a.welcome.seats).toEqual([a.welcome.seat]);
  a.close();
});

it("時計が合っていない人の建築は synced=false のまま配られる", async () => {
  const room = freshRoom();
  const a = await connect(room);
  a.send({ t: "build", seq: 1, cell: { x: -1, y: 0, z: -1 }, face: "n", at: Date.now(), synced: false });
  const m = (await a.next((x) => x.t === "built")) as Extract<ServerMsg, { t: "built" }>;
  expect(m.synced).toBe(false);
  a.close();
});

it("時計が合っている人の建築は synced=true で配られる", async () => {
  const room = freshRoom();
  const a = await connect(room);
  a.send({ t: "build", seq: 1, cell: { x: -2, y: 0, z: -2 }, face: "n", at: Date.now(), synced: true });
  const m = (await a.next((x) => x.t === "built")) as Extract<ServerMsg, { t: "built" }>;
  expect(m.synced).toBe(true);
  a.close();
});

it("窓は狭い。2秒前の at はもう置き換えられる", async () => {
  const room = freshRoom();
  const a = await connect(room);
  a.send({ t: "build", seq: 1, cell: { x: 10, y: 0, z: 10 }, face: "n", at: Date.now() - 2000, synced: true });
  const m = (await a.next((x) => x.t === "built")) as Extract<ServerMsg, { t: "built" }>;
  expect(m.clamped).toBe(true);
  a.close();
});

const M = (x: number, z: number, yaw = 0): ClientMsg => ({ t: "move", x, y: 1.7, z, yaw });

it("動くと、まとめた居場所が全員に配られる", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  a.send(M(10, 20));
  const m = (await b.next((x) => x.t === "all")) as Extract<ServerMsg, { t: "all" }>;
  const mine = m.spots.find((s) => s.seat === a.welcome.seat);
  expect(mine).toMatchObject({ x: 10, z: 20 });
  a.close(); b.close();
});

it("速すぎる移動は捨てられ、前の居場所が残る", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  a.send(M(1, 1));
  await b.next((x) => x.t === "all");
  a.send(M(900, 900)); // 瞬間移動
  await new Promise((r) => setTimeout(r, 250));
  const got = await b.drain(200);
  const last = got.filter((x) => x.t === "all").at(-1) as Extract<ServerMsg, { t: "all" }> | undefined;
  const mine = last?.spots.find((s) => s.seat === a.welcome.seat);
  expect(mine).toMatchObject({ x: 1, z: 1 });
  a.close(); b.close();
});

it("壊れた move は捨てられて、接続は切れない", async () => {
  const room = freshRoom();
  const a = await connect(room);
  a.send('{"t":"move","x":"あ","y":0,"z":0,"yaw":0}');
  a.send('{"t":"move","x":1e999,"y":0,"z":0,"yaw":0}');
  a.send(B({ x: 11, y: 0, z: 11 }));
  expect(await a.next((m) => m.t === "built")).toMatchObject({ cell: { x: 11, y: 0, z: 11 } });
  a.close();
});

it("切れた人は居場所から消える", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  const seatB = b.welcome.seat;
  b.send(M(5, 5));
  await a.next((x) => x.t === "all");
  b.close();
  await new Promise((r) => setTimeout(r, 300));
  const got = await a.drain(250);
  const last = got.filter((x) => x.t === "all").at(-1) as Extract<ServerMsg, { t: "all" }> | undefined;
  if (last) expect(last.spots.find((s) => s.seat === seatB)).toBeUndefined();
  a.close();
});

// ── 戦い ──────────────────────────────────────────────

const AT = (x: number, z: number, yaw = 0): ClientMsg => ({ t: "move", x, y: 1.7, z, yaw });
const SW = (seq = 1): ClientMsg => ({ t: "swing", seq, at: Date.now() });

it("はじめは体力が満タン", async () => {
  const room = freshRoom();
  const a = await connect(room);
  expect(a.welcome.hp).toBe(100);
  a.close();
});

it("振ったことは全員に伝わる", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  a.send(SW());
  const m = await b.next((m) => m.t === "swung");
  expect(m).toMatchObject({ t: "swung", seat: a.welcome.seat });
  a.close(); b.close();
});

it("目の前の相手を斬ると体力が減る", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  a.send(AT(0, 0, 0));          // -Z を向いて立つ
  b.send(AT(0, -1.5, 0));       // その正面
  await a.drain(60);
  a.send(SW());
  const hit = await b.next((m) => m.t === "hp");
  expect(hit).toMatchObject({ t: "hp", seat: b.welcome.seat, by: a.welcome.seat });
  expect((hit as { hp: number }).hp).toBeLessThan(100);
  a.close(); b.close();
});

it("後ろにいる相手は斬れない", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  a.send(AT(0, 0, 0));
  b.send(AT(0, 2.0, 0));        // 背中側
  await a.drain(60);
  a.send(SW());
  await a.next((m) => m.t === "swung");
  const rest = await a.drain(200);
  expect(rest.some((m) => m.t === "hp")).toBe(false);
  a.close(); b.close();
});

it("自分は斬れない", async () => {
  const room = freshRoom();
  const a = await connect(room);
  a.send(AT(0, 0, 0));
  await a.drain(60);
  a.send(SW());
  await a.next((m) => m.t === "swung");
  expect((await a.drain(200)).some((m) => m.t === "hp")).toBe(false);
  a.close();
});

it("連続で振っても二回目は無視される", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  a.send(AT(0, 0, 0));
  b.send(AT(0, -1.5, 0));
  await a.drain(60);
  a.send(SW(1));
  a.send(SW(2));
  await a.next((m) => m.t === "swung");
  const rest = await a.drain(250);
  expect(rest.filter((m) => m.t === "swung").length).toBe(0);
  a.close(); b.close();
});

it("削りきると退避して、居場所の配信から消える", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  a.send(AT(0, 0, 0));
  b.send(AT(0, -1.5, 0));
  for (let i = 0; i < 4; i++) {
    await a.drain(460);
    a.send(SW(i + 1));
  }
  const down = await b.next((m) => m.t === "down", 4000);
  expect(down).toMatchObject({ t: "down", seat: b.welcome.seat, by: a.welcome.seat });

  const after = await a.drain(300);
  const snaps = after.filter((m): m is Extract<ServerMsg, { t: "all" }> => m.t === "all");
  expect(snaps.length).toBeGreaterThan(0);
  for (const s of snaps) expect(s.spots.some((p) => p.seat === b.welcome.seat)).toBe(false);
  a.close(); b.close();
});

it("退避した人は建てられない", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  a.send(AT(0, 0, 0));
  b.send(AT(0, -1.5, 0));
  for (let i = 0; i < 4; i++) {
    await a.drain(460);
    a.send(SW(i + 1));
  }
  await b.next((m) => m.t === "down", 4000);
  b.send(B({ x: 4, y: 0, z: 4 }, "n", Date.now(), 77));
  const r = await b.next((m) => m.t === "reject");
  expect(r).toMatchObject({ seq: 77, why: "downed" });
  a.close(); b.close();
});

it("退避した人は振れない", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  a.send(AT(0, 0, 0));
  b.send(AT(0, -1.5, 0));
  for (let i = 0; i < 4; i++) {
    await a.drain(460);
    a.send(SW(i + 1));
  }
  await b.next((m) => m.t === "down", 4000);
  await b.drain(100);
  b.send(SW(9));
  expect((await b.drain(250)).some((m) => m.t === "swung")).toBe(false);
  a.close(); b.close();
});

const SH = (seq = 1): ClientMsg => ({ t: "shield", seq, at: Date.now() });

/** a が (0,0) で -Z を向き、b がその正面で a を向いて立つ。 */
async function faceOff(room: string) {
  const a = await connect(room);
  const b = await connect(room);
  a.send(AT(0, 0, 0));
  b.send(AT(0, -1.5, Math.PI));
  await a.drain(80);
  return { a, b };
}

it("シールドを出したことは全員に伝わる", async () => {
  const { a, b } = await faceOff(freshRoom());
  b.send(SH());
  const m = await a.next((m) => m.t === "guard");
  expect(m).toMatchObject({ t: "guard", seat: b.welcome.seat });
  a.close(); b.close();
});

it("シールドを出していれば前からの攻撃は止まる", async () => {
  const { a, b } = await faceOff(freshRoom());
  b.send(SH());
  await a.next((m) => m.t === "guard");
  a.send(SW());
  const blocked = await a.next((m) => m.t === "blocked");
  expect(blocked).toMatchObject({ seat: b.welcome.seat, by: a.welcome.seat });
  expect((await a.drain(200)).some((m) => m.t === "hp")).toBe(false);
  a.close(); b.close();
});

it("後ろを向いていると止められない", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  a.send(AT(0, 0, 0));
  b.send(AT(0, -1.5, 0));   // a に背を向ける
  await a.drain(80);
  b.send(SH());
  await a.next((m) => m.t === "guard");
  a.send(SW());
  const hit = await a.next((m) => m.t === "hp");
  expect((hit as { hp: number }).hp).toBeLessThan(100);
  a.close(); b.close();
});

it("シールドが消えたあとは止められない", async () => {
  const { a, b } = await faceOff(freshRoom());
  b.send(SH());
  await a.next((m) => m.t === "guard");
  await a.drain(1200);       // SHIELD_MS = 1100 を越える
  a.send(SW());
  const hit = await a.next((m) => m.t === "hp");
  expect((hit as { hp: number }).hp).toBeLessThan(100);
  a.close(); b.close();
});

it("シールドは続けて出せない", async () => {
  const { a, b } = await faceOff(freshRoom());
  b.send(SH(1));
  await a.next((m) => m.t === "guard");
  b.send(SH(2));
  expect((await a.drain(250)).some((m) => m.t === "guard")).toBe(false);
  a.close(); b.close();
});

it("退避中はシールドを出せない", async () => {
  const { a, b } = await faceOff(freshRoom());
  for (let i = 0; i < 4; i++) {
    await a.drain(460);
    a.send(SW(i + 1));
  }
  await b.next((m) => m.t === "down", 4000);
  await b.drain(100);
  b.send(SH(9));
  expect((await b.drain(250)).some((m) => m.t === "guard")).toBe(false);
  a.close(); b.close();
});

const RA = (cell: { x: number; y: number; z: number }, face = "n", seq = 1): ClientMsg =>
  ({ t: "raise", seq, cell, face: face as "n", at: Date.now() });

it("壁起こしで何枚かまとめて立つ", async () => {
  const room = freshRoom();
  const a = await connect(room);
  a.send(RA({ x: 4, y: 0, z: 4 }));
  const got: ServerMsg[] = [];
  for (let i = 0; i < 6; i++) got.push(await a.next((m) => m.t === "built"));
  expect(got.length).toBe(6);
  const keys = new Set(got.map((m) => JSON.stringify((m as { cell: unknown }).cell)));
  expect(keys.size).toBe(6);
  a.close();
});

it("壁起こしは街の中には立たない（立てられるぶんだけ立つ）", async () => {
  const room = freshRoom();
  const a = await connect(room);
  // 建物にめり込む位置。立てられる枚数が 6 より少なくなる。
  a.send(RA({ x: 13, y: 0, z: 13 }));
  const built = (await a.drain(400)).filter((m) => m.t === "built");
  expect(built.length).toBeLessThan(6);
  a.close();
});

it("壁起こしは続けて使えない", async () => {
  const room = freshRoom();
  const a = await connect(room);
  a.send(RA({ x: 4, y: 0, z: 4 }, "n", 1));
  await a.next((m) => m.t === "built");
  await a.drain(250);
  a.send(RA({ x: 4, y: 0, z: -2 }, "n", 2));
  expect((await a.drain(300)).some((m) => m.t === "built")).toBe(false);
  a.close();
});

it("退避中は壁起こしも使えない", async () => {
  const { a, b } = await faceOff(freshRoom());
  for (let i = 0; i < 4; i++) {
    await a.drain(460);
    a.send(SW(i + 1));
  }
  await b.next((m) => m.t === "down", 4000);
  await b.drain(100);
  b.send(RA({ x: 4, y: 0, z: 4 }, "n", 9));
  expect((await b.drain(300)).some((m) => m.t === "built")).toBe(false);
  a.close(); b.close();
});

// ── 撃ちもの ──────────────────────────────────────────

const SN = (dx: number, dy: number, dz: number, seq = 1): ClientMsg =>
  ({ t: "snipe", seq, at: Date.now(), dx, dy, dz });

// 道の上（x = 16m は道のまん中）。建物に遮られない見通しのきく線。
it("狙撃は遠くの相手に当たる", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  a.send(AT(16, 0, 0));
  b.send(AT(16, -40, 0));          // 40m 先
  await a.drain(80);
  a.send(SN(0, 0, -1));
  const hit = await b.next((m) => m.t === "hp");
  expect(hit).toMatchObject({ seat: b.welcome.seat, by: a.welcome.seat });
  expect((hit as { hp: number }).hp).toBeLessThan(50);
  a.close(); b.close();
});

it("狙撃は射程の外には届かない", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  a.send(AT(16, 0, 0));
  b.send(AT(16, -90, 0));
  await a.drain(80);
  a.send(SN(0, 0, -1));
  await a.next((m) => m.t === "sniped");
  expect((await a.drain(250)).some((m) => m.t === "hp")).toBe(false);
  a.close(); b.close();
});

it("狙撃したことは全員に伝わる（曳光のため）", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  a.send(AT(0, 0, 0));
  await a.drain(60);
  a.send(SN(0, 0, -1));
  expect(await b.next((m) => m.t === "sniped")).toMatchObject({ seat: a.welcome.seat });
  a.close(); b.close();
});

it("狙撃は続けて撃てない", async () => {
  const room = freshRoom();
  const a = await connect(room);
  a.send(AT(0, 0, 0));
  await a.drain(60);
  a.send(SN(0, 0, -1, 1));
  await a.next((m) => m.t === "sniped");
  a.send(SN(0, 0, -1, 2));
  expect((await a.drain(300)).some((m) => m.t === "sniped")).toBe(false);
  a.close();
});

it("シールドは狙撃も止める", async () => {
  const { a, b } = await faceOff(freshRoom());
  b.send(SH());
  await a.next((m) => m.t === "guard");
  a.send(SN(0, 0, -1));
  expect(await a.next((m) => m.t === "blocked")).toMatchObject({ seat: b.welcome.seat });
  expect((await a.drain(200)).some((m) => m.t === "hp")).toBe(false);
  a.close(); b.close();
});

it("退避中は狙撃できない", async () => {
  const { a, b } = await faceOff(freshRoom());
  for (let i = 0; i < 4; i++) {
    await a.drain(460);
    a.send(SW(i + 1));
  }
  await b.next((m) => m.t === "down", 4000);
  await b.drain(100);
  b.send(SN(0, 0, 1, 9));
  expect((await b.drain(250)).some((m) => m.t === "sniped")).toBe(false);
  a.close(); b.close();
});

const FI = (dx: number, dy: number, dz: number, seq = 1): ClientMsg =>
  ({ t: "fire", seq, at: Date.now(), dx, dy, dz });

it("撃った弾は居場所の配信に乗って流れる", async () => {
  const room = freshRoom();
  const a = await connect(room);
  a.send(AT(16, 0, 0));
  await a.drain(80);
  a.send(FI(0, 0, -1));
  const snaps = (await a.drain(400)).filter(
    (m): m is Extract<ServerMsg, { t: "all" }> => m.t === "all" && (m.shots?.length ?? 0) > 0,
  );
  expect(snaps.length).toBeGreaterThan(1);
  const first = snaps[0]!.shots![0]!;
  const later = snaps[snaps.length - 1]!.shots![0]!;
  expect(later.z).toBeLessThan(first.z);   // -Z へ進んでいる
  a.close();
});

it("弾は相手に当たって削る", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  a.send(AT(16, 0, 0));
  b.send(AT(16, -12, 0));
  await a.drain(80);
  a.send(FI(0, 0, -1));
  const hit = await b.next((m) => m.t === "hp", 3000);
  expect(hit).toMatchObject({ seat: b.welcome.seat, by: a.welcome.seat });
  a.close(); b.close();
});

it("弾は自分には当たらない", async () => {
  const room = freshRoom();
  const a = await connect(room);
  a.send(AT(16, 0, 0));
  await a.drain(80);
  a.send(FI(0, 0, -1));
  expect((await a.drain(600)).some((m) => m.t === "hp")).toBe(false);
  a.close();
});

it("弾は壁に当たって消える", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  a.send(AT(16, 0, 0));
  b.send(AT(16, -12, 0));
  await a.drain(80);
  // 二人のあいだに壁を立てる（x=5 の筋、z=-2 のあたり）
  a.send(B({ x: 5, y: 0, z: -2 }, "n", Date.now(), 90));
  a.send(B({ x: 5, y: 1, z: -2 }, "n", Date.now(), 91));
  await a.drain(150);
  a.send(FI(0, 0, -1, 2));
  expect((await a.drain(900)).some((m) => m.t === "hp")).toBe(false);
  a.close(); b.close();
});

it("弾は続けて撃てない", async () => {
  const room = freshRoom();
  const a = await connect(room);
  a.send(AT(16, 0, 0));
  await a.drain(80);
  a.send(FI(0, 0, -1, 1));
  await a.next((m) => m.t === "fired");
  a.send(FI(0, 0, -1, 2));
  expect((await a.drain(300)).some((m) => m.t === "fired")).toBe(false);
  a.close();
});

it("退避中は撃てない", async () => {
  const { a, b } = await faceOff(freshRoom());
  for (let i = 0; i < 4; i++) {
    await a.drain(460);
    a.send(SW(i + 1));
  }
  await b.next((m) => m.t === "down", 4000);
  await b.drain(100);
  b.send(FI(0, 0, 1, 9));
  expect((await b.drain(250)).some((m) => m.t === "fired")).toBe(false);
  a.close(); b.close();
});

const PD = (x: number, y: number, z: number, seq = 1): ClientMsg =>
  ({ t: "pad", seq, at: Date.now(), x, y, z });

it("置いた板は全員に伝わる", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  a.send(PD(16, 0, 16));
  const m = await b.next((m) => m.t === "padded");
  expect(m).toMatchObject({ t: "padded" });
  expect((m as { pad: { x: number } }).pad.x).toBe(16);
  a.close(); b.close();
});

it("あとから入った人にも板が見える", async () => {
  const room = freshRoom();
  const a = await connect(room);
  a.send(PD(16, 0, 16));
  await a.next((m) => m.t === "padded");
  const b = await connect(room);
  expect(b.welcome.pads.length).toBe(1);
  a.close(); b.close();
});

it("板は続けて置けない", async () => {
  const room = freshRoom();
  const a = await connect(room);
  a.send(PD(16, 0, 16, 1));
  await a.next((m) => m.t === "padded");
  a.send(PD(16, 0, 20, 2));
  expect((await a.drain(300)).some((m) => m.t === "padded")).toBe(false);
  a.close();
});

it("退避中は板を置けない", async () => {
  const { a, b } = await faceOff(freshRoom());
  for (let i = 0; i < 4; i++) {
    await a.drain(460);
    a.send(SW(i + 1));
  }
  await b.next((m) => m.t === "down", 4000);
  await b.drain(100);
  b.send(PD(16, 0, 16, 9));
  expect((await b.drain(250)).some((m) => m.t === "padded")).toBe(false);
  a.close(); b.close();
});

// ── 試合 ──────────────────────────────────────────────

it("一人では試合が始まらない", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const m = await a.next((m) => m.t === "match", 2500);
  expect(m).toMatchObject({ phase: "まちあわせ" });
  a.close();
});

it("試合の様子が配られる", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const m = (await a.next((m) => m.t === "match", 2500)) as
    Extract<ServerMsg, { t: "match" }>;
  expect(m.zone).toBeGreaterThan(0);
  expect(m.alive).toBeGreaterThanOrEqual(1);
  a.close();
});

it("二人揃うと始まるまでの残り時間が出る", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  const m = (await a.next(
    (m) => m.t === "match" && (m as { startsIn: number }).startsIn > 0, 3000,
  )) as Extract<ServerMsg, { t: "match" }>;
  expect(m.startsIn).toBeGreaterThan(0);
  expect(m.phase).toBe("まちあわせ");
  a.close(); b.close();
});

// ── 薙ぎ払い ──────────────────────────────────────────

const RP = (seq = 1): ClientMsg => ({ t: "reap", seq, at: Date.now() });

it("薙ぎ払いは遠くの相手に届く", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const b = await connect(room);
  a.send(AT(16, 0, 0));
  b.send(AT(16, -7, 0));         // 普通の斬りでは届かない 7m
  await a.drain(80);
  a.send(SW(1));                 // 普通の斬りでは当たらない
  await a.next((m) => m.t === "swung");
  expect((await a.drain(200)).some((m) => m.t === "hp")).toBe(false);
  a.send(RP(2));
  const hit = await b.next((m) => m.t === "hp");
  expect(hit).toMatchObject({ seat: b.welcome.seat, by: a.welcome.seat });
  a.close(); b.close();
});

it("薙ぎ払いは建てた壁を斬り落とす", async () => {
  const room = freshRoom();
  const a = await connect(room);
  a.send(AT(16, 0, 0));
  await a.drain(80);
  // 目の前（-Z 側）に壁を建てる
  a.send(B({ x: 5, y: 0, z: -1 }, "n", Date.now(), 70));
  await a.next((m) => m.t === "built");
  a.send(RP(2));
  const broke = await a.next((m) => m.t === "broke");
  expect(broke).toMatchObject({ face: "n" });
  a.close();
});

it("薙ぎ払いは街の建物は斬れない", async () => {
  const room = freshRoom();
  const a = await connect(room);
  a.send(AT(16, 0, 0));
  await a.drain(80);
  a.send(RP());
  await a.next((m) => m.t === "reaped");
  expect((await a.drain(250)).some((m) => m.t === "broke")).toBe(false);
  a.close();
});

it("薙ぎ払いは続けて使えない", async () => {
  const room = freshRoom();
  const a = await connect(room);
  a.send(AT(16, 0, 0));
  await a.drain(80);
  a.send(RP(1));
  await a.next((m) => m.t === "reaped");
  a.send(RP(2));
  expect((await a.drain(300)).some((m) => m.t === "reaped")).toBe(false);
  a.close();
});

it("退避中は薙ぎ払えない", async () => {
  const { a, b } = await faceOff(freshRoom());
  for (let i = 0; i < 4; i++) {
    await a.drain(460);
    a.send(SW(i + 1));
  }
  await b.next((m) => m.t === "down", 4000);
  await b.drain(100);
  b.send(RP(9));
  expect((await b.drain(250)).some((m) => m.t === "reaped")).toBe(false);
  a.close(); b.close();
});

// ── 飛刃 ──────────────────────────────────────────────

const WV = (seq = 1): ClientMsg => ({ t: "wave", seq, at: Date.now() });

it("持っていない人は飛刃を撃てない", async () => {
  const room = freshRoom();
  const a = await connect(room);
  a.send(AT(16, 0, 0));
  await a.drain(80);
  a.send(WV());
  expect((await a.drain(300)).some((m) => m.t === "waved")).toBe(false);
  a.close();
});

it("入った時点では飛刃はまだ降りていない", async () => {
  const room = freshRoom();
  const a = await connect(room);
  const m = await a.next((m) => m.t === "relic", 2500).catch(() => null);
  if (m !== null) expect(m).toMatchObject({ holder: null });
  a.close();
});
