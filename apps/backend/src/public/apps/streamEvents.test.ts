import type { TeamVisibility } from "@reintersect/database/generatedClient";
import { RateLimiter } from "@effect/experimental";
import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ReintersectApiInvalidRequestError } from "@reintersect/api";
import { ReintersectAppStreamsApi } from "@reintersect/api/apps";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { postCounts, postCountsSelect } from "@reintersect/database/turnState";
import { Array, Effect, Layer, Schema } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { AppStreamIngest } from "#appStreams/ingest";
import { AppTokenIssuerTestLayer } from "#apps/install/testFixtures";
import { ReintersectAppInstallMiddlewareLive } from "#public/auth/appPrincipal";
import { seedKnowledgeApp } from "./knowledgeTestSupport";
import { ReintersectAppStreamsApiLive } from "./streamEvents";

const StreamsTestApi = HttpApi.make("ReintersectAppApi")
  .add(ReintersectAppStreamsApi)
  .addError(ReintersectApiInvalidRequestError);

const StreamsRoutes = HttpLayerRouter.addHttpApi(StreamsTestApi).pipe(
  Layer.provide(ReintersectAppStreamsApiLive),
  Layer.provide(ReintersectAppInstallMiddlewareLive.pipe(Layer.provide(AppTokenIssuerTestLayer))),
  Layer.provide(HttpServer.layerContext),
);

type RouteServices = Exclude<Layer.Layer.Context<typeof StreamsRoutes>, HttpLayerRouter.HttpRouter>;

const TestLayer = Layer.mergeAll(
  AppStreamIngest.DefaultWithoutDependencies.pipe(
    Layer.provideMerge(createServerTestLayer({ seed: true })),
  ),
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

const APP_ICON_KEY = "appIcons/acme/icon.png";

const makeStreamsClient = Effect.gen(function* () {
  const services = yield* Effect.context<RouteServices>();

  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    StreamsRoutes.pipe(Layer.provide(Layer.succeedContext(services))),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return (token: string, body: unknown) =>
    Effect.promise(async () => {
      const response = await handler(
        new Request("http://backend.test/v0/streams/events", {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
      );

      return { status: response.status, body: await response.json() };
    });
});

const seedCircle = Effect.fn("test.streamEvents.seedCircle")(function* (
  visibility: TeamVisibility,
) {
  const db = yield* PrismaService;

  const createdAt = new Date();

  return yield* db.team.create({
    data: {
      id: createId(),
      name: "Deploys",
      emoji: "🚀",
      slug: `deploys-${createId()}`,
      orgId: REINTERSECT_ORG_ID,
      visibility,
      createdAt,
      head: { create: { createdAt } },
    },
    select: { id: true },
  });
});

const seedApp = Effect.gen(function* () {
  const db = yield* PrismaService;

  const seeded = yield* seedKnowledgeApp({ scopes: ["replies:write"] });

  yield* db.app.update({
    where: { id: seeded.principal.appId },
    data: { iconAssetId: APP_ICON_KEY },
  });

  return seeded;
});

const VersionRows = Schema.Tuple(Schema.Struct({ version: Schema.String }));

const streamVersion = Effect.fn("test.streamVersion")(function* (streamId: string) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(
    Prisma.sql`SELECT xmin::text AS "version" FROM "AppStream" WHERE "id" = ${streamId}`,
  );

  return Schema.decodeUnknownSync(VersionRows)(rows)[0].version;
});

const installStreams = (installId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.appStream.findMany({
      where: { appInstallId: installId },
      select: {
        id: true,
        teamId: true,
        name: true,
        avatarKey: true,
        createdByMemberId: true,
        revokedAt: true,
      },
    }),
  );

describe("app stream events API", () => {
  it.scopedLive("creates the install's stream on its first event and threads later events", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const send = yield* makeStreamsClient;
      const { principal, token } = yield* seedApp;
      const circle = yield* seedCircle("public");
      const first = yield* send(token, {
        circleId: circle.id,
        threadKey: "deploy-482",
        title: "Deploy 482",
        markdown: "Deploy 482 started on main.",
      });
      const [created] = yield* installStreams(principal.installId);
      const versionAfterFirst = yield* streamVersion(created?.id ?? "");
      const second = yield* send(token, {
        circleId: circle.id,
        threadKey: "deploy-482",
        markdown: "Deploy 482 finished.",
        persona: { name: "Deploy bot" },
      });
      const streams = yield* installStreams(principal.installId);
      const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: first.body.conversationId },
        select: {
          appStreamId: true,
          appThreadKey: true,
          aiGeneratedTitle: true,
          ...postCountsSelect,
        },
      });
      const log = yield* db.appStreamLogEntry.findMany({
        where: { teamId: circle.id },
        orderBy: { id: "asc" },
        select: { appStreamId: true, postId: true, commentId: true },
      });

      expect(first).toMatchObject({
        status: 200,
        body: {
          conversationId: expect.any(String),
          url: expect.stringContaining(`/conversation/${first.body.conversationId}`),
          created: true,
        },
      });
      expect(second).toMatchObject({
        status: 200,
        body: { conversationId: first.body.conversationId, created: false },
      });
      expect(streams).toEqual([
        {
          id: expect.any(String),
          teamId: circle.id,
          name: "Acme Deploys",
          avatarKey: APP_ICON_KEY,
          createdByMemberId: BRUNO_MEMBER_ID,
          revokedAt: null,
        },
      ]);
      expect(post).toMatchObject({
        appStreamId: streams[0]?.id,
        appThreadKey: "deploy-482",
        aiGeneratedTitle: "Deploy 482",
      });
      expect(postCounts(post)).toMatchObject({ appEventCount: 2, commentCount: 1 });
      expect(yield* streamVersion(created?.id ?? "")).toBe(versionAfterFirst);
      expect(log).toEqual([
        { appStreamId: streams[0]?.id, postId: first.body.conversationId, commentId: null },
        {
          appStreamId: streams[0]?.id,
          postId: first.body.conversationId,
          commentId: expect.any(String),
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.scopedLive(
    "refuses an unreachable circle and resumes the same stream when reach returns",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;

        const send = yield* makeStreamsClient;
        const { principal, token } = yield* seedApp;
        const closed = yield* seedCircle("private");
        const open = yield* seedCircle("public");
        const event = { markdown: "Disk usage is above 90%." };

        const intoClosed = yield* send(token, { ...event, circleId: closed.id });
        const intoForeign = yield* send(token, { ...event, circleId: "team-elsewhere" });
        const accepted = yield* send(token, { ...event, circleId: open.id });

        yield* db.team.update({ where: { id: open.id }, data: { visibility: "private" } });

        const afterReachLost = yield* send(token, { ...event, circleId: open.id });
        const whileUnreachable = yield* installStreams(principal.installId);

        yield* db.team.update({ where: { id: open.id }, data: { visibility: "public" } });

        const afterReachBack = yield* send(token, { ...event, circleId: open.id });
        const afterReturn = yield* installStreams(principal.installId);
        const removals = Array.filter(
          yield* jobs.getScheduledJobs,
          ({ jobId }) => jobId === "remove-notifications",
        );

        expect(intoClosed).toMatchObject({
          status: 404,
          body: { _tag: "ReintersectAppCircleNotFoundError", circleIds: [closed.id] },
        });
        expect(intoForeign.status).toBe(404);
        expect(accepted.status).toBe(200);
        expect(afterReachLost).toMatchObject({
          status: 404,
          body: { _tag: "ReintersectAppCircleNotFoundError" },
        });
        expect(whileUnreachable).toMatchObject([{ teamId: open.id, revokedAt: null }]);
        expect(afterReachBack.status).toBe(200);
        expect(afterReturn).toEqual(whileUnreachable);
        expect(removals).toEqual([]);
      }).pipe(Effect.provide(TestLayer)),
  );

  it.scopedLive("rejects content that converts to nothing and a missing scope", () =>
    Effect.gen(function* () {
      const send = yield* makeStreamsClient;

      const { token } = yield* seedApp;
      const unscoped = yield* seedKnowledgeApp({ scopes: ["memories:write"], slug: "acme-quiet" });
      const circle = yield* seedCircle("public");

      const empty = yield* send(token, { circleId: circle.id, markdown: "<!-- nothing -->" });
      const both = yield* send(token, { circleId: circle.id, markdown: "Hi", content: {} });
      const missingScope = yield* send(unscoped.token, { circleId: circle.id, markdown: "Hi" });

      expect(empty).toMatchObject({
        status: 400,
        body: { _tag: "ReintersectAppStreamInvalidPayloadError", reason: "empty" },
      });
      expect(both.status).toBe(400);
      expect(missingScope).toMatchObject({
        status: 403,
        body: { _tag: "ReintersectAppScopeMissingError", scope: "replies:write" },
      });
    }).pipe(Effect.provide(TestLayer)),
  );
});
