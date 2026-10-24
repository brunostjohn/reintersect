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
} from "effect";
import { DmTaskModel } from "#dmExtras/model";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { runCirclePromiseLane, scanCircleChatPromises } from "./circleChat.ts";
import { readingLinesClear } from "./standaloneTestFixtures.ts";

const NOW = Date.parse("2026-10-12T09:10:00.000Z");

const MINUTE = Duration.toMillis(Duration.minutes(1));

const SENT_AT = NOW - MINUTE;

const SAID_LAST_WEEK = new Date("2026-10-05T14:00:00.000Z");

const COMMITMENT = "I'll send you the venue shortlist by Friday";

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  RedisTestLayer,
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
);

interface ChatSeed {
  readonly id: string;
  readonly atMs: number;
  readonly saidAt: Date | null;
  readonly authorId?: string;
  readonly text?: string;
  readonly filing?: "pending" | "explicit";
}

const seedChatMessage = Effect.fn("test.seedChatMessage")(function* ({
  id,
  atMs,
  saidAt,
  authorId = FABIA_MEMBER_ID,
  text = COMMITMENT,
  filing,
}: ChatSeed) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id,
      teamId: ALL_HANDS_TEAM_ID,
      authorId,
      content: textDocument(text),
      createdAt: new Date(atMs),
      saidAt,
      filing,
      streamEntry: {
        create: {
          id: createUlid(atMs),
          teamId: ALL_HANDS_TEAM_ID,
          kind: "message",
          createdAt: new Date(atMs),
        },
      },
    },
  });
});

const promiseFor = (messageId: string, index: number) => ({
  key: `N${index + 1}`,
  messageId,
  ownerId: FABIA_MEMBER_ID,
  counterpartIds: [],
  text: "Send the venue shortlist",
  due: { date: "2026-10-16", time: "17:00" },
  confidence: 0.9,
  replaces: null,
});

const promisingModel = (prompts: Ref.Ref<ReadonlyArray<string>>) =>
  readingLinesClear(
    DmTaskModel.of({
      generate: <A, I extends Record<string, unknown>>({ prompt, schema }: DmModelRequest<A, I>) =>
        Ref.update(prompts, Array.append(prompt)).pipe(
          Effect.as<DmModelResponse<A>>({
            value: Schema.decodeUnknownOption(schema)({
              promises: Array.map(
                Array.filter(["chat-native", "chat-moved"], (messageId) =>
                  prompt.includes(`  message:\n  [${messageId}]`),
                ),
                promiseFor,
              ),
              withdrawals: [],
            }),
            costUsd: Option.some(0.002),
          }),
        ),
    }),
  );

const releasingModel = (prompts: Ref.Ref<ReadonlyArray<string>>) =>
  readingLinesClear(
    DmTaskModel.of({
      generate: <A, I extends Record<string, unknown>>({ prompt, schema }: DmModelRequest<A, I>) =>
        Ref.update(prompts, Array.append(prompt)).pipe(
          Effect.as<DmModelResponse<A>>({
            value: Schema.decodeUnknownOption(schema)({
              promises: [],
              withdrawals: [{ messageId: "chat-release", promise: "P1", confidence: 0.9 }],
            }),
            costUsd: Option.some(0.002),
          }),
        ),
    }),
  );

const promisesOn = (chatMessageId: string) =>
  Effect.flatMap(PrismaService, (db) => db.memberPromise.count({ where: { chatMessageId } }));

describe("runCirclePromiseLane", () => {
  it.effect(
    "reads a line sent straight into a conversation at once, and holds a line still waiting for placement",
    () =>
      Effect.gen(function* () {
        const prompts = yield* Ref.make<ReadonlyArray<string>>([]);
        const lane = (nowMs: number) =>
          runCirclePromiseLane({ teamId: ALL_HANDS_TEAM_ID, nowMs, requestKey: "lane" }).pipe(
            Effect.provideService(DmTaskModel, promisingModel(prompts)),
          );

        yield* seedChatMessage({ id: "chat-native", atMs: NOW - 2000, saidAt: null });
        yield* seedChatMessage({
          id: "chat-moved",
          atMs: NOW - 1000,
          saidAt: null,
          filing: "pending",
        });

        expect(yield* lane(NOW)).toBe(1);
        expect(yield* promisesOn("chat-native")).toBe(1);
        expect(yield* promisesOn("chat-moved")).toBe(0);
        expect(yield* Ref.get(prompts)).toEqual([expect.not.stringContaining("[chat-moved]")]);

        expect(yield* lane(NOW + MINUTE)).toBe(1);
        expect(yield* promisesOn("chat-moved")).toBe(1);
        expect(yield* promisesOn("chat-native")).toBe(1);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
        Effect.provide(testLayer),
      ),
    { timeout: 60_000 },
  );
});

describe("runCirclePromiseLane context", () => {
  it.effect(
    "shows a line the earlier lane already read as context and never reads a promise on it again",
    () =>
      Effect.gen(function* () {
        const prompts = yield* Ref.make<ReadonlyArray<string>>([]);

        yield* seedChatMessage({
          id: "chat-ask",
          atMs: NOW - 20 * MINUTE,
          saidAt: null,
          authorId: BRUNO_MEMBER_ID,
          text: "Can you send Ada the venue shortlist?",
        });
        yield* seedChatMessage({ id: "chat-native", atMs: NOW - 2000, saidAt: null });

        expect(
          yield* runCirclePromiseLane({
            teamId: ALL_HANDS_TEAM_ID,
            nowMs: NOW,
            requestKey: "lane",
          }).pipe(Effect.provideService(DmTaskModel, promisingModel(prompts))),
        ).toBe(1);

        const [asked] = yield* Ref.get(prompts);

        expect(asked).toContain("[chat-ask]");
        expect(asked).toContain("Can you send Ada the venue shortlist?");
        expect(yield* promisesOn("chat-native")).toBe(1);
        expect(yield* promisesOn("chat-ask")).toBe(0);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
        Effect.provide(testLayer),
      ),
    { timeout: 60_000 },
  );
});

describe("scanCircleChatPromises", () => {
  it.effect(
    "reads a promise made in the circle and never re-reads a copy moved in from a DM",
    () =>
      Effect.gen(function* () {
        const prompts = yield* Ref.make<ReadonlyArray<string>>([]);
        const scan = (nowMs: number) =>
          scanCircleChatPromises(nowMs).pipe(
            Effect.provideService(DmTaskModel, promisingModel(prompts)),
          );

        yield* seedChatMessage({ id: "chat-moved", atMs: SENT_AT, saidAt: SAID_LAST_WEEK });
        yield* seedChatMessage({ id: "chat-native", atMs: SENT_AT + 1000, saidAt: null });

        expect(yield* scan(NOW)).toBe(1);
        expect(yield* promisesOn("chat-native")).toBe(1);
        expect(yield* promisesOn("chat-moved")).toBe(0);

        const asked = yield* Ref.get(prompts);

        expect(asked).toHaveLength(1);
        expect(asked[0]).toContain("[chat-native]");
        expect(asked[0]).not.toContain("[chat-moved]");

        expect(yield* scan(NOW + MINUTE)).toBe(0);
        expect(yield* Ref.get(prompts)).toHaveLength(1);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
        Effect.provide(testLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "closes a promise made last week when the person it was made to says it is no longer needed",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const prompts = yield* Ref.make<ReadonlyArray<string>>([]);

        yield* seedChatMessage({
          id: "chat-promise",
          atMs: SAID_LAST_WEEK.getTime(),
          saidAt: null,
          authorId: BRUNO_MEMBER_ID,
          text: "I'll dig out last year's brochure for you",
        });
        const promise = yield* db.memberPromise.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            ownerMemberId: BRUNO_MEMBER_ID,
            text: "Dig out last year's brochure for Fabia",
            source: "circleChat",
            sourceKey: "circleChat:chat-promise:0",
            chatMessageId: "chat-promise",
            teamId: ALL_HANDS_TEAM_ID,
            confidence: 0.9,
            extractorVersion: "test",
            counterparts: { create: { memberId: FABIA_MEMBER_ID } },
          },
          select: { id: true },
        });

        yield* seedChatMessage({
          id: "chat-release",
          atMs: SENT_AT,
          saidAt: null,
          text: "no need any more, found it in the archive",
        });
        yield* scanCircleChatPromises(NOW).pipe(
          Effect.provideService(DmTaskModel, releasingModel(prompts)),
        );

        const [asked] = yield* Ref.get(prompts);

        expect(asked).toContain("  can release: P1");
        expect(asked).not.toContain(promise.id);
        expect(
          yield* db.memberPromise.findUniqueOrThrow({
            where: { id: promise.id },
            select: { status: true, statusChangedById: true },
          }),
        ).toStrictEqual({ status: "withdrawn", statusChangedById: FABIA_MEMBER_ID });
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
        Effect.provide(testLayer),
      ),
    { timeout: 60_000 },
  );
});
