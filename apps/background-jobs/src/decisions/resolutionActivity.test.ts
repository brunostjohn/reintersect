import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { deterministicUlid } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { findLockedAccessiblePostWithTeam } from "@reintersect/zero/mutations";
import { createAllDbsLayer, runTransaction } from "@reintersect/zero/test";
import { Array, Effect, Exit, Order } from "effect";
import { vi } from "vitest";
import { backfillPostResolutionEvents } from "#backfills/postResolutionEvents";
import {
  lockResolutionPostInTransaction,
  recordPostResolutionActivityInTransaction,
} from "#decisions/resolutionActivity";

const createDecision = Effect.fn("test.createDecision")(function* (resolvedById: string | null) {
  const db = yield* PrismaService;

  const run = yield* db.teamMessageBoardPostDecisionRun.create({
    data: { id: createId(), postId: ALL_HANDS_DISCUSSION_POST_ID, status: "published" },
  });

  return yield* db.teamMessageBoardPostDecision.create({
    data: {
      id: createId(),
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      sourceRunId: run.id,
      titleText: "Use the original plan",
      summaryText: "The original plan was selected.",
      document: { type: "doc", content: [] },
      createdAt: new Date("2026-09-01T12:00:00.000Z"),
      resolvedById,
    },
  });
});

describe("post resolution activity", () => {
  it.effect("acquires the same team then post locks as Zero before publishing", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const queryRaw = vi.spyOn(db, "$queryRaw");
      yield* db.$transaction(
        lockResolutionPostInTransaction(ALL_HANDS_TEAM_ID, ALL_HANDS_DISCUSSION_POST_ID),
      );
      const expectedLocks = [
        { table: "Team", id: ALL_HANDS_TEAM_ID },
        { table: "TeamMessageBoardPost", id: ALL_HANDS_DISCUSSION_POST_ID },
      ];
      expect(queryRaw.mock.calls).toEqual(
        expectedLocks.map(({ table, id }) => [
          expect.objectContaining({
            sql: `SELECT "id" FROM "${table}" WHERE "id" = ? FOR UPDATE`,
            values: [id],
          }),
        ]),
      );
      queryRaw.mockRestore();

      const zeroLocks = yield* runTransaction(
        Effect.gen(function* () {
          const tx = yield* TransactionService;

          const teamUpdate = vi.fn(tx.mutate.team.update);
          const postUpdate = vi.fn(tx.mutate.teamMessageBoardPost.update);
          yield* findLockedAccessiblePostWithTeam({
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            ctx: { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID },
          }).pipe(
            Effect.provideService(TransactionService, {
              ...tx,
              mutate: {
                ...tx.mutate,
                team: { ...tx.mutate.team, update: teamUpdate },
                teamMessageBoardPost: { ...tx.mutate.teamMessageBoardPost, update: postUpdate },
              },
            }),
          );
          expect(teamUpdate.mock.invocationCallOrder[0]).toBeLessThan(
            postUpdate.mock.invocationCallOrder[0],
          );

          return [teamUpdate.mock.calls[0][0].id, postUpdate.mock.calls[0][0].id];
        }),
      );

      expect(zeroLocks).toEqual(expectedLocks.map(({ id }) => id));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "records one activity and event, preserves newer ordering, and tolerates retries after compaction",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const decision = yield* createDecision(BRUNO_MEMBER_ID);
        const eventId = deterministicUlid(
          decision.createdAt.getTime(),
          `post-resolved:${decision.id}`,
        );
        const newerId = deterministicUlid(new Date("2026-09-02").getTime(), "newer-reply");
        const before = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: decision.postId },
          select: { eventCount: true },
        });
        yield* db.team.update({
          where: { id: ALL_HANDS_TEAM_ID },
          data: { latestActivityId: newerId },
        });
        yield* db.teamMessageBoardEvent.update({
          where: { postId: decision.postId },
          data: { activitySortPath: newerId },
        });
        const record = db.$transaction(
          Effect.gen(function* () {
            yield* lockResolutionPostInTransaction(ALL_HANDS_TEAM_ID, decision.postId);
            return yield* recordPostResolutionActivityInTransaction({
              decision,
              teamId: ALL_HANDS_TEAM_ID,
            });
          }),
        );

        expect(yield* record).toEqual({ eventId, created: true });
        expect(yield* record).toEqual({ eventId, created: false });
        expect(
          yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({
            where: { decisionId: decision.id },
          }),
        ).toMatchObject({
          id: eventId,
          sortPath: eventId,
          kind: "postResolved",
          parentId: null,
          rootPostId: decision.postId,
          actorMemberId: BRUNO_MEMBER_ID,
        });
        expect(
          yield* db.teamMessageBoardActivity.findUniqueOrThrow({ where: { id: eventId } }),
        ).toMatchObject({
          createdAt: decision.createdAt,
          postId: decision.postId,
          actorMemberId: BRUNO_MEMBER_ID,
        });
        expect(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({
            where: { id: decision.postId },
            select: { eventCount: true },
          }),
        ).toEqual({ eventCount: before.eventCount + 1 });
        expect(
          yield* db.teamMessageBoardEvent.findUniqueOrThrow({
            where: { postId: decision.postId },
            select: { activitySortPath: true },
          }),
        ).toEqual({ activitySortPath: newerId });
        expect(
          yield* db.team.findUniqueOrThrow({
            where: { id: ALL_HANDS_TEAM_ID },
            select: { latestActivityId: true },
          }),
        ).toEqual({ latestActivityId: newerId });

        yield* db.teamMessageBoardActivity.delete({ where: { id: eventId } });
        expect(yield* record).toEqual({ eventId, created: false });
        expect(
          yield* db.teamMessageBoardActivity.findUnique({ where: { id: eventId } }),
        ).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "retains actorless history without creating unread activity or moving activity heads",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const decision = yield* createDecision(null);
        yield* db.team.update({
          where: { id: ALL_HANDS_TEAM_ID },
          data: { latestActivityId: null },
        });
        yield* db.teamMessageBoardEvent.update({
          where: { postId: decision.postId },
          data: { activitySortPath: null },
        });
        const before = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: decision.postId },
          select: { eventCount: true },
        });
        const recorded = yield* db.$transaction(
          Effect.gen(function* () {
            yield* lockResolutionPostInTransaction(ALL_HANDS_TEAM_ID, decision.postId);
            return yield* recordPostResolutionActivityInTransaction({
              decision,
              teamId: ALL_HANDS_TEAM_ID,
            });
          }),
        );

        expect(recorded.created).toBe(true);
        expect(
          yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({
            where: { id: recorded.eventId },
          }),
        ).toMatchObject({ actorMemberId: null, decisionId: decision.id });
        expect(
          yield* db.teamMessageBoardActivity.findUnique({ where: { id: recorded.eventId } }),
        ).toBeNull();
        expect(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({
            where: { id: decision.postId },
            select: { eventCount: true },
          }),
        ).toEqual({ eventCount: before.eventCount + 1 });
        expect(
          yield* db.team.findUniqueOrThrow({
            where: { id: ALL_HANDS_TEAM_ID },
            select: { latestActivityId: true },
          }),
        ).toEqual({ latestActivityId: null });
        expect(
          yield* db.teamMessageBoardEvent.findUniqueOrThrow({
            where: { postId: decision.postId },
            select: { activitySortPath: true },
          }),
        ).toEqual({ activitySortPath: null });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "rolls back resolution activity and counters when the publishing transaction fails",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const decision = yield* createDecision(BRUNO_MEMBER_ID);
        const before = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: decision.postId },
        });
        const result = yield* db
          .$transaction(
            Effect.gen(function* () {
              yield* lockResolutionPostInTransaction(ALL_HANDS_TEAM_ID, decision.postId);
              yield* recordPostResolutionActivityInTransaction({
                decision,
                teamId: ALL_HANDS_TEAM_ID,
              });
              return yield* Effect.fail("publication-failed" as const);
            }),
          )
          .pipe(Effect.exit);

        expect(result).toEqual(Exit.fail("publication-failed"));
        expect(
          yield* db.teamMessageBoardPostEvent.findUnique({ where: { decisionId: decision.id } }),
        ).toBeNull();
        expect(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({
            where: { id: decision.postId },
            select: { eventCount: true },
          }),
        ).toEqual({ eventCount: before.eventCount });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "backfills retained history including missing resolvers without changing read markers",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const oldDecision = yield* createDecision(null);
        const currentDecision = yield* createDecision(BRUNO_MEMBER_ID);
        yield* db.teamMessageBoardPost.update({
          where: { id: currentDecision.postId },
          data: { currentDecisionId: currentDecision.id },
        });
        yield* db.teamMessageBoardEvent.update({
          where: { postId: currentDecision.postId },
          data: { activitySortPath: null },
        });
        yield* db.team.update({
          where: { id: ALL_HANDS_TEAM_ID },
          data: { latestActivityId: null },
        });
        const readMarkers = yield* db.teamMember.findMany({
          where: { teamId: ALL_HANDS_TEAM_ID },
          select: { id: true, lastSeenActivityId: true },
          orderBy: { id: "asc" },
        });
        const subscribers = yield* db.teamMessageBoardPostSubscriber.findMany({
          where: { postId: currentDecision.postId },
          orderBy: { id: "asc" },
        });
        const dryRun = yield* backfillPostResolutionEvents({ apply: false });

        expect(dryRun.createdEvents).toBe(0);
        expect(dryRun.missingEvents).toBeGreaterThanOrEqual(2);
        expect(
          yield* db.teamMessageBoardPostEvent.findUnique({ where: { decisionId: oldDecision.id } }),
        ).toBeNull();

        const applied = yield* backfillPostResolutionEvents({ apply: true });
        expect(applied.createdEvents).toBe(dryRun.missingEvents);
        expect(applied.skippedDecisions).toBe(0);
        const oldEvent = yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({
          where: { decisionId: oldDecision.id },
        });
        const currentEvent = yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({
          where: { decisionId: currentDecision.id },
        });
        expect(oldEvent.kind).toBe(
          oldEvent.sortPath < currentEvent.sortPath ? "postResolved" : "postDecisionUpdated",
        );
        expect(currentEvent.kind).toBe(
          currentEvent.sortPath < oldEvent.sortPath ? "postResolved" : "postDecisionUpdated",
        );
        expect(oldEvent.actorMemberId).toBeNull();
        expect(
          yield* db.teamMessageBoardActivity.findUnique({ where: { id: oldEvent.id } }),
        ).toBeNull();
        expect(
          yield* db.teamMessageBoardEvent.findUniqueOrThrow({
            where: { postId: currentDecision.postId },
            select: { activitySortPath: true },
          }),
        ).toEqual({ activitySortPath: currentEvent.id });
        expect(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({
            where: { id: currentDecision.postId },
            select: { currentDecisionId: true },
          }),
        ).toEqual({ currentDecisionId: currentDecision.id });
        expect(
          yield* db.teamMember.findMany({
            where: { teamId: ALL_HANDS_TEAM_ID },
            select: { id: true, lastSeenActivityId: true },
            orderBy: { id: "asc" },
          }),
        ).toEqual(readMarkers);
        expect(
          yield* db.teamMessageBoardPostSubscriber.findMany({
            where: { postId: currentDecision.postId },
            orderBy: { id: "asc" },
          }),
        ).toEqual(subscribers);
        expect(yield* backfillPostResolutionEvents({ apply: true })).toMatchObject({
          missingEvents: 0,
          createdEvents: 0,
          skippedDecisions: 0,
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "repairs tied historical events in place and keeps orphan resolutions authoritative",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const decisions = yield* Effect.all([
          createDecision(BRUNO_MEMBER_ID),
          createDecision(null),
        ]);
        const events = Array.sort(
          decisions.map((decision) => ({
            id: deterministicUlid(decision.createdAt.getTime(), `post-resolved:${decision.id}`),
            decisionId: decision.id,
            rootPostId: decision.postId,
            kind: "postResolved" as const,
            sortPath: deterministicUlid(
              decision.createdAt.getTime(),
              `post-resolved:${decision.id}`,
            ),
            actorMemberId: decision.resolvedById,
          })),
          Order.mapInput(Order.string, (event: { sortPath: string }) => event.sortPath),
        );
        yield* db.teamMessageBoardPostEvent.createMany({ data: events });
        const before = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: ALL_HANDS_DISCUSSION_POST_ID },
        });
        const originalEvents = yield* db.teamMessageBoardPostEvent.findMany({
          where: { id: { in: events.map((event) => event.id) } },
          orderBy: { sortPath: "asc" },
        });

        expect(yield* backfillPostResolutionEvents({ apply: false })).toMatchObject({
          misclassifiedEvents: 1,
          reclassifiedEvents: 0,
        });
        expect(
          yield* db.teamMessageBoardPostEvent.findMany({
            where: { id: { in: events.map((event) => event.id) } },
            orderBy: { sortPath: "asc" },
          }),
        ).toEqual(originalEvents);
        expect(yield* backfillPostResolutionEvents({ apply: true })).toMatchObject({
          reclassifiedEvents: 1,
        });
        expect(
          yield* db.teamMessageBoardPostEvent.findMany({
            where: { id: { in: events.map((event) => event.id) } },
            orderBy: { sortPath: "asc" },
          }),
        ).toEqual(
          originalEvents.map((event, index) => ({
            ...event,
            kind: index === 0 ? "postResolved" : "postDecisionUpdated",
          })),
        );
        expect(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({
            where: { id: ALL_HANDS_DISCUSSION_POST_ID },
          }),
        ).toEqual(before);
        expect(yield* backfillPostResolutionEvents({ apply: true })).toMatchObject({
          reclassifiedEvents: 0,
        });

        yield* db.teamMessageBoardPostDecision.delete({ where: { id: events[0].decisionId } });
        const orphan = yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({
          where: { id: events[0].id },
        });
        expect(orphan.decisionId).toBeNull();
        expect(yield* backfillPostResolutionEvents({ apply: true })).toMatchObject({
          reclassifiedEvents: 0,
        });
        const nextDecision = yield* createDecision(BRUNO_MEMBER_ID);
        const later = yield* db.teamMessageBoardPostDecision.update({
          where: { id: nextDecision.id },
          data: { createdAt: new Date("2026-09-02T12:00:00.000Z") },
        });
        yield* db.$transaction(
          Effect.gen(function* () {
            yield* lockResolutionPostInTransaction(ALL_HANDS_TEAM_ID, later.postId);
            yield* recordPostResolutionActivityInTransaction({
              decision: later,
              teamId: ALL_HANDS_TEAM_ID,
            });
          }),
        );
        expect(
          yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({
            where: { decisionId: later.id },
          }),
        ).toMatchObject({ kind: "postDecisionUpdated" });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
