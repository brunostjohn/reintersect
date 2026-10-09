import { HttpClient, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { shareUrl } from "@reintersect/effect/utils";
import { ConfigProvider, Effect, Layer, Option } from "effect";
import { RevalidatePublicLinks } from "#jobs/revalidatePublicLinks";

const BYPASS_TOKEN = "b".repeat(32);
const POST_TOKEN = "P".repeat(43);
const CHAT_TOKEN = "C".repeat(43);

interface SentRequest {
  readonly url: string;
  readonly bypass: string | undefined;
}

const shareApp = () => {
  const sent: SentRequest[] = [];
  const layer = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) => {
      sent.push({ url: request.url, bypass: request.headers["x-prerender-revalidate"] });

      return Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          new Response(null, { status: request.url.includes(CHAT_TOKEN) ? 404 : 200 }),
        ),
      );
    }),
  );

  return { layer, sent };
};

const config = (entries: ReadonlyArray<readonly [string, string]>) =>
  ConfigProvider.fromMap(new Map(entries));

const run = RevalidatePublicLinks.run(
  {
    links: [
      { kind: "post", token: POST_TOKEN },
      { kind: "agentChat", token: CHAT_TOKEN },
    ],
  },
  Option.none(),
);

describe("RevalidatePublicLinks", () => {
  it.effect("revalidates each link's page, data, image and embed with the bypass header", () => {
    const app = shareApp();

    return Effect.gen(function* () {
      yield* run;

      expect([...app.sent].sort((a, b) => a.url.localeCompare(b.url))).toStrictEqual(
        [
          `${shareUrl}/post/${POST_TOKEN}`,
          `${shareUrl}/post/${POST_TOKEN}/__data.json`,
          `${shareUrl}/post/${POST_TOKEN}/og.png`,
          `${shareUrl}/embed/post/${POST_TOKEN}`,
          `${shareUrl}/chat/${CHAT_TOKEN}`,
          `${shareUrl}/chat/${CHAT_TOKEN}/__data.json`,
          `${shareUrl}/chat/${CHAT_TOKEN}/og.png`,
          `${shareUrl}/embed/chat/${CHAT_TOKEN}`,
        ]
          .sort()
          .map((url) => ({ url, bypass: BYPASS_TOKEN })),
      );
    }).pipe(
      Effect.withConfigProvider(config([["SHARED_ISR_BYPASS_TOKEN", BYPASS_TOKEN]])),
      Effect.provide(app.layer),
    );
  });

  it.effect("sends nothing without a bypass token", () => {
    const app = shareApp();

    return Effect.gen(function* () {
      yield* run;

      expect(app.sent).toStrictEqual([]);
    }).pipe(Effect.withConfigProvider(config([])), Effect.provide(app.layer));
  });
});
