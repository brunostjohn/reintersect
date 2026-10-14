import type { PublicLinkWire } from "$lib/publicLinks/types";
import { HttpClient, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Fiber, TestClock } from "effect";
import { vi } from "vitest";
import { PUBLIC_CHAT_STORY_FIXTURES } from "$lib/publicLinks/publicChatStoryFixture";
import { loadEmbedImages } from "./embedImages";

vi.mock("$env/static/private", () => ({ APP_DEPLOYMENT_ENV: "", CI: "", VERCEL: "" }));

const BACKEND = "http://127.0.0.1:20200";

const LOGO = "https://cdn.example.com/logos/acme.png";

const AVATAR = "/connect/avatar/actor_theo/key";

const PNG = { "content-type": "image/png" };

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

const { message } = PUBLIC_CHAT_STORY_FIXTURES;

const sharedBy = (avatarUrl: string | null): PublicLinkWire => ({
  ...message,
  workspace: { ...message.workspace, logoUrl: LOGO },
  payload: {
    ...message.payload,
    message: {
      ...message.payload.message,
      author: { ...message.payload.message.author, avatarUrl },
    },
  },
});

describe("loadEmbedImages", () => {
  it.effect("keeps the logo and faces that load as images, from the backend when relative", () =>
    Effect.gen(function* () {
      const { requested, client } = serving(
        new Map([
          [LOGO, Effect.succeed(new Response("png", { headers: PNG }))],
          [`${BACKEND}${AVATAR}`, Effect.succeed(new Response("png", { headers: PNG }))],
        ]),
      );

      const loaded = yield* loadEmbedImages({ _tag: "Ready", link: sharedBy(AVATAR) }).pipe(
        Effect.provideService(HttpClient.HttpClient, client),
        withStackBackend,
      );

      expect(loaded).toEqual([LOGO, AVATAR]);
      expect(new Set(requested)).toEqual(new Set([LOGO, `${BACKEND}${AVATAR}`]));
    }),
  );

  it.effect("drops an image that isn't an image or doesn't answer in time", () =>
    Effect.gen(function* () {
      const page = "https://cdn.example.com/avatars/theo.png";
      const { client } = serving(
        new Map([
          [
            LOGO,
            Effect.succeed(new Response("<html>", { headers: { "content-type": "text/html" } })),
          ],
          [page, Effect.never],
        ]),
      );

      const fiber = yield* Effect.fork(
        loadEmbedImages({ _tag: "Ready", link: sharedBy(page) }).pipe(
          Effect.provideService(HttpClient.HttpClient, client),
          withStackBackend,
        ),
      );

      yield* TestClock.adjust("2 seconds");

      expect(yield* Fiber.join(fiber)).toEqual([]);
    }),
  );

  it.effect("drops a logo the CDN doesn't have", () =>
    Effect.gen(function* () {
      const { requested, client } = serving(new Map());

      const loaded = yield* loadEmbedImages({ _tag: "Ready", link: sharedBy(null) }).pipe(
        Effect.provideService(HttpClient.HttpClient, client),
        withStackBackend,
      );

      expect(loaded).toEqual([]);
      expect(requested).toEqual([LOGO]);
    }),
  );

  it.effect("asks for nothing when the link didn't load", () =>
    Effect.gen(function* () {
      const { requested, client } = serving(new Map());

      const loaded = yield* loadEmbedImages({ _tag: "Missing" }).pipe(
        Effect.provideService(HttpClient.HttpClient, client),
        withStackBackend,
      );

      expect(loaded).toEqual([]);
      expect(requested).toEqual([]);
    }),
  );
});
