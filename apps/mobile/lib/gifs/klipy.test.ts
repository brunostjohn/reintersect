/// <reference types="jest" />

import type { HttpClientRequest } from "@effect/platform";
import { HttpClient, HttpClientResponse } from "@effect/platform";
import { Effect, Exit } from "effect";
import { isKlipyRequest, registerGifShare, searchGifs } from "./klipy";
import { GifUnavailable } from "./types";

jest.mock("msgpackr", () => ({}));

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

const page = { result: true, data: { data: [GIF], current_page: 2, has_next: true } };

const replyWith = (
  reply: Response,
  inspect: (request: HttpClientRequest.HttpClientRequest) => void = () => undefined,
) =>
  HttpClient.make((request) => {
    inspect(request);
    return Effect.succeed(HttpClientResponse.fromWeb(request, reply));
  });

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { headers: { "content-type": "application/json" }, status });

it("searches with the provider params and keeps provider order", async () => {
  const seen: HttpClientRequest.HttpClientRequest[] = [];
  const result = await searchGifs({ apiKey: "test", query: " hello ", page: 2 }).pipe(
    Effect.provideService(
      HttpClient.HttpClient,
      replyWith(json(page), (request) => seen.push(request)),
    ),
    Effect.runPromise,
  );

  expect(result).toEqual(page.data);
  expect(seen[0]?.url).toBe("https://api.klipy.com/api/v1/test/gifs/search");
  expect(Object.fromEntries(seen[0]?.urlParams ?? [])).toMatchObject({
    q: "hello",
    page: "2",
    content_filter: "high",
    format_filter: "gif",
  });
});

it("uses trending for a blank search", async () => {
  const seen: HttpClientRequest.HttpClientRequest[] = [];
  await searchGifs({ apiKey: "test", query: " ", page: 1 }).pipe(
    Effect.provideService(
      HttpClient.HttpClient,
      replyWith(json(page), (request) => seen.push(request)),
    ),
    Effect.runPromise,
  );

  expect(seen[0]?.url).toContain("/gifs/trending");
  expect(Object.fromEntries(seen[0]?.urlParams ?? [])).not.toHaveProperty("q");
});

it.each([
  ["a missing key", "", json(page)],
  ["a rejected result", "test", json({ result: false })],
  ["a rate limit", "test", json({}, 429)],
  [
    "a non-KLIPY media URL",
    "test",
    json({
      ...page,
      data: {
        ...page.data,
        data: [{ ...GIF, file: { ...GIF.file, hd: { gif: { ...GIF.file.hd.gif, url: "x:y" } } } }],
      },
    }),
  ],
])("fails safely on %s", async (_, apiKey, reply) => {
  const exit = await searchGifs({ apiKey, query: "", page: 1 }).pipe(
    Effect.provideService(HttpClient.HttpClient, replyWith(reply)),
    Effect.exit,
    Effect.runPromise,
  );

  expect(exit).toEqual(Exit.fail(new GifUnavailable()));
});

it("reports a share once and swallows provider failures", async () => {
  const seen: HttpClientRequest.HttpClientRequest[] = [];
  await registerGifShare({ apiKey: "test", slug: "hello", query: "hello" }).pipe(
    Effect.provideService(
      HttpClient.HttpClient,
      replyWith(json({}, 503), (request) => seen.push(request)),
    ),
    Effect.runPromise,
  );

  expect(seen.map((request) => [request.method, request.url])).toEqual([
    ["POST", "https://api.klipy.com/api/v1/test/gifs/share/hello"],
  ]);
});

it("matches only KLIPY API requests", () => {
  expect(isKlipyRequest("https://api.klipy.com/api/v1/key/gifs/search?q=private")).toBe(true);
  expect(isKlipyRequest("https://api.klipy.com.evil.test/search")).toBe(false);
  expect(isKlipyRequest("https://static.klipy.com/hello.gif")).toBe(false);
  expect(isKlipyRequest(undefined)).toBe(false);
});
