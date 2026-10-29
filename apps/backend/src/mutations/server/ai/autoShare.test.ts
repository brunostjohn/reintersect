import type { AutoShareChoice } from "@reintersect/zero/mutations";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { observeRedisPublications } from "@reintersect/effect/test/redis";
import { Effect } from "effect";
import {
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { STORY_ACCESS_CHANNEL } from "#collab/auth/publish";
import { aiServerMutators } from "#mutations/server/ai/index";

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const AUTO_SHARE_EVENTS = new Set([
  "agent_conversation_shared_with_circle",
  "agent_conversation_kept_private",
]);

const seedAutoShareCircle = Effect.fn("test.seedAutoShareCircle")(function* () {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.team.create({
    data: {
      id,
      name: "Everyone",
      emoji: "🌍",
      slug: `everyone-${id}`,
      orgId: REINTERSECT_ORG_ID,
      visibility: "public",
    },
  });
  yield* db.organization.update({
    where: { id: REINTERSECT_ORG_ID },
    data: { agentChatAutoShareTeamId: id },
  });

  return id;
});

const startNewChat = (autoShare?: AutoShareChoice) => {
  const conversationId = createId();

  return runMutator(aiServerMutators.startGeneration, {
    args: {
      conversationId,
      streamId: createId(),
      eventId: createUlid(Date.now()),
      assistantMessageId: createId(),
      assistantEventId: createUlid(Date.now() + 1),
      startedAt: Date.now() + 2500,
      modelProvider: "OpenAICodex",
      modelId: "gpt-5.5",
      userMessage: { id: createId(), content: validParagraphContent },
      autoShare,
    },
    ctx: brunoContext,
  }).pipe(Effect.as(conversationId));
};

const autoShareEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const captured = yield* posthog.getCapturedEvents;

  return captured.filter(({ event }) => AUTO_SHARE_EVENTS.has(event));
});

describe("[zero.server] ai.startGeneration workspace auto-share", () => {
  it.effect(
    "shares the new chat and records the automatic share",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const teamId = yield* seedAutoShareCircle();
        const autoShareId = createId();

        const conversationId = yield* startNewChat({ _tag: "share", shareId: autoShareId });

        const shares = yield* db.sharedCircleToMemberAgentConversation.findMany({
          where: { conversationId },
          select: { id: true, teamId: true, permission: true },
        });
        const events = yield* autoShareEvents;

        expect(shares).toStrictEqual([{ id: autoShareId, teamId, permission: "readWrite" }]);
        expect(events).toHaveLength(1);
        expect(events[0]).toMatchObject({
          event: "agent_conversation_shared_with_circle",
          properties: {
            conversation_id: conversationId,
            target_circle_id: teamId,
            origin: "auto_share",
          },
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "records a chat the owner kept private",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const teamId = yield* seedAutoShareCircle();

        const conversationId = yield* startNewChat({ _tag: "keepPrivate" });

        const shares = yield* db.sharedCircleToMemberAgentConversation.count({
          where: { conversationId },
        });
        const events = yield* autoShareEvents;

        expect(shares).toBe(0);
        expect(events).toHaveLength(1);
        expect(events[0]).toMatchObject({
          event: "agent_conversation_kept_private",
          properties: { conversation_id: conversationId, target_circle_id: teamId },
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "captures nothing while auto-share is off or when the chat started without a choice",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* startNewChat({ _tag: "share", shareId: createId() });
        yield* seedAutoShareCircle();

        const unaskedId = yield* startNewChat();

        expect(yield* autoShareEvents).toStrictEqual([]);
        expect(
          yield* db.sharedCircleToMemberAgentConversation.count({
            where: { conversationId: unaskedId },
          }),
        ).toBe(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "publishes a story access change only when the new chat is shared",
    Effect.fn(
      function* () {
        yield* seedAutoShareCircle();

        const shared = yield* observeRedisPublications({
          operation: startNewChat({ _tag: "share", shareId: createId() }),
        });
        const kept = yield* observeRedisPublications({
          operation: startNewChat({ _tag: "keepPrivate" }),
        });

        expect(
          shared.publications
            .filter(({ channel }) => channel === STORY_ACCESS_CHANNEL)
            .map(({ message }) => JSON.parse(message)),
        ).toStrictEqual([{ _tag: "agentChat", agentConversationId: shared.result }]);
        expect(kept.publications.filter(({ channel }) => channel === STORY_ACCESS_CHANNEL)).toEqual(
          [],
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
