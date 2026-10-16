import type { LinkPage } from "#services/linkFetch/types";
import {
  FetchHttpClient,
  HttpClient,
  type HttpClientRequest,
  HttpClientResponse,
} from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Cause, Duration, Effect, Exit, Fiber, Layer, Option, TestClock } from "effect";
import {
  fetchLinkImage,
  fetchLinkPage,
  LINK_HTML_MAX_BYTES,
  LINK_PDF_MAX_BYTES,
} from "#services/linkFetch/fetch";
import { parseHtmlMeta } from "#services/linkFetch/htmlMeta";
import { PinnedFetch } from "#services/linkFetch/pinnedFetch";
import { LinkDnsResolver } from "#services/linkFetch/ssrfGuard";

interface Hop {
  readonly body?: string | ReadableStream<Uint8Array>;
  readonly headers?: Record<string, string>;
  readonly status?: number;
}

const HTML_HEADERS = { "content-type": "text/html; charset=utf-8" };
const PAGE = `<html lang="en"><head><title>A page</title>
  <meta property="og:description" content="About the page"></head><body>ignored</body></html>`;
const CHUNK_BYTES = 614_400;
const OVERSIZED_CHUNKS: ReadonlyArray<string> = [
  PAGE.padEnd(CHUNK_BYTES, "a"),
  "b".repeat(CHUNK_BYTES),
  "c".repeat(CHUNK_BYTES),
];

const streamedBody = (pulled: number[], chunks: ReadonlyArray<string>) => {
  const encoder = new TextEncoder();

  return new ReadableStream<Uint8Array>(
    {
      pull: (controller) => {
        const index = pulled.length;

        if (index === chunks.length) return controller.close();

        pulled.push(index);
        controller.enqueue(encoder.encode(chunks[index]));
      },
    },
    { highWaterMark: 0 },
  );
};

const stubClient = (calls: string[], script: (url: string) => Hop | undefined) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request: HttpClientRequest.HttpClientRequest) => {
      calls.push(request.url);

      const hop = script(request.url);

      return hop === undefined
        ? Effect.never
        : Effect.succeed(
            HttpClientResponse.fromWeb(
              request,
              new Response(hop.body ?? null, {
                status: hop.status ?? 200,
                headers: hop.headers ?? HTML_HEADERS,
              }),
            ),
          );
    }),
  );

const stubResolver = (addresses: Readonly<Record<string, ReadonlyArray<string>>>) =>
  Layer.succeed(
    LinkDnsResolver,
    LinkDnsResolver.make({
      lookup: (hostname: string) => Effect.succeed([...(addresses[hostname] ?? [])]),
    }),
  );

const PUBLIC_HOSTS = { "example.com": ["93.184.216.34"], "cdn.example.com": ["93.184.216.35"] };

const testLayer = (
  calls: string[],
  script: (url: string) => Hop | undefined,
  addresses: Readonly<Record<string, ReadonlyArray<string>>> = PUBLIC_HOSTS,
) => Layer.mergeAll(stubClient(calls, script), stubResolver(addresses), PinnedFetch.Default);

const IMAGE_MAX_BYTES = 3_145_728;
const PDF_HEADERS = { "content-type": "application/pdf" };

const metaOf = (page: LinkPage) => parseHtmlMeta(page.html ?? "", page.finalUrl);

const failureOf = <A, E>(exit: Exit.Exit<A, E>) =>
  Exit.isFailure(exit) ? Option.getOrUndefined(Cause.failureOption(exit.cause)) : undefined;

describe("fetchLinkPage", () => {
  it.effect("reads the html of a reachable page", () =>
    Effect.gen(function* () {
      const result = yield* fetchLinkPage("https://example.com/a");

      expect(result).toStrictEqual({
        contentType: "text/html; charset=utf-8",
        finalUrl: "https://example.com/a",
        kind: "html",
        html: PAGE,
        truncated: false,
      });
      expect(metaOf(result)).toMatchObject({ title: "A page", description: "About the page" });
    }).pipe(Effect.provide(testLayer([], () => ({ body: PAGE })))),
  );

  it.effect("decodes a page with the charset its meta tag declares", () =>
    Effect.gen(function* () {
      const result = yield* fetchLinkPage("https://example.com/a");

      expect(metaOf(result).title).toBe("Café");
    }).pipe(
      Effect.provide(
        testLayer([], () => ({
          body: new ReadableStream<Uint8Array>({
            start: (controller) => {
              controller.enqueue(
                Uint8Array.from([
                  ...new TextEncoder().encode('<meta charset="iso-8859-1"><title>Caf'),
                  0xe9,
                  ...new TextEncoder().encode("</title>"),
                ]),
              );
              controller.close();
            },
          }),
          headers: { "content-type": "text/html" },
        })),
      ),
    ),
  );

  it.effect("reads the bytes of a pdf", () =>
    Effect.gen(function* () {
      const result = yield* fetchLinkPage("https://example.com/paper.pdf");

      expect(result.kind).toBe("pdf");
      expect(result.html).toBeUndefined();
      expect(new TextDecoder().decode(result.bytes)).toBe("%PDF-1.7");
    }).pipe(Effect.provide(testLayer([], () => ({ body: "%PDF-1.7", headers: PDF_HEADERS })))),
  );

  it.effect("refuses a pdf that passes the cap", () =>
    Effect.gen(function* () {
      const exit = yield* fetchLinkPage("https://example.com/paper.pdf").pipe(Effect.exit);

      expect(failureOf(exit)).toMatchObject({
        _tag: "LinkTooLargeError",
        limitBytes: LINK_PDF_MAX_BYTES,
      });
    }).pipe(
      Effect.provide(
        testLayer([], () => ({ body: "a".repeat(LINK_PDF_MAX_BYTES + 1), headers: PDF_HEADERS })),
      ),
    ),
  );

  it.effect("describes any other content type without reading it", () =>
    Effect.gen(function* () {
      const result = yield* fetchLinkPage("https://example.com/a.zip");

      expect(result).toStrictEqual({
        contentType: "application/zip",
        finalUrl: "https://example.com/a.zip",
        kind: "other",
        truncated: false,
      });
    }).pipe(
      Effect.provide(
        testLayer([], () => ({ body: "PK", headers: { "content-type": "application/zip" } })),
      ),
    ),
  );

  it.effect("runs the guard again on every redirect target", () => {
    const calls: string[] = [];

    return Effect.gen(function* () {
      const exit = yield* fetchLinkPage("https://example.com/a").pipe(Effect.exit);

      expect(failureOf(exit)).toMatchObject({ _tag: "LinkBlockedError", host: "internal.test" });
      expect(calls).toStrictEqual(["https://example.com/a"]);
    }).pipe(
      Effect.provide(
        testLayer(
          calls,
          () => ({ status: 302, headers: { location: "https://internal.test/secret" } }),
          { ...PUBLIC_HOSTS, "internal.test": ["10.0.0.5"] },
        ),
      ),
    );
  });

  it.effect("follows a relative redirect within the hop budget", () => {
    const calls: string[] = [];

    return Effect.gen(function* () {
      const result = yield* fetchLinkPage("https://example.com/a");

      expect(result.finalUrl).toBe("https://example.com/b");
      expect(calls).toStrictEqual(["https://example.com/a", "https://example.com/b"]);
    }).pipe(
      Effect.provide(
        testLayer(calls, (url) =>
          url.endsWith("/a") ? { status: 301, headers: { location: "/b" } } : { body: PAGE },
        ),
      ),
    );
  });

  it.effect("gives up after three hops", () => {
    const calls: string[] = [];

    return Effect.gen(function* () {
      const exit = yield* fetchLinkPage("https://example.com/0").pipe(Effect.exit);

      expect(failureOf(exit)).toMatchObject({
        _tag: "LinkUpstreamStatusError",
        host: "example.com",
        status: 307,
      });
      expect(calls).toHaveLength(4);
    }).pipe(
      Effect.provide(
        testLayer(calls, (url) => ({
          status: 307,
          headers: { location: `/${Number(url.slice(url.lastIndexOf("/") + 1)) + 1}` },
        })),
      ),
    );
  });

  it.effect("reports a redirect without a location as an upstream status", () =>
    Effect.gen(function* () {
      const exit = yield* fetchLinkPage("https://example.com/a").pipe(Effect.exit);

      expect(failureOf(exit)).toMatchObject({ _tag: "LinkUpstreamStatusError", status: 302 });
    }).pipe(Effect.provide(testLayer([], () => ({ status: 302, headers: {} })))),
  );

  it.effect("reports a non-success status", () =>
    Effect.gen(function* () {
      const exit = yield* fetchLinkPage("https://example.com/a").pipe(Effect.exit);

      expect(failureOf(exit)).toMatchObject({ _tag: "LinkUpstreamStatusError", status: 404 });
    }).pipe(Effect.provide(testLayer([], () => ({ status: 404 })))),
  );

  it.effect("reads the head of a body that passes the cap and stops there", () => {
    const pulled: number[] = [];

    return Effect.gen(function* () {
      const result = yield* fetchLinkPage("https://example.com/a");

      expect(result.truncated).toBe(true);
      expect(metaOf(result)).toMatchObject({ title: "A page", description: "About the page" });
      expect(pulled).toStrictEqual([0, 1]);
    }).pipe(
      Effect.provide(testLayer([], () => ({ body: streamedBody(pulled, OVERSIZED_CHUNKS) }))),
    );
  });

  it.effect("reads a body that sits exactly on the cap", () =>
    Effect.gen(function* () {
      const result = yield* fetchLinkPage("https://example.com/a");

      expect(metaOf(result).title).toBe("A page");
    }).pipe(Effect.provide(testLayer([], () => ({ body: PAGE.padEnd(LINK_HTML_MAX_BYTES, "a") })))),
  );

  it.effect("decodes a body the cap cuts mid character", () =>
    Effect.gen(function* () {
      const result = yield* fetchLinkPage("https://example.com/a");

      expect(metaOf(result).title).toBe("A page");
    }).pipe(
      Effect.provide(
        testLayer([], () => ({
          body: `${PAGE.padEnd(LINK_HTML_MAX_BYTES - 1, "a")}${"é".repeat(2048)}`,
        })),
      ),
    ),
  );

  it.effect("refuses an address it cannot fetch", () =>
    Effect.gen(function* () {
      const exit = yield* fetchLinkPage("ftp://example.com/a").pipe(Effect.exit);

      expect(failureOf(exit)).toMatchObject({ _tag: "LinkInvalidUrlError" });
    }).pipe(Effect.provide(testLayer([], () => ({ body: PAGE })))),
  );

  it.effect("gives up on a host that never answers", () =>
    Effect.gen(function* () {
      const fiber = yield* fetchLinkPage("https://example.com/a").pipe(
        Effect.exit,
        Effect.provide(testLayer([], () => undefined)),
        Effect.fork,
      );

      yield* TestClock.adjust(Duration.seconds(9));

      expect(failureOf(yield* Fiber.join(fiber))).toMatchObject({
        _tag: "LinkTimeoutError",
        host: "example.com",
      });
    }),
  );
});

describe("pinned link fetches", () => {
  it.effect("connects each hop to the addresses its guard validated, never a later answer", () => {
    const lookups: string[] = [];
    const connections: Array<{ readonly url: string; readonly addresses: ReadonlyArray<string> }> =
      [];
    const answers: Readonly<Record<string, ReadonlyArray<ReadonlyArray<string>>>> = {
      "example.com": [["93.184.216.34"], ["10.0.0.1"]],
      "cdn.example.com": [["93.184.216.35"], ["127.0.0.1"]],
    };
    const rebinding = Layer.succeed(
      LinkDnsResolver,
      LinkDnsResolver.make({
        lookup: (hostname) => {
          const answer = answers[hostname]?.[lookups.filter((seen) => seen === hostname).length];

          lookups.push(hostname);

          return Effect.succeed([...(answer ?? [])]);
        },
      }),
    );
    const recordingPins = Layer.succeed(
      PinnedFetch,
      PinnedFetch.make({
        to: (addresses) =>
          Object.assign(
            (input: string | URL | Request) => {
              const url = String(input);

              connections.push({ url, addresses });

              return Promise.resolve(
                url.endsWith("/a")
                  ? new Response(null, {
                      status: 302,
                      headers: { location: "https://cdn.example.com/b" },
                    })
                  : new Response(PAGE, { headers: HTML_HEADERS }),
              );
            },
            { preconnect: () => undefined },
          ),
      }),
    );

    return Effect.gen(function* () {
      const result = yield* fetchLinkPage("https://example.com/a");

      expect(result.finalUrl).toBe("https://cdn.example.com/b");
      expect(lookups).toEqual(["example.com", "cdn.example.com"]);
      expect(connections).toEqual([
        { url: "https://example.com/a", addresses: ["93.184.216.34"] },
        { url: "https://cdn.example.com/b", addresses: ["93.184.216.35"] },
      ]);
    }).pipe(
      Effect.provide(Layer.mergeAll(FetchHttpClient.layer, rebinding, recordingPins)),
      Effect.provideService(FetchHttpClient.RequestInit, { redirect: "manual" }),
    );
  });
});

describe("fetchLinkImage", () => {
  it.effect("reads the bytes of a reachable image", () =>
    Effect.gen(function* () {
      const result = yield* fetchLinkImage("https://cdn.example.com/one.png", {
        maxBytes: IMAGE_MAX_BYTES,
      });

      expect(result.contentType).toBe("image/png");
      expect(new TextDecoder().decode(result.bytes)).toBe("png-bytes");
    }).pipe(
      Effect.provide(
        testLayer([], () => ({ body: "png-bytes", headers: { "content-type": "image/png" } })),
      ),
    ),
  );

  it.effect("refuses an image that passes the cap", () =>
    Effect.gen(function* () {
      const exit = yield* fetchLinkImage("https://cdn.example.com/one.png", {
        maxBytes: IMAGE_MAX_BYTES,
      }).pipe(Effect.exit);

      expect(failureOf(exit)).toMatchObject({
        _tag: "LinkTooLargeError",
        limitBytes: IMAGE_MAX_BYTES,
      });
    }).pipe(
      Effect.provide(
        testLayer([], () => ({
          body: "a".repeat(IMAGE_MAX_BYTES + 1),
          headers: { "content-type": "image/png" },
        })),
      ),
    ),
  );

  it.effect("refuses an answer that is not an image", () =>
    Effect.gen(function* () {
      const exit = yield* fetchLinkImage("https://cdn.example.com/one.png", {
        maxBytes: IMAGE_MAX_BYTES,
      }).pipe(Effect.exit);

      expect(failureOf(exit)).toMatchObject({
        _tag: "LinkNotHtmlError",
        contentType: "text/html; charset=utf-8",
      });
    }).pipe(Effect.provide(testLayer([], () => ({ body: PAGE })))),
  );
});
