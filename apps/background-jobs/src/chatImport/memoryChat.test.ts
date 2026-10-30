import { OpenRouterClient } from "@effect/ai-openrouter";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { ALL_HANDS_TEAM_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { UserModelCredentialsTestLayer } from "@reintersect/effect/test";
import { Array, Effect, Layer, Option } from "effect";
import {
  archiveSeed,
  BOT_PERSON,
  CHAT_CHANNEL,
  CHAT_IMPORT_ID,
  ChatImportTestLayer,
  MEMBER_PERSON,
  runCircleToEnd,
  seedChatImport,
} from "#chatImport/chat/testFixtures";
import { buildImportedChatMemorySource, loadChatDayMessages } from "#chatImport/memoryChat";
import { planChatImportMemory } from "#chatImport/memoryPlan";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { SearchSyncScheduler } from "#services/searchSync";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";

const TEAM_ID = ALL_HANDS_TEAM_ID;

const DAY = "2026-08-01";

const WINDOW = {
  day: DAY,
  part: 0,
  from: { at: 1_785_578_400_000, id: "sam_memory_1" },
  through: { at: 1_785_578_520_000, id: "sam_memory_3" },
  privateSource: false,
  sourceChannelId: CHAT_CHANNEL,
  teamId: TEAM_ID,
};

const testLayer = Layer.mergeAll(
  AgentMemory.DefaultWithoutDependencies.pipe(Layer.provideMerge(ChatImportTestLayer)),
  UserModelCredentialsTestLayer,
  MemorySchedulingNoop,
  Layer.succeed(KeyValueStore.KeyValueStore, {} as never),
  Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
  Layer.succeed(SearchSyncScheduler, { scheduleMemorySync: () => Effect.void } as never),
);

const history = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedChatImport({ teamId: TEAM_ID });
  yield* db.chatArchiveMessage.createMany({
    data: [
      archiveSeed({
        id: "sam_memory_1",
        ts: "1785578400.000100",
        text: "We deploy on Fridays after the freeze lifts",
        teamId: TEAM_ID,
      }),
      archiveSeed({
        id: "sam_memory_2",
        ts: "1785578460.000200",
        authorId: MEMBER_PERSON,
        text: "The migration lock is held by the old worker",
        teamId: TEAM_ID,
      }),
      archiveSeed({
        id: "sam_memory_3",
        ts: "1785578520.000300",
        text: "Rollbacks need a second approver",
        teamId: TEAM_ID,
      }),
      archiveSeed({
        id: "sam_memory_bot",
        ts: "1785578580.000400",
        authorId: BOT_PERSON,
        text: "Build 4182 passed",
        teamId: TEAM_ID,
      }),
      archiveSeed({
        id: "sam_memory_old_parent",
        ts: "1785578640.000500",
        text: "An older thread starter kept for its reply",
        teamId: TEAM_ID,
        outsideWindow: true,
      }),
    ],
  });
  yield* runCircleToEnd({ teamId: TEAM_ID });
});

describe("chat import memory for chat circles", () => {
  it.effect(
    "plans one unit per circle, channel and day of chat history, and no archive window for it",
    () =>
      Effect.gen(function* () {
        yield* history;

        expect(yield* planChatImportMemory(CHAT_IMPORT_ID)).toEqual({
          capped: false,
          posts: 0,
          windows: 1,
          units: [
            {
              kind: "chat",
              key: `chat:${TEAM_ID}:${CHAT_CHANNEL}:${DAY}`,
              at: 1_785_578_520_000,
              window: WINDOW,
            },
          ],
        });
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "loads only the messages inside the unit's part of the day",
    () =>
      Effect.gen(function* () {
        yield* history;

        const firstTwo = yield* loadChatDayMessages({
          importId: CHAT_IMPORT_ID,
          window: { ...WINDOW, through: { at: 1_785_578_460_000, id: "sam_memory_2" } },
        });
        const lastOne = yield* loadChatDayMessages({
          importId: CHAT_IMPORT_ID,
          window: { ...WINDOW, part: 1, from: WINDOW.through },
        });

        expect(Array.map(firstTwo, ({ text }) => text)).toEqual([
          "We deploy on Fridays after the freeze lifts",
          "The migration lock is held by the old worker",
        ]);
        expect(Array.map(lastOne, ({ text }) => text)).toEqual([
          "Rollbacks need a second approver",
        ]);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "points each memory source at the imported chat message, inside the private circle only",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* history;

        const messages = yield* loadChatDayMessages({ importId: CHAT_IMPORT_ID, window: WINDOW });
        const built = yield* buildImportedChatMemorySource({
          currentDate: "2026-10-12",
          organizationId: REINTERSECT_ORG_ID,
          window: WINDOW,
          messages,
        });
        const chatRows = yield* db.teamMessageBoardPostComment.findMany({
          where: { teamId: TEAM_ID, chatArchiveMessage: { isNot: null } },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: { id: true },
        });

        expect(Array.map(messages, ({ id }) => id)).toEqual(
          Array.map(Array.take(chatRows, 3), ({ id }) => id),
        );
        expect(built.source.mode).toMatchObject({
          sourceKind: "circle_conversation",
          privateSource: true,
        });
        expect(Array.map(built.source.circles, ({ isPrimary }) => isPrimary)).toEqual([true]);
        expect(built.source.identities.circleIds).toEqual([{ handle: "c1", teamId: TEAM_ID }]);
        expect(
          Array.map(built.source.identities.messageIds, (identity) =>
            identity.kind === "reply"
              ? Option.some({ postId: identity.postId, replyId: identity.replyId })
              : Option.none(),
          ),
        ).toEqual(Array.map(messages, ({ id }) => Option.some({ postId: null, replyId: id })));
        expect(built.source.circles[0]?.bookmarks).toBeUndefined();
        expect(built.scopeKinds).toEqual(["circle"]);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "extracts a public channel in a public circle like live public circle chat, workspace included",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* history;
        yield* db.team.update({ where: { id: TEAM_ID }, data: { visibility: "public" } });

        const messages = yield* loadChatDayMessages({ importId: CHAT_IMPORT_ID, window: WINDOW });
        const built = yield* buildImportedChatMemorySource({
          currentDate: "2026-10-12",
          organizationId: REINTERSECT_ORG_ID,
          window: WINDOW,
          messages,
        });

        expect(built.source.mode).toMatchObject({
          sourceKind: "circle_conversation",
          privateSource: false,
        });
        expect(built.source.circles[0]?.bookmarks?.length).toBeGreaterThan(0);
        expect(built.source.identities.circleIds).toEqual([{ handle: "c1", teamId: TEAM_ID }]);
        expect(built.scopeKinds).toEqual(["circle", "workspace"]);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a private channel inside its circle even when the circle is public",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* history;
        yield* db.team.update({ where: { id: TEAM_ID }, data: { visibility: "public" } });

        const privateWindow = { ...WINDOW, privateSource: true };
        const messages = yield* loadChatDayMessages({
          importId: CHAT_IMPORT_ID,
          window: privateWindow,
        });
        const built = yield* buildImportedChatMemorySource({
          currentDate: "2026-10-12",
          organizationId: REINTERSECT_ORG_ID,
          window: privateWindow,
          messages,
        });

        expect(built.source.mode).toMatchObject({ privateSource: true });
        expect(built.source.circles[0]?.bookmarks).toBeUndefined();
        expect(built.scopeKinds).toEqual(["circle"]);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
