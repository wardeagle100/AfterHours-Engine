import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CLIENT_SAFE_LLM_ERROR,
  CLIENT_SAFE_ROLEPLAY_LLM_ERROR,
  UpstreamLlmError,
  assertOkLlmResponse,
  clientSafeLlmError,
  isProductionRuntime,
  resolvePublicAppUrl,
  resolveStoryboardLlmApiKey,
  resolveStoryboardLlmApiKeySource,
  resolveStoryboardLlmBaseUrl,
  resolveStoryboardLlmModel,
} from "./llmConfig";

describe("resolveStoryboardLlmApiKey", () => {
  it("prefers STORYBOARD_LLM_API_KEY and trims", () => {
    assert.equal(
      resolveStoryboardLlmApiKey({
        STORYBOARD_LLM_API_KEY: "  sk-story  ",
        XAI_API_KEY: "sk-xai",
      } as NodeJS.ProcessEnv),
      "sk-story",
    );
  });

  it("falls back to XAI_API_KEY.trim()", () => {
    assert.equal(
      resolveStoryboardLlmApiKey({
        XAI_API_KEY: "  sk-xai  ",
      } as NodeJS.ProcessEnv),
      "sk-xai",
    );
  });

  it("returns null when both missing/blank", () => {
    assert.equal(
      resolveStoryboardLlmApiKey({
        STORYBOARD_LLM_API_KEY: "   ",
        XAI_API_KEY: "",
      } as NodeJS.ProcessEnv),
      null,
    );
    assert.equal(
      resolveStoryboardLlmApiKeySource({
        STORYBOARD_LLM_API_KEY: "   ",
        XAI_API_KEY: "",
      } as NodeJS.ProcessEnv),
      null,
    );
  });

  it("reports key source name without values", () => {
    assert.equal(
      resolveStoryboardLlmApiKeySource({
        STORYBOARD_LLM_API_KEY: "sk",
      } as NodeJS.ProcessEnv),
      "STORYBOARD_LLM_API_KEY",
    );
    assert.equal(
      resolveStoryboardLlmApiKeySource({
        XAI_API_KEY: "sk",
      } as NodeJS.ProcessEnv),
      "XAI_API_KEY",
    );
  });
});

describe("isProductionRuntime", () => {
  it("treats VERCEL_ENV=production as production", () => {
    assert.equal(
      isProductionRuntime({ VERCEL_ENV: "production" } as NodeJS.ProcessEnv),
      true,
    );
    assert.equal(
      isProductionRuntime({ NODE_ENV: "development" } as NodeJS.ProcessEnv),
      false,
    );
  });
});

describe("resolveStoryboardLlm defaults", () => {
  it("defaults base URL to api.x.ai/v1 and model grok-4.7", () => {
    assert.equal(
      resolveStoryboardLlmBaseUrl({} as NodeJS.ProcessEnv),
      "https://api.x.ai/v1",
    );
    assert.equal(
      resolveStoryboardLlmModel({} as NodeJS.ProcessEnv),
      "grok-4.7",
    );
  });
});

describe("resolvePublicAppUrl", () => {
  it("prefers NEXT_PUBLIC_APP_URL then APP_URL", () => {
    assert.equal(
      resolvePublicAppUrl({
        NEXT_PUBLIC_APP_URL: "https://app.example/",
        APP_URL: "https://ignored.example",
        NEXT_PUBLIC_SITE_URL: "https://also-ignored.example",
      } as NodeJS.ProcessEnv),
      "https://app.example",
    );
    assert.equal(
      resolvePublicAppUrl({
        APP_URL: "https://prod.example/",
        NEXT_PUBLIC_SITE_URL: "https://site.example",
      } as NodeJS.ProcessEnv),
      "https://prod.example",
    );
  });
});

describe("upstream error sanitization", () => {
  it("assertOkLlmResponse never puts upstream JSON in client message", async () => {
    const upstream = JSON.stringify({
      error: { message: "invalid api key secret=abc", type: "auth" },
    });
    const res = new Response(upstream, { status: 401 });
    await assert.rejects(
      () => assertOkLlmResponse(res, CLIENT_SAFE_LLM_ERROR, "test"),
      (err: unknown) => {
        assert.ok(err instanceof UpstreamLlmError);
        assert.equal(err.message, CLIENT_SAFE_LLM_ERROR);
        assert.doesNotMatch(err.message, /secret=|invalid api key/i);
        assert.match(err.serverDetail ?? "", /invalid api key/);
        return true;
      },
    );
  });

  it("clientSafeLlmError strips raw Error.message with JSON", () => {
    const dirty = new Error(
      `Storyboard LLM failed (500): ${JSON.stringify({ error: "boom" })}`,
    );
    assert.equal(clientSafeLlmError(dirty), CLIENT_SAFE_LLM_ERROR);
    assert.equal(
      clientSafeLlmError(dirty, CLIENT_SAFE_ROLEPLAY_LLM_ERROR),
      CLIENT_SAFE_ROLEPLAY_LLM_ERROR,
    );
  });
});
