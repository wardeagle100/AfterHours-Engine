import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { signBunnyAdvancedUrl, signBunnyUrl } from "./bunnySigner";

const SECURITY_KEY = "SecurityKey";
const EXPIRES_AT = 1598024587;

describe("signBunnyAdvancedUrl", () => {
  it("directory allowed (path-based HLS token)", () => {
    const result = signBunnyAdvancedUrl({
      url: "https://token-tester.b-cdn.net/abc/",
      securityKey: SECURITY_KEY,
      expirationTime: 86400,
      isDirectory: true,
      expiresAt: EXPIRES_AT,
    });
    assert.equal(
      result,
      "https://token-tester.b-cdn.net/bcdn_token=HS256-bTMv4RVOkjx2UXLfVDl-JIygaxfSIQP8UCnCy7CILuY&expires=1598024587/abc/",
    );
  });

  it("directory and path allowed", () => {
    const result = signBunnyAdvancedUrl({
      url: "https://token-tester.b-cdn.net/abc/",
      securityKey: SECURITY_KEY,
      expirationTime: 86400,
      isDirectory: true,
      pathAllowed: "/abc",
      expiresAt: EXPIRES_AT,
    });
    assert.equal(
      result,
      "https://token-tester.b-cdn.net/bcdn_token=HS256-uVZvT3SbEoVKYJyDJgbcsDmSFf73cv-uNUVaJiKWpbQ&token_path=%2Fabc&expires=1598024587/abc/",
    );
  });

  it("with path allowed (query token)", () => {
    const result = signBunnyAdvancedUrl({
      url: "https://token-tester.b-cdn.net/abc/300kb.jpg",
      securityKey: SECURITY_KEY,
      expirationTime: 86400,
      pathAllowed: "/abc",
      expiresAt: EXPIRES_AT,
    });
    assert.equal(
      result,
      "https://token-tester.b-cdn.net/abc/300kb.jpg?token=HS256-uVZvT3SbEoVKYJyDJgbcsDmSFf73cv-uNUVaJiKWpbQ&token_path=%2Fabc&expires=1598024587",
    );
  });

  it("with IP address", () => {
    const result = signBunnyAdvancedUrl({
      url: "https://token-tester.b-cdn.net/300kb.jpg",
      securityKey: SECURITY_KEY,
      expirationTime: 86400,
      userIp: "1.2.3.4",
      expiresAt: EXPIRES_AT,
    });
    assert.equal(
      result,
      "https://token-tester.b-cdn.net/300kb.jpg?token=HS256-1-L2rISTLcujMY9UFf2tbZ41d5i-Bme1g1oTK_Z2QMLJk&expires=1598024587",
    );
  });

  it("rejects ordinary query fields in directory mode", () => {
    assert.throws(
      () =>
        signBunnyAdvancedUrl({
          url: "https://example.com/f.jpg?v=123",
          securityKey: SECURITY_KEY,
          isDirectory: true,
          expiresAt: EXPIRES_AT,
        }),
      /Directory tokens/,
    );
  });
});

describe("signBunnyUrl", () => {
  it("returns unsigned URL when tokenAuth is false", () => {
    process.env.BUNNY_CDN_HOST = "cdn.example.b-cdn.net";
    const url = signBunnyUrl({
      path: "/hls/room-412/ep1/lobby/",
      tokenAuth: false,
    });
    assert.equal(
      url,
      "https://cdn.example.b-cdn.net/hls/room-412/ep1/lobby/playlist.m3u8",
    );
  });

  it("embeds path-based directory token for HLS", () => {
    process.env.BUNNY_CDN_HOST = "token-tester.b-cdn.net";
    process.env.BUNNY_TOKEN_AUTH_KEY = SECURITY_KEY;
    delete process.env.BUNNY_TOKEN_AUTH_DIR_PATH;

    const url = signBunnyUrl({
      path: "/abc/",
      expiresAt: EXPIRES_AT,
      isDirectory: true,
      tokenPath: "/abc",
    });

    assert.equal(
      url,
      "https://token-tester.b-cdn.net/bcdn_token=HS256-uVZvT3SbEoVKYJyDJgbcsDmSFf73cv-uNUVaJiKWpbQ&token_path=%2Fabc&expires=1598024587/abc/playlist.m3u8",
    );
  });

  it("accepts BUNNY_CDN_PULL_HOST and BUNNY_TOKEN_KEY aliases", () => {
    delete process.env.BUNNY_CDN_HOST;
    delete process.env.BUNNY_TOKEN_AUTH_KEY;
    process.env.BUNNY_CDN_PULL_HOST = "alias-pull.b-cdn.net";
    process.env.BUNNY_TOKEN_KEY = SECURITY_KEY;
    delete process.env.BUNNY_TOKEN_AUTH_DIR_PATH;

    const url = signBunnyUrl({
      path: "/abc/",
      expiresAt: EXPIRES_AT,
      isDirectory: true,
      tokenPath: "/abc",
    });

    assert.equal(
      url,
      "https://alias-pull.b-cdn.net/bcdn_token=HS256-uVZvT3SbEoVKYJyDJgbcsDmSFf73cv-uNUVaJiKWpbQ&token_path=%2Fabc&expires=1598024587/abc/playlist.m3u8",
    );
  });
});
