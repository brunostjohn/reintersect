import { HttpClient, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  cachePublicRecapAccess,
  cachePublicRecapChrome,
  hashSecret,
  PublicRecapQueries,
  publicRecapChromeKey,
  publicRecapTokenKey,
  publicRsvpInviteKey,
  publicRsvpPathsKey,
  trackedPublicRecapTokens,
  trackPublicRecapPath,
} from "@reintersect/effect/calls";
import {
  observeRedisPublications,
  PUBLIC_RECAP_CHROME_FIXTURE,
  RedisTestLayer,
  runRedisCommand,
} from "@reintersect/effect/test";
import { shareUrl } from "@reintersect/effect/utils";
import {
  ConfigProvider,
  Duration,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  TestClock,
  TestServices,
} from "effect";
import { RevalidatePublicRecaps } from "#jobs/revalidatePublicRecaps";

const CALL_ID = "call-revalidate";
const BYPASS_TOKEN = "b".repeat(32);
const LIVE_TOKEN = "L".repeat(43);
const REVOKED_TOKEN = "R".repeat(43);

interface SentRequest {
  readonly method: string;
  readonly url: string;
  readonly bypass: string | undefined;
}

const shareApp = (status: (url: string, attempt: number) => number) => {
  const sent: SentRequest[] = [];
  const steps: string[] = [];
  const statusQueries = Layer.succeed(PublicRecapQueries, {
    callProcessingStatus: () =>
      Effect.sync(() => {
        steps.push("status");

        return [{ processingStatus: "ready" }];
      }),
  } as never);
  const client = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) => {
      const attempt = sent.filter(({ url }) => url === request.url).length;

      steps.push("revalidate");
      sent.push({
        method: request.method,
        url: request.url,
        bypass: request.headers["x-prerender-revalidate"],
      });

      return Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          new Response(null, { status: status(request.url, attempt) }),
        ),
      );
    }),
  );

  return { layer: Layer.merge(client, statusQueries), sent, steps };
};

const READY_EVENT = {
  channel: `recap:events:${CALL_ID}`,
  message: JSON.stringify({ processingStatus: "ready" }),
};

const config = (entries: ReadonlyArray<readonly [string, string]>) =>
  ConfigProvider.fromMap(new Map(entries));

const withShareApp =
  (app: ReturnType<typeof shareApp>, provider: ConfigProvider.ConfigProvider) =>
  <A, E, R>(self: Effect.Effect<A, E, R>) =>
    self.pipe(
      Effect.withConfigProvider(provider),
      Effect.provide(Layer.merge(RedisTestLayer, app.layer)),
    );

const WITH_BYPASS = config([["SHARED_ISR_BYPASS_TOKEN", BYPASS_TOKEN]]);

const seedTrackedRecap = Effect.gen(function* () {
  yield* cachePublicRecapChrome({ callId: CALL_ID, chrome: PUBLIC_RECAP_CHROME_FIXTURE });
  yield* Effect.forEach([LIVE_TOKEN, REVOKED_TOKEN], (token) =>
    Effect.zipRight(
      trackPublicRecapPath({ callId: CALL_ID, token }),
      cachePublicRecapAccess({
        tokenHash: hashSecret(token),
        access: { _tag: "share", callId: CALL_ID },
        ttl: Duration.hours(2),
      }),
    ),
  );
});

const cachedKeyCount = runRedisCommand((redis) =>
  redis.exists(
    publicRecapChromeKey(CALL_ID),
    publicRecapTokenKey(hashSecret(LIVE_TOKEN)),
    publicRecapTokenKey(hashSecret(REVOKED_TOKEN)),
  ),
);

const pathsOf = (token: string) => [
  `${shareUrl}/call/${token}`,
  `${shareUrl}/call/${token}/__data.json`,
  `${shareUrl}/call/${token}/og.png`,
];

describe("RevalidatePublicRecaps", () => {
  it.effect("evicts the cache and revalidates every tracked path with the bypass header", () => {
    const app = shareApp((url) => (url.includes(REVOKED_TOKEN) ? 404 : 200));

    return Effect.gen(function* () {
      yield* seedTrackedRecap;

      const { publications } = yield* observeRedisPublications({
        operation: RevalidatePublicRecaps.run({ callIds: [CALL_ID] }, Option.none()),
      });

      expect(publications).toStrictEqual([READY_EVENT]);
      expect(app.steps.at(-1)).toBe("status");
      expect(app.steps.filter((step) => step === "revalidate")).toHaveLength(6);
      expect([...app.sent].sort((a, b) => a.url.localeCompare(b.url))).toStrictEqual(
        [...pathsOf(LIVE_TOKEN), ...pathsOf(REVOKED_TOKEN)]
          .sort()
          .map((url) => ({ method: "GET", url, bypass: BYPASS_TOKEN })),
      );
      expect(yield* cachedKeyCount).toBe(0);
      expect(yield* trackedPublicRecapTokens(CALL_ID)).toStrictEqual([LIVE_TOKEN]);
    }).pipe(withShareApp(app, WITH_BYPASS));
  });

  it.effect("still evicts but sends nothing without a bypass token", () => {
    const app = shareApp(() => 200);

    return Effect.gen(function* () {
      yield* seedTrackedRecap;

      const { publications } = yield* observeRedisPublications({
        operation: RevalidatePublicRecaps.run({ callIds: [CALL_ID] }, Option.none()),
      });

      expect(app.sent).toStrictEqual([]);
      expect(yield* cachedKeyCount).toBe(0);
      expect(publications).toStrictEqual([READY_EVENT]);
    }).pipe(withShareApp(app, config([])));
  });

  it.effect("retries a failing share app a bounded number of times and still publishes", () => {
    const app = shareApp(() => 503);

    return Effect.gen(function* () {
      yield* trackPublicRecapPath({ callId: CALL_ID, token: LIVE_TOKEN });

      const fiber = yield* RevalidatePublicRecaps.run({ callIds: [CALL_ID] }, Option.none()).pipe(
        Effect.fork,
      );

      const ended = yield* TestClock.adjust(Duration.seconds(1)).pipe(
        Effect.zipRight(TestServices.provideLive(Effect.sleep(Duration.millis(20)))),
        Effect.zipRight(Fiber.poll(fiber)),
        Effect.repeat({ until: Option.isSome, times: 60 }),
      );

      expect(Option.isSome(ended)).toBe(true);
      yield* Fiber.join(fiber);

      expect(app.sent.filter(({ url }) => url === `${shareUrl}/call/${LIVE_TOKEN}`)).toHaveLength(
        3,
      );
      expect(yield* trackedPublicRecapTokens(CALL_ID)).toStrictEqual([LIVE_TOKEN]);
      expect(app.steps.at(-1)).toBe("status");
    }).pipe(withShareApp(app, WITH_BYPASS));
  });

  it.effect("revalidates every tracked invite page and forgets one that is gone", () => {
    const openInvite = "I".repeat(43);
    const goneInvite = "G".repeat(43);
    const app = shareApp((url) => (url.includes(goneInvite) ? 404 : 200));

    return Effect.gen(function* () {
      yield* runRedisCommand((redis) =>
        Promise.all([
          redis.sadd(publicRsvpPathsKey(CALL_ID), openInvite, goneInvite),
          redis.set(publicRsvpInviteKey(hashSecret(openInvite)), "{}"),
          redis.set(publicRsvpInviteKey(hashSecret(goneInvite)), "{}"),
        ]),
      );

      yield* RevalidatePublicRecaps.run({ callIds: [CALL_ID] }, Option.none());

      const [cached, tracked] = yield* runRedisCommand((redis) =>
        Promise.all([
          redis.exists(
            publicRsvpInviteKey(hashSecret(openInvite)),
            publicRsvpInviteKey(hashSecret(goneInvite)),
          ),
          redis.smembers(publicRsvpPathsKey(CALL_ID)),
        ]),
      );

      expect([...app.sent].sort((a, b) => a.url.localeCompare(b.url))).toStrictEqual(
        [goneInvite, openInvite]
          .flatMap((token) => [
            `${shareUrl}/rsvp/${token}`,
            `${shareUrl}/rsvp/${token}/__data.json`,
            `${shareUrl}/rsvp/${token}/og.png`,
          ])
          .sort()
          .map((url) => ({ method: "GET", url, bypass: BYPASS_TOKEN })),
      );
      expect(cached).toBe(0);
      expect(tracked).toStrictEqual([openInvite]);
    }).pipe(withShareApp(app, WITH_BYPASS));
  });

  it.effect("refuses a bypass token shorter than 32 characters", () => {
    const app = shareApp(() => 200);

    return Effect.gen(function* () {
      yield* trackPublicRecapPath({ callId: CALL_ID, token: LIVE_TOKEN });

      const exit = yield* Effect.exit(
        RevalidatePublicRecaps.run({ callIds: [CALL_ID] }, Option.none()),
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(app.sent).toStrictEqual([]);
    }).pipe(withShareApp(app, config([["SHARED_ISR_BYPASS_TOKEN", "short"]])));
  });
});
