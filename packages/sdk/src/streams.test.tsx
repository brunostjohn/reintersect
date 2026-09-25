/** @jsxImportSource @reintersect/sdk */

import { describe, expect, it } from "@effect/vitest";
import { Bold, Document, Image, Mention, Paragraph } from "@reintersect/sdk";
import { Effect, Either } from "effect";
import { vi } from "vitest";
import { createReintersectStream } from "./streamClient";
import { STREAM_UNSUPPORTED_CONTENT_MESSAGE } from "./streamPayload";
import { ReintersectStream } from "./streams";

const STREAM_URL = "https://api.reintersect.com/hooks/stream-id/secret-token";

const ACCEPTED = {
  conversation_id: "conversation-id",
  created: true,
  ok: true,
  url: "https://app.reintersect.com/circles/eng/conversation-id",
};

interface CapturedRequest {
  readonly body: unknown;
  readonly headers: Headers;
  readonly method: string;
  readonly url: string;
}

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { headers: { "content-type": "application/json" }, status });

const fakeFetch = (response: () => Response) => {
  const requests: Array<CapturedRequest> = [];
  const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    requests.push({
      body: await request.json(),
      headers: request.headers,
      method: request.method,
      url: request.url,
    });
    return response();
  });
  return { fetch, requests };
};

describe("createReintersectStream", () => {
  it("posts markdown as a snake_case payload and decodes the response", async () => {
    const { fetch, requests } = fakeFetch(() => jsonResponse(200, ACCEPTED));
    const stream = createReintersectStream({ fetch, url: STREAM_URL });

    const result = await stream.post({
      avatarUrl: "https://example.com/bot.png",
      idempotencyKey: "delivery-1",
      markdown: "Deploy **finished**.",
      name: "Deploy bot",
      threadKey: "deploy:web",
      title: "Deploy web",
    });

    expect(result).toEqual({ data: ACCEPTED, error: null });
    expect(requests).toHaveLength(1);
    expect(requests[0]?.method).toBe("POST");
    expect(requests[0]?.url).toBe(STREAM_URL);
    expect(requests[0]?.headers.get("content-type")).toBe("application/json");
    expect(requests[0]?.headers.get("x-reintersect-product")).toBe("sdk");
    expect(requests[0]?.headers.get("authorization")).toBeNull();
    expect(requests[0]?.body).toEqual({
      avatar_url: "https://example.com/bot.png",
      body: "Deploy **finished**.",
      idempotency_key: "delivery-1",
      name: "Deploy bot",
      thread_key: "deploy:web",
      title: "Deploy web",
    });
  });

  it("renders JSX content into the document field", async () => {
    const { fetch, requests } = fakeFetch(() => jsonResponse(200, ACCEPTED));
    const stream = createReintersectStream({ fetch, url: STREAM_URL });

    const result = await stream.post({ content: <Bold>Shipped</Bold> });

    expect(result.error).toBeNull();
    expect(requests[0]?.body).toEqual({
      document: {
        content: [
          {
            content: [{ marks: [{ type: "bold" }], text: "Shipped", type: "text" }],
            type: "paragraph",
          },
        ],
        type: "doc",
      },
    });
  });

  it.each([
    { input: {}, name: "neither" },
    { input: { content: <Bold>Both</Bold>, markdown: "Both" }, name: "both" },
  ])("rejects $name content locally", async ({ input }) => {
    const { fetch } = fakeFetch(() => jsonResponse(200, ACCEPTED));
    const stream = createReintersectStream({ fetch, url: STREAM_URL });

    const result = await stream.post(input);

    expect(result.error).toMatchObject({
      _tag: "ReintersectSdkInvalidInputError",
      message: "Provide exactly one of content or markdown.",
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    {
      content: (
        <Paragraph>
          <Mention type="circle" slug="all-hands" />
        </Paragraph>
      ),
      name: "a mention",
    },
    {
      content: (
        <Document>
          <Image alt="Graph" name="graph.png" source={new Uint8Array([1])} type="image/png" />
        </Document>
      ),
      name: "an image source",
    },
    {
      content: (
        <Document>
          <Image assetId="existing-image" />
        </Document>
      ),
      name: "an existing image",
    },
    {
      content: {
        content: [{ attrs: { id: "file-id" }, type: "file" }],
        type: "doc",
      },
      name: "a raw file node",
    },
  ])("rejects $name before sending", async ({ content }) => {
    const { fetch } = fakeFetch(() => jsonResponse(200, ACCEPTED));
    const stream = createReintersectStream({ fetch, url: STREAM_URL });

    const result = await stream.post({ content });

    expect(result.error).toMatchObject({
      _tag: "ReintersectSdkInvalidInputError",
      message: STREAM_UNSUPPORTED_CONTENT_MESSAGE,
      path: ["content"],
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    { code: "invalid_payload", status: 400, tag: "ReintersectStreamInvalidPayloadError" },
    { code: "invalid_token", status: 403, tag: "ReintersectStreamInvalidTokenError" },
    { code: "stream_revoked", status: 410, tag: "ReintersectStreamRevokedError" },
    { code: "payload_too_large", status: 413, tag: "ReintersectStreamPayloadTooLargeError" },
  ])("maps $code to $tag", async ({ code, status, tag }) => {
    const { fetch } = fakeFetch(() =>
      jsonResponse(status, { error: code, message: `Rejected: ${code}.`, ok: false }),
    );
    const stream = createReintersectStream({ fetch, url: STREAM_URL });

    const result = await stream.post({ markdown: "Hello" });

    expect(result.error).toMatchObject({ _tag: tag, message: `Rejected: ${code}.` });
  });

  it("carries retry_after_seconds on rate limits", async () => {
    const { fetch } = fakeFetch(() =>
      jsonResponse(429, {
        error: "rate_limited",
        message: "Slow down.",
        ok: false,
        retry_after_seconds: 12,
      }),
    );
    const stream = createReintersectStream({ fetch, url: STREAM_URL });

    const result = await stream.post({ markdown: "Hello" });

    expect(result.error).toMatchObject({
      _tag: "ReintersectStreamRateLimitedError",
      retryAfterSeconds: 12,
    });
  });

  it("maps an undecodable success body to an invalid response", async () => {
    const { fetch } = fakeFetch(() => jsonResponse(200, { ok: true }));
    const stream = createReintersectStream({ fetch, url: STREAM_URL });

    const result = await stream.post({ markdown: "Hello" });

    expect(result.error).toMatchObject({
      _tag: "ReintersectSdkInvalidResponseError",
      reason: "invalid-body",
      status: 200,
    });
  });

  it("makes one attempt on a server error", async () => {
    const { fetch } = fakeFetch(() => new Response("<html>Bad gateway</html>", { status: 502 }));
    const stream = createReintersectStream({ fetch, url: STREAM_URL });

    const result = await stream.post({ idempotencyKey: "delivery-2", markdown: "Hello" });

    expect(result.error).toMatchObject({
      _tag: "ReintersectSdkInvalidResponseError",
      reason: "unexpected-status",
      status: 502,
    });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("keeps the stream token out of network errors", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.reject(new TypeError("offline")));
    const stream = createReintersectStream({ fetch, url: STREAM_URL });

    const result = await stream.post({ markdown: "Hello" });

    expect(result.error).toMatchObject({
      _tag: "ReintersectSdkNetworkError",
      url: "https://api.reintersect.com",
    });
    expect(JSON.stringify(result.error)).not.toContain("secret-token");
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("throws configuration errors immediately without echoing the URL", () => {
    expect(() => createReintersectStream({ url: "not a url" })).toThrowError(
      expect.objectContaining({
        _tag: "ReintersectSdkInvalidConfigurationError",
        field: "url",
        value: "[redacted]",
      }),
    );
    expect(() => createReintersectStream({ url: "ftp://example.com/hooks/a/b" })).toThrowError(
      expect.objectContaining({ _tag: "ReintersectSdkInvalidConfigurationError" }),
    );
  });
});

describe("ReintersectStream", () => {
  it.effect("posts through the Effect client", () =>
    Effect.gen(function* () {
      const { fetch, requests } = fakeFetch(() => jsonResponse(200, ACCEPTED));
      const stream = yield* ReintersectStream.make({ fetch, url: STREAM_URL });

      const response = yield* stream.post({ markdown: "Hello", threadKey: "deploy:web" });

      expect(response).toEqual(ACCEPTED);
      expect(requests[0]?.body).toEqual({ body: "Hello", thread_key: "deploy:web" });
    }),
  );

  it("returns configuration failures as Left", () => {
    expect(Either.isLeft(ReintersectStream.make({ url: "" }))).toBe(true);
  });

  it.effect("fails with a typed stream error", () =>
    Effect.gen(function* () {
      const { fetch } = fakeFetch(() =>
        jsonResponse(410, { error: "stream_revoked", message: "Revoked.", ok: false }),
      );
      const stream = yield* ReintersectStream.make({ fetch, url: STREAM_URL });

      const error = yield* Effect.flip(stream.post({ markdown: "Hello" }));

      expect(error._tag).toBe("ReintersectStreamRevokedError");
      expect(fetch).toHaveBeenCalledOnce();
    }),
  );
});
