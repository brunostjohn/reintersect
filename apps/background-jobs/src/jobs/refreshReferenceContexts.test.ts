import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { referenceContextRevision } from "@reintersect/effect/services";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Layer, Option } from "effect";
import { RefreshReferenceContexts } from "#jobs/refreshReferenceContexts";
import { ConnectorSchedulerLive } from "#memory/connectorScheduler";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const POST_ID = "refresh-contexts-post";
const COMMENT_ID = "refresh-contexts-reply";
const PULL_REQUEST_REF = "github:pr:reintersect/reintersect#1712";
const OTHER_REF = "github:pr:reintersect/reintersect#1713";
const TITLE = "Cap the memory window";

const CURRENT_REVISION = referenceContextRevision({
  title: TITLE,
  description: "",
  state: "merged",
  details: {},
  bodyRevision: null,
});

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  ConnectorSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer)),
);

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const seedThread = Effect.fn("test.seedRefreshThread")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: doc("Memory window"),
      content: doc("Where does the window stop?"),
    },
  });
  yield* db.teamMessageBoardPostComment.create({
    data: { id: COMMENT_ID, postId: POST_ID, authorId: BRUNO_MEMBER_ID, content: doc("Here.") },
  });
  yield* Effect.forEach(
    [PULL_REQUEST_REF, OTHER_REF],
    (externalRef) =>
      db.connectorResource.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          provider: "Github",
          externalRef,
          url: `https://github.com/reintersect/reintersect/pull/${externalRef.split("#")[1]}`,
          title: TITLE,
          description: "",
          state: "merged",
          details: {},
          syncedAt: new Date(),
        },
      }),
    { discard: true },
  );
});

interface SeedContextOptions {
  readonly commentId: string | null;
  readonly externalRef: string;
  readonly hostKey: string;
  readonly reason: "nothing_to_add" | "thread_too_thin" | null;
  readonly recordRevision: string | null;
  readonly status: "pending" | "ready" | "skipped";
}

const seedContext = (options: SeedContextOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.referenceContext.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        postId: POST_ID,
        provider: "Github",
        ...options,
      },
    }),
  );

const scheduledPayloads = Effect.map(
  BackgroundJobsTest,
  (scheduled) => scheduled.getScheduledJobs,
).pipe(
  Effect.flatten,
  Effect.map(Array.filter(({ jobId }) => jobId === "write-reference-context")),
);

describe("RefreshReferenceContexts", () => {
  it.effect(
    "requeues the stale, gate-skipped and pending rows of the changed record only",
    () =>
      Effect.gen(function* () {
        yield* seedThread();
        yield* seedContext({
          commentId: null,
          externalRef: PULL_REQUEST_REF,
          hostKey: "post",
          reason: null,
          recordRevision: CURRENT_REVISION,
          status: "ready",
        });
        yield* seedContext({
          commentId: COMMENT_ID,
          externalRef: PULL_REQUEST_REF,
          hostKey: COMMENT_ID,
          reason: "nothing_to_add",
          recordRevision: "old-revision",
          status: "skipped",
        });
        yield* seedContext({
          commentId: null,
          externalRef: OTHER_REF,
          hostKey: "post",
          reason: "thread_too_thin",
          recordRevision: null,
          status: "skipped",
        });

        yield* RefreshReferenceContexts.run(
          { organizationId: REINTERSECT_ORG_ID, externalRef: PULL_REQUEST_REF },
          Option.none(),
        );

        expect(yield* scheduledPayloads).toEqual([
          expect.objectContaining({
            payload: { postId: POST_ID, commentId: COMMENT_ID, externalRef: PULL_REQUEST_REF },
            options: expect.objectContaining({
              attempts: 3,
              delay: 10_000,
              deduplication: {
                id: `reference-context:${POST_ID}:${COMMENT_ID}:${PULL_REQUEST_REF}`,
                ttl: 30_000,
                extend: true,
                replace: true,
              },
            }),
          }),
        ]);

        yield* RefreshReferenceContexts.run(
          { organizationId: REINTERSECT_ORG_ID, externalRef: OTHER_REF },
          Option.none(),
        );

        expect((yield* scheduledPayloads).map(({ payload }) => payload)).toEqual([
          { postId: POST_ID, commentId: COMMENT_ID, externalRef: PULL_REQUEST_REF },
          { postId: POST_ID, commentId: null, externalRef: OTHER_REF },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "requeues a pending row even at the current revision",
    () =>
      Effect.gen(function* () {
        yield* seedThread();
        yield* seedContext({
          commentId: null,
          externalRef: PULL_REQUEST_REF,
          hostKey: "post",
          reason: null,
          recordRevision: CURRENT_REVISION,
          status: "pending",
        });

        yield* RefreshReferenceContexts.run(
          { organizationId: REINTERSECT_ORG_ID, externalRef: PULL_REQUEST_REF },
          Option.none(),
        );

        expect((yield* scheduledPayloads).map(({ payload }) => payload)).toEqual([
          { postId: POST_ID, commentId: null, externalRef: PULL_REQUEST_REF },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "schedules nothing for a record the workspace no longer stores",
    () =>
      Effect.gen(function* () {
        yield* RefreshReferenceContexts.run(
          { organizationId: REINTERSECT_ORG_ID, externalRef: PULL_REQUEST_REF },
          Option.none(),
        );

        expect(yield* scheduledPayloads).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
