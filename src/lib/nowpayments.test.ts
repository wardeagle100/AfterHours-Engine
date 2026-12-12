import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";
import { verifyNowPaymentsIpn } from "./nowpayments";

const secret = "test-ipn-secret";
const sign = (text: string) =>
  createHmac("sha512", secret).update(text).digest("hex");

describe("verifyNowPaymentsIpn", () => {
  const unsorted = '{"payment_status":"finished","order_id":"s1:sku","payment_id":42,"nested":{"b":1,"a":2}}';
  const sorted = '{"nested":{"a":2,"b":1},"order_id":"s1:sku","payment_id":42,"payment_status":"finished"}';

  it("accepts signatures over key-sorted JSON (NOWPayments format)", () => {
    assert.equal(verifyNowPaymentsIpn(unsorted, sign(sorted), secret), true);
  });

  it("accepts signatures over the raw body", () => {
    assert.equal(verifyNowPaymentsIpn(unsorted, sign(unsorted), secret), true);
  });

  it("rejects bad signatures, missing header, and missing secret", () => {
    assert.equal(verifyNowPaymentsIpn(unsorted, sign("other"), secret), false);
    assert.equal(verifyNowPaymentsIpn(unsorted, null, secret), false);
    assert.equal(verifyNowPaymentsIpn(unsorted, sign(sorted), ""), false);
  });
});
