import type { MemoryExtractionSource } from "@reintersect/agent-memory";
import type { RunMemoryExtractionOptions } from "#memory/runExtraction";
import type { JsonObject, ProcessBackfillOptions } from "./types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { AgentMemory } from "@reintersect/agent-memory";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import {
  MeilisearchTestLayer,
  RedisTestLayer,
  UserModelCredentialsTestLayer,
} from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { circleChatClientMutators } from "@reintersect/zero/mutations";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  REINTERSECT_ORG_ID,
  runMutator,
} from "@reintersect/zero/test";
import { Effect, Layer, Option, TestClock } from "effect";
import { vi } from "vitest";
import { advanceSmalltalkCursor, readSmalltalkCursor } from "#circleChat/smalltalk/cursor";
import { SearchSyncScheduler } from "#services/searchSync";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { TypeSafeUnconfiguredTestLayer } from "#testFixtures/typeSafe";
import { UnfiledChatMemoryBackfill } from "./unfiledChatMemory";

const extraction = vi.hoisted(() => ({
  sources: [] as Array<MemoryExtractionSource>,
  triggers: [] as Array<string>,
}));

vi.mock("#memory/runExtraction", async () => {
  const { Effect: EffectModule } = await import("effect");

  return {
    runMemoryExtraction: <E, R>(options: RunMemoryExtractionOptions<E, R>) =>
      EffectModule.gen(function* () {
        extraction.sources.push(options.source);
        extraction.triggers.push(options.analytics.trigger);
        yield* options.advanceCursor;

        return { added: options.source.newMessages.length };
      }),
  };
});

const NOW = Date.parse("2026-10-10T12:00:00.000Z");

const DAY = 24 * 60 * 60_000;

const CUTOFF = new Date("2100-01-01T00:00:00.000Z");

const SCOPE = { kind: "workspaces", workspaceIds: [REINTERSECT_ORG_ID] } as const;

const PARAMETERS = { overrideFeatureGates: true };

const testLayer = Layer.mergeAll(
  AgentMemory.DefaultWithoutDependencies.pipe(
    Layer.provideMerge(Layer.mergeAll(createAllDbsLayer({ seed: true }), MeilisearchTestLayer)),
  ),
  RedisTestLayer,
  AiObservabilityDisabled,
  UserModelCredentialsTestLayer,
  MemorySchedulingNoop,
  TypeSafeUnconfiguredTestLayer,
  Layer.succeed(KeyValueStore.KeyValueStore, {} as never),
  Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
  Layer.succeed(SearchSyncScheduler, { scheduleMemorySync: () => Effect.void } as never),
);

interface SayOptions {
  readonly ctx: typeof BRUNO_CTX;
  readonly text: string;
  readonly daysAgo: number;
}

const say = Effect.fn("test.say")(function* ({ ctx, text, daysAgo }: SayOptions) {
  const db = yield* PrismaService;

  const id = createId();
  const createdAt = NOW - daysAgo * DAY;

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument(text),
    },
    ctx,
  });
  yield* db.teamMessageBoardPostComment.update({ where: { id }, data: { filing: "machine" } });

  return id;
});

const entryOf = Effect.fn("test.entryOf")(function* (messageId: string) {
  const db = yield* PrismaService;

  const entry = yield* db.circleStreamEntry.findUniqueOrThrow({ where: { messageId } });

  return entry.id;
});

const processRequest = (checkpoint: JsonObject | null): ProcessBackfillOptions => ({
  scope: SCOPE,
  cutoff: CUTOFF,
  parameters: PARAMETERS,
  target: {
    kind: "circle",
    id: ALL_HANDS_TEAM_ID,
    workspaceIds: [REINTERSECT_ORG_ID],
    attributes: {},
  },
  checkpoint,
  itemId: "item-1",
  runId: "run-1",
});

const resetExtraction = Effect.sync(() => {
  extraction.sources.length = 0;
  extraction.triggers.length = 0;
});

const replyIdsOf = (source: MemoryExtractionSource | undefined) =>
  (source?.identities.messageIds ?? []).flatMap((identity) =>
    identity.kind === "reply" ? [identity.replyId] : [],
  );

describe("UnfiledChatMemoryBackfill", () => {
  it.effect(
    "lists each chat circle with its unfiled message count",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW);
        yield* say({ ctx: BRUNO_CTX, text: "I'm in Lisbon all next week", daysAgo: 10 });
        yield* say({ ctx: FABIA_CTX, text: "Lisbon in October is lovely", daysAgo: 9 });

        const page = yield* UnfiledChatMemoryBackfill.discover({
          scope: SCOPE,
          cutoff: CUTOFF,
          parameters: PARAMETERS,
          cursor: null,
        });

        expect(page.items).toContainEqual({
          kind: "circle",
          id: ALL_HANDS_TEAM_ID,
          workspaceIds: [REINTERSECT_ORG_ID],
          attributes: { messages: 2 },
        });
        expect(page.nextCursor).toBeNull();
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "walks unfiled history older than the live lookback up to the live cursor, without moving it",
    () =>
      Effect.gen(function* () {
        yield* resetExtraction;
        yield* TestClock.setTime(NOW);

        const oldest = yield* say({ ctx: BRUNO_CTX, text: "We moved to Lisbon", daysAgo: 30 });
        const covered = yield* say({ ctx: FABIA_CTX, text: "Welcome to Lisbon", daysAgo: 20 });

        yield* say({ ctx: BRUNO_CTX, text: "Already remembered live", daysAgo: 1 });

        const liveCursor = yield* entryOf(covered);

        yield* advanceSmalltalkCursor({ teamId: ALL_HANDS_TEAM_ID, entryId: liveCursor });

        const outcome = yield* UnfiledChatMemoryBackfill.process(processRequest(null));

        expect(outcome).toEqual({
          status: "succeeded",
          metrics: { windows: 1, messages: 2, added: 2 },
        });
        expect(replyIdsOf(extraction.sources[0])).toEqual([oldest, covered]);
        expect(extraction.triggers).toEqual(["backfill"]);
        expect(yield* readSmalltalkCursor(ALL_HANDS_TEAM_ID)).toEqual(Option.some(liveCursor));
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "waits out the gap between windows without reading anything",
    () =>
      Effect.gen(function* () {
        yield* resetExtraction;
        yield* TestClock.setTime(NOW);
        yield* say({ ctx: BRUNO_CTX, text: "We moved to Lisbon", daysAgo: 30 });

        const checkpoint = {
          after: null,
          through: null,
          notBefore: NOW + 1000,
          windows: 1,
          messages: 1,
          added: 1,
        };
        const outcome = yield* UnfiledChatMemoryBackfill.process(processRequest(checkpoint));

        expect(outcome).toEqual({ status: "pending", checkpoint });
        expect(extraction.sources).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips a circle outside the run's workspaces",
    () =>
      Effect.gen(function* () {
        const outcome = yield* UnfiledChatMemoryBackfill.process({
          ...processRequest(null),
          scope: { kind: "workspaces", workspaceIds: ["another-workspace"] },
        });

        expect(outcome).toEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
