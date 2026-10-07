import { HttpClient, HttpClientResponse } from "@effect/platform";
import { it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { expect } from "vitest";
import { registerGifShare, searchGifs } from "./klipy";
import { GifUnavailable } from "./types";

const GIF = {
  id: 123,
  slug: "hello",
  title: "Hello",
  type: "gif",
  file: {
    hd: { gif: { url: "https://static.klipy.com/hello.gif?token=keep", width: 400, height: 300 } },
    sm: { gif: { url: "https://static2.klipy.com/small.gif", width: 200, height: 150 } },
  },
};

const response = { result: true, data: { data: [GIF], current_page: 2, has_next: true } };

it.effect("preserves provider order and URLs and requests the next search page", () =>
  Effect.gen(function* () {
    const result = yield* searchGifs({ apiKey: "test", query: " hello ", page: 2 }).pipe(
      Effect.provideService(
        HttpClient.HttpClient,
        HttpClient.make((request) => {
          expect(request.url).toBe("https://api.klipy.com/api/v1/test/gifs/search");
          expect(Object.fromEntries(request.urlParams)).toMatchObject({
            q: "hello",
            page: "2",
            content_filter: "high",
            format_filter: "gif",
          });
          return Effect.succeed(HttpClientResponse.fromWeb(request, Response.json(response)));
        }),
      ),
    );
    expect(result).toEqual(response.data);
  }),
);

it.effect("uses trending for blank search", () =>
  searchGifs({ apiKey: "test", query: " ", page: 1 }).pipe(
    Effect.provideService(
      HttpClient.HttpClient,
      HttpClient.make((request) => {
        expect(request.url).toContain("/gifs/trending");
        expect(Object.fromEntries(request.urlParams)).not.toHaveProperty("q");
        return Effect.succeed(HttpClientResponse.fromWeb(request, Response.json(response)));
      }),
    ),
  ),
);

it.effect.each([
  Response.json({ result: false }),
  Response.json({}, { status: 429 }),
  Response.json({
    ...response,
    data: {
      ...response.data,
      data: [
        {
          ...GIF,
          file: { ...GIF.file, hd: { gif: { ...GIF.file.hd.gif, url: "javascript:alert(1)" } } },
        },
      ],
    },
  }),
])("returns a safe failure for rejected or invalid responses", (reply) =>
  Effect.gen(function* () {
    const exit = yield* searchGifs({ apiKey: "test", query: "", page: 1 }).pipe(
      Effect.provideService(
        HttpClient.HttpClient,
        HttpClient.make((request) => Effect.succeed(HttpClientResponse.fromWeb(request, reply))),
      ),
      Effect.exit,
    );
    expect(exit).toEqual(Exit.fail(new GifUnavailable()));
  }),
);

it.effect("share reporting is a single non-blocking attempt", () =>
  registerGifShare({ apiKey: "test", slug: "hello", query: "hello" }).pipe(
    Effect.provideService(
      HttpClient.HttpClient,
      HttpClient.make((request) => {
        expect(request.method).toBe("POST");
        expect(request.url).toBe("https://api.klipy.com/api/v1/test/gifs/share/hello");
        return Effect.succeed(
          HttpClientResponse.fromWeb(request, Response.json({}, { status: 503 })),
        );
      }),
    ),
  ),
);
