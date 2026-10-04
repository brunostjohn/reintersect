import { HttpClient, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Encoding, Fiber, TestClock } from "effect";
import { vi } from "vitest";
import { loadConnectOgImages } from "./connectOgImages";

vi.mock("$env/static/private", () => ({ APP_DEPLOYMENT_ENV: "", CI: "", VERCEL: "" }));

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

const AVATAR = "https://api.example.com/connect/avatar/actor_mara/key";

const LOGO = "https://cdn.example.com/logos/acme.png";

const WEBP_ICON = "https://avatars.slack-edge.com/sam.webp";

const SLOW_ICON = "https://avatars.slack-edge.com/slow.png";

const BACKEND = "http://127.0.0.1:20200";

const KEYED_AVATAR = "/connect/avatar/actor_dev/key";

const TOOLKIT_LOGO = "/toolkit-logo/github?v=2";

const withStackBackend = Effect.withConfigProvider(
  ConfigProvider.fromMap(new Map([["STACK_BACKEND_PORT", "20200"]])),
);

const serving = (responses: ReadonlyMap<string, Effect.Effect<Response>>) => {
  const requested: string[] = [];
  const client = HttpClient.make((request) => {
    requested.push(request.url);

    return Effect.map(
      responses.get(request.url) ?? Effect.succeed(new Response(null, { status: 404 })),
      (response) => HttpClientResponse.fromWeb(request, response),
    );
  });

  return { requested, client };
};

describe("loadConnectOgImages", () => {
  it.effect(
    "fetches each image once, keyed avatars as JPEG, and keeps only what loads in time",
    () =>
      Effect.gen(function* () {
        const { requested, client } = serving(
          new Map([
            [`${AVATAR}?f=jpeg`, Effect.succeed(new Response(JPEG))],
            [LOGO, Effect.succeed(new Response(PNG))],
            [WEBP_ICON, Effect.succeed(new Response(WEBP))],
            [SLOW_ICON, Effect.never],
          ]),
        );

        const fiber = yield* Effect.fork(
          loadConnectOgImages([
            AVATAR,
            LOGO,
            null,
            AVATAR,
            WEBP_ICON,
            SLOW_ICON,
            "https://api.example.com/missing.png",
          ]).pipe(Effect.provideService(HttpClient.HttpClient, client), withStackBackend),
        );

        yield* TestClock.adjust("3 seconds");

        expect(yield* Fiber.join(fiber)).toEqual(
          new Map([
            [AVATAR, `data:image/jpeg;base64,${Encoding.encodeBase64(JPEG)}`],
            [LOGO, `data:image/png;base64,${Encoding.encodeBase64(PNG)}`],
          ]),
        );
        expect(requested.filter((url) => url.startsWith(AVATAR))).toEqual([`${AVATAR}?f=jpeg`]);
        expect(requested).toContain(LOGO);
        expect(requested).toContain(WEBP_ICON);
      }),
  );

  it.effect("fetches backend-relative images from the backend and keeps them keyed as sent", () =>
    Effect.gen(function* () {
      const { requested, client } = serving(
        new Map([
          [`${BACKEND}${KEYED_AVATAR}?f=jpeg`, Effect.succeed(new Response(JPEG))],
          [`${BACKEND}${TOOLKIT_LOGO}`, Effect.succeed(new Response(PNG))],
        ]),
      );

      const images = yield* loadConnectOgImages([KEYED_AVATAR, TOOLKIT_LOGO]).pipe(
        Effect.provideService(HttpClient.HttpClient, client),
        withStackBackend,
      );

      expect(images).toEqual(
        new Map([
          [KEYED_AVATAR, `data:image/jpeg;base64,${Encoding.encodeBase64(JPEG)}`],
          [TOOLKIT_LOGO, `data:image/png;base64,${Encoding.encodeBase64(PNG)}`],
        ]),
      );
      expect(new Set(requested)).toEqual(
        new Set([`${BACKEND}${KEYED_AVATAR}?f=jpeg`, `${BACKEND}${TOOLKIT_LOGO}`]),
      );
    }),
  );
});
