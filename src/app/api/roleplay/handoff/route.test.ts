import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { POST } from "./route";

function post(
  body: unknown,
  headers: Record<string, string> = {},
  raw?: string,
) {
  return POST(
    new Request("http://localhost/api/roleplay/handoff", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: raw ?? JSON.stringify(body),
    }),
  );
}

const US = { "x-vercel-ip-country": "US", "x-vercel-ip-country-region": "CA" };

describe("POST /api/roleplay/handoff", () => {
  it("400s on bad JSON and missing fields", async () => {
    assert.equal((await post(null, US, "{nope")).status, 400);
    assert.equal(
      (await post({ sessionId: "a1234567-e89b-42d3-a456-426614174111" }, US)).status,
      400,
    );
    assert.equal((await post({ choiceId: "took_key" }, US)).status, 400);
  });

  it("rejects a choice that is not a handoff choice", async () => {
    const res = await post(
      { sessionId: "b1234567-e89b-42d3-a456-426614174222", choiceId: "order_drink" },
      US,
    );
    assert.equal(res.status, 400);
    assert.equal(((await res.json()) as { error: string }).error, "invalid_choice");
  });

  it("creates Elena's text once, then reports created:false", async () => {
    const sessionId = "c1234567-e89b-42d3-a456-426614174333";
    const first = await post({ sessionId, choiceId: "took_key" }, US);
    assert.equal(first.status, 200);
    const a = (await first.json()) as {
      ok: boolean;
      created: boolean;
      message: { id: string; role: string; content: string; persona: string };
      context: { choiceId: string; label: string };
    };
    assert.equal(a.ok, true);
    assert.equal(a.created, true);
    assert.equal(a.message.role, "assistant");
    assert.equal(a.message.persona, "hotel_stranger");
    assert.match(a.message.content, /key/i);
    assert.equal(a.context.choiceId, "took_key");

    const second = await post({ sessionId, choiceId: "took_key" }, US);
    const b = (await second.json()) as { created: boolean; message: { id: string } };
    assert.equal(b.created, false);
    assert.equal(b.message.id, a.message.id);
  });

  it("403s a regulated-geo visitor who is not age verified", async () => {
    const res = await post(
      { sessionId: "d1234567-e89b-42d3-a456-426614174444", choiceId: "took_key" },
      { "x-vercel-ip-country": "GB" },
    );
    assert.equal(res.status, 403);
    const body = (await res.json()) as { error: string; requires: string };
    assert.equal(body.error, "age_verification_required");
    assert.equal(body.requires, "age_gate");
  });

  it("a spoofed cf-ipcountry cannot bypass the regulated gate", async () => {
    const res = await post(
      { sessionId: "e1234567-e89b-42d3-a456-426614174555", choiceId: "took_key" },
      { "x-vercel-ip-country": "GB", "cf-ipcountry": "US" },
    );
    assert.equal(res.status, 403);
  });
});
