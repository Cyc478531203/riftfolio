import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { bridge } from "../scripts/league/bridge";
import { profilePath, historyPath } from "../domain/identity";
import { previewOrigin, webOrigin, lookupPath } from "../domain/lookup";
import { localReads } from "../scripts/league/plugin";

test("assistant separates production and preview, checks preflight and link before reads", async (t) => {
  for (const preview of [false, true]) {
    const origin = preview ? previewOrigin : webOrigin;
    let reads = 0;
    const code = "0123456789abcdef";
    const server = bridge(
      code,
      preview,
      localReads(async () => {
        reads++;
        return { state: "waiting" };
      }),
    );
    t.after(() => server.close());
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    const base = "http://127.0.0.1:" + addr.port;
    const headers = { origin, "x-riftfolio-local": "1", "x-rift-link": code };
    const options = {
      origin,
      "access-control-request-method": "GET",
      "access-control-request-headers": "x-rift-link, x-riftfolio-local",
      "access-control-request-private-network": "true",
    };
    const preflight = await fetch(base + profilePath, {
      method: "OPTIONS",
      headers: options,
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
    assert.equal(
      preflight.headers.get("access-control-allow-private-network"),
      "true",
    );
    const extra = await fetch(base + profilePath, {
      method: "OPTIONS",
      headers: {
        ...options,
        "access-control-request-headers": "x-rift-link, x-other",
      },
    });
    assert.equal(extra.status, 403);
    for (const foreign of [
      "https://bad.example",
      preview ? webOrigin : previewOrigin,
      "null",
    ]) {
      const res = await fetch(base + profilePath, {
        headers: { ...headers, origin: foreign },
      });
      assert.equal(res.status, 403);
      assert.equal(res.headers.get("access-control-allow-origin"), null);
    }
    assert.equal(
      (await fetch(base + profilePath + "?id=1", { headers })).status,
      403,
    );
    assert.equal(
      (
        await fetch(base + profilePath, {
          headers: { ...headers, "x-rift-link": "f".repeat(16) },
        })
      ).status,
      403,
    );
    assert.equal(
      (await fetch(base + profilePath, { method: "POST", headers })).status,
      403,
    );
    for (const path of [historyPath, lookupPath])
      assert.equal((await fetch(base + path, { headers })).status, 401);
    assert.equal(reads, 0);
    const res = await fetch(base + profilePath, { headers });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { state: "waiting" });
    assert.match(res.headers.get("cache-control")!, /no-store/);
    assert.equal(reads, 1);
  }
});
