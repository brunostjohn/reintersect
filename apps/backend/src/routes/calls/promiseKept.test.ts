import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { AgentMemory, COUNTERPART_PROMISE_TAG } from "@reintersect/agent-memory";
import { SearchSyncSchedulerLive } from "@reintersect/background-jobs";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_TEAM_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect, Either, Layer, TestClock } from "effect";
import { CallRoutesTestLayer, CallsConfigProvider, FABIA_AUTH, seedCall } from "./callTestFixtures";
import { markCallPromiseKept } from "./promiseKept";

const TAPPED_AT_MS = Date.parse("2026-10-06T09:15:00.000Z");

const testLayer = Layer.mergeAll(
  AgentMemory.DefaultWithoutDependencies,
  SearchSyncSchedulerLive,
).pipe(Layer.provideMerge(CallRoutesTestLayer));

interface SeedPromiseOptions {
  readonly callId: string;
  readonly tag?: string | null;
  readonly teamId?: string;
}

const seedPromise = Effect.fn("test.seedPromise")(function* ({
  callId,
  tag = COUNTERPART_PROMISE_TAG,
  teamId = ALL_HANDS_TEAM_ID,
}: SeedPromiseOptions) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "circle",
      scopeKey: `circle:${teamId}`,
      teamId,
      kind: "commitment",
      text: "Alex (Northwind) will send the SOC 2 Type II report",
      contentHash: id,
      tag,
      dueAt: new Date("2026-10-03T00:00:00.000Z"),
      provenance: {
        create: {
          sourceKind: "call",
          sourceKey: `call:${callId}:v1:s4`,
          callId,
          callTranscriptVersion: 1,
          callSegmentSeq: 4,
          observedAt: new Date("2026-09-29T10:00:00.000Z"),
        },
      },
    },
  });

  return id;
});

const keptEvents = PosthogTest.pipe(
  Effect.flatMap((posthog) => posthog.getCapturedEvents),
  Effect.map((events) => events.filter(({ event }) => event === "counterpart_promise_kept")),
);

describe("markCallPromiseKept", () => {
  it.effect(
    "marks a counterpart promise sent for the member who tapped, once",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;

        const callId = createId();

        yield* seedCall({ callId, status: "ended", startedAt: new Date(0) });

        const memoryId = yield* seedPromise({ callId });

        yield* TestClock.setTime(TAPPED_AT_MS);

        const first = yield* markCallPromiseKept({ auth: FABIA_AUTH, callId, memoryId });
        const second = yield* markCallPromiseKept({ auth: FABIA_AUTH, callId, memoryId });
        const promise = yield* db.agentMemory.findUniqueOrThrow({
          where: { id: memoryId },
          include: { provenance: { orderBy: { createdAt: "asc" } } },
        });
        const events = yield* keptEvents;
        const syncs = (yield* jobs.getScheduledJobs).filter(
          ({ jobId }) => jobId === "sync-memories-to-meilisearch",
        );

        expect(first).toStrictEqual({ keptAt: TAPPED_AT_MS });
        expect(second).toStrictEqual({ keptAt: TAPPED_AT_MS });
        expect(promise.keptAt).toStrictEqual(new Date(TAPPED_AT_MS));
        expect(promise.provenance).toHaveLength(2);
        expect(promise.provenance[1]).toMatchObject({
          sourceKind: "call",
          callId,
          callSegmentSeq: null,
          authorMemberId: FABIA_MEMBER_ID,
          observedAt: new Date(TAPPED_AT_MS),
          quote: null,
        });
        expect(events).toHaveLength(1);
        expect(events[0]?.properties).toMatchObject({
          $insert_id: `counterpart-promise-kept-${memoryId}`,
          call_id: callId,
          via: "tap",
        });
        expect(syncs.map(({ payload }) => payload)).toStrictEqual([{ memoryIds: [memoryId] }]);
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(testLayer),
    ),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses a member's own commitment and a promise from another circle",
    Effect.fn(
      function* () {
        const callId = createId();

        yield* seedCall({ callId, status: "ended", startedAt: new Date(0) });

        const ours = yield* seedPromise({ callId, tag: null });
        const elsewhere = yield* seedPromise({ callId, teamId: FRENS_TEAM_ID });
        const refusals = yield* Effect.forEach([ours, elsewhere], (memoryId) =>
          markCallPromiseKept({ auth: FABIA_AUTH, callId, memoryId }).pipe(Effect.either),
        );

        expect(
          refusals.map((refusal) =>
            Either.match(refusal, { onLeft: ({ _tag }) => _tag, onRight: () => "kept" }),
          ),
        ).toStrictEqual(["CallPromiseNotFoundError", "CallPromiseNotFoundError"]);
        expect(yield* keptEvents).toStrictEqual([]);
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(testLayer),
    ),
    { timeout: 60_000 },
  );
});
