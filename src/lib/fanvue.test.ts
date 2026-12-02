import assert from "node:assert/strict";
import { createHmac } from "crypto";
import { describe, it } from "node:test";
import {
  parseFanvueSignatureHeader,
  verifyFanvueSignature,
} from "./fanvue";
import {
  intentFromFanvueEvent,
  processFanvueEnvelope,
  resetWebhookIdempotencyForTests,
} from "./fanvueFulfillment";
import {
  buildPurchaseRequest,
  handlePurchaseResultUiOnly,
  isFanvueOrigin,
} from "./fanvueExperienceBridge";

const SECRET = "whsec_test_secret";

function signBody(rawBody: string, t: number, secret = SECRET): string {
  const mac = createHmac("sha256", secret)
    .update(`${t}.${rawBody}`)
    .digest("hex");
  return `t=${t},v0=${mac}`;
}

describe("parseFanvueSignatureHeader", () => {
  it("parses t and single v0", () => {
    const parsed = parseFanvueSignatureHeader("t=123,v0=abc");
    assert.deepEqual(parsed, { timestamp: "123", macs: ["abc"] });
  });

  it("collects rotation MACs including bare field", () => {
    const parsed = parseFanvueSignatureHeader("t=123,v0=abc,def");
    assert.deepEqual(parsed, { timestamp: "123", macs: ["abc", "def"] });
  });

  it("rejects repeated t", () => {
    assert.equal(parseFanvueSignatureHeader("t=1,t=2,v0=abc"), null);
  });
});

describe("verifyFanvueSignature", () => {
  it("accepts valid signature within 300s", () => {
    const rawBody = JSON.stringify({ type: "creator.payment.succeeded" });
    const now = 1_700_000_000;
    const header = signBody(rawBody, now);
    assert.equal(
      verifyFanvueSignature(rawBody, header, SECRET, now),
      true,
    );
  });

  it("accepts any matching MAC during rotation", () => {
    const rawBody = '{"type":"ping"}';
    const now = 1_700_000_000;
    const good = createHmac("sha256", SECRET)
      .update(`${now}.${rawBody}`)
      .digest("hex");
    const header = `t=${now},v0=deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef,${good}`;
    assert.equal(
      verifyFanvueSignature(rawBody, header, SECRET, now),
      true,
    );
  });

  it("rejects stale timestamps outside 300s", () => {
    const rawBody = "{}";
    const t = 1_700_000_000;
    const header = signBody(rawBody, t);
    assert.equal(
      verifyFanvueSignature(rawBody, header, SECRET, t + 301),
      false,
    );
  });

  it("rejects tampered body", () => {
    const rawBody = '{"a":1}';
    const now = 1_700_000_000;
    const header = signBody(rawBody, now);
    assert.equal(
      verifyFanvueSignature('{"a":2}', header, SECRET, now),
      false,
    );
  });
});

describe("intentFromFanvueEvent", () => {
  it("grants on experience payment succeeded", () => {
    const intent = intentFromFanvueEvent({
      type: "app.experience.action.payment.succeeded",
      data: {
        purchase_reference: "expact_1",
        client_reference_id: "session-1",
      },
    });
    assert.equal(intent.action, "grant");
    if (intent.action === "grant") {
      assert.equal(intent.externalRef, "expact_1");
      assert.equal(intent.clientReferenceId, "session-1");
    }
  });

  it("grants creator.payment.succeeded for post|message only", () => {
    const post = intentFromFanvueEvent({
      type: "creator.payment.succeeded",
      data: { id: "pay_1", source: "post" },
    });
    assert.equal(post.action, "grant");

    const tip = intentFromFanvueEvent({
      type: "creator.payment.succeeded",
      data: { id: "pay_2", source: "tip" },
    });
    assert.equal(tip.action, "ignore");
  });

  it("revokes on refund/dispute", () => {
    const refund = intentFromFanvueEvent({
      type: "creator.refund.created",
      data: { payment_id: "pay_1" },
    });
    assert.equal(refund.action, "revoke");
  });
});

describe("processFanvueEnvelope idempotency", () => {
  it("dedupes by event id", () => {
    resetWebhookIdempotencyForTests();
    const envelope = {
      id: "evt_1",
      type: "creator.experience_subscription.activated",
      data: { id: "sub_1" },
    };
    const first = processFanvueEnvelope(envelope);
    const second = processFanvueEnvelope(envelope);
    assert.equal(first.duplicate, false);
    assert.equal(first.intent.action, "grant");
    assert.equal(second.duplicate, true);
  });
});

describe("fanvueExperienceBridge", () => {
  it("sets clientReferenceId to session_id", () => {
    const msg = buildPurchaseRequest({
      externalActionId: "unlock",
      sessionId: "sess-abc",
    });
    assert.equal(msg.clientReferenceId, "sess-abc");
    assert.equal(msg.type, "fanvue:experience:purchase-request");
  });

  it("validates fanvue.com origins", () => {
    assert.equal(isFanvueOrigin("https://www.fanvue.com"), true);
    assert.equal(isFanvueOrigin("https://evil.com"), false);
  });

  it("treats purchaseResult as UI only (never grants)", () => {
    let uiCalls = 0;
    handlePurchaseResultUiOnly(
      {
        origin: "https://fanvue.com",
        data: {
          type: "fanvue:experience:purchase-result",
          status: "succeeded",
          externalActionId: "unlock",
          clientReferenceId: "sess",
        },
      } as MessageEvent,
      () => {
        uiCalls += 1;
      },
    );
    assert.equal(uiCalls, 1);
  });
});
