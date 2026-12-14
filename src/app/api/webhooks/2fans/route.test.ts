import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { signTwoFansPayload } from "@/lib/twofans";
import { POST } from "./route";

const saved = { ...process.env };
afterEach(() => {
  for (const k of ["TWOFANS_WEBHOOK_SECRET", "TWOFANS_DROP_PRODUCT_ID"]) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

function req(body: string, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/webhooks/2fans", { method: "POST", body, headers });
}

describe("POST /api/webhooks/2fans", () => {
  it("fails closed with 503 when TWOFANS_WEBHOOK_SECRET is unset", async () => {
    delete process.env.TWOFANS_WEBHOOK_SECRET;
    const body = JSON.stringify({ id: "evt_1", type: "drop.paid", data: {} });
    const res = await POST(
      req(body, { "2fans-Signature": signTwoFansPayload(body, "anything") }),
    );
    assert.equal(res.status, 503);
  });

  it("rejects unsigned requests with 401 once configured", async () => {
    process.env.TWOFANS_WEBHOOK_SECRET = "whsec_route_test";
    process.env.TWOFANS_DROP_PRODUCT_ID = "prod";
    const res = await POST(req("{}"));
    assert.equal(res.status, 401);
  });

  it("acks a signed ping with 200", async () => {
    process.env.TWOFANS_WEBHOOK_SECRET = "whsec_route_test";
    const body = JSON.stringify({ id: "evt_ping", type: "ping", data: {} });
    const res = await POST(
      req(body, {
        "2fans-Signature": signTwoFansPayload(body, "whsec_route_test"),
        "2fans-Event-Id": "evt_ping",
      }),
    );
    assert.equal(res.status, 200);
  });
});
