import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { HALF, keyOf, type Cell, type Face } from "../shared/grid";
import { CELL, faceBox } from "./geom";
import { BLOCK, cityOf, roadCentres, type Building } from "../shared/city";
import { slide } from "./move";
import { GONE_MS } from "../shared/fight";
import type { Vec3 } from "../shared/ray";
import { SHIELD_MS } from "../shared/guard";
import { REAP } from "../shared/reach";
import { WAVE_HALF, WAVE_RANGE, WAVE_SPEED } from "../shared/relic";
import {
  SKIN_UNIT, asphaltTexture, bumpOf, glowTexture, grassTexture, houseSkin, laneTexture,
  panelTexture, pavementTexture, roofTexture, shopSkin, skyTexture, towerSkin,
  windowsTexture,
} from "./textures";

/** 自分のパネルは青、相手は橙。暗い街に光るので、遠くからでも一目で分かる。 */
const MINE = 0x5ec8f0;
const THEIRS = 0xff8a3d;
const HORIZON = 0xa6b0c0;
const GRID_LINE = 0x2e5872;

const EYE = 1.7;
const SPAN = HALF * 2 * CELL;
const SHADOW_SPAN = 34;

export type View = {
  readonly camera: THREE.PerspectiveCamera;
  addPiece(cell: Cell, face: Face, mine: boolean): void;
  recolorPiece(cell: Cell, face: Face, mine: boolean): void;
  removePiece(cell: Cell, face: Face): void;
  clearPieces(): void;
  hasPiece(cell: Cell, face: Face): boolean;
  setCursor(cell: Cell | null, face: Face, ok: boolean): void;
  setBody(seat: number, x: number, y: number, z: number, yaw: number): void;
  dropBody(seat: number): void;
  clearBodies(): void;
  /** 足の位置を渡す。目の高さはここで足す。 */
  setEye(x: number, feetY: number, z: number): void;
  /** 見る向き。一人称なら頭の位置、三人称なら後ろに引いた位置にカメラを置く。 */
  aimAt(yaw: number, pitch: number): void;
  /** 一人称と三人称を切り替える。戻り値はこれからの見え方。 */
  flipView(): "first" | "third";
  /** カメラが壁をすり抜けないように、壁の有無を教えてもらう。 */
  setSolid(fn: (cell: Cell, face: Face) => boolean): void;
  /** 刃を振った光。向きは yaw。 */
  slash(x: number, y: number, z: number, yaw: number): void;
  /** 退避の光。やられた場所から立ちのぼって消える。 */
  bail(x: number, y: number, z: number): void;
  /** シールドの板。出した向きに正対して、時間とともに薄くなる。 */
  guard(x: number, y: number, z: number, yaw: number, mine: boolean): void;
  /** シールドが攻撃を止めた火花。 */
  spark(x: number, y: number, z: number): void;
  /** 狙撃の曳光。撃った所から着いた所まで一本引く。 */
  tracer(from: Vec3, to: Vec3, mine: boolean): void;
  /** 飛んでいる弾を置く。消えたものは片づける。 */
  setShots(shots: { id: number; seat: number; x: number; y: number; z: number }[], mine: number | null): void;
  /** 弾が消えた所の弾ける光。 */
  burst(x: number, y: number, z: number, hit: boolean): void;
  /** 跳ぶ板を置く。 */
  addPad(id: number, x: number, y: number, z: number): void;
  /** 跳ぶ板を消す。 */
  dropPad(id: number): void;
  /** 跳ぶ板を全部消す。 */
  clearPads(): void;
  /** 安全な輪の大きさを決める。外に出ると削られることが見た目で分かるように。 */
  setZone(radius: number): void;
  /** 薙ぎ払いの光。遠くまで横に走る。 */
  reap(x: number, y: number, z: number, yaw: number): void;
  /** 飛刃の落ちている場所に光の柱を立てる。null で消す。 */
  setRelic(x: number | null, z: number | null): void;
  /** 飛ぶ斬撃。三日月が地を走る。 */
  wave(x: number, y: number, z: number, dx: number, dz: number): void;
  /** 光ものを時間ぶん進める。消えたものは片づける。 */
  stepEffects(dt: number): void;
  render(): void;
  resize(): void;
  forward(): { x: number; y: number; z: number };
  eye(): { x: number; y: number; z: number };
  feet(): number;
};

/** 盤の外に並ぶ遠景のビル。遊べないが、ここが街だと分からせる。 */
function skyline(scene: THREE.Scene): void {
  const win = windowsTexture();
  const mat = new THREE.MeshStandardMaterial({
    color: 0x8d99b0,
    emissive: 0xffffff,
    emissiveIntensity: 0.3,
    emissiveMap: win,
    roughness: 0.9,
    metalness: 0.1,
  });
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const ring = SPAN * 0.62;
  let seed = 7;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2 + rnd() * 0.06;
    const d = ring + rnd() * SPAN * 0.5;
    const h = 18 + rnd() * 74;
    const w = 9 + rnd() * 14;
    const m = new THREE.Mesh(unit, mat);
    m.position.set(Math.sin(a) * d, h / 2, Math.cos(a) * d);
    m.scale.set(w, h, w);
    m.rotation.y = rnd() * Math.PI;
    scene.add(m);
  }
}


/** 箱の面ごとに絵の繰り返しを合わせる。壁の窓が引き伸びないようにするため。 */
function tileUV(
  geo: THREE.BoxGeometry, w: number, h: number, d: number,
  uUnit = SKIN_UNIT, vUnit = SKIN_UNIT,
): void {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  // BoxGeometry の面の順番は +x, -x, +y, -y, +z, -z
  const spans: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    const [su, sv] = spans[f]!;
    const vu = f === 2 || f === 3 ? uUnit : vUnit;
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, (uv.getX(k) * su) / uUnit, (uv.getY(k) * sv) / vu);
    }
  }
  uv.needsUpdate = true;
}

/** 箱をひとつ、位置と向きを決めて形だけ作る。あとでまとめて一枚にする。 */
function box(w: number, h: number, d: number, x: number, y: number, z: number, turn = false): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(turn ? d : w, h, turn ? w : d);
  g.translate(x, y, z);
  return g;
}

/**
 * 歩道。道ぞいに帯を敷く。これが無いと、店がアスファルトから生えて見える。
 * 交差点では車道が通るので帯を切り、角だけ歩道を残す。本物の交差点と同じ形。
 */
function pavements(scene: THREE.Scene, lines: number[]): void {
  const WIDE = 1.6;
  const off = CELL - WIDE / 2;
  const edge = SPAN / 2;
  const slabs: THREE.BufferGeometry[] = [];
  const kerbs: THREE.BufferGeometry[] = [];

  // 交差する道で切った、帯の切れ端の区間
  const runs: [number, number][] = [];
  let from = -edge;
  for (const c of lines) {
    runs.push([from, c - CELL]);
    from = c + CELL;
  }
  runs.push([from, edge]);

  for (const v of lines) {
    for (const side of [-1, 1]) {
      const at = v + side * off;
      const lip = at - (side * WIDE) / 2;
      for (const turn of [false, true]) {
        for (const [a, b] of runs) {
          const len = b - a;
          if (len <= 0.1) continue;
          const mid = (a + b) / 2;
          slabs.push(turn
            ? box(WIDE, 0.14, len, mid, 0.07, at, true)
            : box(WIDE, 0.14, len, at, 0.07, mid));
          kerbs.push(turn
            ? box(0.14, 0.18, len, mid, 0.09, lip, true)
            : box(0.14, 0.18, len, lip, 0.09, mid));
        }
      }
      // 交差点の角
      for (const w of lines) {
        for (const s2 of [-1, 1]) {
          slabs.push(box(WIDE, 0.14, WIDE, at, 0.07, w + s2 * off));
        }
      }
    }
  }

  const slab = mergeGeometries(slabs);
  const kerb = mergeGeometries(kerbs);
  if (slab) {
    const walk = pavementTexture(1);
    const m = new THREE.Mesh(slab, new THREE.MeshStandardMaterial({
      map: walk, normalMap: bumpOf(walk, 2.2), normalScale: new THREE.Vector2(0.6, 0.6),
      roughness: 0.95,
    }));
    m.receiveShadow = true;
    scene.add(m);
  }
  if (kerb) {
    const m = new THREE.Mesh(kerb, new THREE.MeshStandardMaterial({ color: 0xb4b8b1, roughness: 0.9 }));
    m.receiveShadow = true;
    scene.add(m);
  }
}

/** 街灯。柱と光る頭、それに地面へ敷く光のたまり。明かりの計算はしない。 */
function lamps(scene: THREE.Scene, lines: number[]): void {
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x6f7780, roughness: 0.6, metalness: 0.55 });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xffe3ab, emissive: 0xffd79a, emissiveIntensity: 2.6, roughness: 0.3,
  });
  const glowMat = new THREE.MeshBasicMaterial({
    map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pole = new THREE.CylinderGeometry(0.09, 0.13, 5.2, 8);
  const head = new THREE.BoxGeometry(0.62, 0.16, 0.3);
  // 街灯の真下だけを照らす。広げると道全体が色づいてしまう。
  const pool = new THREE.PlaneGeometry(5.5, 5.5);

  for (const x of lines) {
    for (const z of lines) {
      const px = x - CELL * 0.76;
      const pz = z - CELL * 0.76;
      const p = new THREE.Mesh(pole, poleMat);
      p.position.set(px, 2.6, pz);
      p.castShadow = true;
      const h = new THREE.Mesh(head, headMat);
      h.position.set(px + 0.3, 5.1, pz);
      const g = new THREE.Mesh(pool, glowMat);
      g.rotation.x = -Math.PI / 2;
      g.position.set(px + 0.75, 0.03, pz);
      scene.add(p, h, g);
    }
  }
}

/** 道の白線を敷く。 */
function stripes(scene: THREE.Scene, lines: number[]): void {
  const lane = laneTexture();
  const mat = new THREE.MeshBasicMaterial({ map: lane, transparent: true, depthWrite: false });
  for (const v of lines) {
    for (const along of [true, false]) {
      const g = new THREE.PlaneGeometry(0.5, SPAN);
      const t = lane.clone();
      t.needsUpdate = true;
      t.repeat.set(1, SPAN / 5.4);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
        map: t, transparent: true, depthWrite: false,
      }));
      m.rotation.x = -Math.PI / 2;
      if (along) m.position.set(v, 0.02, 0);
      else {
        m.rotation.z = Math.PI / 2;
        m.position.set(0, 0.02, v);
      }
      scene.add(m);
    }
  }
  mat.dispose();
}

/** 街を建てる。二階建ての家が並び、ところどころに高い建物が立つ。 */
function cityScape(scene: THREE.Scene, city: Building[]): void {
  const house = houseSkin();
  const tower = towerSkin();
  const roof = roofTexture();
  const wallMat = (s: typeof house, color: number) =>
    new THREE.MeshStandardMaterial({
      color,
      map: s.map,
      normalMap: bumpOf(s.map, 1.6),
      normalScale: new THREE.Vector2(0.5, 0.5),
      emissive: 0xffffff,
      emissiveIntensity: 0.34,
      emissiveMap: s.emissive,
      roughness: 0.85,
      metalness: 0.08,
    });
  const houseMat = wallMat(house, 0xffffff);
  const towerMat = wallMat(tower, 0xffffff);
  const roofMat = new THREE.MeshStandardMaterial({
    map: roof, normalMap: bumpOf(roof, 2), normalScale: new THREE.Vector2(0.6, 0.6),
    roughness: 0.92, metalness: 0.04,
  });

  const shop = shopSkin();
  const shopMat = new THREE.MeshStandardMaterial({
    map: shop.map,
    emissive: 0xffffff,
    emissiveIntensity: 0.42,
    emissiveMap: shop.emissive,
    roughness: 0.8,
    metalness: 0.05,
  });
  const lipMat = new THREE.MeshStandardMaterial({ color: 0x9aa1a9, roughness: 0.9 });
  const trim: THREE.BufferGeometry[] = [];

  for (const b of city) {
    const w = b.w * CELL;
    const d = b.d * CELL;
    const h = b.levels * CELL;
    const wall = b.levels >= 5 ? towerMat : houseMat;

    // 一階は店先。目の高さなので、ここが街らしさを決める。
    const base = new THREE.BoxGeometry(w, CELL, d);
    tileUV(base, w, CELL, d, SKIN_UNIT, CELL);
    const bm = new THREE.Mesh(base, [shopMat, shopMat, roofMat, shopMat, shopMat, shopMat]);
    bm.position.set(b.x * CELL + w / 2, CELL / 2, b.z * CELL + d / 2);
    bm.castShadow = true;
    bm.receiveShadow = true;
    scene.add(bm);

    if (b.levels > 1) {
      const up = h - CELL;
      const geo = new THREE.BoxGeometry(w, up, d);
      tileUV(geo, w, up, d);
      const m = new THREE.Mesh(geo, [wall, wall, roofMat, wall, wall, wall]);
      m.position.set(bm.position.x, CELL + up / 2, bm.position.z);
      m.castShadow = true;
      m.receiveShadow = true;
      scene.add(m);
    }

    // 一階と二階のあいだのひさし。影が落ちて、街に奥行きが出る。
    trim.push(box(w + 0.7, 0.3, d + 0.7, bm.position.x, CELL, bm.position.z));
    // 屋根のふち。高さがひと目で分かるので、乗れる所が読める。
    trim.push(box(w + 0.22, 0.46, d + 0.22, bm.position.x, h - 0.1, bm.position.z));
  }

  const merged = mergeGeometries(trim);
  if (merged) {
    const m = new THREE.Mesh(merged, lipMat);
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
  }
}

/**
 * 街角の公園。ここだけ建物が建たない一区画。
 * 木は縁に寄せて、まん中は開けておく。
 */
function park(scene: THREE.Scene): void {
  // 空けてある区画は 0〜3 マス。その真ん中。
  const c = 2 * CELL;
  const half = BLOCK * CELL * 0.5 - 0.4;

  const lawn = new THREE.Mesh(
    new THREE.PlaneGeometry(half * 2, half * 2),
    new THREE.MeshStandardMaterial({ map: grassTexture(5), roughness: 1 }),
  );
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.set(c, 0.015, c);
  lawn.receiveShadow = true;
  scene.add(lawn);

  const kerbMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.9 });
  for (const [dx, dz, w, d] of [
    [0, -half, half * 2 + 0.5, 0.5], [0, half, half * 2 + 0.5, 0.5],
    [-half, 0, 0.5, half * 2], [half, 0, 0.5, half * 2],
  ] as const) {
    const k = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d), kerbMat);
    k.position.set(c + dx, 0.15, c + dz);
    k.receiveShadow = true;
    scene.add(k);
  }

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 1 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3c5733, roughness: 1 });
  const trunk = new THREE.CylinderGeometry(0.15, 0.24, 2.6, 6);
  const leaf = new THREE.SphereGeometry(1, 8, 6);

  let seed = 31;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const inset = half - 1.6;

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const x = c + Math.sin(a) * inset + (rnd() - 0.5);
    const z = c + Math.cos(a) * inset + (rnd() - 0.5);
    const h = 2.6 + rnd() * 1.2;

    const tr = new THREE.Mesh(trunk, trunkMat);
    tr.position.set(x, h / 2, z);
    tr.scale.y = h / 2.6;
    tr.castShadow = true;
    scene.add(tr);

    for (let k = 0; k < 3; k++) {
      const l = new THREE.Mesh(leaf, leafMat);
      const r = 1.25 + rnd() * 0.6;
      l.position.set(x + (rnd() - 0.5) * 1.4, h + 0.4 + k * 0.5, z + (rnd() - 0.5) * 1.4);
      l.scale.set(r, r * 0.8, r);
      l.castShadow = true;
      scene.add(l);
    }
  }
}


export function mountScene(canvas: HTMLCanvasElement): View {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  scene.background = skyTexture();
  scene.fog = new THREE.Fog(HORIZON, SPAN * 0.55, SPAN * 2.6);

  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, SPAN * 3);
  camera.position.set(0, EYE, 0);

  // 夕方。空からの明るさと、低く差す夕日。影が長く伸びる。
  scene.add(new THREE.HemisphereLight(0xaecbe8, 0x6d6557, 2.3));
  const moon = new THREE.DirectionalLight(0xffd3a4, 2.5);
  moon.position.set(32, 26, 11);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.camera.near = 1;
  moon.shadow.camera.far = 120;
  moon.shadow.camera.left = -SHADOW_SPAN;
  moon.shadow.camera.right = SHADOW_SPAN;
  moon.shadow.camera.top = SHADOW_SPAN;
  moon.shadow.camera.bottom = -SHADOW_SPAN;
  moon.shadow.bias = -0.0012;
  moon.shadow.normalBias = 0.03;
  scene.add(moon);
  scene.add(moon.target);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(SPAN, SPAN),
    new THREE.MeshStandardMaterial({ map: asphaltTexture(HALF * 2), roughness: 0.95, metalness: 0.05 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.01;
  ground.receiveShadow = true;
  scene.add(ground);

  // マスの境目。設計図のメニューと同じ水色の線。
  const grid = new THREE.GridHelper(SPAN, HALF * 2, GRID_LINE, GRID_LINE);
  (grid.material as THREE.Material).transparent = true;
  (grid.material as THREE.Material).opacity = 0.16;
  grid.position.y = 0.01;
  scene.add(grid);

  const lines = roadCentres();
  stripes(scene, lines);
  pavements(scene, lines);
  lamps(scene, lines);
  cityScape(scene, cityOf());
  park(scene);
  skyline(scene);

  const panel = panelTexture();
  const panelMat = (hex: number) =>
    new THREE.MeshStandardMaterial({
      color: hex,
      emissive: hex,
      emissiveIntensity: 2.4,
      emissiveMap: panel,
      map: panel,
      transparent: true,
      opacity: 0.82,
      roughness: 0.35,
      metalness: 0,
      side: THREE.DoubleSide,
    });
  const mineMat = panelMat(MINE);
  const theirsMat = panelMat(THEIRS);
  const unit = new THREE.BoxGeometry(1, 1, 1);

  const pieces = new Map<string, THREE.Mesh>();

  const cursor = new THREE.Mesh(
    unit,
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, depthWrite: false }),
  );
  cursor.visible = false;
  scene.add(cursor);

  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(unit),
    new THREE.LineBasicMaterial({ color: 0xffffff }),
  );
  edges.visible = false;
  scene.add(edges);

  // 他人の体。暗い戦闘服に、チームの色の光る線を入れる。
  // 形がはっきりしていないと、遠くで何が立っているのか分からない。
  const foeTrim = new THREE.MeshStandardMaterial({
    color: THEIRS, emissive: THEIRS, emissiveIntensity: 1.3, roughness: 0.4,
  });
  const mineTrim = new THREE.MeshStandardMaterial({
    color: MINE, emissive: MINE, emissiveIntensity: 1.3, roughness: 0.4,
  });
  // 紺のインナー。相手は見分けがつくよう、わずかに色を寄せる。
  const navyMine = new THREE.MeshStandardMaterial({ color: 0x1d2434, roughness: 0.7 });
  const navyFoe = new THREE.MeshStandardMaterial({ color: 0x2a2028, roughness: 0.7 });
  // 刃。光るのはここだけ。
  const bladeMine = new THREE.MeshStandardMaterial({
    color: 0xd6f4ff, emissive: MINE, emissiveIntensity: 3.2, roughness: 0.25,
  });
  const bladeFoe = new THREE.MeshStandardMaterial({
    color: 0xffe0c4, emissive: THEIRS, emissiveIntensity: 3.2, roughness: 0.25,
  });

  const part = (
    g: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material,
    x: number, y: number, z: number, shadow = true,
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    g.add(m);
    return m;
  };

  // ── 体の部品 ──────────────────────────────────────
  // 白いジャケットに紺のインナー、水色の線。肩と膝に装甲。
  const skull = new THREE.SphereGeometry(0.108, 16, 14);
  const hairCap = new THREE.SphereGeometry(0.117, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62);
  const tuft = new THREE.BoxGeometry(0.05, 0.07, 0.09);
  const eye = new THREE.BoxGeometry(0.028, 0.016, 0.01);
  const earpiece = new THREE.BoxGeometry(0.035, 0.05, 0.05);
  const mic = new THREE.BoxGeometry(0.075, 0.012, 0.012);

  const neck = new THREE.CylinderGeometry(0.052, 0.062, 0.1, 8);
  const inner = new THREE.CapsuleGeometry(0.145, 0.3, 4, 10); // 紺のインナー。胴は丸みを持たせる
  const jacket = new THREE.BoxGeometry(0.42, 0.38, 0.25);  // 白いジャケット
  const lapel = new THREE.BoxGeometry(0.1, 0.34, 0.03);
  const waist = new THREE.BoxGeometry(0.35, 0.2, 0.21);
  const belt = new THREE.BoxGeometry(0.38, 0.065, 0.23);
  const buckle = new THREE.BoxGeometry(0.08, 0.055, 0.03);

  const pauldron = new THREE.BoxGeometry(0.18, 0.1, 0.19); // 肩当て
  const upperArm = new THREE.CapsuleGeometry(0.058, 0.2, 3, 8);
  const foreArm = new THREE.CapsuleGeometry(0.05, 0.19, 3, 8);
  const glove = new THREE.BoxGeometry(0.095, 0.1, 0.12);

  const thigh = new THREE.CapsuleGeometry(0.073, 0.3, 3, 8);
  const shin = new THREE.CapsuleGeometry(0.062, 0.29, 3, 8);
  const knee = new THREE.BoxGeometry(0.15, 0.09, 0.17);
  const boot = new THREE.BoxGeometry(0.155, 0.13, 0.25);

  const line = new THREE.BoxGeometry(0.014, 0.3, 0.014);    // 光る線（縦）
  const lineW = new THREE.BoxGeometry(0.2, 0.014, 0.014);   // 光る線（横）

  // 剣。柄は暗く、刃だけが光る。
  const hilt = new THREE.BoxGeometry(0.045, 0.14, 0.05);
  const guardPiece = new THREE.BoxGeometry(0.13, 0.04, 0.06);
  const blade = new THREE.BoxGeometry(0.035, 0.95, 0.012);

  const collarGeo = new THREE.CylinderGeometry(0.1, 0.12, 0.12, 10, 1, true);
  const hip = new THREE.BoxGeometry(0.36, 0.13, 0.23);
  const pouch = new THREE.BoxGeometry(0.085, 0.12, 0.065);
  const strap = new THREE.BoxGeometry(0.055, 0.42, 0.015);
  const brow = new THREE.BoxGeometry(0.075, 0.012, 0.012);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xcfa384, roughness: 0.78 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1c1b20, roughness: 0.85 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xdfe3e8, roughness: 0.6, metalness: 0.12 });
  const plateMat = new THREE.MeshStandardMaterial({ color: 0x8e959d, roughness: 0.45, metalness: 0.5 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x14161c, roughness: 0.7 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x20242b, roughness: 0.5 });

  // 細めのマント。背中を全部覆うと、せっかくの上着が見えなくなる。
  const cape = new THREE.PlaneGeometry(0.4, 0.72, 5, 7);
  const capeHem = new THREE.BoxGeometry(0.3, 0.035, 0.08);

  type Body = {
    g: THREE.Group;
    cloth: THREE.Mesh;
    rest: Float32Array;
    sway: number;
    speed: number;
    last: THREE.Vector3;
  };

  const makeBody = (mine: boolean): Body => {
    const g = new THREE.Group();
    const trim = mine ? mineTrim : foeTrim;
    const navy = mine ? navyMine : navyFoe;
    const bladeMat = mine ? bladeMine : bladeFoe;

    // 足元が 0、背は 1.78m ほど。前は -Z 側。
    // 脚（紺）
    for (const sx of [-1, 1]) {
      part(g, thigh, navy, sx * 0.1, 0.73, 0);
      part(g, shin, navy, sx * 0.1, 0.32, 0);
      part(g, knee, plateMat, sx * 0.1, 0.52, -0.012);
      part(g, boot, darkMat, sx * 0.1, 0.07, -0.03);
      part(g, line, trim, sx * 0.172, 0.73, 0, false);
      // 腿のポーチ。腰まわりに物が付いていると装備らしく見える。
      part(g, pouch, darkMat, sx * 0.165, 0.84, 0.03);
    }

    // 胴
    part(g, waist, navy, 0, 1.0, 0);
    part(g, hip, darkMat, 0, 1.02, 0);
    part(g, belt, darkMat, 0, 1.11, 0);
    part(g, buckle, trim, 0, 1.11, -0.12, false);
    part(g, inner, navy, 0, 1.33, 0);
    part(g, jacket, whiteMat, 0, 1.37, 0);
    // 胸の留め具を斜めに渡す
    const sash = part(g, strap, darkMat, 0.055, 1.37, -0.132, false);
    sash.rotation.z = 0.42;
    // 前の合わせ。胸の真ん中を紺のまま残して、襟を白で開く。
    part(g, lapel, whiteMat, -0.1, 1.36, -0.135);
    part(g, lapel, whiteMat, 0.1, 1.36, -0.135);
    part(g, lineW, trim, 0, 1.55, -0.13, false);
    part(g, line, trim, -0.205, 1.37, -0.06, false);
    part(g, line, trim, 0.205, 1.37, -0.06, false);

    // 腕
    for (const sx of [-1, 1]) {
      part(g, pauldron, plateMat, sx * 0.26, 1.5, 0);
      part(g, upperArm, whiteMat, sx * 0.265, 1.3, 0);
      part(g, foreArm, navy, sx * 0.265, 1.03, 0);
      part(g, glove, darkMat, sx * 0.265, 0.86, -0.01);
      part(g, lineW, trim, sx * 0.265, 1.165, -0.07, false);
    }

    // 頭
    part(g, neck, navy, 0, 1.59, 0);
    part(g, collarGeo, whiteMat, 0, 1.6, 0);
    part(g, skull, skinMat, 0, 1.71, 0);
    const hair = part(g, hairCap, hairMat, 0, 1.715, 0);
    hair.rotation.x = -0.12;
    part(g, tuft, hairMat, -0.05, 1.79, -0.07);
    part(g, tuft, hairMat, 0.03, 1.805, -0.05);
    part(g, eye, eyeMat, -0.042, 1.714, -0.1, false);
    part(g, eye, eyeMat, 0.042, 1.714, -0.1, false);
    // 眉。これがあるかないかで、顔があるように見えるかが変わる。
    const browL = part(g, brow, hairMat, -0.043, 1.737, -0.098, false);
    const browR = part(g, brow, hairMat, 0.043, 1.737, -0.098, false);
    browL.rotation.z = -0.16;
    browR.rotation.z = 0.16;
    part(g, earpiece, darkMat, 0.105, 1.715, 0.005);
    part(g, mic, darkMat, 0.07, 1.675, -0.05);

    // 剣。右手に下げておく。
    const sword = new THREE.Group();
    const hiltM = new THREE.Mesh(hilt, darkMat);
    const gu = new THREE.Mesh(guardPiece, plateMat);
    gu.position.y = 0.08;
    const bl = new THREE.Mesh(blade, bladeMat);
    bl.position.y = 0.58;
    sword.add(hiltM, gu, bl);
    sword.position.set(0.33, 0.86, -0.08);
    sword.rotation.set(-0.55, 0.12, -0.22);
    g.add(sword);

    // 短いマント
    const cloth = new THREE.Mesh(cape, new THREE.MeshStandardMaterial({
      color: 0x1b222c, roughness: 0.9, metalness: 0.05, side: THREE.DoubleSide,
    }));
    cloth.position.set(0, 1.12, 0.155);
    cloth.castShadow = true;
    g.add(cloth);
    const hem = new THREE.Mesh(capeHem, whiteMat);
    hem.position.set(0, 1.47, 0.135);
    g.add(hem);

    // 肩で細く、裾で広がる形に整える。板に見えないように背中へ回り込ませる。
    const pos = cloth.geometry.attributes["position"] as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const d = (0.36 - y) / 0.72;
      pos.setX(i, x * (0.7 + d * 0.7));
    }
    pos.needsUpdate = true;

    return {
      g, cloth,
      rest: new Float32Array(pos.array as Float32Array),
      sway: Math.random() * 6,
      speed: 0,
      last: new THREE.Vector3(),
    };
  };

  const bodies = new Map<number, Body>();

  /** 自分の体。三人称のときだけ見える。 */
  const own = makeBody(true);
  own.g.visible = false;
  scene.add(own.g);

  /** 見え方と、カメラを後ろに引く距離。 */
  let look: "first" | "third" = "first";
  const BACK = 3.1;
  let solid: (cell: Cell, face: Face) => boolean = () => false;

  /** 頭の位置（足元 + 目の高さ）。カメラの位置とは別もの。 */
  const headAt = new THREE.Vector3(0, EYE, 0);

  // 光のにじみ。窓・街灯・トリオンの光がここで効く。
  // 強くしすぎると白けるので、しきい値を白より上にして本当に光るものだけ拾う。
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.34, 0.5, 1.05);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  /** 見ている向きから、カメラを置く。三人称では壁の手前で止める。 */
  const placeCamera = (): void => {
    own.g.position.set(headAt.x, headAt.y - EYE, headAt.z);
    own.g.rotation.y = camera.rotation.y;
    if (look === "first") {
      camera.position.copy(headAt);
      own.g.visible = false;
      return;
    }
    own.g.visible = true;
    const yaw = camera.rotation.y;
    const pitch = camera.rotation.x;
    const bx = Math.sin(yaw) * Math.cos(pitch);
    const bz = Math.cos(yaw) * Math.cos(pitch);
    const level = Math.max(0, Math.floor((headAt.y - EYE + 0.05) / CELL));
    // 壁にめり込まないよう、行けるところまでで止める
    const hit = slide(
      { x: headAt.x, z: headAt.z },
      { x: bx * BACK, z: bz * BACK },
      solid, 0.3, level,
    );
    // 右肩ごしに少しずらす。真後ろだと自分の体で狙いが隠れる。
    const side = 0.55;
    camera.position.set(
      hit.x + Math.cos(yaw) * side,
      headAt.y + 0.4 + Math.sin(pitch) * -BACK * 0.5,
      hit.z - Math.sin(yaw) * side,
    );
  };

  /** マントを揺らす。速いほど後ろへ流れる。 */
  const waveCape = (b: Body, t: number, dt: number): void => {
    const pos = b.cloth.geometry.attributes["position"] as THREE.BufferAttribute;
    const n = pos.count;
    const blow = Math.min(1, b.speed / 8);
    for (let i = 0; i < n; i++) {
      const x = b.rest[i * 3] ?? 0;
      const y0 = b.rest[i * 3 + 1] ?? 0;
      // 上が 0、下が 1
      const d = (0.36 - y0) / 0.72;
      // 背中に沿わせる丸み（中央がへこむ）＋ 走るほど後ろへ流れる＋ 波
      const hug = x * x * 0.85;
      const z = hug + d * d * (0.06 + blow * 0.34)
        + Math.sin(t * 5 + b.sway + d * 4.2 + x * 3) * 0.045 * d;
      pos.setXYZ(i, x, y0 + d * blow * 0.22, z);
    }
    pos.needsUpdate = true;
    b.cloth.geometry.computeVertexNormals();
    // 止まったら流れも収まる
    b.speed = Math.max(0, b.speed - dt * 9);
  };

  // ── 光もの ──────────────────────────────────────────
  // 当たり判定とは関係ない。サーバーが決めた結果を見せるだけ。
  type Flash = { obj: THREE.Object3D; life: number; max: number; kind: "slash" | "bail" | "guard" | "wave" };
  const flashes: Flash[] = [];
  const waves: { mesh: THREE.Mesh; x: number; z: number; dx: number; dz: number }[] = [];

  const slashMat = new THREE.MeshBasicMaterial({
    color: 0x7fd8f0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    side: THREE.DoubleSide,
  });
  const slashGeo = new THREE.TorusGeometry(0.85, 0.045, 5, 20, Math.PI * 0.8);
  const bailMat = new THREE.MeshBasicMaterial({
    color: 0x5bc2e0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const bailGeo = new THREE.CylinderGeometry(0.22, 0.1, 4.2, 10, 1, true);
  const sparkGeo = new THREE.SphereGeometry(0.3, 10, 8);
  // 手に持つくらいの大きさ。壁のように視界をふさがない。
  const guardGeo = new THREE.PlaneGeometry(0.62, 0.72);
  const guardEdge = new THREE.EdgesGeometry(guardGeo);
  // 飛んでいる弾。光る玉ひとつ。
  const orbGeo = new THREE.SphereGeometry(0.17, 10, 8);
  const orbMine = new THREE.MeshBasicMaterial({ color: 0xbfeeff, blending: THREE.AdditiveBlending, depthWrite: false });
  const orbFoe = new THREE.MeshBasicMaterial({ color: 0xffcfa0, blending: THREE.AdditiveBlending, depthWrite: false });
  const orbs = new Map<number, THREE.Mesh>();
  // 跳ぶ板。踏むと高く上がるので、遠くからでも分かる光り方にする。
  const padGeo = new THREE.CylinderGeometry(1.25, 1.25, 0.08, 20);
  const padRing = new THREE.TorusGeometry(1.25, 0.05, 6, 24);
  const padMat = new THREE.MeshStandardMaterial({
    color: 0x6fe0b8, emissive: 0x3fd9a4, emissiveIntensity: 1.6,
    transparent: true, opacity: 0.65, roughness: 0.3,
  });
  const padEdge = new THREE.MeshBasicMaterial({ color: 0x9dffd8, blending: THREE.AdditiveBlending, depthWrite: false });
  const pads = new Map<number, THREE.Group>();

  // 安全な輪。内側から見て壁のように見える、薄い光の筒。
  const zoneMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, 60, 64, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x7fe0ff, transparent: true, opacity: 0.1,
      side: THREE.BackSide, depthWrite: false, blending: THREE.AdditiveBlending,
    }),
  );
  zoneMesh.position.y = 28;
  scene.add(zoneMesh);

  const reapGeo = new THREE.TorusGeometry(REAP * 0.6, 0.1, 6, 28, Math.PI * 0.75);

  // 飛刃の目印。遠くからでも見える光の柱。
  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.8, 0.5, 40, 14, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffd36a, transparent: true, opacity: 0.22,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }),
  );
  beacon.position.y = 20;
  beacon.visible = false;
  scene.add(beacon);

  const waveGeo = new THREE.PlaneGeometry(WAVE_HALF * 2, 3.2, 12, 1);

  const shape = (m: THREE.Object3D, cell: Cell, face: Face) => {
    const b = faceBox(cell, face);
    m.position.set(b.pos.x, b.pos.y, b.pos.z);
    m.scale.set(b.size.x, b.size.y, b.size.z);
  };

  return {
    camera,

    addPiece(cell, face, mine) {
      const k = keyOf(cell, face);
      if (pieces.has(k)) return;
      const m = new THREE.Mesh(unit, mine ? mineMat : theirsMat);
      // エネルギーの板なので影は落とさない。受けるだけ。
      m.receiveShadow = true;
      shape(m, cell, face);
      scene.add(m);
      pieces.set(k, m);
    },

    recolorPiece(cell, face, mine) {
      const m = pieces.get(keyOf(cell, face));
      if (!m) return;
      m.material = mine ? mineMat : theirsMat;
    },

    clearPieces() {
      for (const m of pieces.values()) scene.remove(m);
      pieces.clear();
    },

    removePiece(cell, face) {
      const k = keyOf(cell, face);
      const m = pieces.get(k);
      if (!m) return;
      scene.remove(m);
      pieces.delete(k);
    },

    hasPiece(cell, face) {
      return pieces.has(keyOf(cell, face));
    },

    setCursor(cell, face, ok) {
      const on = cell !== null;
      cursor.visible = on;
      edges.visible = on;
      if (!cell) return;
      shape(cursor, cell, face);
      shape(edges, cell, face);
      (cursor.material as THREE.MeshBasicMaterial).color.setHex(ok ? 0xffffff : 0xff4d4d);
      (edges.material as THREE.LineBasicMaterial).color.setHex(ok ? 0xffffff : 0xff4d4d);
    },

    setBody(seat, x, y, z, yaw) {
      let b = bodies.get(seat);
      if (!b) {
        b = makeBody(false);
        scene.add(b.g);
        bodies.set(seat, b);
        b.last.set(x, y, z);
      }
      // y は目の高さで来るので、足元に直す
      const moved = Math.hypot(x - b.last.x, z - b.last.z);
      if (moved > 0.001) b.speed = Math.max(b.speed, Math.min(12, moved * 60));
      b.last.set(x, y, z);
      b.g.position.set(x, y - EYE, z);
      b.g.rotation.y = yaw;
    },

    dropBody(seat) {
      const b = bodies.get(seat);
      if (!b) return;
      scene.remove(b.g);
      bodies.delete(seat);
    },

    clearBodies() {
      for (const b of bodies.values()) scene.remove(b.g);
      bodies.clear();
    },

    aimAt(yaw, pitch) {
      camera.rotation.set(pitch, yaw, 0, "YXZ");
      placeCamera();
    },

    flipView() {
      look = look === "first" ? "third" : "first";
      placeCamera();
      return look;
    },

    setSolid(fn) {
      solid = fn;
    },

    slash(x, y, z, yaw) {
      const g = new THREE.Group();
      const arc = new THREE.Mesh(slashGeo, slashMat.clone());
      // 刃筋は斜めに走る。横一文字だと手応えが無い。
      arc.rotation.set(Math.PI / 2, 0, 0);
      arc.rotation.z = -Math.PI * 0.42;
      g.add(arc);
      g.position.set(x - Math.sin(yaw) * 1.9, y - 0.35, z - Math.cos(yaw) * 1.9);
      g.rotation.y = yaw;
      scene.add(g);
      flashes.push({ obj: g, life: 0, max: 0.26, kind: "slash" });
    },

    bail(x, y, z) {
      const g = new THREE.Group();
      const pillar = new THREE.Mesh(bailGeo, bailMat.clone());
      pillar.position.y = 1.9;
      const spark = new THREE.Mesh(sparkGeo, bailMat.clone());
      spark.position.y = 1.0;
      g.add(pillar, spark);
      g.position.set(x, y - 1.7, z);
      scene.add(g);
      flashes.push({ obj: g, life: 0, max: GONE_MS / 1000, kind: "bail" });
    },

    guard(x, y, z, yaw, mine) {
      const hex = mine ? MINE : THEIRS;
      const g = new THREE.Group();
      const face = new THREE.Mesh(guardGeo, new THREE.MeshBasicMaterial({
        color: hex, transparent: true, opacity: 0.12, side: THREE.DoubleSide,
        depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      const rim = new THREE.LineSegments(guardEdge, new THREE.LineBasicMaterial({
        color: hex, transparent: true, opacity: 0.75,
      }));
      g.add(face, rim);
      // 出した向きの 0.9m 前。守っている向きが見た目で分かる。
      // 腕を伸ばした先。胸の高さに構える。
      g.position.set(x - Math.sin(yaw) * 0.62, y - 0.42, z - Math.cos(yaw) * 0.62);
      g.rotation.y = yaw;
      scene.add(g);
      flashes.push({ obj: g, life: 0, max: SHIELD_MS / 1000, kind: "guard" });
    },

    spark(x, y, z) {
      const m = new THREE.Mesh(sparkGeo, new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      m.position.set(x, y, z);
      scene.add(m);
      flashes.push({ obj: m, life: 0, max: 0.3, kind: "slash" });
    },

    tracer(from, to, mine) {
      const g = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(from.x, from.y, from.z),
        new THREE.Vector3(to.x, to.y, to.z),
      ]);
      const l = new THREE.Line(g, new THREE.LineBasicMaterial({
        color: mine ? 0xcdf2ff : 0xffd2a8, transparent: true, opacity: 0.95,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      scene.add(l);
      flashes.push({ obj: l, life: 0, max: 0.42, kind: "slash" });
    },

    setShots(shots, mine) {
      const live = new Set<number>();
      for (const s of shots) {
        live.add(s.id);
        let m = orbs.get(s.id);
        if (!m) {
          m = new THREE.Mesh(orbGeo, s.seat === mine ? orbMine : orbFoe);
          scene.add(m);
          orbs.set(s.id, m);
        }
        m.position.set(s.x, s.y, s.z);
      }
      for (const [id, m] of [...orbs]) {
        if (live.has(id)) continue;
        scene.remove(m);
        orbs.delete(id);
      }
    },

    addPad(id, x, y, z) {
      if (pads.has(id)) return;
      const g = new THREE.Group();
      const disc = new THREE.Mesh(padGeo, padMat);
      const ring = new THREE.Mesh(padRing, padEdge);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.06;
      g.add(disc, ring);
      g.position.set(x, y + 0.05, z);
      scene.add(g);
      pads.set(id, g);
    },

    dropPad(id) {
      const g = pads.get(id);
      if (!g) return;
      scene.remove(g);
      pads.delete(id);
    },

    clearPads() {
      for (const g of pads.values()) scene.remove(g);
      pads.clear();
    },

    setZone(radius) {
      zoneMesh.scale.set(radius, 1, radius);
    },

    reap(x, y, z, yaw) {
      const g = new THREE.Group();
      const arc = new THREE.Mesh(reapGeo, new THREE.MeshBasicMaterial({
        color: 0xd9f6ff, transparent: true, blending: THREE.AdditiveBlending,
        depthWrite: false, side: THREE.DoubleSide,
      }));
      arc.rotation.set(Math.PI / 2, 0, -Math.PI * 0.38);
      g.add(arc);
      g.position.set(x - Math.sin(yaw) * REAP * 0.45, y - 0.3, z - Math.cos(yaw) * REAP * 0.45);
      g.rotation.y = yaw;
      scene.add(g);
      flashes.push({ obj: g, life: 0, max: 0.4, kind: "slash" });
    },

    setRelic(x, z) {
      if (x === null || z === null) {
        beacon.visible = false;
        return;
      }
      beacon.visible = true;
      beacon.position.set(x, 20, z);
    },

    wave(x, y, z, dx, dz) {
      const m = new THREE.Mesh(waveGeo, new THREE.MeshBasicMaterial({
        color: 0xfff0c0, transparent: true, opacity: 0.9, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      m.position.set(x, y - 0.3, z);
      m.rotation.y = Math.atan2(dx, dz);
      scene.add(m);
      // 進むのは画面側で見せるだけ。当たりはサーバーが決めている。
      const g = { mesh: m, x, z, dx, dz };
      waves.push(g);
      flashes.push({
        obj: m, life: 0, max: WAVE_RANGE / WAVE_SPEED, kind: "wave",
      });
    },

    burst(x, y, z, hit) {
      const m = new THREE.Mesh(sparkGeo, new THREE.MeshBasicMaterial({
        color: hit ? 0xffffff : 0x9fd8ee, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      m.position.set(x, y, z);
      m.scale.setScalar(hit ? 1.4 : 0.8);
      scene.add(m);
      flashes.push({ obj: m, life: 0, max: 0.26, kind: "slash" });
    },

    stepEffects(dt) {
      // マント。自分のぶんと、見えている相手のぶん。
      const t = performance.now() / 1000;
      if (own.g.visible) waveCape(own, t, dt);
      for (const b of bodies.values()) waveCape(b, t, dt);

      for (let i = flashes.length - 1; i >= 0; i--) {
        const f = flashes[i]!;
        f.life += dt;
        const t = f.life / f.max;
        if (t >= 1) {
          scene.remove(f.obj);
          f.obj.traverse((o) => {
            const m = (o as THREE.Mesh).material;
            if (m instanceof THREE.Material) m.dispose();
          });
          flashes.splice(i, 1);
          const wi = waves.findIndex((v) => v.mesh === f.obj);
          if (wi >= 0) waves.splice(wi, 1);
          continue;
        }
        if (f.kind === "wave") {
          const w = waves.find((v) => v.mesh === f.obj);
          if (w) {
            const gone = WAVE_SPEED * f.life;
            f.obj.position.set(w.x + w.dx * gone, f.obj.position.y, w.z + w.dz * gone);
          }
          f.obj.traverse((o) => {
            const m = (o as THREE.Mesh).material;
            if (m instanceof THREE.MeshBasicMaterial) m.opacity = 0.9 * (1 - t * 0.5);
          });
        } else if (f.kind === "guard") {
          // 出たては強く光り、終わりぎわに薄れる。守っているあいだは形を保つ。
          const fade = t < 0.75 ? 1 : (1 - t) * 4;
          f.obj.traverse((o) => {
            const m = (o as THREE.Mesh).material;
            if (m instanceof THREE.MeshBasicMaterial) m.opacity = 0.12 * fade;
            else if (m instanceof THREE.LineBasicMaterial) m.opacity = 0.75 * fade;
          });
          f.obj.scale.setScalar(t < 0.08 ? 0.5 + t * 6.2 : 1);
        } else if (f.kind === "slash") {
          // 振り抜ける。はじめは速く、終わりは薄く。
          f.obj.rotation.z = -0.9 + t * 1.8;
          f.obj.scale.setScalar(0.7 + t * 0.6);
          f.obj.traverse((o) => {
            const m = (o as THREE.Mesh).material;
            if (m instanceof THREE.MeshBasicMaterial) m.opacity = (1 - t * t) * 0.75;
          });
        } else {
          f.obj.scale.set(1 + t * 0.3, 1 + t * 0.7, 1 + t * 0.3);
          f.obj.position.y += dt * 1.2;
          f.obj.traverse((o) => {
            const m = (o as THREE.Mesh).material;
            if (m instanceof THREE.MeshBasicMaterial) m.opacity = Math.max(0, 1 - t) * 0.5;
          });
        }
      }
    },

    setEye(x, feetY, z) {
      const y = EYE + feetY;
      headAt.set(x, y, z);
      placeCamera();
      moon.position.set(x + 32, y + 26, z + 11);
      moon.target.position.set(x, 0, z);
      moon.target.updateMatrixWorld();
    },

    render() {
      composer.render();
    },

    resize() {
      const w = canvas.clientWidth || 1;
      const h = canvas.clientHeight || 1;
      // にじみを足したぶん描く回数が増えるので、細かさは控えめに抑える
      const ratio = Math.min(devicePixelRatio, 1.75);
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      composer.setPixelRatio(ratio);
      composer.setSize(w, h);
      bloom.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    },

    forward() {
      const v = new THREE.Vector3();
      camera.getWorldDirection(v);
      return { x: v.x, y: v.y, z: v.z };
    },

    /** 頭の位置。三人称でもここは動かない（狙いも当たり判定もここが基準）。 */
    eye() {
      return { x: headAt.x, y: headAt.y, z: headAt.z };
    },

    /** 足の高さ。目の高さから戻す。 */
    feet() {
      return headAt.y - EYE;
    },
  };
}
