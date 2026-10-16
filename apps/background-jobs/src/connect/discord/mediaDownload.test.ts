import type { ChatFileResource } from "#connect/chat/types";
import { HttpClient, HttpClientResponse } from "@effect/platform";
import { expect, it } from "@effect/vitest";
import { LinkFetcher } from "@reintersect/effect/services";
import { Array, Effect, Exit, Fiber, Record, Ref, TestClock, Tracer } from "effect";
import { vi } from "vitest";
import {
  DISCORD_OUTBOUND_MEDIA_MAX_BYTES,
  loadDiscordMedia,
  remoteImageUrls,
  withoutAttachedMedia,
  withoutRemoteImages,
} from "#connect/discord/media";
import { ConnectApplyRetryableError } from "#connect/types";

const file = (id: string): ChatFileResource => ({
  kind: "image",
  name: `${id}.png`,
  mimeType: "image/png",
  size: 3,
  url: `https://assets.example/${id}`,
  posterUrl: null,
  durationMs: null,
  viewerUrl: `https://viewer.example/${id}`,
});

const document = (ids: ReadonlyArray<string>) => ({
  type: "doc",
  content: Array.map(ids, (id) => ({
    type: "image",
    attrs: { id, src: "https://untrusted.example/private" },
  })),
});

it.effect("hides asset keys from HTTP traces and closes unread redirect and response bodies", () =>
  Effect.gen(function* () {
    const native = yield* Effect.tracer;

    const signals = yield* Ref.make(Array.empty<AbortSignal>());
    const span = vi.fn((...args: Parameters<Tracer.Tracer["span"]>) => native.span(...args));
    const tracer = Tracer.make({ span, context: (f, fiber) => native.context(f, fiber) });
    const client = HttpClient.make((request, _url, signal) =>
      Ref.update(signals, Array.append(signal)).pipe(
        Effect.as(
          HttpClientResponse.fromWeb(
            request,
            request.url.includes("asset-key")
              ? new Response("redirect", {
                  status: 302,
                  headers: { location: "https://storage.example/image?signature=storage-key" },
                })
              : new Response("not an image", { headers: { "content-type": "text/html" } }),
          ),
        ),
      ),
    );
    const result = yield* loadDiscordMedia({
      document: document(["allowed"]),
      files: { allowed: { ...file("allowed"), url: "https://assets.example/asset-key/image" } },
    }).pipe(
      Effect.provide(LinkFetcher.Default),
      Effect.provideService(HttpClient.HttpClient, client),
      Effect.withTracer(tracer),
      Effect.withTracerEnabled(true),
    );

    expect(result).toEqual([]);
    expect((yield* Ref.get(signals)).map(({ aborted }) => aborted)).toEqual([true, true]);
    const spans = span.mock.results
      .filter((call) => call.type === "return")
      .map(({ value }) => value);

    expect(spans.length).toBeGreaterThan(0);
    expect(spans.some(({ attributes }) => attributes.has("url.full"))).toBe(false);
    expect(spans.some(({ attributes }) => attributes.has("url.path"))).toBe(false);
    expect(spans.some(({ attributes }) => attributes.has("url.query"))).toBe(false);
  }),
);

it.effect("downloads only authorized media, deduplicates IDs and preserves unattached nodes", () =>
  Effect.gen(function* () {
    const requests = yield* Ref.make(Array.empty<string>());
    const client = HttpClient.make((request) =>
      Ref.update(requests, Array.append(request.url)).pipe(
        Effect.as(
          HttpClientResponse.fromWeb(
            request,
            new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/png" } }),
          ),
        ),
      ),
    );
    const source = document(["allowed", "private", "allowed"]);
    const result = yield* loadDiscordMedia({
      document: source,
      files: { allowed: file("allowed") },
    }).pipe(
      Effect.provide(LinkFetcher.Default),
      Effect.provideService(HttpClient.HttpClient, client),
    );

    expect(result.map(({ id }) => id)).toEqual(["allowed"]);
    expect(yield* Ref.get(requests)).toEqual(["https://assets.example/allowed"]);
    expect(withoutAttachedMedia(source, ["allowed"]).content).toEqual(
      document(["private"]).content,
    );
  }),
);

it.effect("keeps failed, empty and non-media downloads as links", () =>
  Effect.gen(function* () {
    const responses = [
      new Response(null, { status: 404 }),
      new Response("error page", { headers: { "content-type": "text/html" } }),
      new Response(null, { headers: { "content-type": "image/png" } }),
    ];
    const cursor = yield* Ref.make(0);
    const client = HttpClient.make((request) =>
      Ref.getAndUpdate(cursor, (index) => index + 1).pipe(
        Effect.map((index) =>
          HttpClientResponse.fromWeb(
            request,
            responses[index] ?? new Response(null, { status: 500 }),
          ),
        ),
      ),
    );
    const ids = ["missing", "html", "empty"];
    const result = yield* loadDiscordMedia({
      document: document(ids),
      files: Record.fromEntries(ids.map((id) => [id, file(id)])),
    }).pipe(
      Effect.provide(LinkFetcher.Default),
      Effect.provideService(HttpClient.HttpClient, client),
    );

    expect(result).toEqual([]);
  }),
);

it.effect("bounds actual cumulative bytes even when stored sizes are smaller", () =>
  Effect.gen(function* () {
    const client = HttpClient.make((request) =>
      Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          new Response(new Uint8Array(DISCORD_OUTBOUND_MEDIA_MAX_BYTES / 2 + 1), {
            headers: { "content-type": "image/png" },
          }),
        ),
      ),
    );
    const ids = ["first", "second"];
    const result = yield* loadDiscordMedia({
      document: document(ids),
      files: Record.fromEntries(ids.map((id) => [id, file(id)])),
    }).pipe(
      Effect.provide(LinkFetcher.Default),
      Effect.provideService(HttpClient.HttpClient, client),
    );

    expect(result.map(({ id }) => id)).toEqual(["first"]);
  }),
);

it.effect("limits uploads to ten and skips known oversized resources", () =>
  Effect.gen(function* () {
    const requests = yield* Ref.make(0);
    const client = HttpClient.make((request) =>
      Ref.update(requests, (count) => count + 1).pipe(
        Effect.as(
          HttpClientResponse.fromWeb(
            request,
            new Response(new Uint8Array([1]), { headers: { "content-type": "image/png" } }),
          ),
        ),
      ),
    );
    const ids = Array.range(0, 11).map(String);
    const result = yield* loadDiscordMedia({
      document: document(["large", ...ids]),
      files: {
        ...Record.fromEntries(ids.map((id) => [id, file(id)])),
        large: { ...file("large"), size: DISCORD_OUTBOUND_MEDIA_MAX_BYTES + 1 },
      },
    }).pipe(
      Effect.provide(LinkFetcher.Default),
      Effect.provideService(HttpClient.HttpClient, client),
    );

    expect(result).toHaveLength(10);
    expect(yield* Ref.get(requests)).toBe(10);
  }),
);

it.effect("retries a stalled asset download before changing the remote message", () =>
  Effect.gen(function* () {
    const client = HttpClient.make(() => Effect.never);
    const fiber = yield* loadDiscordMedia({
      document: document(["stalled"]),
      files: { stalled: file("stalled") },
    }).pipe(
      Effect.provide(LinkFetcher.Default),
      Effect.provideService(HttpClient.HttpClient, client),
      Effect.fork,
    );

    yield* TestClock.adjust("15 seconds");

    expect(yield* Fiber.await(fiber)).toEqual(
      Exit.fail(new ConnectApplyRetryableError({ code: "media_unavailable" })),
    );
  }),
);

it.effect("retries transient upstream failures", () =>
  Effect.gen(function* () {
    const client = HttpClient.make((request) =>
      Effect.succeed(HttpClientResponse.fromWeb(request, new Response(null, { status: 503 }))),
    );
    const result = yield* loadDiscordMedia({
      document: document(["unavailable"]),
      files: { unavailable: file("unavailable") },
    }).pipe(
      Effect.provide(LinkFetcher.Default),
      Effect.provideService(HttpClient.HttpClient, client),
      Effect.exit,
    );

    expect(result).toEqual(
      Exit.fail(new ConnectApplyRetryableError({ code: "media_unavailable" })),
    );
  }),
);

it.effect("retries interrupted response bodies", () =>
  Effect.gen(function* () {
    const client = HttpClient.make((request) =>
      Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          new Response(
            new ReadableStream({
              start(controller) {
                controller.error(new Error("connection interrupted"));
              },
            }),
            { headers: { "content-type": "image/png" } },
          ),
        ),
      ),
    );
    const result = yield* loadDiscordMedia({
      document: document(["interrupted"]),
      files: { interrupted: file("interrupted") },
    }).pipe(
      Effect.provide(LinkFetcher.Default),
      Effect.provideService(HttpClient.HttpClient, client),
      Effect.exit,
    );

    expect(result).toEqual(
      Exit.fail(new ConnectApplyRetryableError({ code: "media_unavailable" })),
    );
  }),
);

it("selects distinct URL images without file IDs, excludes unsafe schemes and caps candidates at ten", () => {
  const urls = Array.range(0, 10).map((n) => `https://images.example/${n}.gif`);
  const nodes = urls.map((src) => ({ type: "image", attrs: { src } }));
  const invalid = { type: "image", attrs: { src: "javascript:alert(1)" } };
  const unauthorized = { type: "image", attrs: { id: "private", src: urls[0] } };
  const source = { type: "doc", content: [invalid, unauthorized, ...nodes, nodes[0]] };
  const selected = remoteImageUrls(source);

  expect(selected).toEqual(urls.slice(0, 10));
  expect(withoutRemoteImages(source, selected).content).toEqual([invalid, unauthorized, nodes[10]]);
});

it.effect("uploads remote GIF bytes and rejects private destinations and non-images", () =>
  Effect.gen(function* () {
    const requests = yield* Ref.make(Array.empty<string>());
    const bytes = new TextEncoder().encode("GIF89a");
    const client = HttpClient.make((request) =>
      Ref.update(requests, Array.append(request.url)).pipe(
        Effect.as(
          HttpClientResponse.fromWeb(
            request,
            request.url.endsWith("html")
              ? new Response("not an image", { headers: { "content-type": "text/html" } })
              : new Response(bytes, { headers: { "content-type": "image/gif" } }),
          ),
        ),
      ),
    );
    const urls = [
      "http://127.0.0.1/private",
      "https://93.184.216.34/dance.gif",
      "https://93.184.216.34/html",
    ];
    const source = { type: "doc", content: urls.map((src) => ({ type: "image", attrs: { src } })) };
    const result = yield* loadDiscordMedia({ document: source, files: {} }).pipe(
      Effect.provide(LinkFetcher.Default),
      Effect.provideService(HttpClient.HttpClient, client),
    );

    expect(result).toHaveLength(1);
    expect(result[0]?.data).toEqual(bytes);
    expect(result[0]?.contentType).toBe("image/gif");
    expect(result[0]?.name).toMatch(/\.gif$/u);
    expect(yield* Ref.get(requests)).toEqual(urls.slice(1));
    expect(
      withoutRemoteImages(
        source,
        result.map(({ id }) => id),
      ).content,
    ).toHaveLength(2);
  }),
);

it.effect("retries transient remote GIF failures before replacing attachments", () =>
  Effect.gen(function* () {
    const client = HttpClient.make((request) =>
      Effect.succeed(HttpClientResponse.fromWeb(request, new Response(null, { status: 503 }))),
    );
    const result = yield* loadDiscordMedia({
      document: {
        type: "doc",
        content: [{ type: "image", attrs: { src: "https://93.184.216.34/dance.gif" } }],
      },
      files: {},
    }).pipe(
      Effect.provide(LinkFetcher.Default),
      Effect.provideService(HttpClient.HttpClient, client),
      Effect.exit,
    );

    expect(result).toEqual(
      Exit.fail(new ConnectApplyRetryableError({ code: "media_unavailable" })),
    );
  }),
);
