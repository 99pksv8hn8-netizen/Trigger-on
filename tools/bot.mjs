/**
 * 測定の相方。黙々と壁を建て続けるだけのボット。
 *
 * これがある理由：同じパソコンで窓を二つ並べても、手前にない窓は
 * ブラウザが描画を止めるので測れない。建てる側を人間でなくすれば、
 * 窓は一つで済み、その窓はずっと手前にいられる。
 *
 *   npm run bot                  … 部屋 sokutei に入って建て続ける
 *   npm run bot -- betsuno-heya  … 部屋の名前を変える
 */
import WebSocket from "ws";

const room = process.argv[2] ?? "sokutei";
const port = process.env.PORT ?? "8787";
const url = `ws://127.0.0.1:${port}/ws/${room}`;

const HALF = 16;
const MAX_LEVEL = 10;
const EVERY_MS = 400;

const ws = new WebSocket(url);
const used = new Set();
let seq = 0;
let built = 0;

const faces = ["n", "e", "s", "w", "floor"];
const pick = (n) => Math.floor(Math.random() * n);

/** まだ誰も取っていない面を探す。盤が埋まったら最初から建て直す。 */
function freeSpot() {
  for (let tries = 0; tries < 200; tries++) {
    // 見ている人の近くに建てる（出現位置は中心から数マス）
    const cell = { x: pick(9) - 4, y: pick(2), z: pick(9) - 4 };
    const face = faces[pick(faces.length)];
    const key = `${cell.x},${cell.y},${cell.z},${face}`;
    if (used.has(key)) continue;
    used.add(key);
    return { cell, face };
  }
  used.clear();
  return null;
}

ws.on("open", () => {
  console.log(`部屋 ${room} に入りました。${EVERY_MS}ms ごとに建てます。`);
  console.log("止めるときは Ctrl+C。");
  setInterval(() => {
    const spot = freeSpot();
    if (!spot) return;
    ws.send(JSON.stringify({
      t: "build",
      seq: ++seq,
      cell: spot.cell,
      face: spot.face,
      // このボットはサーバーと同じ機械にいるので、Date.now() がそのままサーバー時刻。
      at: Date.now(),
      synced: true,
    }));
  }, EVERY_MS);
});

ws.on("message", (d) => {
  const m = JSON.parse(String(d));
  if (m.t === "built") {
    built += 1;
    if (built % 25 === 0) console.log(`${built} 枚 建てました`);
  }
});

ws.on("error", (e) => {
  console.error("つながりません:", e.message);
  console.error(`先に別の画面で npm run dev を立ててください（${url} を見にいきます）`);
  process.exit(1);
});

ws.on("close", () => {
  console.log("切れました");
  process.exit(0);
});
