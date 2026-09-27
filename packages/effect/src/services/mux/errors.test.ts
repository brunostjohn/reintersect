import { HttpClientError, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { APIConnectionError, APIConnectionTimeoutError, APIError } from "@mux/mux-node";
import { MuxError, toMuxError } from "./errors";

const SECRET_URL = "https://stream.mux.com/abc.m3u8?token=secret-token";

const apiError = (status: number) =>
  APIError.generate(status, { error: { messages: [SECRET_URL] } }, SECRET_URL, new Headers());

const classify = (error: unknown) => {
  const { operation, reason, retryable } = toMuxError("retrieveAsset")(error);

  return { operation, reason, retryable };
};

describe("toMuxError", () => {
  it.each([
    [404, "NotFound", false],
    [429, "RateLimited", true],
    [500, "Upstream", true],
    [503, "Upstream", true],
    [400, "Upstream", false],
    [422, "Upstream", false],
  ] as const)("maps SDK status %i to %s", (status, reason, retryable) => {
    expect(classify(apiError(status))).toEqual({ operation: "retrieveAsset", reason, retryable });
  });

  it("maps connection timeouts and failures to retryable network errors", () => {
    expect(classify(new APIConnectionTimeoutError())).toEqual({
      operation: "retrieveAsset",
      reason: "Network",
      retryable: true,
    });
    expect(classify(new APIConnectionError({ message: SECRET_URL }))).toEqual({
      operation: "retrieveAsset",
      reason: "Network",
      retryable: true,
    });
  });

  it("maps plain HTTP responses by status", () => {
    const request = HttpClientRequest.get("https://stream.mux.com/track.vtt");
    const responseError = (status: number) =>
      new HttpClientError.ResponseError({
        request,
        response: HttpClientResponse.fromWeb(request, new Response(null, { status })),
        reason: "StatusCode",
      });

    expect(classify(responseError(404)).reason).toBe("NotFound");
    expect(classify(responseError(429)).reason).toBe("RateLimited");
    expect(classify(responseError(502))).toEqual({
      operation: "retrieveAsset",
      reason: "Upstream",
      retryable: true,
    });
    expect(
      classify(new HttpClientError.RequestError({ request, reason: "Transport" })),
    ).toMatchObject({ reason: "Network", retryable: true });
  });

  it("maps anything else to a non-retryable invalid response", () => {
    expect(classify(new Error(SECRET_URL))).toEqual({
      operation: "retrieveAsset",
      reason: "InvalidResponse",
      retryable: false,
    });
  });

  it("never copies SDK messages into the error", () => {
    const errors = [apiError(404), apiError(500), new APIConnectionError({ message: SECRET_URL })];

    for (const error of errors) {
      const muxError = toMuxError("fetchTextTrack")(error);

      expect(muxError).toBeInstanceOf(MuxError);
      expect(muxError.message).not.toContain("secret-token");
      expect(muxError.message).not.toContain("https://");
    }
  });
});
