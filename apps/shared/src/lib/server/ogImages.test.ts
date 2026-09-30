import { HttpClient, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Encoding, Fiber, Option, TestClock } from "effect";
import { loadOgCardImages, ogImageDataUri, ogImageUrl } from "./ogImages";

const APOLLO = "https://apollo.example.com";

const JPEG = Uint8Array.of(
  ...[0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10],
  ...new Uint8Array(14),
  ...[0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x80, 0x00, 0x80],
);

const PNG = Uint8Array.of(
  ...[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  ...new Uint8Array(16),
);

const WEBP = Uint8Array.of(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50);

describe("ogImageUrl", () => {
  it.each([
    {
      case: "the 128px JPEG rung of a transformed image",
      origin: Option.some(APOLLO),
      source: { image: "avatars/ada.png", imageTransformedAt: 1 },
      url: `${APOLLO}/avatars/ada.png__v/w128.jpeg`,
    },
    {
      case: "the original of an image the pipeline hasn't transformed",
      origin: Option.some(APOLLO),
      source: { image: "avatars/ada.png", imageTransformedAt: null },
      url: `${APOLLO}/avatars/ada.png`,
    },
    {
      case: "an external image as it is",
      origin: Option.some(APOLLO),
      source: { image: "https://images.example.com/ada.jpg", imageTransformedAt: 1 },
      url: "https://images.example.com/ada.jpg",
    },
    {
      case: "an absolute image without an image origin",
      origin: Option.none(),
      source: { image: "https://images.example.com/ada.jpg", imageTransformedAt: null },
      url: "https://images.example.com/ada.jpg",
    },
  ])("resolves $case", ({ origin, source, url }) => {
    expect(ogImageUrl(origin, source)).toEqual(Option.some(url));
  });

  it("has no URL for a stored key without an image origin, or for no image", () => {
    expect(ogImageUrl(Option.none(), { image: "avatars/ada.png", imageTransformedAt: 1 })).toEqual(
      Option.none(),
    );
    expect(ogImageUrl(Option.some(APOLLO), { image: null, imageTransformedAt: null })).toEqual(
      Option.none(),
    );
  });
});

describe("ogImageDataUri", () => {
  it("embeds the PNGs and JPEGs Satori and Resvg can draw", () => {
    expect(ogImageDataUri(PNG)).toEqual(
      Option.some(`data:image/png;base64,${Encoding.encodeBase64(PNG)}`),
    );
    expect(ogImageDataUri(JPEG)).toEqual(
      Option.some(`data:image/jpeg;base64,${Encoding.encodeBase64(JPEG)}`),
    );
  });

  it("refuses WebP, truncated JPEGs and anything else", () => {
    expect(ogImageDataUri(WEBP)).toEqual(Option.none());
    expect(ogImageDataUri(JPEG.subarray(0, 24))).toEqual(Option.none());
    expect(ogImageDataUri(Uint8Array.of(1, 2, 3))).toEqual(Option.none());
  });
});

describe("loadOgCardImages", () => {
  const people = [
    { id: "ada", image: "avatars/ada.png", imageTransformedAt: 1 },
    { id: "sam", image: "avatars/sam.png", imageTransformedAt: 1 },
    { id: "priya", image: "https://images.example.com/priya.webp", imageTransformedAt: null },
    { id: "lin", image: null, imageTransformedAt: null },
  ];
  const logo = { image: "logos/acme.png", imageTransformedAt: null };
  const responses = new Map([
    [`${APOLLO}/avatars/ada.png__v/w128.jpeg`, Effect.succeed(new Response(JPEG))],
    ["https://images.example.com/priya.webp", Effect.succeed(new Response(WEBP))],
    [`${APOLLO}/logos/acme.png`, Effect.never],
  ]);
  const fakeClient = HttpClient.make((request) =>
    Effect.map(
      responses.get(request.url) ?? Effect.succeed(new Response(null, { status: 404 })),
      (response) => HttpClientResponse.fromWeb(request, response),
    ),
  );

  it.effect("keeps the photos that load and falls back for every one that doesn't", () =>
    Effect.gen(function* () {
      const fiber = yield* Effect.fork(
        loadOgCardImages({ people, logo }).pipe(
          Effect.provideService(HttpClient.HttpClient, fakeClient),
          Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["APOLLO_ORIGIN", APOLLO]]))),
        ),
      );

      yield* TestClock.adjust("3 seconds");

      expect(yield* Fiber.join(fiber)).toEqual({
        photos: new Map([["ada", `data:image/jpeg;base64,${Encoding.encodeBase64(JPEG)}`]]),
        logo: null,
      });
    }),
  );
});
