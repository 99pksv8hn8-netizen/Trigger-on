# 建築の遅れを測る（第1段階）実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 二人が同じ部屋で箱（壁と床）を建てあい、建てた人が指を離してから相手の画面に出るまでの実測ミリ秒を画面に出す。片道100ミリ秒以内かどうかを判定する。

**Architecture:** Cloudflare Workers の Durable Object を1部屋1オブジェクトとして立て、WebSocket で繋ぐ。建築の可否（マスの先着、高さ上限）はサーバーが持つ。クライアントは指を離した瞬間に自分の画面へ先に出し、サーバーが却下したら消す。時計合わせは NTP 式の往復計測で行い、受け取った側が「建てた人の指が離れた時刻」から「自分が描いた時刻」までを自分の時計で引き算する。

**Tech Stack:** TypeScript / Three.js / WebSocket / Cloudflare Workers / Durable Objects (SQLite) / Vitest 4 + @cloudflare/vitest-plugin / GitHub → Workers Builds

**Spec:** `docs/superpowers/specs/2026-11-21-kenchiku-br-design.txt`（原本は Claude Docs: https://claude.ai/artifact/VYjYKoEr1ZhcanuvBvt3Bi ）

## この計画の位置づけ

設計書の「作る順番」10段階のうち、**1番だけ**を作る。設計書にこう書いてある:

> ここでダメなら、この企画自体を考え直す。建築が主役なのに建築が間に合わないなら、その先を作っても無駄になる。

だから2番以降（3Dのマップ、銃、部屋と合言葉、ゾーン…）はこの計画に入れない。測定結果が出てから次の計画を書く。

入れないもの（この段階では不要、後の段階で作る）:
- 資材、耐久値、0.8秒の満耐久、解体
- 移動の同期（カメラは自分だけ。相手の位置は送らない）
- 階段（面の計算を固めるのは壁と床で足りる。これは自分の判断）
- 銃、当たり判定、ゾーン、ログイン、合言葉、絵の作り込み

## 誰がやるか

コードとテストは全部こちら（Claude）が書いて、この作業場所で走らせる。実際に Workers の本物のランタイムでテストが回ることは確認済み。

**のすけがやる必要があるのは三つだけ。** どれもアカウントか実機が要るもので、代わりはできない。

| いつ | やること | かかる時間 |
|---|---|---|
| Task 1 の途中 | Cloudflare のアカウントを作る（メール確認があるので本人のみ） | 10分くらい、一度だけ |
| Task 1 の途中 | GitHub にリポジトリを作り、Cloudflare のダッシュボードで繋ぐ | 5分くらい、一度だけ |
| Task 9 | 家のパソコンと iPad で実際に測る | 30分くらい |

この作業場所からは **Cloudflare に一切つながらない**（通信が遮断されている）ので、デプロイは代行できない。Task 7 の絵は headless のブラウザで撮って確かめられるが、「iPad で親指が届くか」はのすけが触らないと分からない。

## Global Constraints

設計書から移した、全タスクに等しくかかる条件。値は設計書のまま。

- マスの一辺は **3.2m**。建築は必ずマスの面に吸い付く
- 高さの上限は **10階**（有効な階は 0〜9）
- **建築の可否はサーバーが持つ。** 同じ面を二人が狙ったら先着
- **建てた壁は指を離した瞬間に自分の画面に出る。** サーバーが却下したら消す
- 送るのは **グリッド値と向きだけ**。小数の座標と回転は送らない
- **Next.js は使わない。ゲームエンジンは使わない。物理エンジンは使わない**
- Durable Objects は **SQLite 版**（無料枠の条件）
- 無料枠: 1日 100,000 リクエスト、受信20通でリクエスト1回。この段階は ping と建築しか送らないので枠は問題にならないが、**毎秒20回の位置送信をこの段階で足さないこと**
- iPad 横持ちが基準。ボタンは四つ角、中央には何も置かない
- **判定基準: 同じ部屋の中で片道 100 ミリ秒以内。** 超えたら曲げるのは「月額0円」のほう（月5ドルへ）。「ホストが有利にならない」は崩さない

## Review Focus

設計書が前提にしているが、どのタスクの本筋のテストも触らない入力。各行のテストは担当タスクの中に入れてある。

1. **壊れた JSON・知らない種類・巨大なメッセージ** — クライアントをいじれば何でも送れる。部屋のオブジェクトが落ちると**その試合にいる全員が同時に切れる**。Task 4 と Task 5 でテスト
2. **同じマスの同じ面を二人がほぼ同時に取る** — 設計書は「先着で決まる」と書いている。後から来たほうは自分の画面から壁が消える。Task 3 と Task 5 でテスト
3. **高さ上限を超える建築** — クライアント側で止めても、送られてきたら受けてしまう。Task 3 と Task 5 でテスト
4. **切れて戻ってきた人に、今ある建築が全部見えるか** — welcome に取りこぼしがあると、その人の画面にだけ無い壁ができ、測定そのものが嘘になる。Task 5 でテスト
5. **時計をいじった `at`** — 建てた時刻を過去や未来にすると、測定値がいくらでも良く見える。サーバーは窓の外の `at` を自分の時刻に置き換え、`clamped` を立てる。HUD はその標本を捨てる。Task 5 でテスト

---

### Task 1: 土台（リポジトリ・ビルド・デプロイ）

**Files:**
- Create: `package.json`, `tsconfig.json`, `wrangler.jsonc`, `vitest.config.ts`, `.gitignore`
- Create: `src/server/index.ts`
- Test: `test/health.test.ts`

**Interfaces:**
- Consumes: なし
- Produces: `npm test` が走る。`npm run dev` でローカルに立つ。`GET /health` が `ok` を返す

- [ ] **Step 1: 失敗するテストを書く**

```ts
// test/health.test.ts
import { env, SELF } from "cloudflare:test";
import { it, expect } from "vitest";

it("GET /health が ok を返す", async () => {
  const res = await SELF.fetch("https://example.com/health");
  expect(res.status).toBe(200);
  expect(await res.text()).toBe("ok");
});
```

- [ ] **Step 2: テストが落ちることを確認**

Run: `npm test`
Expected: FAIL（設定もソースもまだ無い）

- [ ] **Step 3: 足場を作る**

`npm create cloudflare@latest` ではなく手で置く。依存は `three`、`typescript`、`vitest@^4.1.0`、`@cloudflare/vitest-plugin`、`wrangler`、`vite` のみ。

**この三つは実際に動かして確かめた。はまりどころなので守ること:**
- 古い名前の `@cloudflare/vitest-pool-workers` は**使わない**。非推奨になっていて `./config` の入口が消えている。今の名前は `@cloudflare/vitest-plugin`
- `vitest` は **4系**。5系はこのプラグインがまだ対応していない
- `npm i` は **`--legacy-peer-deps` を付ける**。付けないと npm が `Cannot read properties of null (reading 'edgesOut')` で落ちる

`vitest.config.ts` はこの形:
```ts
import { defineConfig } from "vitest/config";
import { cloudflareTest } from "@cloudflare/vitest-plugin";
export default defineConfig({
  plugins: [cloudflareTest({ wrangler: { configPath: "./wrangler.jsonc" } })],
});
```

`wrangler.jsonc` に `compatibility_date` を今日の日付、`compatibility_flags` に `nodejs_compat`、Durable Object のバインディング `ROOM` を宣言し、`migrations` は `new_sqlite_classes` を使う（SQLite 版でないと無料枠に乗らない）。`src/server/index.ts` は `/health` にだけ答える。

- [ ] **Step 4: テストが通ることを確認**

Run: `npm test`
Expected: PASS

- [ ] **Step 5: GitHub に置いて Workers Builds に繋ぐ**

これはのすけが手でやる手順（アカウント側の作業なので自動化しない）:
1. GitHub に新しいリポジトリを作る（`gh repo create <name> --private --source=. --push`）
2. Cloudflare のダッシュボードで Workers & Pages → Create → Connect to Git → そのリポジトリを選ぶ
3. ビルドコマンド `npm run build`、デプロイコマンド `npx wrangler deploy`

- [ ] **Step 6: 公開された URL の `/health` が `ok` を返すことを確認**

Run: `curl https://<worker>.workers.dev/health`
Expected: `ok`

- [ ] **Step 7: コミット**

```bash
git add -A
git commit -m "chore: 足場（Worker・DO バインディング・テスト・デプロイ）"
```

---

### Task 2: グリッドの計算

**Files:**
- Create: `src/shared/grid.ts`
- Test: `test/grid.test.ts`

**Interfaces:**
- Consumes: なし
- Produces:
```ts
export const CELL = 3.2;
export const MAX_LEVEL = 10;
export type Cell = { x: number; y: number; z: number }; // y は階。0 が地面
export type Face = "n" | "e" | "s" | "w" | "floor";
export const FACES: readonly Face[];
export function cellOf(x: number, y: number, z: number): Cell;
export function centerOf(c: Cell): { x: number; y: number; z: number };
export function keyOf(c: Cell, f: Face): string;
export function parseKey(k: string): { cell: Cell; face: Face } | null;
export function groundCell(origin: {x:number;y:number;z:number}, dir: {x:number;y:number;z:number}, maxDist: number): Cell | null;
export function faceFromYaw(yaw: number): Face; // 北東南西のうちカメラが向いている側
```

- [ ] **Step 1: 失敗するテストを書く**

```ts
// test/grid.test.ts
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
});
it("下を向いた光線は地面のマスに当たる", () => {
  expect(groundCell({x:1.6,y:5,z:1.6}, {x:0,y:-1,z:0}, 100)).toEqual({x:0,y:0,z:0});
});
it("上を向いた光線は当たらない", () => {
  expect(groundCell({x:0,y:5,z:0}, {x:0,y:1,z:0}, 100)).toBeNull();
});
it("遠すぎる光線は当たらない", () => {
  expect(groundCell({x:0,y:5,z:0}, {x:0,y:-0.01,z:1}, 10)).toBeNull();
});
it("yaw から向いている面が出る", () => {
  expect(faceFromYaw(0)).toBe("n");
  expect(faceFromYaw(Math.PI / 2)).toBe("e");
});
```

- [ ] **Step 2: テストが落ちることを確認**

Run: `npx vitest run test/grid.test.ts`
Expected: FAIL

- [ ] **Step 3: `src/shared/grid.ts` を実装**

`cellOf` は `Math.floor(v / CELL)`。`groundCell` は `t = -origin.y / dir.y` を解いて交点を出し、`dir.y >= 0` か `t * |dir| > maxDist` なら `null`。`faceFromYaw` は yaw を4分割して北東南西に割る。

- [ ] **Step 4: テストが通ることを確認**

Run: `npx vitest run test/grid.test.ts`
Expected: PASS

- [ ] **Step 5: コミット**

```bash
git add src/shared/grid.ts test/grid.test.ts
git commit -m "feat: グリッドの計算（3.2m角・面・光線から地面のマス）"
```

---

### Task 3: 建築が置けるかの判定

**Files:**
- Create: `src/shared/build.ts`
- Test: `test/build.test.ts`

**Interfaces:**
- Consumes: `grid.ts` の `Cell`, `Face`, `keyOf`, `MAX_LEVEL`
- Produces:
```ts
export type Piece = { cell: Cell; face: Face; seat: number; at: number };
export type Occupancy = Map<string, Piece>;
export type Why = "taken" | "too-high" | "below-ground" | "out-of-bounds" | "bad-face";
export type PlaceResult = { ok: true } | { ok: false; why: Why };
export function canPlace(occ: Occupancy, cell: Cell, face: Face, half: number): PlaceResult;
export function place(occ: Occupancy, p: Piece, half: number): PlaceResult; // ok のとき occ に入れる
```
`half` は中心からのマス数（この段階は 16、つまり 32×32）。

- [ ] **Step 1: 失敗するテストを書く**

```ts
// test/build.test.ts
const H = 16;
const p = (cell: Cell, face: Face, seat = 0, at = 0): Piece => ({ cell, face, seat, at });

it("空いている面には置ける", () => {
  expect(place(new Map(), p({x:0,y:0,z:0}, "n"), H)).toEqual({ ok: true });
});
it("同じ面の二度目は taken", () => {
  const occ = new Map();
  place(occ, p({x:0,y:0,z:0}, "n", 1), H);
  expect(place(occ, p({x:0,y:0,z:0}, "n", 2), H)).toEqual({ ok: false, why: "taken" });
});
it("同じマスでも別の面なら置ける", () => {
  const occ = new Map();
  place(occ, p({x:0,y:0,z:0}, "n"), H);
  expect(place(occ, p({x:0,y:0,z:0}, "floor"), H)).toEqual({ ok: true });
  expect(place(occ, p({x:0,y:0,z:0}, "e"), H)).toEqual({ ok: true });
});
it("9階までは置けて 10階は too-high", () => {
  expect(place(new Map(), p({x:0,y:9,z:0}, "floor"), H)).toEqual({ ok: true });
  expect(place(new Map(), p({x:0,y:10,z:0}, "floor"), H)).toEqual({ ok: false, why: "too-high" });
});
it("地面より下は below-ground", () => {
  expect(place(new Map(), p({x:0,y:-1,z:0}, "floor"), H)).toEqual({ ok: false, why: "below-ground" });
});
it("範囲外は out-of-bounds", () => {
  expect(place(new Map(), p({x:16,y:0,z:0}, "n"), H)).toEqual({ ok: false, why: "out-of-bounds" });
  expect(place(new Map(), p({x:-17,y:0,z:0}, "n"), H)).toEqual({ ok: false, why: "out-of-bounds" });
});
it("知らない面は bad-face", () => {
  expect(place(new Map(), p({x:0,y:0,z:0}, "up" as Face), H)).toEqual({ ok: false, why: "bad-face" });
});
it("整数でないマスは out-of-bounds", () => {
  expect(place(new Map(), p({x:0.5,y:0,z:0}, "n"), H).ok).toBe(false);
  expect(place(new Map(), p({x:NaN,y:0,z:0}, "n"), H).ok).toBe(false);
});
it("却下されたら occ は変わらない", () => {
  const occ = new Map();
  place(occ, p({x:0,y:99,z:0}, "floor"), H);
  expect(occ.size).toBe(0);
});
```

- [ ] **Step 2: テストが落ちることを確認**

Run: `npx vitest run test/build.test.ts`
Expected: FAIL

- [ ] **Step 3: `src/shared/build.ts` を実装**

判定の順は bad-face → 整数とNaN → below-ground → too-high → out-of-bounds → taken。`place` は `canPlace` が ok のときだけ `occ.set(keyOf(...), p)` する。

- [ ] **Step 4: テストが通ることを確認**

Run: `npx vitest run test/build.test.ts`
Expected: PASS

- [ ] **Step 5: コミット**

```bash
git add src/shared/build.ts test/build.test.ts
git commit -m "feat: 建築の可否判定（先着・高さ上限・範囲）"
```

---

### Task 4: やりとりの形

**Files:**
- Create: `src/shared/protocol.ts`
- Test: `test/protocol.test.ts`

**Interfaces:**
- Consumes: `grid.ts` の `Cell`, `Face` / `build.ts` の `Piece`, `Why`
- Produces:
```ts
export const MAX_MSG = 64 * 1024;
export type ClientMsg =
  | { t: "ping"; id: number; c0: number }
  | { t: "build"; seq: number; cell: Cell; face: Face; at: number };
export type ServerMsg =
  | { t: "welcome"; seat: number; now: number; pieces: Piece[] }
  | { t: "pong"; id: number; c0: number; s: number }
  | { t: "built"; seat: number; cell: Cell; face: Face; at: number; clamped: boolean }
  | { t: "reject"; seq: number; why: Why }
  | { t: "joined"; seat: number }
  | { t: "left"; seat: number };
export function decodeClient(raw: unknown): ClientMsg | null;
export function encode(m: ServerMsg): string;
```

- [ ] **Step 1: 失敗するテストを書く**

```ts
// test/protocol.test.ts
it("正しい build は通る", () => {
  const m = { t:"build", seq:1, cell:{x:0,y:0,z:0}, face:"n", at:123 };
  expect(decodeClient(JSON.stringify(m))).toEqual(m);
});
it("知らない種類は null", () => {
  expect(decodeClient('{"t":"explode"}')).toBeNull();
});
it("壊れた JSON は null", () => {
  expect(decodeClient("{{{")).toBeNull();
});
it("数字のはずが文字列なら null", () => {
  expect(decodeClient('{"t":"build","seq":"1","cell":{"x":0,"y":0,"z":0},"face":"n","at":0}')).toBeNull();
});
it("NaN や Infinity は null", () => {
  expect(decodeClient('{"t":"build","seq":1,"cell":{"x":1e999,"y":0,"z":0},"face":"n","at":0}')).toBeNull();
});
it("面が知らない値なら null", () => {
  expect(decodeClient('{"t":"build","seq":1,"cell":{"x":0,"y":0,"z":0},"face":"up","at":0}')).toBeNull();
});
it("cell が無いと null", () => {
  expect(decodeClient('{"t":"build","seq":1,"at":0,"face":"n"}')).toBeNull();
});
it("64KB を超える入力は中身を見ずに null", () => {
  expect(decodeClient("x".repeat(MAX_MSG + 1))).toBeNull();
});
it("バイナリは null", () => {
  expect(decodeClient(new ArrayBuffer(8))).toBeNull();
});
it("null や数値そのものは null", () => {
  expect(decodeClient(null)).toBeNull();
  expect(decodeClient(42)).toBeNull();
});
```

- [ ] **Step 2: テストが落ちることを確認**

Run: `npx vitest run test/protocol.test.ts`
Expected: FAIL

- [ ] **Step 3: `src/shared/protocol.ts` を実装**

`decodeClient` は「文字列か」「長さが MAX_MSG 以下か」を先に見てから `JSON.parse` を try で囲む。数値は `Number.isFinite` で確かめる。ライブラリ（zod など）は入れない——依存を増やさず手で書く。

- [ ] **Step 4: テストが通ることを確認**

Run: `npx vitest run test/protocol.test.ts`
Expected: PASS

- [ ] **Step 5: コミット**

```bash
git add src/shared/protocol.ts test/protocol.test.ts
git commit -m "feat: やりとりの形と、壊れた入力の門前払い"
```

---

### Task 5: 部屋（Durable Object）

**Files:**
- Create: `src/server/room.ts`
- Modify: `src/server/index.ts`（`/ws/:room` を部屋へ回す）
- Test: `test/room.test.ts`

**Interfaces:**
- Consumes: `build.ts` の `place`, `Occupancy` / `protocol.ts` の `decodeClient`, `encode`
- Produces: `export class Room`（`wrangler.jsonc` のバインディング `ROOM`）。`GET /ws/<room>` に `Upgrade: websocket` で繋ぐ

**時刻の窓:** `at` が `[now - 5000, now + 1000]` の外なら `at` をサーバーの `now` に置き換え、`built.clamped = true` を立てる。建築自体は通す。

- [ ] **Step 1: 失敗するテストを書く**

```ts
// test/room.test.ts — 接続のヘルパは describe の外に置く
it("二人が繋ぐと違う席と welcome をもらう", async () => { /* a.seat !== b.seat、両方 t==="welcome" */ });
it("建てると本人にも相手にも built が届く", async () => { /* A が build → A と B の両方が built を受ける */ });
it("同じ面を二人が狙うと、後のほうが taken で却下される", async () => {
  /* built は1通だけ、もう一方は {t:"reject", why:"taken"} */
});
it("10階は too-high で却下される", async () => { /* y:10 → reject */ });
it("壊れたメッセージを送っても接続は切れず、次の建築は通る", async () => {
  /* "{{{" と "x".repeat(70000) を送ったあとに build → built が届く */
});
it("あとから繋いだ人の welcome に既存の建築が全部入っている", async () => {
  /* A が3つ建ててから C が接続 → C.welcome.pieces.length === 3 */
});
it("遠い過去の at は置き換えられて clamped が立つ", async () => {
  /* at: 0 で build → built.clamped === true、built.at はサーバーの現在時刻に近い */
});
it("窓の中の at はそのまま通る", async () => {
  /* at: Date.now() - 50 → clamped === false、built.at がそのまま */
});
it("ping を送ると pong に c0 がそのまま返る", async () => { /* pong.c0 === 送った c0 */ });
it("切れた人の席は空き、残った人に left が届く", async () => {});
```

- [ ] **Step 2: テストが落ちることを確認**

Run: `npx vitest run test/room.test.ts`
Expected: FAIL

- [ ] **Step 3: `src/server/room.ts` を実装**

WebSocket Hibernation API（`state.acceptWebSocket` と `webSocketMessage` / `webSocketClose`）を使う。普通の `addEventListener("message")` は使わない——起きっぱなしになって実行時間の枠を食う。状態は `pieces: Occupancy` と `seats: Map<WebSocket, number>` をメモリに持つ（Durable Object なので部屋の通信は必ずこの1個に届く）。この段階では SQLite への書き込みはしない。`broadcast` は `state.getWebSockets()` を回して `encode` した文字列を送る。

- [ ] **Step 4: テストが通ることを確認**

Run: `npx vitest run test/room.test.ts`
Expected: PASS

- [ ] **Step 5: コミット**

```bash
git add src/server/room.ts src/server/index.ts test/room.test.ts
git commit -m "feat: 部屋（先着判定・配信・壊れた入力への耐性・時刻の窓）"
```

---

### Task 6: 時計合わせとネット

**Files:**
- Create: `src/client/clock.ts`, `src/client/net.ts`
- Test: `test/clock.test.ts`

**Interfaces:**
- Consumes: `protocol.ts`
- Produces:
```ts
// clock.ts
export type Sample = { rtt: number; offset: number };
export function sampleOf(c0: number, s: number, c2: number): Sample;
export function best(samples: Sample[]): Sample | null; // rtt が最小のもの
export class Clock { add(c0: number, s: number, c2: number): void; get offset(): number; get rtt(): number; get ready(): boolean }
// net.ts
export function connect(url: string, on: { welcome; built; reject; joined; left; status }): {
  build(cell: Cell, face: Face, at: number): number; // seq を返す
  clock: Clock;
  close(): void;
};
```
`Clock.ready` は標本が5個以上あること。

- [ ] **Step 1: 失敗するテストを書く**

```ts
// test/clock.test.ts
it("往復が対称なら offset は 0", () => {
  expect(sampleOf(0, 50, 100)).toEqual({ rtt: 100, offset: 0 });
});
it("サーバーの時計が 1000 進んでいれば offset は 1000", () => {
  expect(sampleOf(0, 1050, 100).offset).toBe(1000);
});
it("rtt は往復そのもの", () => {
  expect(sampleOf(10, 999, 60).rtt).toBe(50);
});
it("best は rtt が最小の標本を返す", () => {
  const s = [{rtt:200,offset:5},{rtt:40,offset:1},{rtt:90,offset:3}];
  expect(best(s)).toEqual({rtt:40,offset:1});
});
it("標本が無ければ null", () => { expect(best([])).toBeNull(); });
it("標本が5個たまるまで ready は false", () => {
  const c = new Clock();
  for (let i = 0; i < 4; i++) c.add(0, 50, 100);
  expect(c.ready).toBe(false);
  c.add(0, 50, 100);
  expect(c.ready).toBe(true);
});
```

- [ ] **Step 2: テストが落ちることを確認**

Run: `npx vitest run test/clock.test.ts`
Expected: FAIL

- [ ] **Step 3: `clock.ts` と `net.ts` を実装**

`sampleOf` は `rtt = c2 - c0`、`offset = s - (c0 + c2) / 2`。`Clock` は直近32標本の輪で持ち、最小 rtt のものを採る。`net.ts` は毎秒1回 ping を投げ、切れたら 0.5s → 1s → 2s → 4s（上限4s）で繋ぎ直す。時刻は `performance.timeOrigin + performance.now()` で取る（`Date.now()` は端末の時計合わせで飛ぶ）。

- [ ] **Step 4: テストが通ることを確認**

Run: `npx vitest run test/clock.test.ts`
Expected: PASS

- [ ] **Step 5: コミット**

```bash
git add src/client/clock.ts src/client/net.ts test/clock.test.ts
git commit -m "feat: 時計合わせ（NTP式）とネット（再接続つき）"
```

---

### Task 7: 3Dの画面と建てる操作

**Files:**
- Create: `index.html`, `src/client/main.ts`, `src/client/scene.ts`, `src/client/input.ts`

**Interfaces:**
- Consumes: `grid.ts`, `net.ts`
- Produces: `scene.ts` から `addPiece(cell, face, mine)`, `removePiece(cell, face)`, `setCursor(cell, face)`, `cameraRay()`

ここは目で見て確かめる。光線からマスを出す計算は Task 2 でテスト済みなので、ここでは絵の配線だけ。

- [ ] **Step 1: 画面を組む**

Three.js で、方眼の地面（32×32 マス、線は細く）、空は濃紺、平行光ひとつ。壁は 3.2 × 3.2 × 0.2 の板、床は 3.2 × 0.2 × 3.2 の板。**自分が建てたものと相手が建てたものを色で分ける**（設計書の「敵の建築と自分の建築が色で分かる」）。カーソルは半透明の白い枠。

- [ ] **Step 2: 操作を繋ぐ**

PC: WASD で移動、マウスで視点（pointer lock）、左クリックで建てる、`F` で 床/壁 を切り替え、`Q`/`E` で階を上下。
iPad: 左の親指で移動（画面左下の仮想スティック）、右の親指のドラッグで視点、タップで建てる、床/壁は右手のスワイプ。**ボタンは四つ角。中央には何も置かない。**

カーソルのマスは `groundCell(cameraRay())` の `x`/`z` に、`Q`/`E` で動かす階 `level` を `y` として入れたもの。面は、床モードなら `"floor"`、壁モードなら `faceFromYaw(カメラのyaw)`。

建てる操作は指を離した時点で `performance.timeOrigin + performance.now()` を `at` として記録し、**その場で自分の画面に出してから** `net.build()` を呼ぶ。`reject` が返ってきたら `removePiece` で消す。

- [ ] **Step 3: 目で確かめる**

Run: `npm run dev` を開き、2つのタブで同じ部屋に入る
Expected: 片方で建てた箱がもう片方に出る。自分の建築と相手の建築の色が違う。同じ面を狙うと片方から消える

- [ ] **Step 4: コミット**

```bash
git add index.html src/client/main.ts src/client/scene.ts src/client/input.ts
git commit -m "feat: 3Dの画面と、建てる操作（先に出してサーバーが却下したら消す）"
```

---

### Task 8: 遅れの表示

**Files:**
- Create: `src/client/latency.ts`, `src/client/hud.ts`
- Modify: `src/client/main.ts`
- Test: `test/latency.test.ts`

**Interfaces:**
- Consumes: `clock.ts`
- Produces:
```ts
export class Roll {
  constructor(cap: number);
  push(ms: number): void;
  p(q: number): number | null; // q は 0〜1
  get n(): number;
  get last(): number | null;
}
```

**測るもの:** `built` を受け取ったとき、`clamped` が false で、かつ `seat !== 自分` のときだけ `now - (at + offset)` を積む。`now` は描いた直後の時刻（`requestAnimationFrame` の中）。`clamped` が立っている標本は捨てる。

- [ ] **Step 1: 失敗するテストを書く**

```ts
// test/latency.test.ts
it("1〜100 を入れると中央値は 50 前後", () => {
  const r = new Roll(128);
  for (let i = 1; i <= 100; i++) r.push(i);
  expect(r.p(0.5)).toBeGreaterThanOrEqual(50);
  expect(r.p(0.5)).toBeLessThanOrEqual(51);
  expect(r.p(0.95)).toBeGreaterThanOrEqual(95);
});
it("容量を超えると古いものから落ちる", () => {
  const r = new Roll(3);
  [1, 2, 3, 4].forEach(v => r.push(v));
  expect(r.n).toBe(3);
  expect(r.p(0)).toBe(2);
});
it("空なら null", () => {
  expect(new Roll(8).p(0.5)).toBeNull();
  expect(new Roll(8).last).toBeNull();
});
it("last は最後に入れた値", () => {
  const r = new Roll(8); r.push(7); r.push(9);
  expect(r.last).toBe(9);
});
```

- [ ] **Step 2: テストが落ちることを確認**

Run: `npx vitest run test/latency.test.ts`
Expected: FAIL

- [ ] **Step 3: `latency.ts` と `hud.ts` を実装**

HUD は画面の左上に固定、等幅、背景は半透明の黒。出すもの:
```
往復 (RTT)      42 ms
時計のずれ      -3 ms
建築の片道      last 58 ms   p50 61 ms   p95 94 ms   (n=37)
捨てた標本      2
```
`p95` が 100 を超えていたら数字をオレンジ（`#ff8a3d`）にする。これが判定そのものなので、見た瞬間に分かるようにする。

- [ ] **Step 4: テストが通ることを確認**

Run: `npx vitest run test/latency.test.ts`
Expected: PASS

- [ ] **Step 5: 目で確かめる**

Run: 2つのタブで建てあう
Expected: 建てるたびに「建築の片道」が更新され、n が増える

- [ ] **Step 6: コミット**

```bash
git add src/client/latency.ts src/client/hud.ts src/client/main.ts test/latency.test.ts
git commit -m "feat: 遅れの表示（片道の実測・p50・p95）"
```

---

### Task 9: 測って、設計書に書き戻す

**Files:**
- Create: `docs/superpowers/specs/2026-11-21-latency-measurement.md`

これがこの計画の目的。コードは増えない。

- [ ] **Step 1: 三つの場で測る**

それぞれ **建築を50回以上**（n ≥ 50）積んでから読む。

| 場 | やり方 |
|---|---|
| 同じパソコンの2タブ | 時計が同じなので、ずれの推定が正しいかの確かめにもなる |
| パソコン と iPad（同じ Wi-Fi） | 本番に一番近い |
| パソコン と iPad（iPadは4G/テザリング） | 学校や外で遊ぶときの下限 |

- [ ] **Step 2: 書き留める**

各行に RTT の p50、建築の片道の p50 と p95、捨てた標本の数。

- [ ] **Step 3: 判定する**

**片道 p95 が 100 ミリ秒以内なら合格。** 次の計画（第2段階以降）に進む。

超えていたら設計書の通り、曲げるのは「月額0円」のほう。月5ドルの Workers 有料プランに移して測り直す。それでも超えるなら、設計書の「通信の設計」の節に戻る。**「ホストが有利にならない」は崩さない。**

- [ ] **Step 4: 設計書に実測値を書き足す**

Claude Docs の設計書（https://claude.ai/artifact/VYjYKoEr1ZhcanuvBvt3Bi ）の「最初に作るもの：建築の遅れを測る」の節に、測った数字と判定を追記する。推測で書いていた100ミリ秒が、実測に置き換わる。

- [ ] **Step 5: コミット**

```bash
git add docs/
git commit -m "docs: 建築の遅れの実測値と判定"
```
