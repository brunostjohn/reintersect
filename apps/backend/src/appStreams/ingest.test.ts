import type { ReintersectDocument } from "@reintersect/api";
import type { AppStreamEvent } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  appStreamActivity,
  appStreamActivitySelect,
  postCounts,
  postCountsSelect,
  teamHead,
  teamHeadSelect,
  updateTeamHead,
} from "@reintersect/database/turnState";
import { decodeUlidTime, deterministicUlid } from "@reintersect/database/ulid";
import { Duration, Effect, Layer, Option, Schema, TestClock } from "effect";
import { vi } from "vitest";
import { createServerTestLayer, MockConfigProvider } from "#__test__/index";
import { AppStreamIngest } from "./ingest";
import { AppStreamEventBody } from "./types";

const TestLayer = AppStreamIngest.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(createServerTestLayer({ seed: true })),
);

const markdownEvent = (overrides: Partial<AppStreamEvent> = {}) =>
  ({
    source: "reintersect",
    title: Option.none(),
    body: AppStreamEventBody.Markdown({ markdown: "## Deploy finished\n\nAll checks passed." }),
    threadKey: Option.none(),
    persona: { displayName: Option.none(), avatarUrl: Option.none() },
    idempotencyKey: Option.none(),
    ...overrides,
  }) satisfies AppStreamEvent;

const createStream = Effect.gen(function* () {
  const db = yield* PrismaService;

  const team = yield* db.team.create({
    data: {
      id: createId(),
      name: "Releases",
      emoji: "📦",
      slug: createId(),
      orgId: REINTERSECT_ORG_ID,
    },
  });

  return yield* db.appStream.create({
    data: { id: createId(), teamId: team.id, name: "Deploy bot" },
  });
});

const VersionRows = Schema.Tuple(Schema.Struct({ version: Schema.String }));

const rowVersion = Effect.fn("test.rowVersion")(function* (
  table: "Actor" | "TeamMessageBoardPost",
  id: string,
) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(
    Prisma.sql`SELECT xmin::text AS "version" FROM ${Prisma.raw(`"${table}"`)} WHERE "id" = ${id}`,
  );

  return Schema.decodeUnknownSync(VersionRows)(rows)[0].version;
});

const streamActivity = Effect.fn("test.streamActivity")(function* (id: string) {
  const db = yield* PrismaService;

  const stream = yield* db.appStream.findUniqueOrThrow({
    where: { id },
    select: appStreamActivitySelect,
  });

  return appStreamActivity(stream);
});

const threadCounts = Effect.fn("test.threadCounts")(function* (id: string) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
    where: { id },
    select: postCountsSelect,
  });

  return postCounts(post);
});

const lastAppEventAt = Effect.fn("test.lastAppEventAt")(function* (postId: string) {
  const db = yield* PrismaService;

  const counts = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
    where: { id: postId },
    select: { lastAppEventAt: true },
  });

  return counts.lastAppEventAt;
});

const circleHead = Effect.fn("test.circleHead")(function* (teamId: string) {
  const db = yield* PrismaService;

  const team = yield* db.team.findUniqueOrThrow({ where: { id: teamId }, select: teamHeadSelect });

  return teamHead(team);
});

const ingestEvent = Effect.fn("test.ingestEvent")(function* (
  stream: { id: string; teamId: string },
  event: AppStreamEvent,
) {
  const service = yield* AppStreamIngest;

  return yield* service.ingest({ stream, event });
});

const promote = Effect.fn("test.promote")(function* (postId: string, teamId: string) {
  const db = yield* PrismaService;

  const feedId = deterministicUlid(1000, postId);

  yield* db.teamMessageBoardPost.update({
    where: { id: postId },
    data: { promotedAt: new Date() },
  });
  yield* db.teamMessageBoardEvent.create({
    data: { id: feedId, teamId, postId, sortPath: feedId, activitySortPath: feedId },
  });
  yield* updateTeamHead({ teamId, data: { latestActivityId: feedId } });

  return feedId;
});

const withTestLayer = <A, E>(effect: Effect.Effect<A, E, PrismaService | AppStreamIngest>) =>
  effect.pipe(Effect.provide(TestLayer), Effect.withConfigProvider(MockConfigProvider));

describe("AppStreamIngest", () => {
  it.effect("creates a conversation with the sender title", () =>
    withTestLayer(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const stream = yield* createStream;
        const result = yield* ingestEvent(
          stream,
          markdownEvent({ title: Option.some("Deploy finished on main") }),
        );
        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: result.postId },
        });
        const team = yield* circleHead(stream.teamId);

        expect(result).toMatchObject({ created: true, promoted: false, teamId: stream.teamId });
        expect(Option.isNone(result.commentId)).toBe(true);
        expect(post).toMatchObject({
          aiGeneratedTitle: "Deploy finished on main",
          appStreamId: stream.id,
          appThreadKey: null,
          authorId: result.actorId,
        });
        expect(yield* threadCounts(post.id)).toMatchObject({
          commentCount: 0,
          eventCount: 0,
          appEventCount: 1,
          updatedAt: post.createdAt,
        });
        expect(yield* lastAppEventAt(post.id)).toEqual(post.createdAt);
        expect(post.createdAt.getTime()).toBe(decodeUlidTime(result.eventId));
        expect(post.lastAppActivityAt).toEqual(post.createdAt);
        expect(team).toMatchObject({ postCount: 0, latestActivityId: null });
        expect(yield* streamActivity(stream.id)).toEqual({
          eventCount: 1,
          lastEventAt: post.createdAt,
        });
        expect(yield* db.teamMessageBoardEvent.count({ where: { postId: post.id } })).toBe(0);
        expect(yield* db.teamMessageBoardActivity.count({ where: { postId: post.id } })).toBe(0);
      }),
    ),
  );

  it.effect("titles an untitled Markdown event from its first line", () =>
    withTestLayer(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const stream = yield* createStream;
        const result = yield* ingestEvent(stream, markdownEvent());
        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: result.postId },
        });

        expect(post.aiGeneratedTitle).toBe("Deploy finished");
      }),
    ),
  );

  it.effect("titles an untitled document from its first text", () =>
    withTestLayer(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const document = {
          type: "doc",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "  Nightly backup done  " }] },
            { type: "paragraph", content: [{ type: "text", text: "42 GB copied." }] },
          ],
        } as ReintersectDocument;
        const stream = yield* createStream;
        const result = yield* ingestEvent(
          stream,
          markdownEvent({ body: AppStreamEventBody.Document({ document }) }),
        );
        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: result.postId },
        });

        expect(post.aiGeneratedTitle).toBe("Nightly backup done");
      }),
    ),
  );

  it.effect("appends to an unpromoted thread without touching the circle feed", () =>
    withTestLayer(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const stream = yield* createStream;
        const event = markdownEvent({ threadKey: Option.some("deploy:42") });
        const first = yield* ingestEvent(stream, event);
        const second = yield* ingestEvent(stream, event);
        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: first.postId },
        });
        const commentId = Option.getOrThrow(second.commentId);
        const postEvent = yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({
          where: { id: second.eventId },
        });
        const comment = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: commentId },
        });
        const team = yield* circleHead(stream.teamId);

        expect(second).toMatchObject({
          postId: first.postId,
          created: false,
          promoted: false,
          engaged: false,
        });
        expect(yield* threadCounts(post.id)).toMatchObject({
          commentCount: 1,
          eventCount: 1,
          appEventCount: 2,
          updatedAt: comment.createdAt,
        });
        expect(post.lastAppActivityAt).toEqual(post.createdAt);
        expect(postEvent).toMatchObject({
          kind: "reply",
          rootPostId: first.postId,
          parentId: null,
          sortPath: second.eventId,
          replyId: commentId,
        });
        expect(comment).toMatchObject({
          authorId: second.actorId,
          repliesToId: null,
          teamId: stream.teamId,
        });
        expect(comment.createdAt.getTime()).toBe(decodeUlidTime(second.eventId));
        expect(team).toMatchObject({ postCount: 0, latestActivityId: null });
        expect(yield* db.conversationCard.count({ where: { id: post.id } })).toBe(0);
        expect(yield* db.teamMessageBoardActivity.count({ where: { postId: post.id } })).toBe(0);
        expect(yield* db.teamMessageBoardEvent.count({ where: { postId: post.id } })).toBe(0);
        expect(yield* streamActivity(stream.id)).toEqual({
          eventCount: 2,
          lastEventAt: comment.createdAt,
        });
      }),
    ),
  );

  it.effect("records circle activity when appending to a promoted thread", () =>
    withTestLayer(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const stream = yield* createStream;
        const event = markdownEvent({ threadKey: Option.some("deploy:43") });
        const first = yield* ingestEvent(stream, event);
        const feedId = yield* promote(first.postId, stream.teamId);
        const second = yield* ingestEvent(stream, event);
        const activity = yield* db.teamMessageBoardActivity.findUniqueOrThrow({
          where: { id: second.eventId },
        });
        const feed = yield* db.teamMessageBoardEvent.findUniqueOrThrow({ where: { id: feedId } });
        const team = yield* circleHead(stream.teamId);

        expect(second.promoted).toBe(true);
        expect(second.eventId > feedId).toBe(true);
        expect(activity).toMatchObject({
          teamId: stream.teamId,
          postId: first.postId,
          replyId: Option.getOrThrow(second.commentId),
          actorId: second.actorId,
        });
        expect(activity.createdAt.getTime()).toBe(decodeUlidTime(second.eventId));
        expect(feed.activitySortPath).toBe(second.eventId);
        expect(team.latestActivityId).toBe(second.eventId);
      }),
    ),
  );

  it.effect("reports an engaged thread without touching the circle feed", () =>
    withTestLayer(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const stream = yield* createStream;
        const event = markdownEvent({ threadKey: Option.some("deploy:44") });
        const first = yield* ingestEvent(stream, event);

        yield* db.teamMessageBoardPost.update({
          where: { id: first.postId },
          data: { engagedAt: new Date() },
        });

        const second = yield* ingestEvent(stream, event);

        expect(first).toMatchObject({ created: true, promoted: false, engaged: false });
        expect(second).toMatchObject({ created: false, promoted: false, engaged: true });
        expect(yield* db.teamMessageBoardActivity.count({ where: { postId: first.postId } })).toBe(
          0,
        );
      }),
    ),
  );

  it.effect("reuses persona actors by their overrides", () =>
    withTestLayer(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const stream = yield* createStream;
        const persona = (displayName: string) => ({
          displayName: Option.some(displayName),
          avatarUrl: Option.some("https://example.com/avatar.png"),
        });
        const defaultActor = yield* ingestEvent(stream, markdownEvent());
        const first = yield* ingestEvent(stream, markdownEvent({ persona: persona("Ship it") }));
        const again = yield* ingestEvent(stream, markdownEvent({ persona: persona("Ship it") }));
        const other = yield* ingestEvent(stream, markdownEvent({ persona: persona("Rollback") }));
        const actors = yield* db.actor.findMany({ where: { appStreamId: stream.id } });
        const defaultRow = yield* db.actor.findUniqueOrThrow({
          where: { id: defaultActor.actorId },
        });

        expect(again.actorId).toBe(first.actorId);
        expect(other.actorId).not.toBe(first.actorId);
        expect(actors).toHaveLength(3);
        expect(defaultRow).toMatchObject({
          kind: "app",
          personaKey: "",
          displayName: null,
          avatarUrl: null,
        });
        expect(yield* db.actor.findUniqueOrThrow({ where: { id: first.actorId } })).toMatchObject({
          displayName: "Ship it",
          avatarUrl: "https://example.com/avatar.png",
        });
      }),
    ),
  );

  it.effect("writes no persona actor when a repeat event carries the same persona", () =>
    withTestLayer(
      Effect.gen(function* () {
        const stream = yield* createStream;
        const persona = {
          displayName: Option.some("Ship it"),
          avatarUrl: Option.some("https://example.com/avatar.png"),
        };
        const defaultFirst = yield* ingestEvent(stream, markdownEvent());
        const overrideFirst = yield* ingestEvent(stream, markdownEvent({ persona }));
        const defaultVersion = yield* rowVersion("Actor", defaultFirst.actorId);
        const overrideVersion = yield* rowVersion("Actor", overrideFirst.actorId);
        const defaultAgain = yield* ingestEvent(stream, markdownEvent());
        const overrideAgain = yield* ingestEvent(stream, markdownEvent({ persona }));

        expect(defaultAgain.actorId).toBe(defaultFirst.actorId);
        expect(overrideAgain.actorId).toBe(overrideFirst.actorId);
        expect(yield* rowVersion("Actor", defaultFirst.actorId)).toBe(defaultVersion);
        expect(yield* rowVersion("Actor", overrideFirst.actorId)).toBe(overrideVersion);
      }),
    ),
  );

  it.effect("restores a persona actor whose display fields drifted", () =>
    withTestLayer(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const stream = yield* createStream;
        const persona = {
          displayName: Option.some("Ship it"),
          avatarUrl: Option.some("https://example.com/avatar.png"),
        };
        const first = yield* ingestEvent(stream, markdownEvent({ persona }));

        yield* db.actor.update({
          where: { id: first.actorId },
          data: { displayName: "Renamed by hand", avatarUrl: null },
        });

        const again = yield* ingestEvent(stream, markdownEvent({ persona }));

        expect(again.actorId).toBe(first.actorId);
        expect(yield* db.actor.findUniqueOrThrow({ where: { id: first.actorId } })).toMatchObject({
          displayName: "Ship it",
          avatarUrl: "https://example.com/avatar.png",
        });
      }),
    ),
  );

  it.effect("moves a thread's app activity at most once a minute", () =>
    withTestLayer(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(Date.UTC(2026, 8, 24));
        const stream = yield* createStream;
        const event = markdownEvent({ threadKey: Option.some("deploy:burst") });
        const started = yield* ingestEvent(stream, event);
        const startedVersion = yield* rowVersion("TeamMessageBoardPost", started.postId);
        const burst = yield* Effect.replicateEffect(ingestEvent(stream, event), 5);
        const afterBurst = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: started.postId },
        });
        const burstVersion = yield* rowVersion("TeamMessageBoardPost", started.postId);
        const lastInBurst = yield* Option.fromNullable(burst.at(-1));

        expect(burst.every(({ postId, created }) => postId === started.postId && !created)).toBe(
          true,
        );
        expect(decodeUlidTime(lastInBurst.eventId) - decodeUlidTime(started.eventId)).toBeLessThan(
          Duration.toMillis(Duration.minutes(1)),
        );
        expect(burstVersion).toBe(startedVersion);
        expect(afterBurst.lastAppActivityAt).toEqual(afterBurst.createdAt);
        expect(yield* lastAppEventAt(started.postId)).toEqual(
          new Date(decodeUlidTime(lastInBurst.eventId)),
        );
        expect(yield* threadCounts(started.postId)).toMatchObject({
          commentCount: 5,
          eventCount: 5,
          appEventCount: 6,
          updatedAt: new Date(decodeUlidTime(lastInBurst.eventId)),
        });

        yield* TestClock.adjust(Duration.minutes(1));
        const later = yield* ingestEvent(stream, event);
        const afterLater = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: started.postId },
        });

        expect(yield* rowVersion("TeamMessageBoardPost", started.postId)).not.toBe(burstVersion);
        expect(afterLater.lastAppActivityAt).toEqual(new Date(decodeUlidTime(later.eventId)));
      }),
    ),
  );

  it.effect("keeps one conversation when two events race on a new thread key", () =>
    withTestLayer(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const stream = yield* createStream;
        const event = markdownEvent({ threadKey: Option.some("deploy:race") });
        const results = yield* Effect.all(
          [ingestEvent(stream, event), ingestEvent(stream, event)],
          {
            concurrency: 2,
          },
        );
        const posts = yield* db.teamMessageBoardPost.findMany({
          where: { appStreamId: stream.id },
        });
        const thread = yield* Option.fromNullable(posts[0]);

        expect(posts).toHaveLength(1);
        expect(yield* threadCounts(thread.id)).toMatchObject({
          appEventCount: 2,
          commentCount: 1,
        });
        expect(results.map((result) => result.created).sort()).toEqual([false, true]);
        expect(yield* streamActivity(stream.id)).toMatchObject({ eventCount: 2 });
      }),
    ),
  );

  it.effect("orders same-millisecond events on one stream by strictly later createdAt", () =>
    withTestLayer(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(Date.UTC(2026, 8, 24));
        const stream = yield* createStream;
        const first = yield* ingestEvent(stream, markdownEvent());
        const second = yield* ingestEvent(stream, markdownEvent());
        const [firstPost, secondPost] = yield* Effect.all([
          db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: first.postId } }),
          db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: second.postId } }),
        ]);

        expect(firstPost.createdAt.getTime()).toBe(Date.UTC(2026, 8, 24));
        expect(secondPost.createdAt.getTime()).toBeGreaterThan(firstPost.createdAt.getTime());
        expect((yield* streamActivity(stream.id)).lastEventAt).toEqual(secondPost.createdAt);
      }),
    ),
  );

  it.effect("logs one row per event, for the event that starts a thread and each later one", () =>
    withTestLayer(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const stream = yield* createStream;
        const event = markdownEvent({ threadKey: Option.some("deploy:log") });
        const started = yield* ingestEvent(stream, event);
        const appended = yield* ingestEvent(stream, event);
        const standalone = yield* ingestEvent(stream, markdownEvent());
        const log = yield* db.appStreamLogEntry.findMany({
          where: { teamId: stream.teamId },
          orderBy: { id: "asc" },
        });

        expect(log).toEqual(
          [
            { ...started, commentId: null },
            { ...appended, commentId: Option.getOrThrow(appended.commentId) },
            { ...standalone, commentId: null },
          ].map(({ eventId, postId, commentId }) => ({
            id: eventId,
            teamId: stream.teamId,
            appStreamId: stream.id,
            postId,
            commentId,
            createdAt: new Date(decodeUlidTime(eventId)),
          })),
        );
        expect(appended.postId).toBe(started.postId);
      }),
    ),
  );

  it.effect("keeps log ids in arrival order across the streams of one circle", () =>
    withTestLayer(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(Date.UTC(2026, 8, 24));
        const stream = yield* createStream;
        const sibling = yield* db.appStream.create({
          data: { id: createId(), teamId: stream.teamId, name: "Alerts" },
        });
        const arrivals = yield* Effect.forEach(
          [stream, sibling, stream, sibling, stream, sibling],
          (target) => ingestEvent(target, markdownEvent()),
        );
        const log = yield* db.appStreamLogEntry.findMany({
          where: { teamId: stream.teamId },
          orderBy: { id: "asc" },
          select: { id: true },
        });

        expect(log.map(({ id }) => id)).toEqual(arrivals.map(({ eventId }) => eventId));
      }),
    ),
  );

  it.effect("locks the team, then the stream, then the thread", () =>
    withTestLayer(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const stream = yield* createStream;
        const event = markdownEvent({ threadKey: Option.some("deploy:locks") });
        const first = yield* ingestEvent(stream, event);
        const queryRaw = vi.spyOn(db, "$queryRaw");
        yield* ingestEvent(stream, event);
        const expectedLocks = [
          { table: "Team", id: stream.teamId },
          { table: "AppStream", id: stream.id },
          { table: "TeamMessageBoardPost", id: first.postId },
        ];

        expect(queryRaw.mock.calls.slice(0, expectedLocks.length)).toEqual(
          expectedLocks.map(({ table, id }) => [
            expect.objectContaining({
              sql: `SELECT "id" FROM "${table}" WHERE "id" = ? FOR UPDATE`,
              values: [id],
            }),
          ]),
        );
        queryRaw.mockRestore();
      }),
    ),
  );

  it.effect("rejects events for a stream revoked before the lock", () =>
    withTestLayer(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const stream = yield* createStream;
        yield* db.appStream.update({ where: { id: stream.id }, data: { revokedAt: new Date() } });
        const error = yield* Effect.flip(ingestEvent(stream, markdownEvent()));

        expect(error._tag).toBe("AppStreamRevokedError");
        expect(yield* db.teamMessageBoardPost.count({ where: { appStreamId: stream.id } })).toBe(0);
      }),
    ),
  );
});
