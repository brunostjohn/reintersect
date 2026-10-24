import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  createAllDbsLayer,
  emptyContent,
  REINTERSECT_ORG_ID,
  seedAppConversation,
  seedAppStream,
} from "@reintersect/zero/test";
import { Effect, Layer, Option, Redacted } from "effect";
import { vi } from "vitest";
import { CreateAISummaryAndNotify } from "#jobs/createAISummaryAndNotify";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { markDiscordOrigin } from "#testFixtures/discordOrigin";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";

const summaryMocks = vi.hoisted(() => ({ privacyModes: [] as boolean[] }));

vi.mock("#jobs/createAISummaryAndNotify.utils", async () => {
  const { Effect: EffectRuntime, FiberRef: FiberRefRuntime } = await import("effect");
  const { AiPrivacyMode } = await import("@reintersect/effect/services");

  return {
    summarizePost: () =>
      EffectRuntime.map(FiberRefRuntime.get(AiPrivacyMode), (privacyMode) => {
        summaryMocks.privacyModes.push(privacyMode);

        return { contentSummary: "Grace asked about the release.", betterTitle: "Release plan" };
      }),
  };
});

const scheduled: string[] = [];

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  NotificationsTestLayer,
  Layer.succeed(SearchSyncScheduler, {
    scheduleAgentConversationMessagesSync: () => Effect.void,
    scheduleAssetSync: () => Effect.void,
    scheduleCallTranscriptSync: () => Effect.void,
    scheduleLinkSync: () => Effect.void,
    schedulePostSync: (postId: string) =>
      Effect.sync(() => {
        scheduled.push(`sync:${postId}`);
      }),
    schedulePostDecisionSync: () => Effect.void,
    scheduleMemorySync: () => Effect.void,
    scheduleMemoriesSync: () => Effect.void,
  }),
  Layer.succeed(MemoryScheduling, {
    ...memorySchedulingNoop,
    schedulePostExtraction: ({ postId }) =>
      Effect.sync(() => {
        scheduled.push(`memory:${postId}`);
      }),
  }),
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
);

describe("CreateAISummaryAndNotify", () => {
  it.effect(
    "skips app conversations before any model call, notification or scheduling",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const notifications = yield* NotificationsTest;

        scheduled.length = 0;
        const appStreamId = yield* seedAppStream({ teamId: ALL_HANDS_TEAM_ID });
        const postId = yield* seedAppConversation({
          teamId: ALL_HANDS_TEAM_ID,
          appStreamId,
          lastAppActivityAt: new Date("2026-09-13T09:00:00.000Z"),
        });

        yield* CreateAISummaryAndNotify.run(
          {
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            userId: BRUNO_USER_ID,
            orgId: REINTERSECT_ORG_ID,
            mentionedMemberIds: [],
          },
          Option.none(),
        );

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });

        expect(post.aiGeneratedSummary).toBeNull();
        expect(scheduled).toEqual([]);
        expect(yield* notifications.getScheduledNotifications).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "summarises a Discord conversation with its prompt and answer kept out of AI traces",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        summaryMocks.privacyModes.length = 0;
        yield* db.teamMessageBoardPost.createMany({
          data: ["summary-discord-post", "summary-plain-post"].map((id) => ({
            id,
            authorId: BRUNO_MEMBER_ID,
            content: emptyContent,
            teamId: ALL_HANDS_TEAM_ID,
            title: emptyContent,
          })),
        });
        yield* markDiscordOrigin({
          key: "summary-discord",
          teamId: ALL_HANDS_TEAM_ID,
          postId: "summary-discord-post",
        });

        yield* Effect.forEach(["summary-discord-post", "summary-plain-post"], (postId) =>
          CreateAISummaryAndNotify.run(
            {
              teamId: ALL_HANDS_TEAM_ID,
              postId,
              userId: BRUNO_USER_ID,
              orgId: REINTERSECT_ORG_ID,
              mentionedMemberIds: [],
            },
            Option.none(),
          ),
        );

        const discord = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: "summary-discord-post" },
        });

        expect(summaryMocks.privacyModes).toEqual([true, false]);
        expect(discord.aiGeneratedSummary).toBe("Grace asked about the release.");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
