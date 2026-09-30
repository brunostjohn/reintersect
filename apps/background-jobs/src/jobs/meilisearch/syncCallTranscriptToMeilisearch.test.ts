import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import {
  MeilisearchTest,
  MeilisearchTestLayer,
  PosthogTest,
  PosthogTestLayer,
} from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { CALL_ROW, CALL_SEGMENTS, CALL_SUMMARY } from "./callTranscriptFixtures";
import { syncCallTranscriptToMeilisearch } from "./syncCallTranscriptToMeilisearch";

const testLayer = (call: unknown) => {
  const findSegments = vi.fn(() => Effect.succeed(CALL_SEGMENTS));
  const findCall = vi.fn((_query: unknown) => Effect.succeed(call));
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      call: { findUnique: findCall },
      callTranscriptSegment: { findMany: findSegments },
    } as never),
    MeilisearchTestLayer,
    AnalyticsService.Default.pipe(Layer.provideMerge(PosthogTestLayer)),
  );

  return { findCall, findSegments, layer };
};

const TURN_IDS = ["callturn_call-1_0", "callturn_call-1_2", "callturn_call-1_3"];

const INDEXED_IDS = [
  "call_call-1",
  ...TURN_IDS,
  "callchat_chat-1",
  "callsum_call-1_overview_0",
  "callsum_call-1_agreement_0",
];

const keepOnly = (ids: ReadonlyArray<string>) =>
  `callId = "call-1" AND id NOT IN [${ids.map((id) => JSON.stringify(id)).join(", ")}]`;

describe("syncCallTranscriptToMeilisearch", () => {
  it.effect(
    "indexes the call, turns, chat and summary items into calls and prunes the rest",
    () => {
      const { layer } = testLayer(CALL_ROW);

      return Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;
        const posthog = yield* PosthogTest;

        yield* syncCallTranscriptToMeilisearch({ callId: "call-1", transcriptVersion: 2 });

        const calls = yield* meilisearch.getCalls;
        const events = yield* posthog.getCapturedEvents;

        expect(calls.added.map(({ id }) => id)).toStrictEqual(INDEXED_IDS);
        expect(calls.deletedByFilter).toStrictEqual([{ filter: keepOnly(INDEXED_IDS) }]);
        expect((yield* meilisearch.getAgentMessages).added).toStrictEqual([]);
        expect((yield* meilisearch.getAgentConversations).added).toStrictEqual([]);
        expect(events).toStrictEqual([
          expect.objectContaining({
            distinctId: "user-1",
            event: "call_transcript_indexed",
            properties: expect.objectContaining({
              call_id: "call-1",
              chat_count: 1,
              transcript_version: 2,
              turn_count: 3,
            }),
          }),
        ]);
      }).pipe(Effect.provide(layer));
    },
  );

  it.effect("drops the summary items a re-summarised call no longer has", () => {
    const { layer } = testLayer({
      ...CALL_ROW,
      summary: { ...CALL_SUMMARY, topics: [] },
    });

    return Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncCallTranscriptToMeilisearch({ callId: "call-1", transcriptVersion: 2 });

      const kept = INDEXED_IDS.filter((id) => id !== "callsum_call-1_agreement_0");

      expect((yield* meilisearch.getCalls).added.map(({ id }) => id)).toStrictEqual(kept);
      expect((yield* meilisearch.getCalls).deletedByFilter).toStrictEqual([
        { filter: keepOnly(kept) },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("indexes the chat of a call skipped for having no transcript", () => {
    const { findSegments, layer } = testLayer({
      ...CALL_ROW,
      processingStatus: "skipped",
      summary: null,
      summaryTranscriptVersion: null,
    });

    return Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncCallTranscriptToMeilisearch({ callId: "call-1", transcriptVersion: 2 });

      expect((yield* meilisearch.getCalls).added.map(({ id }) => id)).toStrictEqual([
        "call_call-1",
        "callchat_chat-1",
      ]);
      expect(findSegments).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it.effect("skips a version the summary no longer covers", () => {
    const { findSegments, layer } = testLayer({ ...CALL_ROW, transcriptVersion: 3 });

    return Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncCallTranscriptToMeilisearch({ callId: "call-1", transcriptVersion: 2 });

      expect(yield* meilisearch.getCalls).toStrictEqual({
        added: [],
        deleted: [],
        deletedByFilter: [],
        updated: [],
      });
      expect(findSegments).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it.effect("skips a call whose summary is still being written", () => {
    const { layer } = testLayer({ ...CALL_ROW, processingStatus: "summarizing" });

    return Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncCallTranscriptToMeilisearch({ callId: "call-1", transcriptVersion: 2 });

      expect((yield* meilisearch.getCalls).added).toStrictEqual([]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("removes every document of a cancelled call", () => {
    const { layer } = testLayer({ ...CALL_ROW, status: "cancelled" });

    return Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncCallTranscriptToMeilisearch({ callId: "call-1", transcriptVersion: 2 });

      expect((yield* meilisearch.getCalls).deletedByFilter).toStrictEqual([
        { filter: 'callId = "call-1"' },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect(
    "reads only a call whose recap hasn't been deleted, so a deleted one is removed",
    () => {
      const { findCall, layer } = testLayer(null);

      return Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* syncCallTranscriptToMeilisearch({ callId: "call-1", transcriptVersion: 2 });

        expect(findCall).toHaveBeenCalledWith(
          expect.objectContaining({ where: { id: "call-1", recapDeletedAt: null } }),
        );
        expect(yield* meilisearch.getCalls).toMatchObject({
          added: [],
          deletedByFilter: [{ filter: 'callId = "call-1"' }],
        });
      }).pipe(Effect.provide(layer));
    },
  );

  it.effect("removes every document of a call whose row is gone", () => {
    const { layer } = testLayer(null);

    return Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncCallTranscriptToMeilisearch({ callId: "call-1", transcriptVersion: 2 });

      expect((yield* meilisearch.getCalls).deletedByFilter).toStrictEqual([
        { filter: 'callId = "call-1"' },
      ]);
    }).pipe(Effect.provide(layer));
  });
});
