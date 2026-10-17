import type { BackfillOutcome, BackfillScope, JsonObject, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { writeAppStreamLogEntries } from "@reintersect/database/appStreamLog";
import { createUlid, deterministicUlid } from "@reintersect/database/ulid";
import {
  appStreamActorId,
  createAllDbsLayer,
  seedAppConversation,
  seedAppStream,
  validParagraphContent,
} from "@reintersect/zero/test";
import { Array, Effect, Option, Order } from "effect";
import { AppStreamLogBackfill } from "./appStreamLog";
import { APP_LOG_ROWS_PER_STEP } from "./appStreamLogProcessing";

const CUTOFF = new Date("2031-01-01T00:00:00.000Z");
const BEFORE = new Date("2030-06-01T00:00:00.000Z");
const AFTER = new Date("2031-06-01T00:00:00.000Z");
const OTHER_ORG = "backfill-app-log-other-org";
const OTHER_TEAM = "backfill-app-log-other-team";
const EVERYWHERE: BackfillScope = { kind: "all" };
const HOME_WORKSPACE: BackfillScope = { kind: "workspaces", workspaceIds: [REINTERSECT_ORG_ID] };

const minutesAfter = (minutes: number) => new Date(BEFORE.getTime() + minutes * 60_000);

interface ReplyFixture {
  readonly postId: string;
  readonly teamId: string;
  readonly authorId: string;
  readonly createdAt: Date;
  readonly eventId: string;
}

const seedReply = Effect.fn("test.appStreamLog.seedReply")(function* ({
  postId,
  teamId,
  authorId,
  createdAt,
  eventId,
}: ReplyFixture) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id,
      postId,
      teamId,
      authorId,
      content: validParagraphContent,
      repliesToId: null,
      createdAt,
      updatedAt: createdAt,
    },
  });
  yield* db.teamMessageBoardPostEvent.create({
    data: {
      id: eventId,
      kind: "reply",
      rootPostId: postId,
      parentId: null,
      sortPath: eventId,
      replyId: id,
    },
  });

  return id;
});

const seedFixture = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.organization.create({
    data: { id: OTHER_ORG, name: "App log other", createdAt: BEFORE },
  });
  yield* db.team.create({
    data: { id: OTHER_TEAM, name: "Other", emoji: "📦", slug: OTHER_TEAM, orgId: OTHER_ORG },
  });

  const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID, createdAt: BEFORE });
  const quietStreamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID, createdAt: BEFORE });
  const lateStreamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID, createdAt: AFTER });
  const otherStreamId = yield* seedAppStream({ teamId: OTHER_TEAM, createdAt: BEFORE });
  const threadId = yield* seedAppConversation({
    teamId: ALL_HANDS_TEAM_ID,
    appStreamId: streamId,
    lastAppActivityAt: BEFORE,
  });
  const lateThreadId = yield* seedAppConversation({
    teamId: ALL_HANDS_TEAM_ID,
    appStreamId: streamId,
    lastAppActivityAt: AFTER,
  });
  const otherThreadId = yield* seedAppConversation({
    teamId: OTHER_TEAM,
    appStreamId: otherStreamId,
    lastAppActivityAt: BEFORE,
  });
  const thread = { postId: threadId, teamId: ALL_HANDS_TEAM_ID };
  const ulidEventId = createUlid(minutesAfter(1).getTime());
  const arrived = yield* seedReply({
    ...thread,
    authorId: appStreamActorId(streamId),
    createdAt: minutesAfter(1),
    eventId: ulidEventId,
  });
  const legacy = yield* seedReply({
    ...thread,
    authorId: appStreamActorId(streamId),
    createdAt: minutesAfter(2),
    eventId: createId(),
  });

  yield* seedReply({
    ...thread,
    authorId: BRUNO_MEMBER_ID,
    createdAt: minutesAfter(3),
    eventId: createUlid(minutesAfter(3).getTime()),
  });
  yield* seedReply({
    ...thread,
    authorId: appStreamActorId(streamId),
    createdAt: AFTER,
    eventId: createUlid(AFTER.getTime()),
  });

  return {
    streamId,
    quietStreamId,
    lateStreamId,
    otherStreamId,
    threadId,
    lateThreadId,
    otherThreadId,
    ulidEventId,
    arrived,
    legacy,
  };
});

interface ProcessRequestOptions {
  readonly id: string;
  readonly scope: BackfillScope;
  readonly checkpoint: JsonObject | null;
}

const processRequest = ({
  id,
  scope,
  checkpoint,
}: ProcessRequestOptions): ProcessBackfillOptions => ({
  scope,
  cutoff: CUTOFF,
  parameters: {},
  target: { kind: "appStream", id, workspaceIds: [REINTERSECT_ORG_ID], attributes: {} },
  checkpoint,
  itemId: createId(),
  runId: createId(),
});

interface SettleState {
  readonly outcome: Option.Option<BackfillOutcome>;
  readonly checkpoint: JsonObject | null;
  readonly steps: number;
}

const UNSTARTED: SettleState = { outcome: Option.none(), checkpoint: null, steps: 0 };

const step = ({ id, scope, checkpoint }: ProcessRequestOptions, steps: number) =>
  AppStreamLogBackfill.process(processRequest({ id, scope, checkpoint })).pipe(
    Effect.map(
      (outcome): SettleState =>
        outcome.status === "pending"
          ? { outcome: Option.none(), checkpoint: outcome.checkpoint, steps: steps + 1 }
          : { outcome: Option.some(outcome), checkpoint, steps: steps + 1 },
    ),
  );

interface SettleOptions {
  readonly id: string;
  readonly scope?: BackfillScope;
  readonly from?: SettleState;
}

const settle = ({ id, scope = EVERYWHERE, from = UNSTARTED }: SettleOptions) =>
  Effect.iterate(from, {
    while: ({ outcome }) => Option.isNone(outcome),
    body: ({ checkpoint, steps }) => step({ id, scope, checkpoint }, steps),
  });

const BY_ID = Order.mapInput(Order.string, ({ id }: { readonly id: string }) => id);

interface DiscoveredOptions {
  readonly scope: BackfillScope;
  readonly among: ReadonlyArray<string>;
}

const discovered = Effect.fn("test.appStreamLog.discovered")(function* ({
  scope,
  among,
}: DiscoveredOptions) {
  const page = yield* AppStreamLogBackfill.discover({
    scope,
    cutoff: CUTOFF,
    cursor: null,
    parameters: {},
  });

  return Array.sort(
    Array.filterMap(page.items, ({ id, attributes }) =>
      Array.contains(among, id) ? Option.some({ id, attributes }) : Option.none(),
    ),
    BY_ID,
  );
});

const logOf = Effect.fn("test.appStreamLog.logOf")(function* (appStreamId: string) {
  const db = yield* PrismaService;

  return yield* db.appStreamLogEntry.findMany({
    where: { appStreamId },
    select: { id: true, teamId: true, postId: true, commentId: true, createdAt: true },
    orderBy: { id: "asc" },
  });
});

const testLayer = () => createAllDbsLayer({ seed: true });

describe("AppStreamLogBackfill", () => {
  it.effect(
    "previews one record per stream, then logs each thread start and each later app event once",
    () =>
      Effect.gen(function* () {
        const fixture = yield* seedFixture;
        const streamIds = [
          fixture.streamId,
          fixture.quietStreamId,
          fixture.lateStreamId,
          fixture.otherStreamId,
        ];

        const previewed = yield* discovered({ scope: EVERYWHERE, among: streamIds });
        const first = yield* settle({ id: fixture.streamId });
        const rows = yield* logOf(fixture.streamId);
        const rerun = yield* settle({ id: fixture.streamId });
        const quiet = yield* settle({ id: fixture.quietStreamId });
        const late = yield* settle({ id: fixture.lateStreamId });

        expect(previewed).toEqual(
          Array.sort(
            [
              { id: fixture.streamId, attributes: { conversations: 1 } },
              {
                id: fixture.quietStreamId,
                attributes: { conversations: 0, skipReason: "no_conversations" },
              },
              { id: fixture.otherStreamId, attributes: { conversations: 1 } },
            ],
            BY_ID,
          ),
        );
        expect(first.outcome).toEqual(
          Option.some({ status: "succeeded", metrics: { threads: 1, events: 2 } }),
        );
        expect(rows).toEqual([
          {
            id: deterministicUlid(BEFORE.getTime(), fixture.threadId),
            teamId: ALL_HANDS_TEAM_ID,
            postId: fixture.threadId,
            commentId: null,
            createdAt: BEFORE,
          },
          {
            id: fixture.ulidEventId,
            teamId: ALL_HANDS_TEAM_ID,
            postId: fixture.threadId,
            commentId: fixture.arrived,
            createdAt: minutesAfter(1),
          },
          {
            id: deterministicUlid(minutesAfter(2).getTime(), fixture.legacy),
            teamId: ALL_HANDS_TEAM_ID,
            postId: fixture.threadId,
            commentId: fixture.legacy,
            createdAt: minutesAfter(2),
          },
        ]);
        expect(rerun.outcome).toEqual(
          Option.some({ status: "skipped", reason: "nothing_to_write" }),
        );
        expect(yield* logOf(fixture.streamId)).toEqual(rows);
        expect(quiet.outcome).toEqual(
          Option.some({ status: "skipped", reason: "nothing_to_write" }),
        );
        expect(late.outcome).toEqual(
          Option.some({ status: "skipped", reason: "missing_or_out_of_scope" }),
        );
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "leaves a stream outside the scope alone",
    () =>
      Effect.gen(function* () {
        const fixture = yield* seedFixture;
        const streamIds = [fixture.streamId, fixture.quietStreamId, fixture.otherStreamId];

        const inScope = yield* discovered({ scope: HOME_WORKSPACE, among: streamIds });
        const outside = yield* settle({ id: fixture.otherStreamId, scope: HOME_WORKSPACE });
        const untouched = yield* logOf(fixture.otherStreamId);
        const everywhere = yield* settle({ id: fixture.otherStreamId });

        expect(Array.map(inScope, ({ id }) => id)).toEqual(
          Array.sort([fixture.streamId, fixture.quietStreamId], Order.string),
        );
        expect(outside.outcome).toEqual(
          Option.some({ status: "skipped", reason: "missing_or_out_of_scope" }),
        );
        expect(untouched).toEqual([]);
        expect(everywhere.outcome).toEqual(
          Option.some({ status: "succeeded", metrics: { threads: 1, events: 0 } }),
        );
        expect(yield* logOf(fixture.otherStreamId)).toMatchObject([
          { teamId: OTHER_TEAM, postId: fixture.otherThreadId, commentId: null },
        ]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "resumes from a pending checkpoint and never logs a thread the app logged meanwhile twice",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const streamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID, createdAt: BEFORE });
        const postIds = Array.makeBy(
          APP_LOG_ROWS_PER_STEP + 1,
          (index) => `app-log-bulk-${String(index).padStart(4, "0")}`,
        );
        const lastPostId = Array.lastNonEmpty(postIds);

        yield* db.teamMessageBoardPost.createMany({
          data: Array.map(postIds, (id) => ({
            id,
            title: validParagraphContent,
            content: validParagraphContent,
            teamId: ALL_HANDS_TEAM_ID,
            authorId: appStreamActorId(streamId),
            appStreamId: streamId,
            appThreadKey: id,
            createdAt: BEFORE,
            lastAppActivityAt: BEFORE,
          })),
        });
        yield* db.teamMessageBoardPostCounts.createMany({
          data: Array.map(postIds, (id) => ({
            id,
            appEventCount: 1,
            lastAppEventAt: BEFORE,
            updatedAt: BEFORE,
          })),
        });

        const paused = yield* step({ id: streamId, scope: EVERYWHERE, checkpoint: null }, 0);
        const liveId = createUlid(AFTER.getTime());

        yield* writeAppStreamLogEntries([
          {
            id: liveId,
            teamId: ALL_HANDS_TEAM_ID,
            appStreamId: streamId,
            postId: lastPostId,
            commentId: null,
            createdAt: AFTER,
          },
        ]);
        const resumed = yield* settle({ id: streamId, from: paused });
        const rows = yield* logOf(streamId);

        expect(paused.outcome).toEqual(Option.none());
        expect(paused.checkpoint).toEqual({
          phase: "threads",
          after: postIds[APP_LOG_ROWS_PER_STEP - 1],
          threads: APP_LOG_ROWS_PER_STEP,
          events: 0,
        });
        expect(resumed.steps).toBe(3);
        expect(resumed.outcome).toEqual(
          Option.some({
            status: "succeeded",
            metrics: { threads: APP_LOG_ROWS_PER_STEP, events: 0 },
          }),
        );
        expect(rows).toHaveLength(postIds.length);
        expect(
          Array.sort(
            Array.map(rows, ({ postId }) => postId),
            Order.string,
          ),
        ).toEqual(postIds);
        expect(
          Option.getOrNull(Array.findFirst(rows, ({ postId }) => postId === lastPostId)),
        ).toMatchObject({ id: liveId });
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );
});
