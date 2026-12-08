import { SELF } from "cloudflare:test";
import { it, expect } from "vitest";

it("GET /health が ok を返す", async () => {
  const res = await SELF.fetch("https://example.com/health");
  expect(res.status).toBe(200);
  expect(await res.text()).toBe("ok");
});
