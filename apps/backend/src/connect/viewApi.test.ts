import type { PrismaService } from "@reintersect/database";
import type { AnalyticsService, Mux, S3Service } from "@reintersect/effect/services";
import { RateLimiter } from "@effect/experimental";
import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID } from "@reintersect/database/seedIds";
import { Context, Effect, Layer } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { ConnectViewApi } from "#api";
import { ConnectViewApiLive } from "./viewApi";
import { minutesAfterBase, seedConnection, seedPost } from "./viewTestFixtures";

const SLACK_SLUG_POST_ID =
  "qa-run-the-nightly-export-to-s3-failed-twice-this-week-with-a-timeout-on-the-a554fe3x";

const ViewTestApi = HttpApi.make("Api").add(ConnectViewApi);

const createTestLayer = () =>
  Layer.mergeAll(
    createServerTestLayer({ seed: true }),
    RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
  );

const makeViewClient = Effect.gen(function* () {
  const services = yield* Effect.context<
    AnalyticsService | Mux | PrismaService | RateLimiter.RateLimiter | S3Service
  >();

  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    HttpLayerRouter.addHttpApi(ViewTestApi).pipe(
      Layer.provide(ConnectViewApiLive),
      Layer.provide(
        Layer.mergeAll(
          Layer.succeedContext(
            services as Context.Context<Layer.Layer.Context<typeof ConnectViewApiLive>>,
          ),
          HttpServer.layerContext,
        ),
      ),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return (path: string) =>
    Effect.promise(() => handler(new Request(`http://localhost${path}`), Context.empty()));
});

describe("connect view HTTP paths", () => {
  it.scoped(
    "opens a conversation whose Slack slug id is longer than 64 characters",
    Effect.fn(function* () {
      const get = yield* makeViewClient;

      const { teamId, connectionId, key } = yield* seedConnection;

      yield* seedPost({
        id: SLACK_SLUG_POST_ID,
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Nightly export failed twice",
        createdAt: minutesAfterBase(0),
      });

      const base = `/connect/view/${connectionId}/${key}/conversations`;
      const conversation = yield* get(`${base}/${SLACK_SLUG_POST_ID}`);
      const replies = yield* get(`${base}/${SLACK_SLUG_POST_ID}/replies`);
      const around = yield* get(`${base}?around=${SLACK_SLUG_POST_ID}`);
      const older = yield* get(
        `${base}?cursor=1790000000000.${SLACK_SLUG_POST_ID}&direction=older`,
      );

      expect(SLACK_SLUG_POST_ID.length).toBeGreaterThan(64);
      expect(conversation.status).toBe(200);
      expect(yield* Effect.promise(() => conversation.json())).toMatchObject({
        id: SLACK_SLUG_POST_ID,
      });
      expect(replies.status).toBe(200);
      expect(around.status).toBe(200);
      expect(older.status).toBe(200);
    }, Effect.provide(createTestLayer())),
  );
});
