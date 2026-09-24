import { FetchHttpClient, HttpClient, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Fiber, Option, TestClock } from "effect";
import { vi } from "vitest";
import { resolveGifImage } from "#routes/gifImage";

const TENOR_PAGE = "https://tenor.com/view/mad-rage-gif-12345";
const TENOR_IMAGE = "https://media1.tenor.com/m/mF4Ne7cI4A4AAAAC/mad-rage.gif";

describe("GIF page resolution", () => {
  it.effect("releases unread response bodies on rejection and redirects", () =>
    Effect.gen(function* () {
      for (const status of [403, 302]) {
        const fetch = vi
          .fn<typeof globalThis.fetch>()
          .mockResolvedValueOnce(
            new Response(new ReadableStream(), {
              status,
              headers: { location: TENOR_PAGE, "content-type": "text/html" },
            }),
          )
          .mockResolvedValue(
            new Response(`<meta property="og:image" content="${TENOR_IMAGE}">`, {
              headers: { "content-type": "text/html" },
            }),
          );

        const result = yield* resolveGifImage("https://tenor.com/abcd.gif").pipe(
          Effect.provide(FetchHttpClient.layer),
          Effect.provideService(FetchHttpClient.Fetch, fetch),
        );

        expect(result).toBe(status === 302 ? TENOR_IMAGE : null);
        expect(fetch).toHaveBeenCalledTimes(status === 302 ? 2 : 1);
        for (const [, init] of fetch.mock.calls) {
          expect(init?.signal?.aborted).toBe(true);
        }
      }
    }),
  );

  it.effect("returns to the pasted link after three seconds if the provider stalls", () =>
    Effect.gen(function* () {
      const pending = yield* resolveGifImage(TENOR_PAGE).pipe(
        Effect.provideService(
          HttpClient.HttpClient,
          HttpClient.make(() => Effect.never),
        ),
        Effect.fork,
      );

      yield* TestClock.adjust("3 seconds");

      expect(yield* Fiber.join(pending)).toBeNull();
    }),
  );

  it.effect("extracts animated metadata and canonicalizes the page before fetching", () =>
    Effect.gen(function* () {
      const client = HttpClient.make((request) =>
        Effect.gen(function* () {
          const init = yield* Effect.serviceOption(FetchHttpClient.RequestInit);

          expect(request.url).toBe(TENOR_PAGE);
          expect(Option.getOrThrow(init).redirect).toBe("manual");

          return HttpClientResponse.fromWeb(
            request,
            new Response(
              `<meta property="og:image" content="https://media1.tenor.com/static.png"><META content='${TENOR_IMAGE}?a=1&amp;b=2' NAME='twitter:image'>`,
              { headers: { "content-type": "text/html; charset=utf-8" } },
            ),
          );
        }),
      );

      expect(
        yield* resolveGifImage(
          "http://www.tenor.com/view/mad-rage-gif-12345?tracking=discard#x",
        ).pipe(Effect.provideService(HttpClient.HttpClient, client)),
      ).toBe(`${TENOR_IMAGE}?a=1&b=2`);
    }),
  );

  it.effect("rejects arbitrary hosts, credentials, ports, and unsupported provider paths", () =>
    Effect.gen(function* () {
      const client = HttpClient.make(() => Effect.die("Unexpected upstream request"));

      for (const input of [
        "https://localhost/image.gif",
        "https://tenor.com.evil.test/view/test",
        "https://user:password@tenor.com/view/test",
        "https://tenor.com:8080/view/test",
        "https://tenor.com/search/cats",
        "https://klipy.com/gifs/../api/private",
        "file:///view/test",
      ]) {
        expect(
          yield* resolveGifImage(input).pipe(Effect.provideService(HttpClient.HttpClient, client)),
        ).toBeNull();
      }
    }),
  );

  it.effect(
    "requests Klipy previews and prefers the animated GIF over its first WebP thumbnail",
    () =>
      Effect.gen(function* () {
        const image =
          "https://static2.klipy.com/ii/84b4c0b02782dda9051003f9e36484ec/97/99/rxT0LXEv.gif";
        const client = HttpClient.make((request) => {
          expect(request.headers["user-agent"]).toBe(
            "ReintersectBot/1.0 (+https://reintersect.com; compatible; Discordbot/2.0)",
          );

          return Effect.succeed(
            HttpClientResponse.fromWeb(
              request,
              new Response(
                `<meta property="og:image" content="https://static2.klipy.com/ii/84b4c0b02782dda9051003f9e36484ec/97/99/o4vXhrjK.webp"><meta property="og:image" content="${image}">`,
                { headers: { "content-type": "text/html" } },
              ),
            ),
          );
        });

        expect(
          yield* resolveGifImage("https://klipy.com/gifs/deal-with-57").pipe(
            Effect.provideService(HttpClient.HttpClient, client),
          ),
        ).toBe(image);
      }),
  );

  it.effect("supports provider media and refuses static thumbnails or unrelated hosts", () =>
    Effect.gen(function* () {
      for (const [page, image, expected] of [
        ["https://klipy.com/gifs/cat", "https://static.klipy.com/ii/cat.gif", true],
        [TENOR_PAGE, "https://media.tenor.com/cat.webp", true],
        [TENOR_PAGE, "https://media.tenor.com/cat.jpg", false],
        [TENOR_PAGE, "https://media.tenor.com.evil.test/cat.gif", false],
        [TENOR_PAGE, "https://localhost/cat.gif", false],
        [TENOR_PAGE, "https://user@media.tenor.com/cat.gif", false],
      ] as const) {
        const client = HttpClient.make((request) =>
          Effect.succeed(
            HttpClientResponse.fromWeb(
              request,
              new Response(`<meta content="${image}" property="og:image">`, {
                headers: { "content-type": "text/html" },
              }),
            ),
          ),
        );

        expect(
          yield* resolveGifImage(page).pipe(Effect.provideService(HttpClient.HttpClient, client)),
        ).toBe(expected ? image : null);
      }
    }),
  );

  it.effect("falls back on redirects, blocked pages, non-HTML, and oversized bodies", () =>
    Effect.gen(function* () {
      for (const response of [
        new Response(null, { status: 302, headers: { location: "https://localhost/" } }),
        new Response(null, { status: 403 }),
        new Response("not HTML", { headers: { "content-type": "application/json" } }),
        new Response("x".repeat(1024 * 1024 + 1), { headers: { "content-type": "text/html" } }),
      ]) {
        const client = HttpClient.make((request) =>
          Effect.succeed(HttpClientResponse.fromWeb(request, response)),
        );

        expect(
          yield* resolveGifImage(TENOR_PAGE).pipe(
            Effect.provideService(HttpClient.HttpClient, client),
          ),
        ).toBeNull();
      }
    }),
  );

  it.effect("follows one Tenor short-link redirect only after validating its destination", () =>
    Effect.gen(function* () {
      const client = HttpClient.make((request) =>
        Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            request.url === "https://tenor.com/abcd.gif"
              ? new Response(null, { status: 302, headers: { location: TENOR_PAGE } })
              : new Response(`<meta property="og:image" content="${TENOR_IMAGE}">`, {
                  headers: { "content-type": "text/html" },
                }),
          ),
        ),
      );

      expect(
        yield* resolveGifImage("https://tenor.com/abcd.gif").pipe(
          Effect.provideService(HttpClient.HttpClient, client),
        ),
      ).toBe(TENOR_IMAGE);
    }),
  );
});
