import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  cleanTextForVoiceNote,
  ensureNameStemBaked,
  isElevenLabsConfigured,
  synthesizeRoleplayVoiceNote,
} from "./elevenLabsTts";
import {
  clearAvailableNameStemsCache,
  getAvailableNameStems,
  getNameStemExtension,
} from "./nameStemAvailability";

describe("elevenLabsTts", () => {
  it("reports configured only when both API key and voice ID exist", () => {
    assert.equal(isElevenLabsConfigured({}), false);
    assert.equal(isElevenLabsConfigured({ ELEVENLABS_API_KEY: "xi_1" }), false);
    assert.equal(
      isElevenLabsConfigured({
        ELEVENLABS_API_KEY: "xi_1",
        ELEVENLABS_VOICE_ID: "voice_elena",
      }),
      true,
    );
  });

  it("strips cliffhanger divider lines from spoken voice notes", () => {
    assert.equal(
      cleanTextForVoiceNote("Come closer.\n\n—\nHer voice drops to a half-whisper"),
      "Come closer.",
    );
  });

  it("synthesizes missing name stems once, uploads to Bunny Storage, and updates stem cache", async () => {
    clearAvailableNameStemsCache();
    process.env.BUNNY_CDN_PULL_HOST = "preview-tester.b-cdn.net";
    delete process.env.BUNNY_CDN_HOST;

    const fakeMp3 = Buffer.alloc(256, 0x42);
    const calls: string[] = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      calls.push(`${init?.method ?? "GET"} ${url}`);
      if (url.endsWith("/stems/names/") && (init?.method ?? "GET") === "GET") {
        return new Response(
          JSON.stringify([{ ObjectName: "baby.m4a", IsDirectory: false }]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("api.elevenlabs.io")) {
        return new Response(fakeMp3, {
          status: 200,
          headers: { "Content-Type": "audio/mpeg" },
        });
      }
      if (init?.method === "PUT") {
        return new Response("", { status: 201 });
      }
      return new Response("", { status: 404 });
    };

    const env = {
      ELEVENLABS_API_KEY: "xi_test",
      ELEVENLABS_VOICE_ID: "voice_elena",
      BUNNY_STORAGE_HOST: "ny.storage.bunnycdn.com",
      BUNNY_STORAGE_ZONE: "afterhours-media-100",
      BUNNY_STORAGE_PASSWORD: "secret",
    };

    // Prime the storage cache
    const stems = await getAvailableNameStems({ env, fetchImpl: mockFetch });
    assert.equal(stems?.has("marcus"), false);

    const baked = await ensureNameStemBaked("marcus", "marcus", {
      env,
      fetchImpl: mockFetch,
    });
    assert.equal(baked.ok, true);
    if (baked.ok) {
      assert.match(baked.previewUrl, /\/stems\/names\/marcus\.mp3/);
    }
    assert.equal(stems?.has("marcus"), true);
    assert.equal(getNameStemExtension("marcus"), ".mp3");

    const vn = await synthesizeRoleplayVoiceNote(
      {
        sessionId: "123e4567-e89b-12d3-a456-426614174000",
        messageId: "rpm_1",
        text: "The rain stopped outside Room 412.",
      },
      { env, fetchImpl: mockFetch },
    );
    assert.equal(vn.ok, true);
    if (vn.ok) {
      assert.equal(
        vn.cdnPath,
        "/private/123e4567-e89b-12d3-a456-426614174000/voice/rpm_1.mp3",
      );
      assert.match(vn.voiceNoteUrl, /\/voice\/rpm_1\.mp3/);
    }
    assert.ok(calls.some((c) => c.startsWith("PUT ")));
  });
});
