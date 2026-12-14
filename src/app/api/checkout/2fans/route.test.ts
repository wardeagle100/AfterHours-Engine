import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { GET, POST } from "./route";

const SESSION = "323e4567-e89b-42d3-a456-426614174222";
const BUY = "https://2fans.io/buy/cmxmrj5160002c1e4m59506t4";
const saved = process.env.TWOFANS_BUY_URL;

beforeEach(() => {
  process.env.TWOFANS_BUY_URL = BUY;
});
afterEach(() => {
  if (saved === undefined) delete process.env.TWOFANS_BUY_URL;
  else process.env.TWOFANS_BUY_URL = saved;
});

describe("/api/checkout/2fans", () => {
  it("GET redirects to the 2fans buy URL with a <=32 char [A-Za-z0-9_-] ref", async () => {
    const res = await GET(new Request(`http://localhost/api/checkout/2fans?sessionId=${SESSION}`));
    assert.equal(res.status, 302);
    const loc = res.headers.get("location")!;
    assert.equal(loc, `${BUY}?m=323e4567e89b42d3a456426614174222`);
    const ref = new URL(loc).searchParams.get("m")!;
    assert.match(ref, /^[A-Za-z0-9_-]{1,32}$/);
  });

  it("POST (json) redirects with 303", async () => {
    const res = await POST(
      new Request("http://localhost/api/checkout/2fans", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId: SESSION }),
      }),
    );
    assert.equal(res.status, 303);
    assert.ok(res.headers.get("location")!.startsWith(`${BUY}?m=`));
  });

  it("400 without a valid session, 503 when unconfigured", async () => {
    assert.equal((await GET(new Request("http://localhost/api/checkout/2fans"))).status, 400);
    assert.equal((await GET(new Request("http://localhost/api/checkout/2fans?sessionId=bad"))).status, 400);
    delete process.env.TWOFANS_BUY_URL;
    const res = await GET(new Request(`http://localhost/api/checkout/2fans?sessionId=${SESSION}`));
    assert.equal(res.status, 503);
  });
});
