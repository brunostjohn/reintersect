import { DeepgramError as DeepgramSdkError, DeepgramTimeoutError } from "@deepgram/sdk";
import { describe, expect, it } from "@effect/vitest";
import { toDeepgramError } from "#services/deepgram/errors";

describe("toDeepgramError", () => {
  it("classifies rate limiting as retryable", () => {
    expect(toDeepgramError(new DeepgramSdkError({ statusCode: 429 }))).toMatchObject({
      reason: "RateLimited",
      retryable: true,
    });
  });

  it("classifies server failures as retryable upstream errors", () => {
    expect(toDeepgramError(new DeepgramSdkError({ statusCode: 503 }))).toMatchObject({
      reason: "Upstream",
      retryable: true,
    });
  });

  it("classifies client rejections as final upstream errors", () => {
    expect(toDeepgramError(new DeepgramSdkError({ statusCode: 400 }))).toMatchObject({
      reason: "Upstream",
      retryable: false,
    });
  });

  it("classifies timeouts and transport failures as retryable network errors", () => {
    expect(toDeepgramError(new DeepgramTimeoutError("timed out"))).toMatchObject({
      reason: "Network",
      retryable: true,
    });
    expect(toDeepgramError(new TypeError("fetch failed"))).toMatchObject({
      reason: "Network",
      retryable: true,
    });
  });
});
