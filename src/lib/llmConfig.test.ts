import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CLIENT_SAFE_LLM_ERROR,
  CLIENT_SAFE_ROLEPLAY_LLM_ERROR,
  UpstreamLlmError,
  assertOkLlmResponse,
  clientSafeLlmError,
  describeLlmApiKeyShape,
  extractUpstreamErrorType,
  isIncorrectApiKeyUpstream,
  isProductionRuntime,
  postStoryboardChatCompletion,
  resolveAlternateLlmApiKey,
  resolvePublicAppUrl,
  resolveStoryboardLlmApiKey,
  resolveStoryboardLlmApiKeySource,
  resolveStoryboardLlmBaseUrl,
  resolveStoryboardLlmModel,
  resolveStoryboardLlmReasoningEffort,
  sanitizeLlmApiKey,
  extractChatCompletionContent,
} from "./llmConfig";

describe("resolvePublicAppUrl", () => {
  it("skips invalid env URLs and accepts host-only VERCEL_URL", () => {
    assert.equal(
      resolvePublicAppUrl({
        NEXT_PUBLIC_APP_URL: "not a url",
        VERCEL_URL: "my-app.vercel.app",
      } as NodeJS.ProcessEnv),
      "https://my-app.vercel.app",
    );
  });
});

describe("extractChatCompletionContent", () => {
  it("accepts string, parts array, and object payloads", () => {
    assert.equal(extractChatCompletionContent("  hi  "), "hi");
    assert.equal(
      extractChatCompletionContent([{ type: "text", text: "ab" }, { text: "c" }]),
      "abc",
    );
    assert.equal(
      extractChatCompletionContent({ allowed: true, scenes: [] }),
      JSON.stringify({ allowed: true, scenes: [] }),
    );
    assert.equal(extractChatCompletionContent(null), "");
  });
});

describe("sanitizeLlmApiKey", () => {
  it("strips BOM, wrapping quotes, and Bearer prefix", () => {
    assert.equal(sanitizeLlmApiKey('\uFEFF"xai-abc"'), "xai-abc");
    assert.equal(sanitizeLlmApiKey("'xai-abc'"), "xai-abc");
    assert.equal(sanitizeLlmApiKey("Bearer xai-abc"), "xai-abc");
    assert.equal(sanitizeLlmApiKey("  xai-abc  "), "xai-abc");
  });
});

describe("resolveStoryboardLlmApiKey", () => {
  it("prefers STORYBOARD_LLM_API_KEY and sanitizes", () => {
    assert.equal(
      resolveStoryboardLlmApiKey({
        STORYBOARD_LLM_API_KEY: '  "sk-story"  ',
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

describe("resolveAlternateLlmApiKey", () => {
  it("returns the other distinct key when preferred fails", () => {
    const env = {
      STORYBOARD_LLM_API_KEY: "sk-story",
      XAI_API_KEY: "sk-xai",
    } as NodeJS.ProcessEnv;
    assert.deepEqual(resolveAlternateLlmApiKey("STORYBOARD_LLM_API_KEY", env), {
      key: "sk-xai",
      source: "XAI_API_KEY",
    });
    assert.equal(resolveAlternateLlmApiKey("STORYBOARD_LLM_API_KEY", {
      STORYBOARD_LLM_API_KEY: "same",
      XAI_API_KEY: "same",
    } as NodeJS.ProcessEnv), null);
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
    assert.equal(
      resolveStoryboardLlmReasoningEffort({} as NodeJS.ProcessEnv),
      "low",
    );
  });

  it("normalizes host-only and chat/completions base URLs", () => {
    assert.equal(
      resolveStoryboardLlmBaseUrl({
        STORYBOARD_LLM_BASE_URL: "https://api.x.ai",
      } as NodeJS.ProcessEnv),
      "https://api.x.ai/v1",
    );
    assert.equal(
      resolveStoryboardLlmBaseUrl({
        STORYBOARD_LLM_BASE_URL: "https://api.x.ai/v1/chat/completions",
      } as NodeJS.ProcessEnv),
      "https://api.x.ai/v1",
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
        assert.equal(err.errorType, "auth");
        assert.match(err.serverDetail ?? "", /invalid api key/);
        return true;
      },
    );
  });

  it("extractUpstreamErrorType prefers code field", () => {
    assert.equal(
      extractUpstreamErrorType(
        JSON.stringify({
          code: "invalid-argument",
          error: "Incorrect API key provided.",
        }),
      ),
      "invalid-argument",
    );
  });

  it("isIncorrectApiKeyUpstream detects xAI invalid key responses", () => {
    const err = new UpstreamLlmError(
      400,
      CLIENT_SAFE_LLM_ERROR,
      '{"code":"invalid-argument","error":"Incorrect API key provided."}',
      "invalid-argument",
    );
    assert.equal(isIncorrectApiKeyUpstream(err), true);
    assert.equal(
      isIncorrectApiKeyUpstream(new UpstreamLlmError(500, "x", "boom", "server")),
      false,
    );
  });

  it("describeLlmApiKeyShape never returns the secret", () => {
    assert.deepEqual(describeLlmApiKeyShape("xai-abc123"), {
      length: 10,
      prefixKind: "xai",
    });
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

describe("postStoryboardChatCompletion", () => {
  it("retries once with XAI_API_KEY when preferred key is incorrect", async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      calls += 1;
      const auth = String(
        (init?.headers as Record<string, string>)?.Authorization ?? "",
      );
      if (calls === 1) {
        assert.match(auth, /Bearer bad-key$/);
        return new Response(
          JSON.stringify({
            code: "invalid-argument",
            error: "Incorrect API key provided.",
          }),
          { status: 400 },
        );
      }
      assert.match(auth, /Bearer good-key$/);
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        reasoning_effort?: string;
        model?: string;
      };
      assert.equal(body.reasoning_effort, "low");
      assert.equal(body.model, "grok-4.7");
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "hello from alternate" } }],
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    try {
      const result = await postStoryboardChatCompletion({
        messages: [{ role: "user", content: "hi" }],
        logLabel: "testRetry",
        clientMessage: CLIENT_SAFE_LLM_ERROR,
        env: {
          STORYBOARD_LLM_API_KEY: "bad-key",
          XAI_API_KEY: "good-key",
        } as NodeJS.ProcessEnv,
      });
      assert.equal(result.content, "hello from alternate");
      assert.equal(result.keySource, "XAI_API_KEY");
      assert.equal(calls, 2);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
