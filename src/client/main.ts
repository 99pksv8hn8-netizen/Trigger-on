import { HALF, MAX_LEVEL, faceFromYaw, groundCell, type Cell, type Face } from "../shared/grid";
import { canPlace } from "../shared/build";
import { cityOf, citySolid } from "../shared/city";
import { CELL } from "./geom";
import { mountScene, type View } from "./scene";
import { createInput } from "./input";
import { connect, type Status } from "./net";
import { Roll, countable, isSmooth } from "./latency";
import { oneWayMs, stampAt } from "./measure";
import { ClientBoard, type Effect } from "./board";
import { slide } from "./move";
import { drop as fallStep, jump, type Vert } from "./fall";
import { surfacesAt } from "./stand";
import { Lerper } from "./lerp";
import { mountHud, type HudState } from "./hud";
import { spawnOf } from "../shared/spawn";
import { BACK_MS, TRION } from "../shared/fight";
import { PAD_LIFT, onPad, type Pad } from "../shared/pad";
import { ALL_TRIGGERS, SLOTS, defaultSet, isValid, toggle } from "./loadout";

const REACH = 24;
const SPEED = 7.5;
/** 体の太さ。壁にめり込まないよう、この分だけ手前で止まる。 */
const BODY = 0.42;

const el = <T extends HTMLElement>(id: string): T => {
  const e = document.getElementById(id);
  if (!e) throw new Error(`#${id} がない`);
  return e as T;
};

const roomName = new URLSearchParams(location.search).get("r") ?? "test";
const wsUrl = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/${roomName}`;
const now = () => performance.timeOrigin + performance.now();

// 街は画面とサーバーで同じものが出る。壁は通れないし、中には建てられない。
const town = cityOf();
const cityWall = citySolid(town);

const view = mountScene(el<HTMLCanvasElement>("view"));
view.setSolid((cell, face) => board.has(cell, face) || cityWall(cell, face));
const drawHud = mountHud(el("ui"));
const roll = new Roll(256);
const board = new ClientBoard();

let players = 1;
let status: Status = "つなぎ中";

/** 縦の動き。足の高さと、落ちる速さ。 */
let vert: Vert = { y: 0, vy: 0, ground: true };

/** 試合の様子。サーバーから配られる。 */
let phase = "まちあわせ";
let alive = 1;
let startsIn = 0;
let zone = 999;
let winner: number | null = null;
/** 飛刃を持っているか。 */
let hasRelic = false;

/** 持ち込んでいる技。外した技はボタンを押しても送らない。 */
let kit: string[] = loadKit();
const carries = (id: string) => kit.includes(id);

function loadKit(): string[] {
  try {
    const raw = localStorage.getItem("kit");
    const v: unknown = raw === null ? null : JSON.parse(raw);
    if (Array.isArray(v) && isValid(v as string[])) return v as string[];
  } catch { /* 読めなければ初期構成でいい */ }
  return defaultSet();
}

function saveKit(): void {
  try {
    localStorage.setItem("kit", JSON.stringify(kit));
  } catch { /* 保存できなくても遊べる */ }
}

/** 置かれている跳ぶ板。踏むと跳ねる。 */
let pads: Pad[] = [];
/** 同じ板で連続して跳ね続けないよう、最後に跳ねた板を覚えておく。 */
let lastPad = 0;

/** 自分のトリオンと、退避しているなら戻る時刻（自分の時計）。 */
let hp = TRION;
let backAtLocal: number | null = null;
const downed = () => backAtLocal !== null;

/** 他人の居場所。届いたものを溜めて、描くときに間を補う。 */
const others = new Map<number, Lerper>();
/** 自分の居場所を送る間隔（ミリ秒）。無料枠を食うのは送る側なので、ここは控えめに。 */
const MOVE_MS = 1000 / 15;
let lastMove = 0;

/** 届いたが、まだ描かれていない建築。描いた直後に片道を測る。 */
type Arrived = { at: number; clamped: boolean; synced: boolean; mine: boolean };
const arrived: Arrived[] = [];

function apply(e: Effect, v: View = view): void {
  switch (e.do) {
    case "clear": return v.clearPieces();
    case "add": return v.addPiece(e.cell, e.face, e.mine);
    case "recolor": return v.recolorPiece(e.cell, e.face, e.mine);
    case "remove": return v.removePiece(e.cell, e.face);
    case "nothing": return;
  }
}

const net = connect(wsUrl, {
  status(s) {
    status = s;
  },
  welcome(m) {
    players = Math.max(1, m.seats.length);
    for (const e of board.reset(m.pieces, m.seat)) apply(e);
    others.clear();
    view.clearBodies();
    hp = m.hp;
    backAtLocal = null;
    pads = m.pads;
    view.clearPads();
    for (const p of pads) view.addPad(p.id, p.x, p.y, p.z);
    const sp = spawnOf(m.seat);
    vert = { y: 0, vy: 0, ground: true };
    view.setEye(sp.x, 0, sp.z);
    input.setYaw(sp.yaw);
  },
  joined() {
    players += 1;
  },
  left(m) {
    players = Math.max(1, players - 1);
    others.delete(m.seat);
    view.dropBody(m.seat);
  },
  all(m) {
    for (const s of m.spots) {
      if (s.seat === board.seat) continue;
      let l = others.get(s.seat);
      if (!l) {
        l = new Lerper();
        others.set(s.seat, l);
      }
      l.push({ t: m.now, x: s.x, y: s.y, z: s.z, yaw: s.yaw });
    }
    // 弾はサーバーが動かすので、届いた場所にそのまま置く。
    view.setShots(m.shots ?? [], board.seat);
  },
  built(m) {
    const mine = m.seat === board.seat;
    apply(board.confirm({ cell: m.cell, face: m.face, seat: m.seat, at: m.at }));
    arrived.push({ at: m.at, clamped: m.clamped, synced: m.synced, mine });
  },
  reject(m) {
    apply(board.reject(m.seq));
  },

  swung(m) {
    // 自分の一振りは目の前に、相手のは相手の居場所に出す。
    if (m.seat === board.seat) {
      const e = view.eye();
      view.slash(e.x, e.y, e.z, input.state.yaw);
      return;
    }
    const l = others.get(m.seat);
    const p = l?.at(now() + net.clock.offset);
    if (p) view.slash(p.x, p.y, p.z, p.yaw);
  },

  guard(m) {
    const mine = m.seat === board.seat;
    if (mine) {
      const e = view.eye();
      view.guard(e.x, e.y, e.z, m.yaw, true);
      return;
    }
    const p = others.get(m.seat)?.at(now() + net.clock.offset);
    if (p) view.guard(p.x, p.y, p.z, m.yaw, false);
  },

  blocked(m) {
    if (m.seat === board.seat) {
      const e = view.eye();
      view.spark(e.x - Math.sin(input.state.yaw) * 0.9, e.y - 0.25, e.z - Math.cos(input.state.yaw) * 0.9);
      return;
    }
    const p = others.get(m.seat)?.at(now() + net.clock.offset);
    if (p) view.spark(p.x, p.y - 0.25, p.z);
  },

  match(m) {
    phase = m.phase;
    alive = m.alive;
    startsIn = m.startsIn;
    zone = m.zone;
    view.setZone(m.zone);
    if (m.phase !== "おわり") winner = null;
  },

  begin() {
    // 試合開始。盤も板も消えて、みんな出現位置に戻る。
    if (board.seat !== null) board.reset([], board.seat);
    view.clearPieces();
    view.clearPads();
    pads = [];
    hp = TRION;
    backAtLocal = null;
    if (board.seat !== null) {
      const sp = spawnOf(board.seat);
      vert = { y: 0, vy: 0, ground: true };
      view.setEye(sp.x, 0, sp.z);
      input.setYaw(sp.yaw);
    }
  },

  over(m) {
    winner = m.winner;
    phase = "おわり";
  },

  reaped(m) {
    if (m.seat === board.seat) {
      const e = view.eye();
      view.reap(e.x, e.y, e.z, input.state.yaw);
      return;
    }
    const p = others.get(m.seat)?.at(now() + net.clock.offset);
    if (p) view.reap(p.x, p.y, p.z, p.yaw);
  },

  broke(m) {
    apply(board.forget(m.cell, m.face));
  },

  relic(m) {
    view.setRelic(m.x, m.z);
    hasRelic = m.holder === board.seat;
    syncButtons();
  },

  waved(m) {
    view.wave(m.x, m.y, m.z, m.dx, m.dz);
  },

  padded(m) {
    pads = [...pads, m.pad];
    view.addPad(m.pad.id, m.pad.x, m.pad.y, m.pad.z);
  },

  unpad(m) {
    pads = pads.filter((p) => p.id !== m.id);
    view.dropPad(m.id);
  },

  fired() {
    // 弾そのものは all に乗ってくる。ここでは音や反動を足すときに使う。
  },

  pop(m) {
    view.burst(m.x, m.y, m.z, m.hit);
  },

  sniped(m) {
    view.tracer({ x: m.x, y: m.y, z: m.z }, { x: m.tx, y: m.ty, z: m.tz }, m.seat === board.seat);
  },

  hp(m) {
    if (m.seat !== board.seat) return;
    hp = m.hp;
  },

  down(m) {
    view.bail(m.x, m.y, m.z);
    if (m.seat === board.seat) {
      hp = 0;
      backAtLocal = now() + BACK_MS;
      return;
    }
    others.delete(m.seat);
    view.dropBody(m.seat);
  },

  back(m) {
    if (m.seat === board.seat) {
      hp = m.hp;
      backAtLocal = null;
      vert = { y: 0, vy: 0, ground: true };
      view.setEye(m.x, 0, m.z);
      input.setLevel(0);
      input.setYaw(m.yaw);
    }
  },
});

const input = createInput(el("view"), {
  onBuild: build,
  onSwing: swing,
  onShield: shield,
  onRaise: raise,
  onJump: () => { if (!downed()) vert = jump(vert); },
  onFlipView: flipView,
  onSnipe: snipe,
  onFire: fire,
  onPad: drop,
  onReap: reap,
  onWave: waveShot,
  onChange: () => {
    el("mode").textContent = input.state.mode === "wall" ? "壁" : "床";
    el("level").textContent = `${buildLevel()}階`;
  },
});

/**
 * 建てる階。立っている階に、Q E（▲▼）の上下ぶんを足す。
 * 重力が入ったので「何階にいるか」は自分で選ぶものではなくなった。
 */
function buildLevel(): number {
  const here = Math.max(0, Math.floor((vert.y + 0.05) / CELL));
  return Math.max(0, Math.min(MAX_LEVEL - 1, here + input.state.level));
}

/** いま狙っているマスと面。地面の光線で場所を出し、階と向きで面を決める。 */
function aim(): { cell: Cell; face: Face } | null {
  const g = groundCell(view.eye(), view.forward(), REACH);
  if (!g) return null;
  const cell: Cell = { x: g.x, y: buildLevel(), z: g.z };
  const face: Face = input.state.mode === "floor" ? "floor" : faceFromYaw(input.state.yaw);
  return { cell, face };
}

/** 刃を振る。当たったかどうかはサーバーが決めるので、こちらは送るだけ。 */
function swing(): void {
  if (status !== "つながった" || downed()) return;
  net.swing(stampAt(now(), net.clock.offset));
}

/** 一人称と三人称を切り替える。狙いは頭の位置のままなので、当たり方は変わらない。 */
function flipView(): void {
  const look = view.flipView();
  el("look").textContent = look === "first" ? "一人称" : "三人称";
}

/** トリガー構成の画面を組み立てる。 */
/** 構成から外した技のボタンは薄くして、押しても効かないことを見せる。 */
function syncButtons(): void {
  const pairs: [string, string][] = [
    ["reap", "reap"], ["shield", "guard"], ["raise", "rampart"],
    ["pad", "pad"], ["fire", "bullet"], ["snipe", "snipe"],
  ];
  for (const [id, trig] of pairs) {
    el(id).style.opacity = kit.includes(trig) ? "1" : "0.3";
  }
  el("wave").style.opacity = hasRelic ? "1" : "0.3";
}

function drawKit(): void {
  const list = el("kitlist");
  list.textContent = "";
  for (const t of ALL_TRIGGERS) {
    const b = document.createElement("button");
    b.className = kit.includes(t.id) ? "trig in" : "trig";
    const name = document.createElement("b");
    name.textContent = t.name;
    const hint = document.createElement("span");
    hint.textContent = t.hint;
    const key = document.createElement("span");
    key.className = "k";
    key.textContent = t.key;
    b.append(name, hint, key);
    b.addEventListener("click", () => {
      kit = toggle(kit, t.id);
      saveKit();
      drawKit();
      syncButtons();
    });
    list.append(b);
  }
  el("kitcount").textContent = `${kit.length} / ${SLOTS}`;
}

/** 飛刃の斬撃。拾った人だけが撃てる。 */
function waveShot(): void {
  if (status !== "つながった" || downed() || !hasRelic) return;
  net.wave(stampAt(now(), net.clock.offset));
}

/** 薙ぎ払い。遠くまで横に薙ぐ。 */
function reap(): void {
  if (status !== "つながった" || downed() || !carries("reap")) return;
  net.reap(stampAt(now(), net.clock.offset));
}

/** グラスホッパーの板を足元に置く。 */
function drop(): void {
  if (status !== "つながった" || downed() || !carries("pad")) return;
  const e = view.eye();
  net.pad(e.x, vert.y, e.z, stampAt(now(), net.clock.offset));
}

/** 射手の弾。曲がって追うかどうかはサーバーが決める。 */
function fire(): void {
  if (status !== "つながった" || downed() || !carries("bullet")) return;
  const f = view.forward();
  net.fire(f.x, f.y, f.z, stampAt(now(), net.clock.offset));
}

/** 狙撃。狙う向きはこちらが送り、当たりはサーバーが決める。 */
function snipe(): void {
  if (status !== "つながった" || downed() || !carries("snipe")) return;
  const f = view.forward();
  net.snipe(f.x, f.y, f.z, stampAt(now(), net.clock.offset));
}

/** シールドを出す。守れたかどうかはサーバーが決める。 */
function shield(): void {
  if (status !== "つながった" || downed() || !carries("guard")) return;
  net.shield(stampAt(now(), net.clock.offset));
}

/** 壁起こし。自分の足元のマスの、向いている側に壁がせり上がる。 */
function raise(): void {
  if (status !== "つながった" || downed() || !carries("rampart")) return;
  const e = view.eye();
  const face = faceFromYaw(input.state.yaw);
  // 足元のマスではなく、一マス先に起こす。鼻先に出ると前が見えない。
  const step = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0], floor: [0, 0] }[face];
  const here: Cell = {
    x: Math.floor(e.x / CELL) + (step[0] ?? 0),
    y: buildLevel(),
    z: Math.floor(e.z / CELL) + (step[1] ?? 0),
  };
  net.raise(here, face, stampAt(now(), net.clock.offset));
}

function build(): void {
  if (status !== "つながった" || downed()) return;
  const a = aim();
  if (!a) return;
  if (!canPlace(board.occ, a.cell, a.face, HALF, town).ok) return;

  // 指を離した瞬間を、サーバー時刻に直して刻む。
  // 両端の端末の時計がどれだけずれていても、引き算が同じ時計の上に乗る。
  const at = stampAt(now(), net.clock.offset);
  const seq = net.build(a.cell, a.face, at, net.clock.ready);
  apply(board.optimistic(a.cell, a.face, at, seq));
}

el("shield").addEventListener("click", shield);
el("raise").addEventListener("click", raise);
el("look").addEventListener("click", flipView);
el("snipe").addEventListener("click", snipe);
el("fire").addEventListener("click", fire);
el("pad").addEventListener("click", drop);
el("reap").addEventListener("click", reap);
el("wave").addEventListener("click", waveShot);
el("kitbtn").addEventListener("click", () => {
  el("kit").classList.add("on");
  drawKit();
});
el("kitdone").addEventListener("click", () => el("kit").classList.remove("on"));
syncButtons();
el("hop").addEventListener("click", () => { if (!downed()) vert = jump(vert); });
el("make").addEventListener("click", build);
el("toggle").addEventListener("click", () => input.toggleMode());
el("up").addEventListener("click", () => input.setLevel(input.state.level + 1));
el("down").addEventListener("click", () => input.setLevel(input.state.level - 1));
el("room").textContent = roomName;

addEventListener("resize", () => view.resize());
view.resize();

let prev = now();
let lastHud = 0;
/** 直前のフレームからの間隔。描画が止まっていないかの判断に使う。 */
let frameMs: number | null = null;
let fps = 0;

function frame(): void {
  const t = now();
  const gap = t - prev;
  frameMs = prev === 0 ? null : gap;
  fps = gap > 0 ? 1000 / gap : 0;
  const dt = Math.min(0.05, gap / 1000);
  prev = t;

  const { move, yaw, pitch } = input.state;
  // いま体がいる階。壁に当たるかどうかはここで決まる。
  const standLevel = Math.max(0, Math.floor((vert.y + 0.05) / CELL));
  const here = view.eye();
  const at = { x: here.x, z: here.z };
  const mag = Math.hypot(move.x, move.z);
  if (mag > 0) {
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const fx = (-sin * move.z + cos * move.x) / mag;
    const fz = (-cos * move.z - sin * move.x) / mag;
    const step = SPEED * dt;
    const lim = HALF * CELL - 0.5;
    // 壁に当たったら止まり、沿っては滑る
    const moved = slide(
      { x: at.x, z: at.z },
      { x: fx * step, z: fz * step },
      (cell, face) => board.has(cell, face) || cityWall(cell, face),
      BODY,
      standLevel,
    );
    at.x = Math.max(-lim, Math.min(lim, moved.x));
    at.z = Math.max(-lim, Math.min(lim, moved.z));
  }

  // 落ちる・乗る。動きは各自の画面が持つ（設計書の方式B）。
  vert = fallStep(vert, dt, surfacesAt(at.x, at.z, town, (c) => board.has(c, "floor")));

  // 板を踏んだら跳ねる。同じ板で跳ね続けないよう、一度離れるまで待つ。
  if (vert.ground) {
    const p = onPad(pads, { x: at.x, y: vert.y, z: at.z }, now());
    if (p !== null && p.id !== lastPad) {
      lastPad = p.id;
      vert = { y: vert.y, vy: PAD_LIFT, ground: false };
    } else if (p === null) {
      lastPad = 0;
    }
  }
  if (vert.y < 0) vert = { y: 0, vy: 0, ground: true };
  view.setEye(at.x, vert.y, at.z);
  view.aimAt(yaw, pitch);

  const a = aim();
  view.setCursor(
    a?.cell ?? null,
    a?.face ?? "floor",
    a ? canPlace(board.occ, a.cell, a.face, HALF, town).ok : false,
  );

  // 自分の居場所を送る
  if (t - lastMove > MOVE_MS) {
    lastMove = t;
    const e2 = view.eye();
    net.move(e2.x, e2.y, e2.z, input.state.yaw);
  }

  // 他人を描く。少し過去を描いて、届いた点の間をなめらかに繋ぐ。
  const serverNow = t + net.clock.offset;
  for (const [seat, l] of others) {
    const at = l.at(serverNow);
    if (at) view.setBody(seat, at.x, at.y, at.z, at.yaw);
  }

  view.stepEffects(dt);
  view.render();

  // 描いた直後に測る。
  const painted = now();
  while (arrived.length > 0) {
    const b = arrived.shift()!;
    if (b.mine) continue;
    if (!countable({
      ...b,
      clockReady: net.clock.ready,
      hidden: document.hidden,
      smooth: isSmooth(frameMs),
    })) {
      roll.drop();
      continue;
    }
    roll.push(oneWayMs(painted, net.clock.offset, b.at));
  }

  // HUD は毎フレーム作り直さない。測定の邪魔になる。
  if (t - lastHud > 200) {
    lastHud = t;
    const hud: HudState = {
      status, seat: board.seat, rtt: net.clock.rtt, offset: net.clock.offset, players, fps, roll,
      hp,
      downUntil: backAtLocal === null ? null : backAtLocal - now(),
      phase: winner === null ? phase : (winner === board.seat ? "あなたの勝ち" : `席 ${winner} の勝ち`),
      alive,
      startsIn,
      zone,
      burning: phase === "戦闘" && Math.hypot(view.eye().x, view.eye().z) > zone,
    };
    drawHud(hud);
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
