import type { MemoryExtractionSource } from "@reintersect/agent-memory";
import type { RunMemoryExtractionOptions } from "#memory/runExtraction";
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
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FABIA_CTX,
  REINTERSECT_ORG_ID,
  runMutator,
} from "@reintersect/zero/test";
import { Effect, Layer, Option, TestClock } from "effect";
import { vi } from "vitest";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { SearchSyncScheduler } from "#services/searchSync";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { TypeSafeUnconfiguredTestLayer } from "#testFixtures/typeSafe";
import { markSmalltalkRewind, readSmalltalkCursor, readSmalltalkRewind } from "./cursor.ts";
import { runSmalltalkMemory } from "./run.ts";

const extraction = vi.hoisted(() => ({
  sources: [] as Array<MemoryExtractionSource>,
  scopeKinds: [] as Array<ReadonlyArray<string> | undefined>,
}));

vi.mock("#memory/runExtraction", async () => {
  const { Effect: EffectModule } = await import("effect");

  return {
    runMemoryExtraction: <E, R>(options: RunMemoryExtractionOptions<E, R>) =>
      EffectModule.gen(function* () {
        extraction.sources.push(options.source);
        extraction.scopeKinds.push(options.scopeKinds);
        yield* options.advanceCursor;

        return { added: options.source.newMessages.length };
      }),
  };
});

const NOW = Date.parse("2026-10-10T12:00:00.000Z");

const MINUTE = 60_000;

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
  readonly minutesAgo: number;
}

const say = Effect.fn("test.say")(function* ({ ctx, text, minutesAgo }: SayOptions) {
  const id = createId();
  const createdAt = NOW - minutesAgo * MINUTE;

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

  return id;
});

const fileAsSmalltalk = Effect.fn("test.fileAsSmalltalk")(function* (ids: ReadonlyArray<string>) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.updateMany({
    where: { id: { in: [...ids] } },
    data: { filing: "machine" },
  });
});

const entryOf = Effect.fn("test.entryOf")(function* (messageId: string) {
  const db = yield* PrismaService;

  const entry = yield* db.circleStreamEntry.findUniqueOrThrow({ where: { messageId } });

  return entry.id;
});

const importFromSlack = Effect.fn("test.importFromSlack")(function* (commentId: string) {
  const db = yield* PrismaService;

  const importId = createId();

  yield* db.chatImport.create({
    data: {
      id: importId,
      organizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "export",
      status: "completed",
    },
  });
  yield* db.chatArchiveMessage.create({
    data: {
      id: createId(),
      organizationId: REINTERSECT_ORG_ID,
      importId,
      provider: "slack",
      teamId: ALL_HANDS_TEAM_ID,
      sourceChannelId: "C_GENERAL",
      sourceChannelName: "general",
      sourceMessageId: "1760000000.000100",
      kind: "message",
      plainText: "imported",
      materializedAt: new Date(NOW),
      createdAt: new Date(NOW - 90 * MINUTE),
      commentId,
    },
  });
});

const resetExtraction = Effect.sync(() => {
  extraction.sources.length = 0;
  extraction.scopeKinds.length = 0;
});

const replyIdsOf = (source: MemoryExtractionSource | undefined) =>
  (source?.identities.messageIds ?? []).map((identity) =>
    identity.kind === "reply" ? { postId: identity.postId, replyId: identity.replyId } : identity,
  );

describe("runSmalltalkMemory", () => {
  it.effect(
    "extracts circle-scoped memory from settled unfiled messages and advances the cursor past them",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        extraction.sources.length = 0;
        extraction.scopeKinds.length = 0;
        yield* TestClock.setTime(NOW);

        const coffee = yield* say({
          ctx: BRUNO_CTX,
          text: "I'm in Lisbon all next week",
          minutesAgo: 60,
        });
        const placing = yield* say({
          ctx: FABIA_CTX,
          text: "who has the launch doc?",
          minutesAgo: 50,
        });
        const lunch = yield* say({
          ctx: FABIA_CTX,
          text: "Lisbon in October is lovely",
          minutesAgo: 40,
        });

        yield* fileAsSmalltalk([coffee, lunch]);

        const first = yield* runSmalltalkMemory(ALL_HANDS_TEAM_ID);
        const afterFirst = yield* readSmalltalkCursor(ALL_HANDS_TEAM_ID);

        expect(first).toMatchObject({ _tag: "Extracted", added: 1 });
        expect(afterFirst).toEqual(Option.some(yield* entryOf(coffee)));
        expect(replyIdsOf(extraction.sources[0])).toEqual([{ postId: null, replyId: coffee }]);
        expect(extraction.sources[0]?.mode.privateSource).toBe(true);
        expect(extraction.scopeKinds[0]).toEqual(["circle"]);
        expect(extraction.sources[0]?.circles.map(({ handle }) => handle)).toEqual(["c1"]);
        expect(extraction.sources[0]?.workspace.profile).toBeNull();

        yield* db.teamMessageBoardPostComment.update({
          where: { id: placing },
          data: { filing: "corrected" },
        });

        const second = yield* runSmalltalkMemory(ALL_HANDS_TEAM_ID);

        expect(second).toMatchObject({ _tag: "Extracted", added: 2 });
        expect(replyIdsOf(extraction.sources[1])).toEqual([
          { postId: null, replyId: placing },
          { postId: null, replyId: lunch },
        ]);
        expect(yield* readSmalltalkCursor(ALL_HANDS_TEAM_ID)).toEqual(
          Option.some(yield* entryOf(lunch)),
        );

        const third = yield* runSmalltalkMemory(ALL_HANDS_TEAM_ID);

        expect(third).toMatchObject({ _tag: "Extracted", added: 0, more: false });
        expect(extraction.sources).toHaveLength(2);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves messages younger than the label freeze for the next window",
    () =>
      Effect.gen(function* () {
        extraction.sources.length = 0;
        extraction.scopeKinds.length = 0;
        yield* TestClock.setTime(NOW);

        const fresh = yield* say({ ctx: BRUNO_CTX, text: "happy friday everyone", minutesAgo: 2 });

        yield* fileAsSmalltalk([fresh]);

        const result = yield* runSmalltalkMemory(ALL_HANDS_TEAM_ID);

        expect(result).toMatchObject({ _tag: "Extracted", added: 0 });
        expect(extraction.sources).toHaveLength(0);
        expect(yield* readSmalltalkCursor(ALL_HANDS_TEAM_ID)).toEqual(Option.none());
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "extracts a message still pending past the pending horizon, as in shadow visibility",
    () =>
      Effect.gen(function* () {
        yield* resetExtraction;
        yield* TestClock.setTime(NOW);

        const pending = yield* say({ ctx: BRUNO_CTX, text: "I'm off on Friday", minutesAgo: 90 });
        const result = yield* runSmalltalkMemory(ALL_HANDS_TEAM_ID);

        expect(result).toMatchObject({ _tag: "Extracted", added: 1 });
        expect(replyIdsOf(extraction.sources[0])).toEqual([{ postId: null, replyId: pending }]);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves out chat history the chat import already remembers",
    () =>
      Effect.gen(function* () {
        yield* resetExtraction;
        yield* TestClock.setTime(NOW);

        const imported = yield* say({ ctx: BRUNO_CTX, text: "From Slack", minutesAgo: 90 });
        const native = yield* say({ ctx: FABIA_CTX, text: "Typed here", minutesAgo: 80 });

        yield* fileAsSmalltalk([imported, native]);
        yield* importFromSlack(imported);

        const result = yield* runSmalltalkMemory(ALL_HANDS_TEAM_ID);

        expect(result).toMatchObject({ _tag: "Extracted", added: 1 });
        expect(replyIdsOf(extraction.sources[0])).toEqual([{ postId: null, replyId: native }]);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "re-reads the window of an unfiled message edited after extraction, once",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* resetExtraction;
        yield* TestClock.setTime(NOW);

        const first = yield* say({ ctx: BRUNO_CTX, text: "Standup moves to 10", minutesAgo: 90 });
        const edited = yield* say({ ctx: FABIA_CTX, text: "I'm in Lisbon", minutesAgo: 80 });

        yield* fileAsSmalltalk([first, edited]);
        yield* runSmalltalkMemory(ALL_HANDS_TEAM_ID);

        const cursor = yield* readSmalltalkCursor(ALL_HANDS_TEAM_ID);

        yield* db.teamMessageBoardPostComment.update({
          where: { id: edited },
          data: {
            content: {
              type: "doc",
              content: [{ type: "paragraph", content: [{ type: "text", text: "I'm in Porto" }] }],
            },
            editedAt: new Date(NOW),
          },
        });
        yield* markSmalltalkRewind({ teamId: ALL_HANDS_TEAM_ID, entryId: yield* entryOf(edited) });

        const rewound = yield* runSmalltalkMemory(ALL_HANDS_TEAM_ID);

        expect(rewound).toMatchObject({ _tag: "Extracted", added: 1, more: false });
        expect(replyIdsOf(extraction.sources[1])).toEqual([{ postId: null, replyId: edited }]);
        expect(extraction.sources[1]?.newMessages.map(({ text }) => text)).toEqual([
          expect.stringContaining("Porto"),
        ]);
        expect(yield* readSmalltalkCursor(ALL_HANDS_TEAM_ID)).toEqual(cursor);
        expect(yield* readSmalltalkRewind(ALL_HANDS_TEAM_ID)).toEqual(Option.none());

        yield* runSmalltalkMemory(ALL_HANDS_TEAM_ID);

        expect(extraction.sources).toHaveLength(2);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
