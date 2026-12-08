import * as THREE from "three";

/**
 * 絵はすべてここでコードから描く。画像ファイルは一枚も読まない。
 * 設計書の「リンクを踏んだら数秒で遊べる」が最優先なので、
 * 外から持ってくるものを増やさない。
 */

type Ctx = CanvasRenderingContext2D;

function surface(size: number): { c: HTMLCanvasElement; g: Ctx } {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const g = c.getContext("2d");
  if (!g) throw new Error("canvas が使えない");
  return { c, g };
}

/** 種から決まる乱数。毎回同じ絵が出る。 */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** なめらかな濃淡。地面のむらと木目の下地に使う。 */
function valueNoise(g: Ctx, size: number, cells: number, seed: number, alpha: number): void {
  const r = rng(seed);
  const n = cells + 1;
  const grid: number[] = [];
  for (let i = 0; i < n * n; i++) grid.push(r());
  const at = (x: number, y: number) => grid[(y % n) * n + (x % n)] ?? 0.5;
  const step = size / cells;
  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = x / step;
      const gy = y / step;
      const x0 = Math.floor(gx);
      const y0 = Math.floor(gy);
      const fx = gx - x0;
      const fy = gy - y0;
      const sx = fx * fx * (3 - 2 * fx);
      const sy = fy * fy * (3 - 2 * fy);
      const a = at(x0, y0);
      const b = at(x0 + 1, y0);
      const c = at(x0, y0 + 1);
      const e = at(x0 + 1, y0 + 1);
      const v = (a + (b - a) * sx) + ((c + (e - c) * sx) - (a + (b - a) * sx)) * sy;
      const k = (v - 0.5) * 255 * alpha;
      const i = (y * size + x) * 4;
      d[i] = Math.max(0, Math.min(255, (d[i] ?? 0) + k));
      d[i + 1] = Math.max(0, Math.min(255, (d[i + 1] ?? 0) + k));
      d[i + 2] = Math.max(0, Math.min(255, (d[i + 2] ?? 0) + k));
    }
  }
  g.putImageData(img, 0, 0);
}

const tex = (c: HTMLCanvasElement, repeat: number): THREE.Texture => {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 16;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

/** 夕方の路面。粗いアスファルトと、うっすらした継ぎ目。 */
export function asphaltTexture(repeat: number): THREE.Texture {
  const S = 512;
  const { c, g } = surface(S);

  g.fillStyle = "#4a4e54";
  g.fillRect(0, 0, S, S);
  valueNoise(g, S, 14, 1337, 0.10);
  valueNoise(g, S, 52, 90210, 0.16);
  valueNoise(g, S, 128, 31415, 0.26);

  const r = rng(7);
  // 砂利の粒。向きをばらさないと筋に見える。
  for (let i = 0; i < 5200; i++) {
    const x = r() * S;
    const y = r() * S;
    const sz = 0.6 + r() * 1.6;
    const light = r() < 0.4;
    g.fillStyle = light ? "rgba(150,162,176,0.09)" : "rgba(40,46,54,0.16)";
    g.beginPath();
    g.arc(x, y, sz, 0, Math.PI * 2);
    g.fill();
  }
  return tex(c, repeat);
}

/**
 * 光るパネルの模様。明暗だけで描いてあるので、
 * マテリアルの color と emissive で自分と相手を染め分けられる。
 * 外周が強く光り、内側にうっすら格子が走る。
 */
export function panelTexture(): THREE.Texture {
  const S = 256;
  const { c, g } = surface(S);

  g.fillStyle = "#0e141b";
  g.fillRect(0, 0, S, S);

  // 中心にうっすら光をためる。枠だけだと窓枠に見えてしまう。
  const glow = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.62);
  glow.addColorStop(0, "rgba(190,230,255,0.30)");
  glow.addColorStop(0.55, "rgba(150,200,235,0.13)");
  glow.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, S, S);

  // 内側のうっすらした格子
  g.strokeStyle = "rgba(180,220,245,0.22)";
  g.lineWidth = 1;
  for (let i = 1; i < 8; i++) {
    const v = (i * S) / 8;
    g.beginPath(); g.moveTo(v, 0); g.lineTo(v, S); g.stroke();
    g.beginPath(); g.moveTo(0, v); g.lineTo(S, v); g.stroke();
  }

  // 斜めの走査線
  g.strokeStyle = "rgba(200,235,255,0.07)";
  for (let i = -S; i < S * 2; i += 9) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i + S, S); g.stroke();
  }

  // 外周。ここが一番強く光る。
  const edge = (w: number, a: number) => {
    g.strokeStyle = `rgba(235,250,255,${a})`;
    g.lineWidth = w;
    g.strokeRect(w / 2, w / 2, S - w, S - w);
  };
  edge(14, 0.35);
  edge(7, 0.72);
  edge(2.5, 1);

  // 四隅の留め具
  g.fillStyle = "rgba(245,252,255,0.95)";
  const corners: [number, number][] = [[16, 16], [S - 16, 16], [16, S - 16], [S - 16, S - 16]];
  for (const [x, y] of corners) {
    g.beginPath(); g.arc(x, y, 4.5, 0, Math.PI * 2); g.fill();
  }

  return tex(c, 1);
}

/** 遠くのビル。窓がまばらに灯っている。 */
export function windowsTexture(): THREE.Texture {
  const S = 256;
  const { c, g } = surface(S);
  const r = rng(99);
  g.fillStyle = "#0a0f16";
  g.fillRect(0, 0, S, S);
  const cols = 10;
  const rows = 16;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (r() > 0.34) continue;
      const warm = r() < 0.65;
      g.fillStyle = warm ? "rgba(255,214,150,0.85)" : "rgba(168,222,255,0.8)";
      g.fillRect((x + 0.28) * (S / cols), (y + 0.3) * (S / rows), (S / cols) * 0.44, (S / rows) * 0.4);
    }
  }
  const t = tex(c, 1);
  t.repeat.set(1, 1);
  return t;
}

/** 夜空。上はほぼ黒、地平線に街の灯りがにじむ。 */
export function skyTexture(): THREE.Texture {
  const { c, g } = surface(512);
  const grad = g.createLinearGradient(0, 0, 0, 256);
  // 夕方の空。上は青いまま、地平線に向かって夕日の色が差す。
  grad.addColorStop(0, "#2d4f84");
  grad.addColorStop(0.42, "#5c7fb0");
  grad.addColorStop(0.72, "#9aa7b8");
  grad.addColorStop(0.88, "#d6a98b");
  grad.addColorStop(1, "#f0bd82");
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);

  // 雲。横に長い帯を重ねる。夕日を受ける側を明るくする。
  const r = rng(4242);
  for (let i = 0; i < 90; i++) {
    const y = 90 + Math.pow(r(), 0.6) * 130;
    const h = 3 + r() * 9;
    const w = 26 + r() * 150;
    const x = r() * 512;
    const low = (y - 90) / 130;
    const warm = Math.round(150 + low * 90);
    g.fillStyle = `rgba(${warm}, ${Math.round(150 + low * 50)}, ${Math.round(165 + low * 10)}, ${0.1 + r() * 0.22})`;
    g.beginPath();
    g.ellipse(x, y, w / 2, h / 2, 0, 0, Math.PI * 2);
    g.fill();
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

/** 公園の芝。土と草のむらだけ。 */
export function grassTexture(repeat: number): THREE.Texture {
  const S = 256;
  const { c, g } = surface(S);
  g.fillStyle = "#5a7046";
  g.fillRect(0, 0, S, S);
  valueNoise(g, S, 14, 823, 0.3);
  const r = rng(77);
  for (let i = 0; i < 2200; i++) {
    g.fillStyle = r() < 0.5 ? "rgba(124,150,90,0.5)" : "rgba(70,88,56,0.5)";
    g.fillRect(r() * S, r() * S, 2, 3);
  }
  return tex(c, repeat);
}

/** 絵と、光る所だけ白い絵。窓あかりはこの二枚で作る。 */
export type Skin = { map: THREE.Texture; emissive: THREE.Texture };

/** 建物の絵が受け持つ実寸（m）。6.4m 四方で、3.2m の区画が2×2ぶん入る。 */
export const SKIN_UNIT = 6.4;

/**
 * 窓を一枚。明かりが点いていない窓は黒ではなく、空を映して青白い。
 * ここを黒にすると、建物が板に見える。
 */
function pane(g: Ctx, x: number, y: number, w: number, h: number, glass: string, lit: boolean): void {
  g.fillStyle = "#4b5059";
  g.fillRect(x - 3, y - 3, w + 6, h + 6);
  g.fillStyle = glass;
  g.fillRect(x, y, w, h);
  if (!lit) {
    // 斜めに差す空の照り返し
    const r = g.createLinearGradient(x, y, x + w, y + h);
    r.addColorStop(0, "rgba(226,238,252,0.55)");
    r.addColorStop(0.45, "rgba(150,174,204,0.18)");
    r.addColorStop(1, "rgba(44,56,74,0.5)");
    g.fillStyle = r;
    g.fillRect(x, y, w, h);
  }
}

/** 二階建ての家の壁。土壁ふうの下地に、桟の入った大きな窓。 */
export function houseSkin(): Skin {
  const S = 512;
  const U = S / 2;
  const a = surface(S);
  const b = surface(S);
  a.g.fillStyle = "#b5ac99";
  a.g.fillRect(0, 0, S, S);
  valueNoise(a.g, S, 24, 4211, 0.22);
  b.g.fillStyle = "#000000";
  b.g.fillRect(0, 0, S, S);

  const r = rng(991);
  for (let iy = 0; iy < 2; iy++) {
    for (let ix = 0; ix < 2; ix++) {
      const ox = ix * U;
      const oy = iy * U;

      // 階の継ぎ目
      a.g.fillStyle = "#8d8575";
      a.g.fillRect(ox, oy + U - 9, U, 9);
      a.g.fillStyle = "#c9c1ae";
      a.g.fillRect(ox, oy + U - 12, U, 3);

      const lit = r() < 0.45;
      const w = 108;
      const h = 76;
      const x = ox + (U - w) / 2;
      const y = oy + 46;
      pane(a.g, x, y, w, h, lit ? "#e0ab5c" : "#5d708c", lit);
      // 桟
      a.g.strokeStyle = "#2a2f36";
      a.g.lineWidth = 5;
      a.g.beginPath();
      a.g.moveTo(x + w / 2, y);
      a.g.lineTo(x + w / 2, y + h);
      a.g.moveTo(x, y + h / 2);
      a.g.lineTo(x + w, y + h / 2);
      a.g.stroke();
      // 窓台
      a.g.fillStyle = "#cdc5b2";
      a.g.fillRect(x - 8, y + h + 3, w + 16, 7);

      if (lit) {
        b.g.fillStyle = "#ffd9a0";
        b.g.fillRect(x, y, w, h);
        b.g.fillStyle = "#000000";
        b.g.fillRect(x + w / 2 - 3, y, 6, h);
        b.g.fillRect(x, y + h / 2 - 3, w, 6);
      }
    }
  }
  return { map: tex(a.c, 1), emissive: tex(b.c, 1) };
}

/** マンションや高層ビルの壁。細かい窓が並ぶ。灯りは白っぽい。 */
export function towerSkin(): Skin {
  const S = 512;
  const U = S / 2;
  const a = surface(S);
  const b = surface(S);
  a.g.fillStyle = "#7d8694";
  a.g.fillRect(0, 0, S, S);
  valueNoise(a.g, S, 18, 7717, 0.14);
  b.g.fillStyle = "#000000";
  b.g.fillRect(0, 0, S, S);

  const r = rng(3301);
  for (let iy = 0; iy < 2; iy++) {
    for (let ix = 0; ix < 2; ix++) {
      const ox = ix * U;
      const oy = iy * U;
      a.g.fillStyle = "#636d7b";
      a.g.fillRect(ox, oy + U - 10, U, 10);

      for (let wy = 0; wy < 3; wy++) {
        for (let wx = 0; wx < 3; wx++) {
          const w = 56;
          const h = 44;
          const x = ox + 14 + wx * 78;
          const y = oy + 16 + wy * 74;
          const k = r();
          const lit = k < 0.4;
          pane(a.g, x, y, w, h, lit ? (k < 0.12 ? "#b6e0f2" : "#e4cf9f") : "#637790", lit);
          if (lit) {
            b.g.fillStyle = k < 0.12 ? "#bfe6f7" : "#ffe6bb";
            b.g.fillRect(x, y, w, h);
          }
        }
      }
    }
  }
  return { map: tex(a.c, 1), emissive: tex(b.c, 1) };
}

/** 屋根。打ちっぱなしの床に継ぎ目と点検口。ここで戦うので安っぽく見せられない。 */
export function roofTexture(): THREE.Texture {
  const S = 512;
  const { c, g } = surface(S);
  g.fillStyle = "#8d9299";
  g.fillRect(0, 0, S, S);
  valueNoise(g, S, 20, 1277, 0.2);

  g.strokeStyle = "#74797f";
  g.lineWidth = 4;
  for (let i = 1; i < 4; i++) {
    const v = (i * S) / 4;
    g.beginPath();
    g.moveTo(v, 0);
    g.lineTo(v, S);
    g.moveTo(0, v);
    g.lineTo(S, v);
    g.stroke();
  }

  // 点検口と、水たまりの跡
  g.fillStyle = "#5c6168";
  g.fillRect(S * 0.6, S * 0.18, 74, 54);
  g.fillStyle = "#9ba1a8";
  g.fillRect(S * 0.6 + 4, S * 0.18 + 4, 66, 46);
  const r = rng(515);
  g.fillStyle = "rgba(90,98,106,0.3)";
  for (let i = 0; i < 7; i++) {
    g.beginPath();
    g.ellipse(r() * S, r() * S, 20 + r() * 46, 14 + r() * 30, r() * 3, 0, Math.PI * 2);
    g.fill();
  }
  return tex(c, 1);
}

/** 街灯が落とす光のたまり。地面に敷くだけなので、明かりの計算は要らない。 */
export function glowTexture(): THREE.Texture {
  const S = 256;
  const { c, g } = surface(S);
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, "rgba(255,232,190,0.3)");
  grad.addColorStop(0.35, "rgba(255,220,160,0.07)");
  grad.addColorStop(1, "rgba(255,200,120,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 道の白線。長さの向きに点線が続く。 */
export function laneTexture(): THREE.Texture {
  const S = 128;
  const { c, g } = surface(S);
  g.fillStyle = "rgba(0,0,0,0)";
  g.clearRect(0, 0, S, S);
  g.fillStyle = "#cfd4cf";
  g.fillRect(S * 0.42, 0, S * 0.16, S * 0.58);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * 一階の店先。ここは目の高さなので、街らしさはほとんどここで決まる。
 * 看板の文字は書かない（読めない模様にする）。横 6.4m、縦 3.2m ぶん。
 */
export function shopSkin(): Skin {
  const W = 768;
  const H = 256;
  const mk = () => {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    return { c, g: c.getContext("2d") as Ctx };
  };
  const a = mk();
  const b = mk();

  a.g.fillStyle = "#7a746b";
  a.g.fillRect(0, 0, W, H);
  valueNoise(a.g, W, 16, 2048, 0.12);
  b.g.fillStyle = "#000000";
  b.g.fillRect(0, 0, W, H);

  const r = rng(6163);
  const awnings = ["#9c4a3c", "#2f6a52", "#3b5c88", "#8a6a2c", "#6d4a7a"];

  // 6.4m に三軒。一軒 2.1m ほど。
  const shops = 3;
  const w = W / shops;
  for (let i = 0; i < shops; i++) {
    const ox = i * w;

    // 柱と、歩道に面した土台
    a.g.fillStyle = "#514c45";
    a.g.fillRect(ox, 0, 9, H);
    a.g.fillStyle = "#6b655c";
    a.g.fillRect(ox, H - 42, w, 42);
    a.g.fillStyle = "#565049";
    a.g.fillRect(ox, H - 46, w, 5);

    const shut = r() < 0.22; // 閉まっている店
    const gx = ox + 22;
    const gw = w - 44;
    const gy = 104;
    const gh = H - 104 - 46;

    a.g.fillStyle = "#3d434c";
    a.g.fillRect(gx - 5, gy - 5, gw + 10, gh + 10);

    if (shut) {
      a.g.fillStyle = "#6a6f75";
      a.g.fillRect(gx, gy, gw, gh);
      a.g.fillStyle = "rgba(40,44,50,0.45)";
      for (let k = 0; k * 7 < gh; k++) a.g.fillRect(gx, gy + k * 7, gw, 3);
    } else {
      const warm = r() < 0.88;
      a.g.fillStyle = warm ? "#f2d79f" : "#aab6c4";
      a.g.fillRect(gx, gy, gw, gh);
      // 中の棚。奥行きがあるように見せる。
      a.g.fillStyle = "rgba(66,52,34,0.28)";
      for (let k = 0; k < 3; k++) a.g.fillRect(gx + 12 + k * (gw / 3), gy + 14, 9, gh - 28);
      a.g.fillStyle = "#4e4942";
      a.g.fillRect(gx + gw / 2 - 3, gy, 6, gh);
      if (warm) {
        b.g.fillStyle = "#ffeec8";
        b.g.fillRect(gx, gy, gw, gh);
        b.g.fillStyle = "#000000";
        b.g.fillRect(gx + gw / 2 - 3, gy, 6, gh);
      }
    }

    // ひさし
    const aw = awnings[Math.floor(r() * awnings.length)] ?? "#9c4a3c";
    a.g.fillStyle = aw;
    a.g.fillRect(ox + 12, 66, w - 24, 24);
    a.g.fillStyle = "rgba(0,0,0,0.22)";
    for (let k = 0; k < 6; k++) a.g.fillRect(ox + 12 + k * ((w - 24) / 6), 66, (w - 24) / 12, 24);
    a.g.fillStyle = "rgba(0,0,0,0.3)";
    a.g.fillRect(ox + 12, 90, w - 24, 7);

    // 看板。字は書かず、帯と点だけ。
    a.g.fillStyle = "#33373d";
    a.g.fillRect(ox + 16, 18, w - 32, 34);
    a.g.fillStyle = aw;
    a.g.fillRect(ox + 23, 26, 16, 18);
    a.g.fillStyle = "#cfc9ba";
    for (let k = 0; k < 4; k++) a.g.fillRect(ox + 48 + k * 24, 30, 15, 9);
    if (!shut) {
      b.g.fillStyle = "#7d8694";
      b.g.fillRect(ox + 16, 18, w - 32, 34);
    }
  }

  const fin = (c: HTMLCanvasElement) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 16;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: fin(a.c), emissive: fin(b.c) };
}

/** 歩道。平板のつなぎ目と、縁石ぎわの点字ブロック。 */
export function pavementTexture(repeat: number): THREE.Texture {
  const S = 256;
  const { c, g } = surface(S);
  g.fillStyle = "#a3a69f";
  g.fillRect(0, 0, S, S);
  valueNoise(g, S, 18, 404, 0.14);
  g.strokeStyle = "#8c8f89";
  g.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    const v = (i * S) / 4;
    g.beginPath();
    g.moveTo(v, 0);
    g.lineTo(v, S);
    g.moveTo(0, v);
    g.lineTo(S, v);
    g.stroke();
  }
  const r = rng(99);
  g.fillStyle = "rgba(120,124,118,0.25)";
  for (let i = 0; i < 400; i++) g.fillRect(r() * S, r() * S, 2, 2);
  return tex(c, repeat);
}

/**
 * 絵の明るさから凹凸の向きを作る（ノーマルマップ）。
 * 夕日が低いところから差すので、これがあると面がざらついて見える。
 * 絵を別に用意しなくていいので、読み込みは一瞬のまま。
 */
export function bumpOf(src: THREE.Texture, strength = 1): THREE.Texture {
  const img = src.image as HTMLCanvasElement;
  const S = img.width;
  const g0 = img.getContext("2d") as Ctx;
  const data = g0.getImageData(0, 0, S, img.height).data;
  const H = img.height;

  const lum = (x: number, y: number): number => {
    const xi = ((x % S) + S) % S;
    const yi = ((y % H) + H) % H;
    const i = (yi * S + xi) * 4;
    return ((data[i] ?? 0) * 0.299 + (data[i + 1] ?? 0) * 0.587 + (data[i + 2] ?? 0) * 0.114) / 255;
  };

  const out = document.createElement("canvas");
  out.width = S;
  out.height = H;
  const g = out.getContext("2d") as Ctx;
  const im = g.createImageData(S, H);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < S; x++) {
      // 左右・上下の差から傾きを出す
      const dx = (lum(x - 1, y) - lum(x + 1, y)) * strength;
      const dy = (lum(x, y - 1) - lum(x, y + 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * S + x) * 4;
      im.data[i] = ((dx / len) * 0.5 + 0.5) * 255;
      im.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      im.data[i + 2] = (1 / len) * 0.5 * 255 + 127;
      im.data[i + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0);

  const t = new THREE.CanvasTexture(out);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.copy(src.repeat);
  t.anisotropy = 8;
  return t;
}
