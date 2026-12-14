import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildTwoFansCheckoutUrl,
  fetchOrdersByExternalRef,
  getTwoFansConfig,
  signTwoFansPayload,
  verifyTwoFansSignature,
  type TwoFansConfig,
} from "./twofans";

const SECRET = "whsec_unit_test_secret";
const BODY = JSON.stringify({ id: "evt_1", type: "drop.paid", data: { orderId: "o1" } });
const NOW = 1_800_000_000;

describe("verifyTwoFansSignature", () => {
  it("accepts a valid t=,v1= header over the raw body", () => {
    const header = signTwoFansPayload(BODY, SECRET, NOW);
    const out = verifyTwoFansSignature(BODY, header, SECRET, NOW);
    assert.deepEqual(out, { ok: true, timestamp: NOW });
  });

  it("verifies raw bytes exactly (whitespace / key order matter)", () => {
    const pretty = JSON.stringify(JSON.parse(BODY), null, 2);
    const header = signTwoFansPayload(BODY, SECRET, NOW);
    const out = verifyTwoFansSignature(pretty, header, SECRET, NOW);
    assert.equal(out.ok, false);
  });

  it("accepts Buffer input identical to string input", () => {
    const header = signTwoFansPayload(Buffer.from(BODY), SECRET, NOW);
    assert.equal(verifyTwoFansSignature(BODY, header, SECRET, NOW).ok, true);
  });

  it("rejects a wrong secret and a tampered body", () => {
    const header = signTwoFansPayload(BODY, SECRET, NOW);
    assert.deepEqual(verifyTwoFansSignature(BODY, header, "whsec_other", NOW), {
      ok: false,
      reason: "bad_signature",
    });
    assert.deepEqual(
      verifyTwoFansSignature(BODY.replace("o1", "o2"), header, SECRET, NOW),
      { ok: false, reason: "bad_signature" },
    );
  });

  it("rejects timestamps outside the 300s replay window (both directions)", () => {
    const old = signTwoFansPayload(BODY, SECRET, NOW - 301);
    const future = signTwoFansPayload(BODY, SECRET, NOW + 301);
    assert.deepEqual(verifyTwoFansSignature(BODY, old, SECRET, NOW), {
      ok: false,
      reason: "stale_timestamp",
    });
    assert.deepEqual(verifyTwoFansSignature(BODY, future, SECRET, NOW), {
      ok: false,
      reason: "stale_timestamp",
    });
  });

  it("accepts the 300s boundary and rejects a timestamp swapped under a valid mac", () => {
    const edge = signTwoFansPayload(BODY, SECRET, NOW - 300);
    assert.equal(verifyTwoFansSignature(BODY, edge, SECRET, NOW).ok, true);
    const header = signTwoFansPayload(BODY, SECRET, NOW - 400);
    const mac = header.split("v1=")[1];
    const forged = `t=${NOW},v1=${mac}`;
    assert.equal(verifyTwoFansSignature(BODY, forged, SECRET, NOW).ok, false);
  });

  it("rejects missing / malformed headers without throwing", () => {
    assert.deepEqual(verifyTwoFansSignature(BODY, null, SECRET, NOW), {
      ok: false,
      reason: "missing_header",
    });
    for (const bad of ["", "garbage", "t=abc,v1=00", `t=${NOW}`, `v1=${"0".repeat(64)}`, `t=${NOW},v1=zz`]) {
      const out = verifyTwoFansSignature(BODY, bad, SECRET, NOW);
      assert.equal(out.ok, false, bad);
    }
  });

  it("accepts any matching v1 during secret rotation", () => {
    const good = signTwoFansPayload(BODY, SECRET, NOW).split("v1=")[1];
    const header = `t=${NOW},v1=${"0".repeat(64)},v1=${good}`;
    assert.equal(verifyTwoFansSignature(BODY, header, SECRET, NOW).ok, true);
  });
});

describe("checkout url + config", () => {
  it("builds ${TWOFANS_BUY_URL}?m=${externalRef}", () => {
    assert.equal(
      buildTwoFansCheckoutUrl("https://2fans.io/buy/abc", "r".repeat(32)),
      `https://2fans.io/buy/abc?m=${"r".repeat(32)}`,
    );
    assert.equal(
      buildTwoFansCheckoutUrl("https://2fans.io/buy/abc?x=1", "ref"),
      "https://2fans.io/buy/abc?x=1&m=ref",
    );
  });

  it("reads env without defaults for secrets", () => {
    const cfg = getTwoFansConfig({
      TWOFANS_API_KEY: " k ",
      TWOFANS_DROP_PRODUCT_ID: "p",
      TWOFANS_UNLOCK_TURNS: "10",
    });
    assert.equal(cfg.apiKey, "k");
    assert.equal(cfg.dropProductId, "p");
    assert.equal(cfg.buyUrl, null);
    assert.equal(cfg.webhookSecret, null);
    assert.equal(cfg.unlockTurns, 10);
    assert.ok(getTwoFansConfig({}).unlockTurns > 0);
  });
});

describe("fetchOrdersByExternalRef", () => {
  const config: TwoFansConfig = {
    apiKey: "dpfn_test_key",
    dropProductId: "prod_1",
    buyUrl: "https://2fans.io/buy/prod_1",
    webhookSecret: null,
    unlockTurns: 5,
  };

  it("calls GET /orders with Bearer auth and the externalRef/productId filters", async () => {
    let seen: { url: string; auth: string | null } | null = null;
    const fetchImpl = (async (input: URL | string, init?: RequestInit) => {
      seen = {
        url: String(input),
        auth: new Headers(init?.headers).get("authorization"),
      };
      return Response.json({
        orders: [
          { orderId: "o1", productId: "prod_1", externalRef: "abc", status: "paid", amountCents: 799, paidAt: "2026-12-13T00:00:00.000Z" },
          { nope: true },
        ],
        nextCursor: null,
      });
    }) as unknown as typeof fetch;
    const out = await fetchOrdersByExternalRef("abc", { config, fetchImpl });
    assert.ok(out.ok);
    if (out.ok) {
      assert.equal(out.orders.length, 1);
      assert.equal(out.orders[0].orderId, "o1");
    }
    const url = new URL(seen!.url);
    assert.equal(url.origin + url.pathname, "https://2fans.io/api/external/v1/orders");
    assert.equal(url.searchParams.get("externalRef"), "abc");
    assert.equal(url.searchParams.get("productId"), "prod_1");
    assert.equal(seen!.auth, "Bearer dpfn_test_key");
  });

  it("separates auth failures from other upstream errors and missing config", async () => {
    const mk = (status: number) =>
      (async () => new Response("{}", { status })) as unknown as typeof fetch;
    assert.deepEqual(
      await fetchOrdersByExternalRef("abc", { config, fetchImpl: mk(401) }),
      { ok: false, error: "upstream_auth", status: 401 },
    );
    assert.deepEqual(
      await fetchOrdersByExternalRef("abc", { config, fetchImpl: mk(500) }),
      { ok: false, error: "upstream_error", status: 500 },
    );
    const throwing = (async () => {
      throw new Error("boom");
    }) as unknown as typeof fetch;
    assert.deepEqual(
      await fetchOrdersByExternalRef("abc", { config, fetchImpl: throwing }),
      { ok: false, error: "upstream_error" },
    );
    assert.deepEqual(
      await fetchOrdersByExternalRef("abc", { config: { ...config, apiKey: null } }),
      { ok: false, error: "not_configured" },
    );
  });
});
