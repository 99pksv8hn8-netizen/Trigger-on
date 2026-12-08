import { DurableObject } from "cloudflare:workers";
import { CELL, HALF, centerOf, keyOf, type Cell, type Face } from "../shared/grid";
import { place, type Occupancy, type Piece } from "../shared/build";
import { cityOf } from "../shared/city";
import { decodeClient, encode, type ServerMsg, type Spot, type Shot } from "../shared/protocol";
import { capped, type Spot as Paced } from "../shared/pace";
import { TRION, backAt, fresh, hurt, isDown, type Fighter } from "../shared/fight";
import {
  BLADE, BLADE_ARC, BLADE_BITE, REAP, REAP_ARC, REAP_BITE,
  canReap, canSwing, inArc,
} from "../shared/reach";
import { canGuard, guardOf, guards, type Guard } from "../shared/guard";
import { canRaise, rampart } from "../shared/rampart";
import { clearPath, type Vec3 } from "../shared/ray";
import { onRay, BODY_H, type Mark } from "../shared/aim";
import {
  BULLET_BITE, BULLET_COOL_MS, BULLET_LIFE_MS, BULLET_RADIUS,
  SNIPE_BITE, SNIPE_COOL_MS, SNIPE_RADIUS, SNIPE_RANGE, ready,
} from "../shared/shot";
import { aimAt, fly, type Bullet } from "../shared/bullet";
import { PAD_COOL_MS, livePads, type Pad } from "../shared/pad";
import {
  LOBBY_MS, MIN_PLAYERS, ZONE_BITE, nextPhase, outside, zoneAt, type Phase,
} from "../shared/match";
import {
  RELIC_REACH, RELIC_WAIT_MS, WAVE_BITE, WAVE_COOL_MS, WAVE_RANGE, WAVE_SPEED,
  inWave, relicSpot, type Wave,
} from "../shared/relic";
import { citySolid } from "../shared/city";
import { spawnOf } from "../shared/spawn";

/** 街は決まった形なので一度作れば足りる。画面側と同じものになる。 */
const TOWN = cityOf();

/** 街の壁。光線が遮られるかを見るのに使う。 */
const TOWN_WALL = citySolid(TOWN);

/** 目の高さ（m）。画面と合わせてある。 */
const EYE = 1.7;

/**
 * at はクライアントがサーバー時刻に直して送ってくる（measure.ts の stampAt）。
 * 同じ時計の上の値なので、窓は狭くてよい。外れたら置き換えて clamped を立てる。
 */
const PAST = 1500;

const FUTURE = 500;

type Attached = { seat: number };

/**
 * 一部屋ぶんの状態。Durable Object なので、この部屋の通信は必ずこの1個に届く。
 *
 * 状態はメモリに持つ。ストレージには書かない（設計書の第1段階の範囲）。
 * 長く無通信だとオブジェクトが眠って盤が空になるが、クライアントが毎秒 ping を
 * 投げているあいだは眠らないので、測定中には起きない。
 */
/** 居場所を配る回数（毎秒）。無料枠を食うのは受信なので、配る側はここで決めてよい。 */
const SNAP_HZ = 15;

export class Room extends DurableObject {
  #pieces: Occupancy = new Map();
  #nextSeat = 0;
  /** 席ごとの最新の居場所。サーバーが持つのは「誰がどこにいるか」だけ。 */
  #spots = new Map<number, Paced>();
  /** 席ごとの体力と退避の状態。判定はぜんぶここで決まる。 */
  #fighters = new Map<number, Fighter>();
  /** 席ごとに最後に刃を振った時刻。連続で振らせないため。 */
  #swung = new Map<number, number>();
  /** 席ごとのシールド。出した瞬間の向きで固定される。 */
  #guards = new Map<number, Guard>();
  /** 席ごとに最後にシールドを出した時刻。 */
  #raised = new Map<number, number>();
  /** 席ごとに最後に壁を起こした時刻。 */
  #walled = new Map<number, number>();
  /** 席ごとに最後に狙撃した時刻。 */
  #sniped = new Map<number, number>();
  /** 席ごとに最後に弾を撃った時刻。 */
  #fired = new Map<number, number>();
  /** 席ごとに最後に板を置いた時刻。 */
  #padded = new Map<number, number>();
  /** 席ごとに最後に薙ぎ払った時刻。 */
  #reaped = new Map<number, number>();
  /** 置かれている板。寿命が来たら消える。 */
  #pads: Pad[] = [];
  #nextPad = 1;

  /** 試合の段階。 */
  #phase: Phase = "まちあわせ";
  /** 人数が揃った時刻（揃っていなければ 0）。 */
  #fullSince = 0;
  /** 戦闘が始まった時刻（まだなら 0）。 */
  #beganAt = 0;
  /** 終わった時刻。少ししたら次の試合の待ち合わせに戻る。 */
  #overAt = 0;
  /** 前に輪の外を削った時刻。毎秒ぶん削るため。 */
  #burned = 0;
  /** 試合の様子を前に配った時刻。 */
  #told = 0;

  /** 飛刃。落ちている場所（まだ降りていなければ null）。 */
  #relicAt: { x: number; z: number } | null = null;
  /** 飛刃を持っている人の席。 */
  #holder: number | null = null;
  /** 何戦目か。落ちる場所を変えるのに使う。 */
  #round = 0;
  /** 席ごとに最後に飛刃を撃った時刻。 */
  #waved = new Map<number, number>();
  /** 飛んでいる斬撃。 */
  #waves: Wave[] = [];
  #nextWave = 1;
  /** 飛んでいる弾。サーバーだけが動かす。 */
  #shots = new Map<number, { b: Bullet; chase: number | null }>();
  #nextShot = 1;
  #ticker: ReturnType<typeof setInterval> | null = null;

  #fighter(seat: number): Fighter {
    let f = this.#fighters.get(seat);
    if (f === undefined) {
      f = fresh();
      this.#fighters.set(seat, f);
    }
    return f;
  }

  /** 人がいる間だけ、まとめて配り続ける。 */
  #pump(): void {
    const alive = this.ctx.getWebSockets().length > 0;
    if (alive && this.#ticker === null) {
      this.#ticker = setInterval(() => this.#snapshot(), Math.round(1000 / SNAP_HZ));
    } else if (!alive && this.#ticker !== null) {
      clearInterval(this.#ticker);
      this.#ticker = null;
    }
  }

  #snapshot(): void {
    const now = Date.now();
    this.#revive();
    this.#moveShots(1 / SNAP_HZ, now);
    this.#sweepPads(now);
    this.#moveWaves(1 / SNAP_HZ, now);
    this.#tickMatch(now);
    this.#tickRelic(now);
    if (this.#spots.size === 0 && this.#shots.size === 0) return;

    const spots: Spot[] = [];
    for (const [seat, s] of this.#spots) {
      spots.push({ seat, x: s.x, y: s.y, z: s.z, yaw: s.yaw });
    }
    const shots: Shot[] = [];
    for (const s of this.#shots.values()) {
      shots.push({ id: s.b.id, seat: s.b.seat, x: s.b.x, y: s.b.y, z: s.b.z });
    }
    this.#broadcast(shots.length > 0 ? { t: "all", now, spots, shots } : { t: "all", now, spots });
  }

  /**
   * 退避から戻る時刻が来た人を、出現位置に立たせる。
   * 戻るのは待ち合わせのあいだだけ。
   * 戦闘中に戻ると最後の一人が決まらないし、
   * 決着のあとに戻ると人数が増えて試合が巻き戻ってしまう。
   */
  #revive(): void {
    if (this.#phase !== "まちあわせ") return;
    const now = Date.now();
    for (const [seat, f] of this.#fighters) {
      const back = backAt(f);
      if (back === null || now < back) continue;
      this.#fighters.set(seat, fresh());
      const sp = spawnOf(seat);
      const spot: Paced = { x: sp.x, y: 1.7, z: sp.z, yaw: sp.yaw, t: now };
      this.#spots.set(seat, spot);
      this.#broadcast({ t: "back", seat, x: sp.x, y: 1.7, z: sp.z, yaw: sp.yaw, hp: TRION });
    }
  }

  /** 刃を振る。当たったかどうかはサーバーだけが決める。 */
  #swing(ws: WebSocket, seat: number, now: number): void {
    const me = this.#fighter(seat);
    if (isDown(me)) return;
    if (!canSwing(this.#swung.get(seat) ?? null, now)) return;
    this.#swung.set(seat, now);
    this.#broadcast({ t: "swung", seat, at: now });

    const from = this.#spots.get(seat);
    if (from === undefined) return; // まだ居場所を知らせていない

    for (const [other, spot] of [...this.#spots]) {
      if (other === seat) continue;
      const f = this.#fighter(other);
      if (isDown(f)) continue;
      if (!inArc(from, from.yaw, spot, BLADE, BLADE_ARC)) continue;
      this.#bite(other, seat, BLADE_BITE, from, now);
    }
    void ws;
  }

  /** 壁（建てたもの＋街）に遮られているか。 */
  #wall(cell: Cell, face: Face): boolean {
    return this.#pieces.has(keyOf(cell, face)) || TOWN_WALL(cell, face);
  }

  /** 立っている人を、当たり判定のための印にする。y は足元。 */
  #marks(except: number): Mark[] {
    const out: Mark[] = [];
    for (const [seat, spot] of this.#spots) {
      if (seat === except) continue;
      if (isDown(this.#fighter(seat))) continue;
      out.push({ seat, x: spot.x, y: spot.y - EYE, z: spot.z });
    }
    return out;
  }

  /**
   * 削る。シールドに止められたらそう伝える。
   * 斬りも狙撃も弾も、最後はここを通る。
   */
  #bite(target: number, by: number, amount: number, from: Paced | Vec3, now: number): void {
    const f = this.#fighter(target);
    if (isDown(f)) return;
    const spot = this.#spots.get(target);
    if (spot !== undefined && guards(this.#guards.get(target) ?? null, spot, from, now)) {
      this.#broadcast({ t: "blocked", seat: target, by });
      return;
    }
    const r = hurt(f, amount, now);
    this.#fighters.set(target, r.f);
    this.#broadcast({ t: "hp", seat: target, hp: r.f.hp, by });
    if (r.downed && spot !== undefined) {
      this.#spots.delete(target);
      this.#guards.delete(target);
      this.#broadcast({ t: "down", seat: target, by, at: now, x: spot.x, y: spot.y, z: spot.z });
      this.#dropRelic(target, spot);
    }
  }

  /** 狙撃。遠くから一発。壁に遮られていれば当たらない。 */
  #snipe(seat: number, dir: Vec3, now: number): void {
    if (isDown(this.#fighter(seat))) return;
    if (!ready(this.#sniped.get(seat) ?? null, now, SNIPE_COOL_MS)) return;
    const from = this.#spots.get(seat);
    if (from === undefined) return;
    this.#sniped.set(seat, now);

    const eye = { x: from.x, y: from.y, z: from.z };
    const hit = onRay(eye, dir, this.#marks(seat), SNIPE_RANGE, SNIPE_RADIUS, (m) =>
      clearPath(eye, { x: m.x, y: m.y + BODY_H * 0.6, z: m.z }, (c, f) => this.#wall(c, f)),
    );

    const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
    const end = hit?.at ?? {
      x: eye.x + (dir.x / len) * SNIPE_RANGE,
      y: eye.y + (dir.y / len) * SNIPE_RANGE,
      z: eye.z + (dir.z / len) * SNIPE_RANGE,
    };
    this.#broadcast({
      t: "sniped", seat, at: now,
      x: eye.x, y: eye.y, z: eye.z, tx: end.x, ty: end.y, tz: end.z,
    });

    if (hit !== null) this.#bite(hit.seat, seat, SNIPE_BITE, eye, now);
  }

  /** 立っている人の席。 */
  #standing(): number[] {
    const out: number[] = [];
    for (const seat of this.#fighters.keys()) {
      if (!isDown(this.#fighter(seat))) out.push(seat);
    }
    return out;
  }

  /** 試合を一歩進める。段階の移り変わりと、輪の外の削り。 */
  #tickMatch(now: number): void {
    const here = this.ctx.getWebSockets().length;

    // 人数が揃ったら待ち合わせの時計を動かす。欠けたら止める。
    if (this.#phase === "まちあわせ") {
      if (here >= MIN_PLAYERS && this.#fullSince === 0) this.#fullSince = now;
      if (here < MIN_PLAYERS) this.#fullSince = 0;
    }

    const next = nextPhase(this.#phase, {
      players: here,
      alive: this.#standing().length,
      waitedMs: this.#fullSince === 0 ? 0 : now - this.#fullSince,
      sinceOver: this.#overAt === 0 ? 0 : now - this.#overAt,
    });

    if (next !== this.#phase) {
      if (next === "戦闘") this.#begin(now);
      else if (next === "おわり") this.#finish(now);
      else this.#reset(now);
    }

    if (this.#phase === "戦闘") this.#burn(now);
    if (now - this.#told > 1000) {
      this.#told = now;
      this.#tell(now);
    }
  }

  /** いまの輪の半径。 */
  #zone(now: number): number {
    return this.#beganAt === 0 ? zoneAt(0) : zoneAt(now - this.#beganAt);
  }

  /** 試合の様子を配る。 */
  #tell(now: number): void {
    const startsIn = this.#fullSince === 0 || this.#beganAt !== 0
      ? 0
      : Math.max(0, LOBBY_MS - (now - this.#fullSince));
    this.#broadcast({
      t: "match",
      phase: this.#phase,
      zone: this.#zone(now),
      alive: this.#standing().length,
      startsIn,
    });
  }

  /** 戦闘開始。みんな満タンに戻して、出現位置へ。 */
  #begin(now: number): void {
    this.#phase = "戦闘";
    this.#beganAt = now;
    this.#round += 1;
    this.#relicAt = null;
    this.#holder = null;
    this.#waves = [];
    this.#broadcast({ t: "relic", x: null, z: null, holder: null });
    this.#pieces.clear();
    this.#pads = [];
    this.#shots.clear();
    for (const seat of [...this.#fighters.keys()]) {
      this.#fighters.set(seat, fresh());
      const sp = spawnOf(seat);
      this.#spots.set(seat, { x: sp.x, y: EYE, z: sp.z, yaw: sp.yaw, t: now });
    }
    this.#broadcast({ t: "begin", at: now });
    this.#tell(now);
  }

  /** 決着。最後に立っていた人が勝ち。 */
  #finish(now: number): void {
    this.#phase = "おわり";
    this.#overAt = now;
    const left = this.#standing();
    this.#broadcast({ t: "over", winner: left[0] ?? -1, at: now });
    this.#tell(now);
  }

  /** 次の試合の待ち合わせに戻す。 */
  #reset(now: number): void {
    this.#phase = "まちあわせ";
    this.#beganAt = 0;
    this.#relicAt = null;
    this.#holder = null;
    this.#waves = [];
    this.#fullSince = 0;
    this.#overAt = 0;
    this.#pieces.clear();
    this.#pads = [];
    this.#shots.clear();
    for (const seat of [...this.#fighters.keys()]) {
      this.#fighters.set(seat, fresh());
      const sp = spawnOf(seat);
      this.#spots.set(seat, { x: sp.x, y: EYE, z: sp.z, yaw: sp.yaw, t: now });
      this.#broadcast({ t: "back", seat, x: sp.x, y: EYE, z: sp.z, yaw: sp.yaw, hp: TRION });
    }
    this.#tell(now);
  }

  /** 飛刃を降らせる・拾わせる。 */
  #tickRelic(now: number): void {
    if (this.#phase !== "戦闘" || this.#beganAt === 0) return;

    // 時間が来たら降りてくる
    if (this.#relicAt === null && this.#holder === null && now - this.#beganAt >= RELIC_WAIT_MS) {
      this.#relicAt = relicSpot(this.#round);
      this.#broadcast({ t: "relic", x: this.#relicAt.x, z: this.#relicAt.z, holder: null });
    }

    // 近づいた人が拾う
    if (this.#relicAt !== null) {
      for (const [seat, spot] of this.#spots) {
        if (isDown(this.#fighter(seat))) continue;
        if (Math.hypot(spot.x - this.#relicAt.x, spot.z - this.#relicAt.z) > RELIC_REACH) continue;
        this.#relicAt = null;
        this.#holder = seat;
        this.#broadcast({ t: "relic", x: null, z: null, holder: seat });
        break;
      }
    }
  }

  /** 飛刃を持っている人が倒れたら、その場に落とす。 */
  #dropRelic(seat: number, at: { x: number; z: number }): void {
    if (this.#holder !== seat) return;
    this.#holder = null;
    this.#relicAt = { x: at.x, z: at.z };
    this.#broadcast({ t: "relic", x: at.x, z: at.z, holder: null });
  }

  /** 飛ぶ斬撃を出す。持っている人だけが撃てる。 */
  #wave(seat: number, now: number): void {
    if (this.#holder !== seat) return;
    if (isDown(this.#fighter(seat))) return;
    if (!ready(this.#waved.get(seat) ?? null, now, WAVE_COOL_MS)) return;
    const from = this.#spots.get(seat);
    if (from === undefined) return;
    this.#waved.set(seat, now);

    // 横向きだけ。上下には飛ばない。
    const dx = -Math.sin(from.yaw);
    const dz = -Math.cos(from.yaw);
    const id = this.#nextWave++;
    this.#waves.push({
      id, seat, x: from.x, y: from.y, z: from.z, dx, dz, born: now, gone: 0, hit: [],
    });
    this.#broadcast({ t: "waved", seat, id, x: from.x, y: from.y, z: from.z, dx, dz, at: now });
  }

  /** 飛んでいる斬撃を進める。人を斬り、建てた壁を斬り裂く。 */
  #moveWaves(dt: number, now: number): void {
    for (const w of [...this.#waves]) {
      w.gone += WAVE_SPEED * dt;
      if (w.gone > WAVE_RANGE) {
        this.#waves = this.#waves.filter((v) => v.id !== w.id);
        continue;
      }

      for (const [seat, spot] of [...this.#spots]) {
        if (seat === w.seat) continue;
        if (isDown(this.#fighter(seat))) continue;
        if (!inWave(w, { x: spot.x, y: spot.y - EYE, z: spot.z }, seat)) continue;
        w.hit.push(seat);
        this.#bite(seat, w.seat, WAVE_BITE, { x: w.x, y: w.y, z: w.z }, now);
      }

      // 建てた壁を斬り裂く。街の建物は斬れない。
      for (const [key, piece] of [...this.#pieces]) {
        const c = centerOf(piece.cell);
        if (!inWave(w, { x: c.x, y: c.y - 0.9, z: c.z })) continue;
        this.#pieces.delete(key);
        this.#broadcast({ t: "broke", cell: piece.cell, face: piece.face });
      }
    }
  }

  /** 輪の外にいる人を削る。毎秒ぶん。 */
  #burn(now: number): void {
    if (now - this.#burned < 1000) return;
    this.#burned = now;
    const r = this.#zone(now);
    for (const [seat, spot] of [...this.#spots]) {
      if (!outside(spot, r)) continue;
      // 輪の外の削りはシールドでは防げない
      const f = this.#fighter(seat);
      if (isDown(f)) continue;
      const res = hurt(f, ZONE_BITE, now);
      this.#fighters.set(seat, res.f);
      this.#broadcast({ t: "hp", seat, hp: res.f.hp, by: -1 });
      if (res.downed) {
        this.#spots.delete(seat);
        this.#guards.delete(seat);
        this.#broadcast({ t: "down", seat, by: -1, at: now, x: spot.x, y: spot.y, z: spot.z });
        this.#dropRelic(seat, spot);
      }
    }
  }

  /**
   * 薙ぎ払い。遠くまで横に薙ぐ。
   * 薙いだ範囲にある「建てた壁」は斬り落とす。街の建物は斬れない。
   */
  #reap(seat: number, now: number): void {
    if (isDown(this.#fighter(seat))) return;
    if (!canReap(this.#reaped.get(seat) ?? null, now)) return;
    this.#reaped.set(seat, now);
    this.#broadcast({ t: "reaped", seat, at: now });

    const from = this.#spots.get(seat);
    if (from === undefined) return;

    // 人を斬る
    for (const [other, spot] of [...this.#spots]) {
      if (other === seat) continue;
      if (isDown(this.#fighter(other))) continue;
      if (!inArc(from, from.yaw, spot, REAP, REAP_ARC)) continue;
      this.#bite(other, seat, REAP_BITE, from, now);
    }

    // 建てた壁を斬り落とす
    for (const [key, piece] of [...this.#pieces]) {
      const at = centerOf(piece.cell);
      if (!inArc(from, from.yaw, { x: at.x, z: at.z }, REAP, REAP_ARC)) continue;
      // 高さが離れすぎているものは斬らない
      if (Math.abs(at.y - from.y) > CELL * 1.2) continue;
      this.#pieces.delete(key);
      this.#broadcast({ t: "broke", cell: piece.cell, face: piece.face });
    }
  }

  /** グラスホッパーの板を置く。踏んで跳ねるのは踏んだ人の画面側。 */
  #pad(seat: number, at: Vec3, now: number): void {
    if (isDown(this.#fighter(seat))) return;
    if (!ready(this.#padded.get(seat) ?? null, now, PAD_COOL_MS)) return;
    this.#padded.set(seat, now);
    const pad: Pad = { id: this.#nextPad++, seat, x: at.x, y: at.y, z: at.z, born: now };
    this.#pads.push(pad);
    this.#broadcast({ t: "padded", pad });
  }

  /** 寿命の切れた板を片づける。 */
  #sweepPads(now: number): void {
    const live = livePads(this.#pads, now);
    if (live.length === this.#pads.length) return;
    const gone = this.#pads.filter((p) => !live.includes(p));
    this.#pads = live;
    for (const p of gone) this.#broadcast({ t: "unpad", id: p.id });
  }

  /** 弾を撃つ。出した瞬間に追う相手を決める。あとから選び直さない。 */
  #fire(seat: number, dir: Vec3, now: number): void {
    if (isDown(this.#fighter(seat))) return;
    if (!ready(this.#fired.get(seat) ?? null, now, BULLET_COOL_MS)) return;
    const from = this.#spots.get(seat);
    if (from === undefined) return;
    this.#fired.set(seat, now);

    const eye = { x: from.x, y: from.y, z: from.z };
    const chase = aimAt(eye, dir, this.#marks(seat));
    const id = this.#nextShot++;
    const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
    this.#shots.set(id, {
      b: {
        id, seat, x: eye.x, y: eye.y, z: eye.z,
        dx: dir.x / len, dy: dir.y / len, dz: dir.z / len, born: now,
      },
      chase: chase?.seat ?? null,
    });
    this.#broadcast({ t: "fired", seat, at: now, id });
    this.#pump();
  }

  /** 飛んでいる弾を一歩ぶん進める。当たりもここで決まる。 */
  #moveShots(dt: number, now: number): void {
    for (const [id, s] of [...this.#shots]) {
      if (now - s.b.born > BULLET_LIFE_MS) {
        this.#shots.delete(id);
        this.#broadcast({ t: "pop", id, x: s.b.x, y: s.b.y, z: s.b.z, hit: false });
        continue;
      }

      // 追う相手の胸のあたりを狙う。相手が退避したら追うのをやめる。
      let target: Vec3 | null = null;
      if (s.chase !== null) {
        const spot = this.#spots.get(s.chase);
        if (spot !== undefined && !isDown(this.#fighter(s.chase))) {
          target = { x: spot.x, y: spot.y - EYE + BODY_H * 0.55, z: spot.z };
        }
      }

      const was = { x: s.b.x, y: s.b.y, z: s.b.z };
      const next = fly(s.b, dt, target);

      // 壁にぶつかったか
      if (!clearPath(was, next, (c, f) => this.#wall(c, f))) {
        this.#shots.delete(id);
        this.#broadcast({ t: "pop", id, x: next.x, y: next.y, z: next.z, hit: false });
        continue;
      }
      // 地面より下へ行ったか
      if (next.y < 0) {
        this.#shots.delete(id);
        this.#broadcast({ t: "pop", id, x: next.x, y: 0, z: next.z, hit: false });
        continue;
      }

      // 人に当たったか。進んだぶんを線にして見る。
      const step = { x: next.x - was.x, y: next.y - was.y, z: next.z - was.z };
      const far = Math.hypot(step.x, step.y, step.z);
      const hit = far < 1e-6 ? null : onRay(
        was, step, this.#marks(s.b.seat), far, BULLET_RADIUS, () => true,
      );
      if (hit !== null) {
        this.#shots.delete(id);
        this.#broadcast({ t: "pop", id, x: hit.at.x, y: hit.at.y, z: hit.at.z, hit: true });
        this.#bite(hit.seat, s.b.seat, BULLET_BITE, was, now);
        continue;
      }

      s.b = next;
    }
  }

  /** シールドを出す。向きは出した瞬間のものに固定する。 */
  #shield(seat: number, now: number): void {
    if (isDown(this.#fighter(seat))) return;
    if (!canGuard(this.#raised.get(seat) ?? null, now)) return;
    const yaw = this.#spots.get(seat)?.yaw ?? 0;
    this.#raised.set(seat, now);
    this.#guards.set(seat, guardOf(yaw, now));
    this.#broadcast({ t: "guard", seat, at: now, yaw });
  }

  /**
   * 壁起こし。立てられるぶんだけ立てる。
   * 街や、すでにある壁とぶつかった枚数は黙って飛ばす。
   * 「何枚立ったか」で状況が変わるのが面白いところなので、全部か無かにはしない。
   */
  #raise(seat: number, at: Cell, face: Face, now: number): void {
    if (isDown(this.#fighter(seat))) return;
    if (!canRaise(this.#walled.get(seat) ?? null, now)) return;
    this.#walled.set(seat, now);

    for (const p of rampart(at, face)) {
      const piece: Piece = { cell: p.cell, face: p.face, seat, at: now };
      if (!place(this.#pieces, piece, HALF, TOWN).ok) continue;
      this.#broadcast({
        t: "built", seat, cell: p.cell, face: p.face, at: now, clamped: false, synced: true,
      });
    }
  }

  /** 眠りから覚めたあとも席が重ならないよう、開いている socket から読み直す。 */
  #seatOf(ws: WebSocket): number {
    return (ws.deserializeAttachment() as Attached | null)?.seat ?? -1;
  }

  #takeSeat(): number {
    const used = new Set(this.ctx.getWebSockets().map((w) => this.#seatOf(w)));
    while (used.has(this.#nextSeat)) this.#nextSeat++;
    return this.#nextSeat++;
  }

  #send(ws: WebSocket, m: ServerMsg): void {
    try {
      ws.send(encode(m));
    } catch {
      // 相手がもう閉じている。配信は続ける。
    }
  }

  #broadcast(m: ServerMsg): void {
    const s = encode(m);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(s);
      } catch {
        // 同上
      }
    }
  }

  override async fetch(req: Request): Promise<Response> {
    if (req.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("websocket でつないでください", { status: 426 });
    }
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);

    const seat = this.#takeSeat();
    server.serializeAttachment({ seat } satisfies Attached);

    this.#send(server, {
      t: "welcome",
      seat,
      seats: this.ctx.getWebSockets().map((w) => this.#seatOf(w)).filter((n) => n >= 0),
      now: Date.now(),
      pieces: [...this.#pieces.values()],
      hp: this.#fighter(seat).hp,
      pads: livePads(this.#pads, Date.now()),
    });
    for (const ws of this.ctx.getWebSockets()) {
      if (ws !== server) this.#send(ws, { t: "joined", seat });
    }
    this.#pump();

    return new Response(null, { status: 101, webSocket: client });
  }

  override webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): void {
    const m = decodeClient(raw);
    if (m === null) return; // 門前払い。接続は切らない。

    const now = Date.now();

    if (m.t === "ping") {
      this.#send(ws, { t: "pong", id: m.id, c0: m.c0, s: now });
      return;
    }

    const seat = this.#seatOf(ws);
    const me = this.#fighter(seat);

    if (m.t === "swing") {
      this.#swing(ws, seat, now);
      return;
    }

    if (m.t === "shield") {
      this.#shield(seat, now);
      return;
    }

    if (m.t === "wave") {
      this.#wave(seat, now);
      return;
    }

    if (m.t === "reap") {
      this.#reap(seat, now);
      return;
    }

    if (m.t === "pad") {
      this.#pad(seat, { x: m.x, y: m.y, z: m.z }, now);
      return;
    }

    if (m.t === "fire") {
      this.#fire(seat, { x: m.dx, y: m.dy, z: m.dz }, now);
      return;
    }

    if (m.t === "snipe") {
      this.#snipe(seat, { x: m.dx, y: m.dy, z: m.dz }, now);
      return;
    }

    if (m.t === "raise") {
      this.#raise(seat, m.cell, m.face, now);
      return;
    }

    // 退避しているあいだは、動くことも建てることもできない。
    if (isDown(me)) {
      if (m.t === "build") this.#send(ws, { t: "reject", seq: m.seq, why: "downed" });
      return;
    }

    if (m.t === "move") {
      const next: Paced = { x: m.x, y: m.y, z: m.z, yaw: m.yaw, t: now };
      const prev = this.#spots.get(seat);
      // 速すぎる動きは捨てる。前の居場所がそのまま残る。
      if (prev !== undefined && capped(prev, next)) return;
      this.#spots.set(seat, next);
      return;
    }

    const clamped = m.at < now - PAST || m.at > now + FUTURE;
    const at = clamped ? now : m.at;

    const piece: Piece = { cell: m.cell, face: m.face, seat, at };
    const r = place(this.#pieces, piece, HALF, TOWN);
    if (!r.ok) {
      this.#send(ws, { t: "reject", seq: m.seq, why: r.why });
      return;
    }
    this.#broadcast({ t: "built", seat, cell: m.cell, face: m.face, at, clamped, synced: m.synced });
  }

  #departed(ws: WebSocket): void {
    const seat = this.#seatOf(ws);
    this.#spots.delete(seat);
    this.#fighters.delete(seat);
    this.#swung.delete(seat);
    this.#guards.delete(seat);
    this.#raised.delete(seat);
    this.#walled.delete(seat);
    this.#sniped.delete(seat);
    this.#fired.delete(seat);
    this.#padded.delete(seat);
    this.#reaped.delete(seat);
    this.#waved.delete(seat);
    if (this.#holder === seat) {
      this.#holder = null;
      const spot = this.#spots.get(seat);
      this.#relicAt = spot ? { x: spot.x, z: spot.z } : relicSpot(this.#round);
      this.#broadcast({ t: "relic", x: this.#relicAt.x, z: this.#relicAt.z, holder: null });
    }
    this.#pump();
    for (const other of this.ctx.getWebSockets()) {
      if (other !== ws) this.#send(other, { t: "left", seat });
    }
  }

  override webSocketClose(ws: WebSocket): void {
    this.#departed(ws);
  }

  /** 回線が異常終了したときも、残った人に抜けたことを伝える。 */
  override webSocketError(ws: WebSocket): void {
    this.#departed(ws);
  }
}
