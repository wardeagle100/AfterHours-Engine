import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { POST } from "./route";

const SID = "623e4567-e89b-42d3-a456-426614174444";

function turn(headers: Record<string, string>, sessionId = SID) {
  return POST(
    new Request("http://localhost/api/roleplay/turn", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify({ sessionId, message: "hello" }),
    }),
  );
}

describe("POST /api/roleplay/turn regulated age gate", () => {
  it("returns 403 age_verification_required for a GB visitor", async () => {
    const res = await turn({ "x-vercel-ip-country": "GB" });
    assert.equal(res.status, 403);
    const body = (await res.json()) as { error: string; requires: string };
    assert.equal(body.error, "age_verification_required");
    assert.equal(body.requires, "age_gate");
  });

  it("a spoofed cf-ipcountry does not bypass the lock", async () => {
    const res = await turn({ "x-vercel-ip-country": "GB", "cf-ipcountry": "US" });
    assert.equal(res.status, 403);
  });

  it("does not return the age-gate error outside regulated geos", async () => {
    const res = await turn(
      { "x-vercel-ip-country": "US", "x-vercel-ip-country-region": "CA" },
      "723e4567-e89b-42d3-a456-426614174555",
    );
    const body = (await res.json()) as { error?: string };
    assert.notEqual(body.error, "age_verification_required");
  });
});
