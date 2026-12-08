import { MAX_LEVEL } from "../shared/grid";

export type Mode = "floor" | "wall";

export type InputState = {
  /** 前後左右の入力。-1〜1。 */
  readonly move: { x: number; z: number };
  readonly yaw: number;
  readonly pitch: number;
  readonly level: number;
  readonly mode: Mode;
};

export type InputOpts = {
  onBuild(): void;
  onSwing(): void;
  onShield(): void;
  onRaise(): void;
  onJump(): void;
  onFlipView(): void;
  onSnipe(): void;
  onFire(): void;
  onPad(): void;
  onReap(): void;
  onWave(): void;
  onChange(): void;
};

const LOOK = 0.0022;
const TOUCH_LOOK = 0.005;
const STICK = 48;
const TAP_MS = 300;
const TAP_PX = 12;
const MAX_PITCH = Math.PI / 2 - 0.05;

/** キーボードとマウス、指の両方を受ける。状態だけ持ち、絵には触らない。 */
export function createInput(el: HTMLElement, opts: InputOpts) {
  const keys = new Set<string>();
  const START_PITCH = -0.22;
  const s = { move: { x: 0, z: 0 }, yaw: 0, pitch: START_PITCH, level: 0, mode: "wall" as Mode };

  const changed = () => opts.onChange();

  const setLevel = (v: number) => {
    s.level = Math.min(MAX_LEVEL - 1, Math.max(0, v));
    changed();
  };
  const setMode = (m: Mode) => {
    s.mode = m;
    changed();
  };

  // ── キーボード ──
  const fromKeys = () => {
    s.move.x = (keys.has("d") ? 1 : 0) - (keys.has("a") ? 1 : 0);
    s.move.z = (keys.has("w") ? 1 : 0) - (keys.has("s") ? 1 : 0);
  };
  addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (k === " ") { e.preventDefault(); opts.onJump(); }
    else if (k === "shift") opts.onShield();
    else if (k === "v") opts.onFlipView();
    else if (k === "c") opts.onSnipe();
    else if (k === "x") opts.onFire();
    else if (k === "g") opts.onPad();
    else if (k === "z") opts.onReap();
    else if (k === "q" && e.shiftKey) opts.onWave();
    else if (k === "r") opts.onRaise();
    else if (k === "f") setMode(s.mode === "wall" ? "floor" : "wall");
    else if (k === "q") setLevel(s.level - 1);
    else if (k === "e") setLevel(s.level + 1);
    else keys.add(k);
    fromKeys();
  });
  addEventListener("keyup", (e) => {
    keys.delete(e.key.toLowerCase());
    fromKeys();
  });

  // ── マウス（ポインタロック） ──
  // 左クリックで斬り、右クリックで建てる。
  // 戦いのほうが回数が多いので、押しやすい側を斬りに当てた。
  el.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    opts.onBuild();
  });

  el.addEventListener("click", () => {
    // ロックが効かない環境（ヘッドレス、一部のブラウザ）でも建てられるよう、
    // ロックの要求と建築を分けない。狙いはカーソルで見えている。
    if (document.pointerLockElement !== el) {
      // ロックが使えない環境では Promise が拒否される。黙って受ける。
      try {
        const r = el.requestPointerLock() as unknown;
        if (r instanceof Promise) r.catch(() => {});
      } catch {
        // 同期で投げる実装もある
      }
    }
    opts.onSwing();
  });

  // ロックが無いときは、押しながらのドラッグで視点を回す
  let dragging = false;
  el.addEventListener("mousedown", () => { dragging = true; });
  addEventListener("mouseup", () => { dragging = false; });
  addEventListener("mousemove", (e) => {
    if (document.pointerLockElement !== el && !dragging) return;
    s.yaw -= e.movementX * LOOK;
    s.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, s.pitch - e.movementY * LOOK));
  });

  // ── 指 ──
  type Touch = { id: number; x0: number; y0: number; x: number; y: number; t0: number; left: boolean };
  const touches = new Map<number, Touch>();

  el.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse") return;
    el.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, {
      id: e.pointerId, x0: e.clientX, y0: e.clientY,
      x: e.clientX, y: e.clientY, t0: performance.now(),
      left: e.clientX < el.clientWidth / 2,
    });
  });

  el.addEventListener("pointermove", (e) => {
    const t = touches.get(e.pointerId);
    if (!t) return;
    const dx = e.clientX - t.x;
    const dy = e.clientY - t.y;
    t.x = e.clientX;
    t.y = e.clientY;
    if (t.left) {
      s.move.x = Math.max(-1, Math.min(1, (e.clientX - t.x0) / STICK));
      s.move.z = Math.max(-1, Math.min(1, -(e.clientY - t.y0) / STICK));
    } else {
      s.yaw -= dx * TOUCH_LOOK;
      s.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, s.pitch - dy * TOUCH_LOOK));
    }
  });

  const end = (e: PointerEvent) => {
    const t = touches.get(e.pointerId);
    if (!t) return;
    touches.delete(e.pointerId);
    if (t.left) {
      s.move.x = 0;
      s.move.z = 0;
      return;
    }
    const moved = Math.hypot(e.clientX - t.x0, e.clientY - t.y0);
    const held = performance.now() - t.t0;
    if (moved < TAP_PX && held < TAP_MS) opts.onSwing();
    else if (moved >= TAP_PX && Math.abs(e.clientY - t.y0) > Math.abs(e.clientX - t.x0) * 1.5) {
      // 右手の縦スワイプで床と壁を切り替える
      setMode(s.mode === "wall" ? "floor" : "wall");
    }
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);

  return {
    state: s as InputState,
    setYaw: (v: number) => { s.yaw = v; },
    setLevel,
    setMode,
    toggleMode: () => setMode(s.mode === "wall" ? "floor" : "wall"),
  };
}
