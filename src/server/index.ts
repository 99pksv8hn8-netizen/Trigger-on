import { Room } from "./room";

export { Room };

export interface Env {
  ROOM: DurableObjectNamespace<Room>;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(req.url);

    if (pathname === "/health") return new Response("ok");

    const ws = pathname.match(/^\/ws\/([A-Za-z0-9_-]{1,64})$/);
    if (ws) {
      const id = env.ROOM.idFromName(ws[1]!);
      return env.ROOM.get(id).fetch(req);
    }

    return new Response("not found", { status: 404 });
  },
};
