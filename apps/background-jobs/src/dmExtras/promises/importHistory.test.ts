import type { DmModelRequest, DmModelResponse } from "#dmExtras/types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import {
  Array,
  ConfigProvider,
  Duration,
  Effect,
  Layer,
  Option,
  Redacted,
  Ref,
  Schema,
  TestClock,
} from "effect";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { HISTORY_PROMISE_PAGE } from "#dmExtras/constants";
import { DmTaskModel } from "#dmExtras/model";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { runImportHistoryPromises } from "./importHistory.ts";
import { readingLinesClear } from "./standaloneTestFixtures.ts";

const IMPORT_ID = "chat-history-promises-import";

const NOW = Date.parse("2026-10-20T09:00:00.000Z");

const MINUTE = Duration.toMillis(Duration.minutes(1));

const DAY = Duration.toMillis(Duration.days(1));

const FILLER_FROM = NOW - 13 * DAY;

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  RedisTestLayer,
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
  ChatImportSchedulingTest,
);

const DUE_DATES: Readonly<Record<string, string>> = {
  "chat-old": "2026-10-03",
  "chat-overdue": "2026-10-16",
  "chat-recent": "2026-10-25",
};

const promisesIn = (prompt: string) => ({
  promises: Array.map(
    Array.filter(Object.keys(DUE_DATES), (messageId) =>
      prompt.includes(`  message:\n  [${messageId}]`),
    ),
    (messageId, index) => ({
      key: `N${index + 1}`,
      messageId,
      ownerId: FABIA_MEMBER_ID,
      counterpartIds: [],
      text: "Send the venue shortlist",
      due: { date: DUE_DATES[messageId] ?? "2026-10-25", time: "17:00" },
      confidence: 0.9,
      replaces: null,
    }),
  ),
  withdrawals: [],
});

const promisingModel = (prompts: Ref.Ref<ReadonlyArray<string>>) =>
  readingLinesClear(
    DmTaskModel.of({
      generate: <A, I extends Record<string, unknown>>({ prompt, schema }: DmModelRequest<A, I>) =>
        Ref.update(prompts, Array.append(prompt)).pipe(
          Effect.as<DmModelResponse<A>>({
            value: Schema.decodeUnknownOption(schema)(promisesIn(prompt)),
            costUsd: Option.some(0.002),
          }),
        ),
    }),
  );

interface ImportedLine {
  readonly id: string;
  readonly atMs: number;
  readonly text: string;
  readonly authorId?: string;
}

const linesOf = (lines: ReadonlyArray<ImportedLine>) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.teamMessageBoardPostComment.createMany({
      data: Array.map(lines, ({ id, atMs, text, authorId = FABIA_MEMBER_ID }) => ({
        id,
        teamId: ALL_HANDS_TEAM_ID,
        authorId,
        content: textDocument(text),
        filing: "machine" as const,
        createdAt: new Date(atMs),
        updatedAt: new Date(atMs),
      })),
    });
    yield* db.circleStreamEntry.createMany({
      data: Array.map(lines, ({ id, atMs }) => ({
        id: createUlid(atMs),
        teamId: ALL_HANDS_TEAM_ID,
        kind: "message" as const,
        messageId: id,
        createdAt: new Date(atMs),
      })),
    });
    yield* db.chatArchiveMessage.createMany({
      data: Array.map(lines, ({ id, atMs, text }) => ({
        id: `archive-${id}`,
        organizationId: REINTERSECT_ORG_ID,
        importId: IMPORT_ID,
        provider: "slack" as const,
        teamId: ALL_HANDS_TEAM_ID,
        sourceChannelId: "C_GENERAL",
        sourceChannelName: "general",
        sourceMessageId: `${atMs / 1000}.000100`,
        kind: "message" as const,
        plainText: text,
        materializedAt: new Date(NOW),
        createdAt: new Date(atMs),
        commentId: id,
      })),
    });
  });

const seedImport = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "export",
      status: "completed",
    },
  });
  yield* linesOf([
    {
      id: "chat-old",
      atMs: NOW - 20 * DAY,
      text: "I'll send you the venue shortlist by Friday",
    },
    ...Array.makeBy(HISTORY_PROMISE_PAGE, (index) => ({
      id: `chat-filler-${String(index).padStart(3, "0")}`,
      atMs: FILLER_FROM + index * MINUTE,
      text: `note ${index}`,
      authorId: BRUNO_MEMBER_ID,
    })),
    { id: "chat-overdue", atMs: NOW - 5 * DAY, text: "I'll send the invoice over tomorrow" },
    { id: "chat-recent", atMs: NOW - 2 * DAY, text: "I'll book the venue by next Saturday" },
  ]);
});

const scheduledPages = Effect.flatMap(ChatImportSchedulingRecorder, (recorder) =>
  Effect.map(Ref.get(recorder), (calls) =>
    Array.filterMap(calls, (call) =>
      call.job === "historyPromises" ? Option.some(call) : Option.none(),
    ),
  ),
);

const promisesOn = (chatMessageId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberPromise.findMany({
      where: { chatMessageId },
      select: { createdAt: true, dueAt: true, status: true, teamId: true },
    }),
  );

describe("runImportHistoryPromises", () => {
  it.effect(
    "pages the import's chat circles, carries on from its cursor and keeps only recent promises not yet due",
    () =>
      Effect.gen(function* () {
        const prompts = yield* Ref.make<ReadonlyArray<string>>([]);
        const run = (cursor?: string) =>
          runImportHistoryPromises({ importId: IMPORT_ID, cursor }).pipe(
            Effect.provideService(DmTaskModel, promisingModel(prompts)),
          );

        yield* seedImport;
        yield* TestClock.setTime(NOW);

        expect(yield* run()).toBe(0);
        expect(yield* Ref.get(prompts)).toStrictEqual([]);

        const [firstPage, ...laterPages] = yield* scheduledPages;

        expect(laterPages).toStrictEqual([]);
        expect(firstPage).toMatchObject({ job: "historyPromises", importId: IMPORT_ID });
        expect(JSON.parse(firstPage?.cursor ?? "null")).toStrictEqual({
          teamId: ALL_HANDS_TEAM_ID,
          atMs: FILLER_FROM + (HISTORY_PROMISE_PAGE - 1) * MINUTE,
          id: `chat-filler-${String(HISTORY_PROMISE_PAGE - 1).padStart(3, "0")}`,
        });

        expect(yield* run(firstPage?.cursor)).toBe(1);
        expect(yield* scheduledPages).toHaveLength(1);
        expect(yield* promisesOn("chat-recent")).toStrictEqual([
          {
            createdAt: new Date(NOW - 2 * DAY),
            dueAt: expect.any(Date),
            status: "open",
            teamId: ALL_HANDS_TEAM_ID,
          },
        ]);
        expect(yield* promisesOn("chat-overdue")).toStrictEqual([]);
        expect(yield* promisesOn("chat-old")).toStrictEqual([]);

        const asked = yield* Ref.get(prompts);

        expect(asked.some((prompt) => prompt.includes("[chat-recent]"))).toBe(true);
        expect(asked.some((prompt) => prompt.includes("  message:\n  [chat-old]"))).toBe(false);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
        Effect.provide(testLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "does nothing for an import with no chat circle history",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW);

        expect(
          yield* runImportHistoryPromises({ importId: "missing-import" }).pipe(
            Effect.provideService(
              DmTaskModel,
              DmTaskModel.of({ generate: () => Effect.dieMessage("No model call expected") }),
            ),
          ),
        ).toBe(0);
        expect(yield* scheduledPages).toStrictEqual([]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
        Effect.provide(testLayer),
      ),
    { timeout: 60_000 },
  );
});
