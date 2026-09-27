import { Effect, Exit } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FilePreviewFetchError,
  FilePreviewTooLargeError,
} from "#lib/components/ui/file-preview/errors.js";
import { fetchFileBytes } from "./fetchFileBytes.ts";

const INLINE_URL = "https://api.example.test/asset/file/file-1/report.pdf";

const PRESIGNED_URL = "https://bucket.example.test/object?signature=abc";

const presignResponse = () => Response.json({ url: PRESIGNED_URL, expiresAt: "later" });

const objectResponse = (bytes: Uint8Array<ArrayBuffer>, headers: Record<string, string> = {}) =>
  new Response(bytes, { headers: { "content-type": "application/pdf", ...headers } });

const stubFetch = (...responses: ReadonlyArray<() => Response>) => {
  const queue = [...responses];
  const fetch = vi.fn((_url: string | URL, _init?: RequestInit) => {
    const next = queue.shift();
    if (!next) return Promise.reject(new TypeError("Unexpected request"));
    return Promise.resolve(next());
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

const requestedUrl = (fetch: ReturnType<typeof stubFetch>, index: number) =>
  new URL(String(fetch.mock.calls[index]?.[0]));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchFileBytes", () => {
  it("resolves the presigned url with credentials, then fetches the object without them", async () => {
    const fetch = stubFetch(presignResponse, () => objectResponse(new Uint8Array([1, 2, 3])));

    const result = await Effect.runPromise(
      fetchFileBytes({ inline: INLINE_URL }, { maxBytes: 10 }),
    );

    expect(result.truncated).toBe(false);
    expect([...result.bytes]).toEqual([1, 2, 3]);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(requestedUrl(fetch, 0).searchParams.get("redirect")).toBe("false");
    expect(requestedUrl(fetch, 0).pathname).toBe("/asset/file/file-1/report.pdf");
    expect(fetch.mock.calls[0]?.[1]?.credentials).toBe("include");
    expect(requestedUrl(fetch, 1).toString()).toBe(PRESIGNED_URL);
    expect(fetch.mock.calls[1]?.[1]?.credentials).toBe("omit");
    expect(fetch.mock.calls[1]?.[1]?.mode).toBe("cors");
  });

  it("fetches direct urls in one step", async () => {
    const fetch = stubFetch(() => objectResponse(new Uint8Array([7])));

    await Effect.runPromise(
      fetchFileBytes({ inline: INLINE_URL, content: "direct" }, { maxBytes: 10 }),
    );

    expect(fetch).toHaveBeenCalledOnce();
    expect(requestedUrl(fetch, 0).searchParams.has("redirect")).toBe(false);
  });

  it("rejects a declared content length above the limit before reading", async () => {
    stubFetch(presignResponse, () =>
      objectResponse(new Uint8Array(4), { "content-length": "4096" }),
    );

    const exit = await Effect.runPromiseExit(
      fetchFileBytes({ inline: INLINE_URL }, { maxBytes: 100 }),
    );

    expect(exit).toStrictEqual(Exit.fail(new FilePreviewTooLargeError({ size: 4096 })));
  });

  it("fails when an undeclared body grows past the limit", async () => {
    stubFetch(presignResponse, () => objectResponse(new Uint8Array(12)));

    const exit = await Effect.runPromiseExit(
      fetchFileBytes({ inline: INLINE_URL }, { maxBytes: 8 }),
    );

    expect(exit).toStrictEqual(Exit.fail(new FilePreviewTooLargeError({ size: 12 })));
  });

  it("truncates at the limit when truncation is allowed", async () => {
    stubFetch(presignResponse, () =>
      objectResponse(new Uint8Array([1, 2, 3, 4, 5, 6]), { "content-length": "6" }),
    );

    const result = await Effect.runPromise(
      fetchFileBytes({ inline: INLINE_URL }, { maxBytes: 4, truncate: true }),
    );

    expect(result.truncated).toBe(true);
    expect([...result.bytes]).toEqual([1, 2, 3, 4]);
  });

  it("retries the object request after a server error", async () => {
    const fetch = stubFetch(
      presignResponse,
      () => new Response("unavailable", { status: 503 }),
      () => objectResponse(new Uint8Array([9])),
    );

    const result = await Effect.runPromise(fetchFileBytes({ inline: INLINE_URL }, { maxBytes: 8 }));

    expect([...result.bytes]).toEqual([9]);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(requestedUrl(fetch, 2).toString()).toBe(PRESIGNED_URL);
  });

  it("does not retry a missing object", async () => {
    const fetch = stubFetch(presignResponse, () => new Response("missing", { status: 404 }));

    const exit = await Effect.runPromiseExit(
      fetchFileBytes({ inline: INLINE_URL }, { maxBytes: 8 }),
    );

    expect(exit).toStrictEqual(
      Exit.fail(new FilePreviewFetchError({ stage: "object", status: 404 })),
    );
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("reports a failed presign without fetching the object", async () => {
    const fetch = stubFetch(() => new Response("denied", { status: 403 }));

    const exit = await Effect.runPromiseExit(
      fetchFileBytes({ inline: INLINE_URL }, { maxBytes: 8 }),
    );

    expect(exit).toStrictEqual(
      Exit.fail(new FilePreviewFetchError({ stage: "presign", status: 403 })),
    );
    expect(fetch).toHaveBeenCalledOnce();
  });
});
