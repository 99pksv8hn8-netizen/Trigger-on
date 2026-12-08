import type { Cell, Face } from "../shared/grid";
import type { ClientMsg, ServerMsg } from "../shared/protocol";
import { Clock } from "./clock";

/** WebSocket のうち、こちらが使う分だけ。テストで差し替えられるようにしてある。 */
export type Sock = {
  send(data: string): void;
  close(): void;
  addEventListener(type: string, fn: (e: { data?: unknown }) => void): void;
};

export type Status = "つなぎ中" | "つながった" | "切れた";

export type Handlers = {
  welcome(m: Extract<ServerMsg, { t: "welcome" }>): void;
  built(m: Extract<ServerMsg, { t: "built" }>): void;
  reject(m: Extract<ServerMsg, { t: "reject" }>): void;
  joined(m: Extract<ServerMsg, { t: "joined" }>): void;
  left(m: Extract<ServerMsg, { t: "left" }>): void;
  all(m: Extract<ServerMsg, { t: "all" }>): void;
  swung(m: Extract<ServerMsg, { t: "swung" }>): void;
  guard(m: Extract<ServerMsg, { t: "guard" }>): void;
  blocked(m: Extract<ServerMsg, { t: "blocked" }>): void;
  sniped(m: Extract<ServerMsg, { t: "sniped" }>): void;
  fired(m: Extract<ServerMsg, { t: "fired" }>): void;
  pop(m: Extract<ServerMsg, { t: "pop" }>): void;
  padded(m: Extract<ServerMsg, { t: "padded" }>): void;
  unpad(m: Extract<ServerMsg, { t: "unpad" }>): void;
  match(m: Extract<ServerMsg, { t: "match" }>): void;
  begin(m: Extract<ServerMsg, { t: "begin" }>): void;
  over(m: Extract<ServerMsg, { t: "over" }>): void;
  reaped(m: Extract<ServerMsg, { t: "reaped" }>): void;
  broke(m: Extract<ServerMsg, { t: "broke" }>): void;
  relic(m: Extract<ServerMsg, { t: "relic" }>): void;
  waved(m: Extract<ServerMsg, { t: "waved" }>): void;
  hp(m: Extract<ServerMsg, { t: "hp" }>): void;
  down(m: Extract<ServerMsg, { t: "down" }>): void;
  back(m: Extract<ServerMsg, { t: "back" }>): void;
  status(s: Status): void;
};

export type Options = {
  mkSock?(url: string): Sock;
  now?(): number;
  pingMs?: number;
};

export type Net = {
  build(cell: Cell, face: Face, at: number, synced: boolean): number;
  swing(at: number): number;
  shield(at: number): number;
  raise(cell: Cell, face: Face, at: number): number;
  snipe(dx: number, dy: number, dz: number, at: number): number;
  fire(dx: number, dy: number, dz: number, at: number): number;
  pad(x: number, y: number, z: number, at: number): number;
  reap(at: number): number;
  wave(at: number): number;
  move(x: number, y: number, z: number, yaw: number): void;
  readonly clock: Clock;
  close(): void;
};

const BACKOFF = [500, 1000, 2000, 4000] as const;

export function backoffMs(attempt: number): number {
  return BACKOFF[Math.min(attempt, BACKOFF.length - 1)]!;
}

const defaultNow = (): number =>
  typeof performance === "undefined" ? Date.now() : performance.timeOrigin + performance.now();

export function connect(url: string, on: Handlers, opts: Options = {}): Net {
  const mkSock = opts.mkSock ?? ((u: string) => new WebSocket(u) as unknown as Sock);
  const now = opts.now ?? defaultNow;
  const pingMs = opts.pingMs ?? 1000;

  const clock = new Clock();
  const sentAt = new Map<number, number>();
  let sock: Sock | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let attempt = 0;
  let pingId = 0;
  let seq = 0;
  let done = false;

  const send = (m: ClientMsg) => {
    try {
      sock?.send(JSON.stringify(m));
    } catch {
      // 送れなかった。close が来て繋ぎ直す。
    }
  };

  const ping = () => {
    const id = ++pingId;
    const c0 = now();
    sentAt.set(id, c0);
    if (sentAt.size > 64) sentAt.delete([...sentAt.keys()][0]!);
    send({ t: "ping", id, c0 });
  };

  const stopTimers = () => {
    if (timer !== null) clearInterval(timer);
    if (retry !== null) clearTimeout(retry);
    timer = null;
    retry = null;
  };

  const open = () => {
    if (done) return;
    on.status("つなぎ中");
    const s = mkSock(url);
    sock = s;

    s.addEventListener("open", () => {
      if (done) return;
      attempt = 0;
      on.status("つながった");
      ping();
      timer = setInterval(ping, pingMs);
    });

    s.addEventListener("message", (e) => {
      let m: ServerMsg;
      try {
        const v: unknown = JSON.parse(String(e.data));
        if (typeof v !== "object" || v === null) return;
        m = v as ServerMsg;
      } catch {
        return;
      }
      switch (m.t) {
        case "pong": {
          const c0 = sentAt.get(m.id);
          if (c0 !== undefined) {
            sentAt.delete(m.id);
            clock.add(c0, m.s, now());
          }
          return;
        }
        case "welcome": return on.welcome(m);
        case "built": return on.built(m);
        case "reject": return on.reject(m);
        case "joined": return on.joined(m);
        case "left": return on.left(m);
        case "all": return on.all(m);
        case "swung": return on.swung(m);
        case "guard": return on.guard(m);
        case "blocked": return on.blocked(m);
        case "sniped": return on.sniped(m);
        case "fired": return on.fired(m);
        case "pop": return on.pop(m);
        case "padded": return on.padded(m);
        case "unpad": return on.unpad(m);
        case "match": return on.match(m);
        case "begin": return on.begin(m);
        case "over": return on.over(m);
        case "reaped": return on.reaped(m);
        case "broke": return on.broke(m);
        case "relic": return on.relic(m);
        case "waved": return on.waved(m);
        case "hp": return on.hp(m);
        case "down": return on.down(m);
        case "back": return on.back(m);
        default: return;
      }
    });

    const dropped = () => {
      if (done) return;
      stopTimers();
      sock = null;
      on.status("切れた");
      retry = setTimeout(open, backoffMs(attempt++));
    };
    s.addEventListener("close", dropped);
    s.addEventListener("error", dropped);
  };

  open();

  return {
    build(cell, face, at, synced) {
      seq += 1;
      send({ t: "build", seq, cell, face, at, synced });
      return seq;
    },
    swing(at) {
      seq += 1;
      send({ t: "swing", seq, at });
      return seq;
    },
    shield(at) {
      seq += 1;
      send({ t: "shield", seq, at });
      return seq;
    },
    raise(cell, face, at) {
      seq += 1;
      send({ t: "raise", seq, cell, face, at });
      return seq;
    },
    snipe(dx, dy, dz, at) {
      seq += 1;
      send({ t: "snipe", seq, at, dx, dy, dz });
      return seq;
    },
    fire(dx, dy, dz, at) {
      seq += 1;
      send({ t: "fire", seq, at, dx, dy, dz });
      return seq;
    },
    pad(x, y, z, at) {
      seq += 1;
      send({ t: "pad", seq, at, x, y, z });
      return seq;
    },
    reap(at) {
      seq += 1;
      send({ t: "reap", seq, at });
      return seq;
    },
    wave(at) {
      seq += 1;
      send({ t: "wave", seq, at });
      return seq;
    },
    move(x, y, z, yaw) {
      send({ t: "move", x, y, z, yaw });
    },
    clock,
    close() {
      done = true;
      stopTimers();
      try {
        sock?.close();
      } catch {
        // すでに閉じている
      }
      sock = null;
    },
  };
}
