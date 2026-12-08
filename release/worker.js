var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/server/room.ts
import { DurableObject } from "cloudflare:workers";

// src/shared/grid.ts
var CELL = 3.2;
var MAX_LEVEL = 10;
var HALF = 16;
var FACES = ["n", "e", "s", "w", "floor"];
function isFace(v) {
  return typeof v === "string" && FACES.includes(v);
}
__name(isFace, "isFace");
function centerOf(c) {
  const h = CELL / 2;
  return { x: c.x * CELL + h, y: c.y * CELL + h, z: c.z * CELL + h };
}
__name(centerOf, "centerOf");
function keyOf(c, f) {
  return `${c.x},${c.y},${c.z},${f}`;
}
__name(keyOf, "keyOf");

// src/shared/city.ts
var BLOCK = 4;
var ROAD = 2;
var PERIOD = BLOCK + ROAD;
function lane(v) {
  return (v % PERIOD + PERIOD) % PERIOD;
}
__name(lane, "lane");
function onRoad(v) {
  return lane(v) >= BLOCK;
}
__name(onRoad, "onRoad");
function stripes() {
  const out = [];
  let start = null;
  for (let v = -HALF; v < HALF; v++) {
    if (!onRoad(v)) {
      if (start === null) start = v;
    } else if (start !== null) {
      out.push({ start, len: v - start });
      start = null;
    }
  }
  if (start !== null) out.push({ start, len: HALF - start });
  return out;
}
__name(stripes, "stripes");
function hash(a, b, salt) {
  let h = a * 73856093 ^ b * 19349663 ^ salt * 83492791;
  h = Math.imul(h ^ h >>> 15, 2246822507);
  h = Math.imul(h ^ h >>> 13, 3266489909);
  return (h ^ h >>> 16) >>> 0;
}
__name(hash, "hash");
function middle(s) {
  return s.start === 0;
}
__name(middle, "middle");
function roadCentres() {
  const out = [];
  for (let v = -HALF; v < HALF; v++) {
    if (onRoad(v) && !onRoad(v - 1)) out.push((v + 1) * CELL);
  }
  return out;
}
__name(roadCentres, "roadCentres");
function lots(s) {
  const out = [];
  for (let v = s.start; v < s.start + s.len; v += 2) {
    out.push({ start: v, len: Math.min(2, s.start + s.len - v) });
  }
  return out;
}
__name(lots, "lots");
function cityOf() {
  const xs = stripes();
  const zs = stripes();
  const out = [];
  for (const sx of xs) {
    for (const sz of zs) {
      if (middle(sx) && middle(sz)) continue;
      if (sx.len >= 4 && sz.len >= 4 && hash(sx.start * 7, sz.start * 13, 11) % 100 < 26) {
        const r = hash(sx.start, sz.start, 6) % 100;
        out.push({
          x: sx.start,
          z: sz.start,
          w: sx.len,
          d: sz.len,
          levels: r < 35 ? 9 : r < 70 ? 7 : 5
        });
        continue;
      }
      for (const lx of lots(sx)) {
        for (const lz of lots(sz)) {
          const h = hash(lx.start * 31 + lz.start, lz.start * 17 + lx.start, 7);
          if (h % 100 < 14) continue;
          const r = (h >>> 8) % 100;
          const levels = r < 6 ? 5 : r < 22 ? 3 : 2;
          out.push({ x: lx.start, z: lz.start, w: lx.len, d: lz.len, levels });
        }
      }
    }
  }
  return out;
}
__name(cityOf, "cityOf");
function inCity(city, cell) {
  if (cell.y < 0) return false;
  for (const b of city) {
    if (cell.x >= b.x && cell.x < b.x + b.w && cell.z >= b.z && cell.z < b.z + b.d && cell.y < b.levels) return true;
  }
  return false;
}
__name(inCity, "inCity");
function citySolid(city) {
  const filled = /* @__PURE__ */ new Set();
  for (const b of city) {
    for (let x = b.x; x < b.x + b.w; x++) {
      for (let z = b.z; z < b.z + b.d; z++) {
        for (let y = 0; y < b.levels; y++) filled.add(`${x},${y},${z}`);
      }
    }
  }
  const at = /* @__PURE__ */ __name((x, y, z) => filled.has(`${x},${y},${z}`), "at");
  return (cell, face) => {
    const { x, y, z } = cell;
    const here = at(x, y, z);
    switch (face) {
      case "n":
        return here !== at(x, y, z - 1);
      case "s":
        return here !== at(x, y, z + 1);
      case "w":
        return here !== at(x - 1, y, z);
      case "e":
        return here !== at(x + 1, y, z);
      case "floor":
        return !here && at(x, y - 1, z);
    }
  };
}
__name(citySolid, "citySolid");

// src/shared/build.ts
var OK = { ok: true };
var no = /* @__PURE__ */ __name((why) => ({ ok: false, why }), "no");
var isCellInt = /* @__PURE__ */ __name((v) => Number.isInteger(v), "isCellInt");
function canPlace(occ, cell, face, half, city) {
  if (!isFace(face)) return no("bad-face");
  if (!isCellInt(cell.x) || !isCellInt(cell.y) || !isCellInt(cell.z)) return no("out-of-bounds");
  if (cell.y < 0) return no("below-ground");
  if (cell.y >= MAX_LEVEL) return no("too-high");
  if (cell.x < -half || cell.x >= half) return no("out-of-bounds");
  if (cell.z < -half || cell.z >= half) return no("out-of-bounds");
  if (city && inCity(city, cell)) return no("in-city");
  if (occ.has(keyOf(cell, face))) return no("taken");
  return OK;
}
__name(canPlace, "canPlace");
function place(occ, p, half, city) {
  const r = canPlace(occ, p.cell, p.face, half, city);
  if (!r.ok) return r;
  occ.set(keyOf(p.cell, p.face), p);
  return OK;
}
__name(place, "place");

// src/shared/protocol.ts
var MAX_MSG = 64 * 1024;
var num = /* @__PURE__ */ __name((v) => typeof v === "number" && Number.isFinite(v), "num");
var isPlainObject = /* @__PURE__ */ __name((v) => typeof v === "object" && v !== null && !Array.isArray(v), "isPlainObject");
function asCell(v) {
  if (!isPlainObject(v)) return null;
  if (!num(v["x"]) || !num(v["y"]) || !num(v["z"])) return null;
  return { x: v["x"], y: v["y"], z: v["z"] };
}
__name(asCell, "asCell");
function decodeClient(raw) {
  if (typeof raw !== "string") return null;
  if (raw.length === 0 || raw.length > MAX_MSG) return null;
  let v;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isPlainObject(v)) return null;
  switch (v["t"]) {
    case "ping": {
      if (!num(v["id"]) || !num(v["c0"])) return null;
      return { t: "ping", id: v["id"], c0: v["c0"] };
    }
    case "move": {
      if (!num(v["x"]) || !num(v["y"]) || !num(v["z"]) || !num(v["yaw"])) return null;
      return { t: "move", x: v["x"], y: v["y"], z: v["z"], yaw: v["yaw"] };
    }
    case "build": {
      if (!num(v["seq"]) || !num(v["at"])) return null;
      if (!isFace(v["face"])) return null;
      if (typeof v["synced"] !== "boolean") return null;
      const cell = asCell(v["cell"]);
      if (cell === null) return null;
      return { t: "build", seq: v["seq"], cell, face: v["face"], at: v["at"], synced: v["synced"] };
    }
    case "swing": {
      if (!num(v["seq"]) || !num(v["at"])) return null;
      return { t: "swing", seq: v["seq"], at: v["at"] };
    }
    case "shield": {
      if (!num(v["seq"]) || !num(v["at"])) return null;
      return { t: "shield", seq: v["seq"], at: v["at"] };
    }
    case "snipe": {
      if (!num(v["seq"]) || !num(v["at"])) return null;
      if (!num(v["dx"]) || !num(v["dy"]) || !num(v["dz"])) return null;
      return { t: "snipe", seq: v["seq"], at: v["at"], dx: v["dx"], dy: v["dy"], dz: v["dz"] };
    }
    case "reap": {
      if (!num(v["seq"]) || !num(v["at"])) return null;
      return { t: "reap", seq: v["seq"], at: v["at"] };
    }
    case "wave": {
      if (!num(v["seq"]) || !num(v["at"])) return null;
      return { t: "wave", seq: v["seq"], at: v["at"] };
    }
    case "pad": {
      if (!num(v["seq"]) || !num(v["at"])) return null;
      if (!num(v["x"]) || !num(v["y"]) || !num(v["z"])) return null;
      return { t: "pad", seq: v["seq"], at: v["at"], x: v["x"], y: v["y"], z: v["z"] };
    }
    case "fire": {
      if (!num(v["seq"]) || !num(v["at"])) return null;
      if (!num(v["dx"]) || !num(v["dy"]) || !num(v["dz"])) return null;
      return { t: "fire", seq: v["seq"], at: v["at"], dx: v["dx"], dy: v["dy"], dz: v["dz"] };
    }
    case "raise": {
      if (!num(v["seq"]) || !num(v["at"])) return null;
      if (!isFace(v["face"])) return null;
      const cell = asCell(v["cell"]);
      if (cell === null) return null;
      return { t: "raise", seq: v["seq"], cell, face: v["face"], at: v["at"] };
    }
    default:
      return null;
  }
}
__name(decodeClient, "decodeClient");
function encode(m) {
  return JSON.stringify(m);
}
__name(encode, "encode");

// src/shared/pace.ts
var MAX_SPEED = 12;
var MIN_GAP_MS = 50;
function capped(prev, next) {
  const gap = next.t - prev.t;
  if (!Number.isFinite(gap) || gap < 0) return true;
  const dx = next.x - prev.x;
  const dz = next.z - prev.z;
  const dist = Math.hypot(dx, dz);
  if (!Number.isFinite(dist)) return true;
  const seconds = Math.max(gap, MIN_GAP_MS) / 1e3;
  return dist > MAX_SPEED * seconds;
}
__name(capped, "capped");

// src/shared/fight.ts
var TRION = 100;
var BACK_MS = 6e3;
function fresh() {
  return { hp: TRION, downAt: null };
}
__name(fresh, "fresh");
function isDown(f) {
  return f.downAt !== null;
}
__name(isDown, "isDown");
function hurt(f, amount, now) {
  if (isDown(f) || !(amount > 0)) return { f, downed: false };
  const hp = Math.max(0, f.hp - amount);
  if (hp > 0) return { f: { hp, downAt: null }, downed: false };
  return { f: { hp: 0, downAt: now }, downed: true };
}
__name(hurt, "hurt");
function backAt(f) {
  return f.downAt === null ? null : f.downAt + BACK_MS;
}
__name(backAt, "backAt");

// src/shared/reach.ts
var BLADE = 2.6;
var BLADE_ARC = Math.PI / 4;
var SWING_MS = 420;
var BLADE_BITE = 34;
function inArc(from, yaw, to, reach, arc) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d > reach) return false;
  if (d < 1e-6) return true;
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  return (dx * fx + dz * fz) / d >= Math.cos(arc);
}
__name(inArc, "inArc");
function canSwing(last, now) {
  return last === null || now - last >= SWING_MS;
}
__name(canSwing, "canSwing");
var REAP = 9;
var REAP_ARC = Math.PI / 3.6;
var REAP_MS = 5200;
var REAP_BITE = 52;
function canReap(last, now) {
  return last === null || now - last >= REAP_MS;
}
__name(canReap, "canReap");

// src/shared/guard.ts
var SHIELD_MS = 1100;
var SHIELD_COOL_MS = 2600;
var SHIELD_ARC = Math.PI / 2.6;
function guardOf(yaw, now) {
  return { until: now + SHIELD_MS, yaw };
}
__name(guardOf, "guardOf");
function canGuard(last, now) {
  return last === null || now - last >= SHIELD_COOL_MS;
}
__name(canGuard, "canGuard");
function guards(g, at, from, now) {
  if (g === null || now >= g.until) return false;
  const dx = from.x - at.x;
  const dz = from.z - at.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-6) return false;
  const fx = -Math.sin(g.yaw);
  const fz = -Math.cos(g.yaw);
  return (dx * fx + dz * fz) / d >= Math.cos(SHIELD_ARC);
}
__name(guards, "guards");

// src/shared/rampart.ts
var RAMPART_WIDE = 3;
var RAMPART_HIGH = 2;
var RAMPART_COOL_MS = 5e3;
function canRaise(last, now) {
  return last === null || now - last >= RAMPART_COOL_MS;
}
__name(canRaise, "canRaise");
function rampart(at, face) {
  if (face === "floor") return [];
  const sideways = face === "n" || face === "s";
  const out = [];
  const half = (RAMPART_WIDE - 1) / 2;
  for (let i = -half; i <= half; i++) {
    for (let h = 0; h < RAMPART_HIGH; h++) {
      out.push({
        cell: {
          x: at.x + (sideways ? i : 0),
          y: at.y + h,
          z: at.z + (sideways ? 0 : i)
        },
        face
      });
    }
  }
  return out;
}
__name(rampart, "rampart");

// src/shared/ray.ts
var MAX_STEPS = 400;
function shut(b, from, to, axis, plus) {
  if (axis === "y") {
    return plus ? b(to, "floor") : b(from, "floor");
  }
  if (axis === "x") {
    return plus ? b(from, "e") || b(to, "w") : b(from, "w") || b(to, "e");
  }
  return plus ? b(from, "s") || b(to, "n") : b(from, "n") || b(to, "s");
}
__name(shut, "shut");
function clearPath(from, to, blocked) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const far = Math.hypot(dx, dy, dz);
  if (far < 1e-9) return true;
  const cell = {
    x: Math.floor(from.x / CELL),
    y: Math.floor(from.y / CELL),
    z: Math.floor(from.z / CELL)
  };
  const last = {
    x: Math.floor(to.x / CELL),
    y: Math.floor(to.y / CELL),
    z: Math.floor(to.z / CELL)
  };
  const step = { x: Math.sign(dx), y: Math.sign(dy), z: Math.sign(dz) };
  const nextEdge = /* @__PURE__ */ __name((pos, c, s) => {
    if (s === 0) return Infinity;
    const edge = s > 0 ? (c + 1) * CELL : c * CELL;
    return edge - pos;
  }, "nextEdge");
  const tMax = {
    x: step.x === 0 ? Infinity : nextEdge(from.x, cell.x, step.x) / dx,
    y: step.y === 0 ? Infinity : nextEdge(from.y, cell.y, step.y) / dy,
    z: step.z === 0 ? Infinity : nextEdge(from.z, cell.z, step.z) / dz
  };
  const tDelta = {
    x: step.x === 0 ? Infinity : CELL / Math.abs(dx),
    y: step.y === 0 ? Infinity : CELL / Math.abs(dy),
    z: step.z === 0 ? Infinity : CELL / Math.abs(dz)
  };
  for (let i = 0; i < MAX_STEPS; i++) {
    if (cell.x === last.x && cell.y === last.y && cell.z === last.z) return true;
    const axis = tMax.x <= tMax.y && tMax.x <= tMax.z ? "x" : tMax.y <= tMax.z ? "y" : "z";
    if (tMax[axis] > 1) return true;
    const next = { ...cell };
    next[axis] += step[axis];
    if (shut(blocked, cell, next, axis, step[axis] > 0)) return false;
    cell[axis] = next[axis];
    tMax[axis] += tDelta[axis];
  }
  return true;
}
__name(clearPath, "clearPath");

// src/shared/aim.ts
var BODY_H = 1.75;
function onRay(from, dir, marks, range, radius, seen) {
  const len = Math.hypot(dir.x, dir.y, dir.z);
  if (len < 1e-9) return null;
  const ux = dir.x / len;
  const uy = dir.y / len;
  const uz = dir.z / len;
  let best = null;
  for (const m of marks) {
    const wx = from.x - m.x;
    const wy = from.y - m.y;
    const wz = from.z - m.z;
    const b = uy * BODY_H;
    const c = BODY_H * BODY_H;
    const d = ux * wx + uy * wy + uz * wz;
    const e = BODY_H * wy;
    const denom = c - b * b;
    let s = denom > 1e-9 ? (e - b * d) / denom : 0;
    s = Math.max(0, Math.min(1, s));
    let t = b * s - d;
    if (t <= 0 || t > range) continue;
    const px = from.x + ux * t;
    const py = from.y + uy * t;
    const pz = from.z + uz * t;
    const gap = Math.hypot(px - m.x, py - (m.y + BODY_H * s), pz - m.z);
    if (gap > radius) continue;
    if (best !== null && t >= best.far) continue;
    if (!seen(m)) continue;
    best = { seat: m.seat, far: t, at: { x: px, y: py, z: pz } };
  }
  return best;
}
__name(onRay, "onRay");

// src/shared/shot.ts
var SNIPE_RANGE = 70;
var SNIPE_RADIUS = 0.55;
var SNIPE_BITE = 58;
var SNIPE_COOL_MS = 3200;
var BULLET_SPEED = 22;
var BULLET_LIFE_MS = 2600;
var BULLET_RADIUS = 0.42;
var BULLET_BITE = 26;
var BULLET_COOL_MS = 520;
var BULLET_TURN = 6.5;
var BULLET_LOCK = Math.PI / 3;
var BULLET_LOCK_RANGE = 44;
function ready(last, now, cool) {
  return last === null || now - last >= cool;
}
__name(ready, "ready");

// src/shared/bullet.ts
var KEEP_CHASE = Math.cos(Math.PI * 70 / 180);
function aimAt(from, dir, marks) {
  const len = Math.hypot(dir.x, dir.y, dir.z);
  if (len < 1e-9) return null;
  const ux = dir.x / len;
  const uy = dir.y / len;
  const uz = dir.z / len;
  const limit = Math.cos(BULLET_LOCK);
  let best = null;
  let bestFar = Infinity;
  for (const m of marks) {
    const px = m.x - from.x;
    const py = m.y + 1 - from.y;
    const pz = m.z - from.z;
    const far = Math.hypot(px, py, pz);
    if (far < 1e-6 || far > BULLET_LOCK_RANGE) continue;
    if ((px * ux + py * uy + pz * uz) / far < limit) continue;
    if (far >= bestFar) continue;
    best = m;
    bestFar = far;
  }
  return best;
}
__name(aimAt, "aimAt");
function fly(b, dt, target) {
  const n0 = Math.hypot(b.dx, b.dy, b.dz) || 1;
  let dx = b.dx / n0;
  let dy = b.dy / n0;
  let dz = b.dz / n0;
  if (target !== null) {
    const wx = target.x - b.x;
    const wy = target.y - b.y;
    const wz = target.z - b.z;
    const far = Math.hypot(wx, wy, wz);
    const ahead = (wx * dx + wy * dy + wz * dz) / (far || 1);
    if (far > 1e-6 && ahead >= KEEP_CHASE) {
      const k = Math.min(1, BULLET_TURN * dt);
      dx += (wx / far - dx) * k;
      dy += (wy / far - dy) * k;
      dz += (wz / far - dz) * k;
      const len = Math.hypot(dx, dy, dz) || 1;
      dx /= len;
      dy /= len;
      dz /= len;
    }
  }
  const step = BULLET_SPEED * dt;
  return {
    ...b,
    x: b.x + dx * step,
    y: b.y + dy * step,
    z: b.z + dz * step,
    dx,
    dy,
    dz
  };
}
__name(fly, "fly");

// src/shared/pad.ts
var PAD_LIFE_MS = 22e3;
var PAD_COOL_MS = 4200;
function livePads(pads, now) {
  return pads.filter((p) => now - p.born <= PAD_LIFE_MS);
}
__name(livePads, "livePads");

// src/shared/match.ts
var MIN_PLAYERS = 2;
var LOBBY_MS = 2e4;
var ZONE_WAIT_MS = 45e3;
var ZONE_STEP_MS = 15e4;
var ZONE_START = HALF * CELL * 1.45;
var ZONE_END = 11;
var SUDDEN_MS = 7e4;
var ZONE_BITE = 9;
var OVER_MS = 12e3;
var ZONE_AT = { x: 0, z: 0 };
function zoneAt(since) {
  if (since < ZONE_WAIT_MS) return ZONE_START;
  const shrink = Math.min(1, (since - ZONE_WAIT_MS) / ZONE_STEP_MS);
  const r = ZONE_START + (ZONE_END - ZONE_START) * shrink;
  if (shrink < 1) return r;
  const extra = since - ZONE_WAIT_MS - ZONE_STEP_MS;
  const t = Math.min(1, extra / SUDDEN_MS);
  return ZONE_END * (1 - t);
}
__name(zoneAt, "zoneAt");
function outside(at, radius) {
  return Math.hypot(at.x - ZONE_AT.x, at.z - ZONE_AT.z) > radius;
}
__name(outside, "outside");
function nextPhase(now, o) {
  if (now === "\u304A\u308F\u308A") return o.sinceOver >= OVER_MS ? "\u307E\u3061\u3042\u308F\u305B" : "\u304A\u308F\u308A";
  if (now === "\u6226\u95D8") {
    if (o.players === 0) return "\u307E\u3061\u3042\u308F\u305B";
    return o.alive <= 1 ? "\u304A\u308F\u308A" : "\u6226\u95D8";
  }
  return o.players >= MIN_PLAYERS && o.waitedMs >= LOBBY_MS ? "\u6226\u95D8" : "\u307E\u3061\u3042\u308F\u305B";
}
__name(nextPhase, "nextPhase");

// src/shared/relic.ts
var RELIC_WAIT_MS = 6e4;
var RELIC_REACH = 2.2;
var WAVE_RANGE = 42;
var WAVE_SPEED = 34;
var WAVE_HALF = 2.6;
var WAVE_THICK = 2.2;
var WAVE_TALL = 2.6;
var WAVE_BITE = 54;
var WAVE_COOL_MS = 2400;
function relicSpot(round) {
  const lines = roadCentres();
  const n = lines.length;
  const i = (round * 7 + 1) % n;
  const j = (round * 3 + 2) % n;
  return { x: lines[i] ?? 0, z: lines[j] ?? 0 };
}
__name(relicSpot, "relicSpot");
function inWave(w, at, seat) {
  if (seat !== void 0 && w.hit.includes(seat)) return false;
  const px = at.x - w.x;
  const pz = at.z - w.z;
  const along = px * w.dx + pz * w.dz;
  const side = Math.abs(px * -w.dz + pz * w.dx);
  if (side > WAVE_HALF) return false;
  if (along > w.gone || along < w.gone - WAVE_THICK) return false;
  return Math.abs(at.y + 0.9 - w.y) <= WAVE_TALL;
}
__name(inWave, "inWave");

// src/shared/spawn.ts
var SLOTS = 10;
function spots() {
  const lines = roadCentres();
  const all = [];
  for (const x of lines) for (const z of lines) all.push({ x, z });
  all.sort((a, b) => {
    const d = Math.hypot(b.x, b.z) - Math.hypot(a.x, a.z);
    return d !== 0 ? d : a.x !== b.x ? a.x - b.x : a.z - b.z;
  });
  const pick = all.slice(0, SLOTS);
  pick.sort((a, b) => Math.atan2(a.x, a.z) - Math.atan2(b.x, b.z));
  return pick;
}
__name(spots, "spots");
var SPOTS = spots();
function spawnOf(seat) {
  const p = SPOTS[(seat % SLOTS + SLOTS) % SLOTS] ?? { x: 0, z: 0 };
  return { x: p.x, z: p.z, yaw: Math.atan2(p.x, p.z) };
}
__name(spawnOf, "spawnOf");

// src/server/room.ts
var TOWN = cityOf();
var TOWN_WALL = citySolid(TOWN);
var EYE = 1.7;
var PAST = 1500;
var FUTURE = 500;
var SNAP_HZ = 15;
var Room = class extends DurableObject {
  static {
    __name(this, "Room");
  }
  #pieces = /* @__PURE__ */ new Map();
  #nextSeat = 0;
  /** 席ごとの最新の居場所。サーバーが持つのは「誰がどこにいるか」だけ。 */
  #spots = /* @__PURE__ */ new Map();
  /** 席ごとの体力と退避の状態。判定はぜんぶここで決まる。 */
  #fighters = /* @__PURE__ */ new Map();
  /** 席ごとに最後に刃を振った時刻。連続で振らせないため。 */
  #swung = /* @__PURE__ */ new Map();
  /** 席ごとのシールド。出した瞬間の向きで固定される。 */
  #guards = /* @__PURE__ */ new Map();
  /** 席ごとに最後にシールドを出した時刻。 */
  #raised = /* @__PURE__ */ new Map();
  /** 席ごとに最後に壁を起こした時刻。 */
  #walled = /* @__PURE__ */ new Map();
  /** 席ごとに最後に狙撃した時刻。 */
  #sniped = /* @__PURE__ */ new Map();
  /** 席ごとに最後に弾を撃った時刻。 */
  #fired = /* @__PURE__ */ new Map();
  /** 席ごとに最後に板を置いた時刻。 */
  #padded = /* @__PURE__ */ new Map();
  /** 席ごとに最後に薙ぎ払った時刻。 */
  #reaped = /* @__PURE__ */ new Map();
  /** 置かれている板。寿命が来たら消える。 */
  #pads = [];
  #nextPad = 1;
  /** 試合の段階。 */
  #phase = "\u307E\u3061\u3042\u308F\u305B";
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
  #relicAt = null;
  /** 飛刃を持っている人の席。 */
  #holder = null;
  /** 何戦目か。落ちる場所を変えるのに使う。 */
  #round = 0;
  /** 席ごとに最後に飛刃を撃った時刻。 */
  #waved = /* @__PURE__ */ new Map();
  /** 飛んでいる斬撃。 */
  #waves = [];
  #nextWave = 1;
  /** 飛んでいる弾。サーバーだけが動かす。 */
  #shots = /* @__PURE__ */ new Map();
  #nextShot = 1;
  #ticker = null;
  #fighter(seat) {
    let f = this.#fighters.get(seat);
    if (f === void 0) {
      f = fresh();
      this.#fighters.set(seat, f);
    }
    return f;
  }
  /** 人がいる間だけ、まとめて配り続ける。 */
  #pump() {
    const alive = this.ctx.getWebSockets().length > 0;
    if (alive && this.#ticker === null) {
      this.#ticker = setInterval(() => this.#snapshot(), Math.round(1e3 / SNAP_HZ));
    } else if (!alive && this.#ticker !== null) {
      clearInterval(this.#ticker);
      this.#ticker = null;
    }
  }
  #snapshot() {
    const now = Date.now();
    this.#revive();
    this.#moveShots(1 / SNAP_HZ, now);
    this.#sweepPads(now);
    this.#moveWaves(1 / SNAP_HZ, now);
    this.#tickMatch(now);
    this.#tickRelic(now);
    if (this.#spots.size === 0 && this.#shots.size === 0) return;
    const spots2 = [];
    for (const [seat, s] of this.#spots) {
      spots2.push({ seat, x: s.x, y: s.y, z: s.z, yaw: s.yaw });
    }
    const shots = [];
    for (const s of this.#shots.values()) {
      shots.push({ id: s.b.id, seat: s.b.seat, x: s.b.x, y: s.b.y, z: s.b.z });
    }
    this.#broadcast(shots.length > 0 ? { t: "all", now, spots: spots2, shots } : { t: "all", now, spots: spots2 });
  }
  /**
   * 退避から戻る時刻が来た人を、出現位置に立たせる。
   * 戻るのは待ち合わせのあいだだけ。
   * 戦闘中に戻ると最後の一人が決まらないし、
   * 決着のあとに戻ると人数が増えて試合が巻き戻ってしまう。
   */
  #revive() {
    if (this.#phase !== "\u307E\u3061\u3042\u308F\u305B") return;
    const now = Date.now();
    for (const [seat, f] of this.#fighters) {
      const back = backAt(f);
      if (back === null || now < back) continue;
      this.#fighters.set(seat, fresh());
      const sp = spawnOf(seat);
      const spot = { x: sp.x, y: 1.7, z: sp.z, yaw: sp.yaw, t: now };
      this.#spots.set(seat, spot);
      this.#broadcast({ t: "back", seat, x: sp.x, y: 1.7, z: sp.z, yaw: sp.yaw, hp: TRION });
    }
  }
  /** 刃を振る。当たったかどうかはサーバーだけが決める。 */
  #swing(ws, seat, now) {
    const me = this.#fighter(seat);
    if (isDown(me)) return;
    if (!canSwing(this.#swung.get(seat) ?? null, now)) return;
    this.#swung.set(seat, now);
    this.#broadcast({ t: "swung", seat, at: now });
    const from = this.#spots.get(seat);
    if (from === void 0) return;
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
  #wall(cell, face) {
    return this.#pieces.has(keyOf(cell, face)) || TOWN_WALL(cell, face);
  }
  /** 立っている人を、当たり判定のための印にする。y は足元。 */
  #marks(except) {
    const out = [];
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
  #bite(target, by, amount, from, now) {
    const f = this.#fighter(target);
    if (isDown(f)) return;
    const spot = this.#spots.get(target);
    if (spot !== void 0 && guards(this.#guards.get(target) ?? null, spot, from, now)) {
      this.#broadcast({ t: "blocked", seat: target, by });
      return;
    }
    const r = hurt(f, amount, now);
    this.#fighters.set(target, r.f);
    this.#broadcast({ t: "hp", seat: target, hp: r.f.hp, by });
    if (r.downed && spot !== void 0) {
      this.#spots.delete(target);
      this.#guards.delete(target);
      this.#broadcast({ t: "down", seat: target, by, at: now, x: spot.x, y: spot.y, z: spot.z });
      this.#dropRelic(target, spot);
    }
  }
  /** 狙撃。遠くから一発。壁に遮られていれば当たらない。 */
  #snipe(seat, dir, now) {
    if (isDown(this.#fighter(seat))) return;
    if (!ready(this.#sniped.get(seat) ?? null, now, SNIPE_COOL_MS)) return;
    const from = this.#spots.get(seat);
    if (from === void 0) return;
    this.#sniped.set(seat, now);
    const eye = { x: from.x, y: from.y, z: from.z };
    const hit = onRay(
      eye,
      dir,
      this.#marks(seat),
      SNIPE_RANGE,
      SNIPE_RADIUS,
      (m) => clearPath(eye, { x: m.x, y: m.y + BODY_H * 0.6, z: m.z }, (c, f) => this.#wall(c, f))
    );
    const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
    const end = hit?.at ?? {
      x: eye.x + dir.x / len * SNIPE_RANGE,
      y: eye.y + dir.y / len * SNIPE_RANGE,
      z: eye.z + dir.z / len * SNIPE_RANGE
    };
    this.#broadcast({
      t: "sniped",
      seat,
      at: now,
      x: eye.x,
      y: eye.y,
      z: eye.z,
      tx: end.x,
      ty: end.y,
      tz: end.z
    });
    if (hit !== null) this.#bite(hit.seat, seat, SNIPE_BITE, eye, now);
  }
  /** 立っている人の席。 */
  #standing() {
    const out = [];
    for (const seat of this.#fighters.keys()) {
      if (!isDown(this.#fighter(seat))) out.push(seat);
    }
    return out;
  }
  /** 試合を一歩進める。段階の移り変わりと、輪の外の削り。 */
  #tickMatch(now) {
    const here = this.ctx.getWebSockets().length;
    if (this.#phase === "\u307E\u3061\u3042\u308F\u305B") {
      if (here >= MIN_PLAYERS && this.#fullSince === 0) this.#fullSince = now;
      if (here < MIN_PLAYERS) this.#fullSince = 0;
    }
    const next = nextPhase(this.#phase, {
      players: here,
      alive: this.#standing().length,
      waitedMs: this.#fullSince === 0 ? 0 : now - this.#fullSince,
      sinceOver: this.#overAt === 0 ? 0 : now - this.#overAt
    });
    if (next !== this.#phase) {
      if (next === "\u6226\u95D8") this.#begin(now);
      else if (next === "\u304A\u308F\u308A") this.#finish(now);
      else this.#reset(now);
    }
    if (this.#phase === "\u6226\u95D8") this.#burn(now);
    if (now - this.#told > 1e3) {
      this.#told = now;
      this.#tell(now);
    }
  }
  /** いまの輪の半径。 */
  #zone(now) {
    return this.#beganAt === 0 ? zoneAt(0) : zoneAt(now - this.#beganAt);
  }
  /** 試合の様子を配る。 */
  #tell(now) {
    const startsIn = this.#fullSince === 0 || this.#beganAt !== 0 ? 0 : Math.max(0, LOBBY_MS - (now - this.#fullSince));
    this.#broadcast({
      t: "match",
      phase: this.#phase,
      zone: this.#zone(now),
      alive: this.#standing().length,
      startsIn
    });
  }
  /** 戦闘開始。みんな満タンに戻して、出現位置へ。 */
  #begin(now) {
    this.#phase = "\u6226\u95D8";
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
  #finish(now) {
    this.#phase = "\u304A\u308F\u308A";
    this.#overAt = now;
    const left = this.#standing();
    this.#broadcast({ t: "over", winner: left[0] ?? -1, at: now });
    this.#tell(now);
  }
  /** 次の試合の待ち合わせに戻す。 */
  #reset(now) {
    this.#phase = "\u307E\u3061\u3042\u308F\u305B";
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
  #tickRelic(now) {
    if (this.#phase !== "\u6226\u95D8" || this.#beganAt === 0) return;
    if (this.#relicAt === null && this.#holder === null && now - this.#beganAt >= RELIC_WAIT_MS) {
      this.#relicAt = relicSpot(this.#round);
      this.#broadcast({ t: "relic", x: this.#relicAt.x, z: this.#relicAt.z, holder: null });
    }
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
  #dropRelic(seat, at) {
    if (this.#holder !== seat) return;
    this.#holder = null;
    this.#relicAt = { x: at.x, z: at.z };
    this.#broadcast({ t: "relic", x: at.x, z: at.z, holder: null });
  }
  /** 飛ぶ斬撃を出す。持っている人だけが撃てる。 */
  #wave(seat, now) {
    if (this.#holder !== seat) return;
    if (isDown(this.#fighter(seat))) return;
    if (!ready(this.#waved.get(seat) ?? null, now, WAVE_COOL_MS)) return;
    const from = this.#spots.get(seat);
    if (from === void 0) return;
    this.#waved.set(seat, now);
    const dx = -Math.sin(from.yaw);
    const dz = -Math.cos(from.yaw);
    const id = this.#nextWave++;
    this.#waves.push({
      id,
      seat,
      x: from.x,
      y: from.y,
      z: from.z,
      dx,
      dz,
      born: now,
      gone: 0,
      hit: []
    });
    this.#broadcast({ t: "waved", seat, id, x: from.x, y: from.y, z: from.z, dx, dz, at: now });
  }
  /** 飛んでいる斬撃を進める。人を斬り、建てた壁を斬り裂く。 */
  #moveWaves(dt, now) {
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
      for (const [key, piece] of [...this.#pieces]) {
        const c = centerOf(piece.cell);
        if (!inWave(w, { x: c.x, y: c.y - 0.9, z: c.z })) continue;
        this.#pieces.delete(key);
        this.#broadcast({ t: "broke", cell: piece.cell, face: piece.face });
      }
    }
  }
  /** 輪の外にいる人を削る。毎秒ぶん。 */
  #burn(now) {
    if (now - this.#burned < 1e3) return;
    this.#burned = now;
    const r = this.#zone(now);
    for (const [seat, spot] of [...this.#spots]) {
      if (!outside(spot, r)) continue;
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
  #reap(seat, now) {
    if (isDown(this.#fighter(seat))) return;
    if (!canReap(this.#reaped.get(seat) ?? null, now)) return;
    this.#reaped.set(seat, now);
    this.#broadcast({ t: "reaped", seat, at: now });
    const from = this.#spots.get(seat);
    if (from === void 0) return;
    for (const [other, spot] of [...this.#spots]) {
      if (other === seat) continue;
      if (isDown(this.#fighter(other))) continue;
      if (!inArc(from, from.yaw, spot, REAP, REAP_ARC)) continue;
      this.#bite(other, seat, REAP_BITE, from, now);
    }
    for (const [key, piece] of [...this.#pieces]) {
      const at = centerOf(piece.cell);
      if (!inArc(from, from.yaw, { x: at.x, z: at.z }, REAP, REAP_ARC)) continue;
      if (Math.abs(at.y - from.y) > CELL * 1.2) continue;
      this.#pieces.delete(key);
      this.#broadcast({ t: "broke", cell: piece.cell, face: piece.face });
    }
  }
  /** グラスホッパーの板を置く。踏んで跳ねるのは踏んだ人の画面側。 */
  #pad(seat, at, now) {
    if (isDown(this.#fighter(seat))) return;
    if (!ready(this.#padded.get(seat) ?? null, now, PAD_COOL_MS)) return;
    this.#padded.set(seat, now);
    const pad = { id: this.#nextPad++, seat, x: at.x, y: at.y, z: at.z, born: now };
    this.#pads.push(pad);
    this.#broadcast({ t: "padded", pad });
  }
  /** 寿命の切れた板を片づける。 */
  #sweepPads(now) {
    const live = livePads(this.#pads, now);
    if (live.length === this.#pads.length) return;
    const gone = this.#pads.filter((p) => !live.includes(p));
    this.#pads = live;
    for (const p of gone) this.#broadcast({ t: "unpad", id: p.id });
  }
  /** 弾を撃つ。出した瞬間に追う相手を決める。あとから選び直さない。 */
  #fire(seat, dir, now) {
    if (isDown(this.#fighter(seat))) return;
    if (!ready(this.#fired.get(seat) ?? null, now, BULLET_COOL_MS)) return;
    const from = this.#spots.get(seat);
    if (from === void 0) return;
    this.#fired.set(seat, now);
    const eye = { x: from.x, y: from.y, z: from.z };
    const chase = aimAt(eye, dir, this.#marks(seat));
    const id = this.#nextShot++;
    const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
    this.#shots.set(id, {
      b: {
        id,
        seat,
        x: eye.x,
        y: eye.y,
        z: eye.z,
        dx: dir.x / len,
        dy: dir.y / len,
        dz: dir.z / len,
        born: now
      },
      chase: chase?.seat ?? null
    });
    this.#broadcast({ t: "fired", seat, at: now, id });
    this.#pump();
  }
  /** 飛んでいる弾を一歩ぶん進める。当たりもここで決まる。 */
  #moveShots(dt, now) {
    for (const [id, s] of [...this.#shots]) {
      if (now - s.b.born > BULLET_LIFE_MS) {
        this.#shots.delete(id);
        this.#broadcast({ t: "pop", id, x: s.b.x, y: s.b.y, z: s.b.z, hit: false });
        continue;
      }
      let target = null;
      if (s.chase !== null) {
        const spot = this.#spots.get(s.chase);
        if (spot !== void 0 && !isDown(this.#fighter(s.chase))) {
          target = { x: spot.x, y: spot.y - EYE + BODY_H * 0.55, z: spot.z };
        }
      }
      const was = { x: s.b.x, y: s.b.y, z: s.b.z };
      const next = fly(s.b, dt, target);
      if (!clearPath(was, next, (c, f) => this.#wall(c, f))) {
        this.#shots.delete(id);
        this.#broadcast({ t: "pop", id, x: next.x, y: next.y, z: next.z, hit: false });
        continue;
      }
      if (next.y < 0) {
        this.#shots.delete(id);
        this.#broadcast({ t: "pop", id, x: next.x, y: 0, z: next.z, hit: false });
        continue;
      }
      const step = { x: next.x - was.x, y: next.y - was.y, z: next.z - was.z };
      const far = Math.hypot(step.x, step.y, step.z);
      const hit = far < 1e-6 ? null : onRay(
        was,
        step,
        this.#marks(s.b.seat),
        far,
        BULLET_RADIUS,
        () => true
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
  #shield(seat, now) {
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
  #raise(seat, at, face, now) {
    if (isDown(this.#fighter(seat))) return;
    if (!canRaise(this.#walled.get(seat) ?? null, now)) return;
    this.#walled.set(seat, now);
    for (const p of rampart(at, face)) {
      const piece = { cell: p.cell, face: p.face, seat, at: now };
      if (!place(this.#pieces, piece, HALF, TOWN).ok) continue;
      this.#broadcast({
        t: "built",
        seat,
        cell: p.cell,
        face: p.face,
        at: now,
        clamped: false,
        synced: true
      });
    }
  }
  /** 眠りから覚めたあとも席が重ならないよう、開いている socket から読み直す。 */
  #seatOf(ws) {
    return ws.deserializeAttachment()?.seat ?? -1;
  }
  #takeSeat() {
    const used = new Set(this.ctx.getWebSockets().map((w) => this.#seatOf(w)));
    while (used.has(this.#nextSeat)) this.#nextSeat++;
    return this.#nextSeat++;
  }
  #send(ws, m) {
    try {
      ws.send(encode(m));
    } catch {
    }
  }
  #broadcast(m) {
    const s = encode(m);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(s);
      } catch {
      }
    }
  }
  async fetch(req) {
    if (req.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("websocket \u3067\u3064\u306A\u3044\u3067\u304F\u3060\u3055\u3044", { status: 426 });
    }
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    const seat = this.#takeSeat();
    server.serializeAttachment({ seat });
    this.#send(server, {
      t: "welcome",
      seat,
      seats: this.ctx.getWebSockets().map((w) => this.#seatOf(w)).filter((n) => n >= 0),
      now: Date.now(),
      pieces: [...this.#pieces.values()],
      hp: this.#fighter(seat).hp,
      pads: livePads(this.#pads, Date.now())
    });
    for (const ws of this.ctx.getWebSockets()) {
      if (ws !== server) this.#send(ws, { t: "joined", seat });
    }
    this.#pump();
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketMessage(ws, raw) {
    const m = decodeClient(raw);
    if (m === null) return;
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
    if (isDown(me)) {
      if (m.t === "build") this.#send(ws, { t: "reject", seq: m.seq, why: "downed" });
      return;
    }
    if (m.t === "move") {
      const next = { x: m.x, y: m.y, z: m.z, yaw: m.yaw, t: now };
      const prev = this.#spots.get(seat);
      if (prev !== void 0 && capped(prev, next)) return;
      this.#spots.set(seat, next);
      return;
    }
    const clamped = m.at < now - PAST || m.at > now + FUTURE;
    const at = clamped ? now : m.at;
    const piece = { cell: m.cell, face: m.face, seat, at };
    const r = place(this.#pieces, piece, HALF, TOWN);
    if (!r.ok) {
      this.#send(ws, { t: "reject", seq: m.seq, why: r.why });
      return;
    }
    this.#broadcast({ t: "built", seat, cell: m.cell, face: m.face, at, clamped, synced: m.synced });
  }
  #departed(ws) {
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
  webSocketClose(ws) {
    this.#departed(ws);
  }
  /** 回線が異常終了したときも、残った人に抜けたことを伝える。 */
  webSocketError(ws) {
    this.#departed(ws);
  }
};

// src/server/index.ts
var index_default = {
  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    if (pathname === "/health") return new Response("ok");
    const ws = pathname.match(/^\/ws\/([A-Za-z0-9_-]{1,64})$/);
    if (ws) {
      const id = env.ROOM.idFromName(ws[1]);
      return env.ROOM.get(id).fetch(req);
    }
    return new Response("not found", { status: 404 });
  }
};
export {
  Room,
  index_default as default
};
//# sourceMappingURL=index.js.map
