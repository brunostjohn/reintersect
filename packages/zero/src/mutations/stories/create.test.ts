import type { StoryAudienceArg } from "#mutations/stories/schemas";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import {
  agentChatSourceKey,
  circleStoryGate,
  conversationSourceKey,
  STORY_PHASE_RANK,
} from "@reintersect/effect/schema";
import { Effect, Exit } from "effect";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runMutator,
  STORY_SEED_TIME,
  sandboxBrunoCtx,
  seedConversation,
  storySeedMinute,
} from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import {
  STORY_AUDIENCE_REFUSED_MESSAGE,
  storyCreateClientMutators,
} from "#mutations/stories/create";
import { manualStoryEmoji } from "#mutations/stories/manualEmoji";
import { STORY_SOURCE_UNAVAILABLE_MESSAGE } from "#mutations/stories/sourceTargets";

type Ctx = typeof BRUNO_CTX;

type CreateSourceKind = "conversation" | "call" | "agentChat" | "codingSession";

interface CreateOptions {
  readonly audience: StoryAudienceArg;
  readonly from?: { readonly kind: CreateSourceKind; readonly targetId: string };
}

const AUDIENCE_REFUSED = Exit.fail(
  new NotAllowedException({ message: STORY_AUDIENCE_REFUSED_MESSAGE }),
);

const create = (ctx: Ctx, { audience, from }: CreateOptions) => {
  const storyId = createId();

  return runMutator(storyCreateClientMutators.create, {
    args: {
      storyId,
      createdAt: STORY_SEED_TIME,
      audience,
      from: from === undefined ? null : { id: createId(), ...from },
    },
    ctx,
  }).pipe(
    Effect.exit,
    Effect.map((exit) => ({ storyId, exit })),
  );
};

const createdStory = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.story.findUnique({ where: { id }, include: { state: true, sources: true } }),
  );

describe("[zero.client] stories.create", () => {
  it.effect(
    "starts an untitled workspace story with its state and no sources",
    () =>
      Effect.gen(function* () {
        const { storyId, exit } = yield* create(BRUNO_CTX, { audience: { _tag: "workspace" } });

        expect(exit).toStrictEqual(Exit.void);
        expect(yield* createdStory(storyId)).toMatchObject({
          organizationId: BRUNO_CTX.orgId,
          audienceKind: "workspace",
          audienceTeamId: null,
          title: "",
          emoji: manualStoryEmoji(storyId),
          phase: "discussing",
          phaseRank: STORY_PHASE_RANK.discussing,
          createdByKind: "person",
          createdByMemberId: BRUNO_MEMBER_ID,
          startedAt: new Date(STORY_SEED_TIME),
          lastActivityAt: new Date(STORY_SEED_TIME),
          state: { docRevision: 0 },
          sources: [],
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "starts a circle story from one of its conversations",
    () =>
      Effect.gen(function* () {
        const { storyId, exit } = yield* create(FABIA_CTX, {
          audience: { _tag: "circle", teamId: ALL_HANDS_TEAM_ID },
          from: { kind: "conversation", targetId: ALL_HANDS_LAUNCH_RETRO_POST_ID },
        });

        expect(exit).toStrictEqual(Exit.void);
        expect(yield* createdStory(storyId)).toMatchObject({
          audienceKind: "circle",
          audienceTeamId: ALL_HANDS_TEAM_ID,
          createdByMemberId: FABIA_MEMBER_ID,
          sources: [
            {
              kind: "conversation",
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              sourceKey: conversationSourceKey(ALL_HANDS_LAUNCH_RETRO_POST_ID),
              gateKind: "circle",
              gateKey: circleStoryGate(ALL_HANDS_TEAM_ID),
              assignedBy: "person",
              assignedRule: "person",
              assignedByMemberId: FABIA_MEMBER_ID,
              state: "active",
            },
          ],
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "starts a pair story with the ids in order and an agent chat story from the chat",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: storySeedMinute(5),
        });
        const pair = yield* create(FABIA_CTX, {
          audience: { _tag: "pair", memberId: BRUNO_MEMBER_ID },
        });
        const chat = yield* create(BRUNO_CTX, {
          audience: { _tag: "agentChat", agentConversationId: conversationId },
          from: { kind: "agentChat", targetId: conversationId },
        });

        expect(pair.exit).toStrictEqual(Exit.void);
        expect(yield* createdStory(pair.storyId)).toMatchObject({
          audienceKind: "pair",
          audiencePairAId: BRUNO_MEMBER_ID,
          audiencePairBId: FABIA_MEMBER_ID,
        });
        expect(chat.exit).toStrictEqual(Exit.void);
        expect(yield* createdStory(chat.storyId)).toMatchObject({
          audienceKind: "agentChat",
          audienceAgentConversationId: conversationId,
          sources: [
            {
              kind: "agentChat",
              sourceKey: agentChatSourceKey(conversationId),
              gateKind: "agentChat",
              gateAgentConversationId: conversationId,
            },
          ],
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses circles the caller isn't in, pairs that aren't theirs and unreadable sources",
    () =>
      Effect.gen(function* () {
        const outsider = yield* sandboxBrunoCtx;
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: storySeedMinute(5),
        });
        const privateCircle = yield* create(FABIA_CTX, {
          audience: { _tag: "circle", teamId: BRUNO_TEAM_ID },
        });
        const selfPair = yield* create(BRUNO_CTX, {
          audience: { _tag: "pair", memberId: BRUNO_MEMBER_ID },
        });
        const otherWorkspacePair = yield* create(BRUNO_CTX, {
          audience: { _tag: "pair", memberId: outsider.memberId },
        });
        const otherChat = yield* create(FABIA_CTX, {
          audience: { _tag: "agentChat", agentConversationId: conversationId },
        });
        const unreadableFrom = yield* create(FABIA_CTX, {
          audience: { _tag: "workspace" },
          from: { kind: "agentChat", targetId: conversationId },
        });

        expect(privateCircle.exit).toStrictEqual(AUDIENCE_REFUSED);
        expect(selfPair.exit).toStrictEqual(AUDIENCE_REFUSED);
        expect(otherWorkspacePair.exit).toStrictEqual(AUDIENCE_REFUSED);
        expect(otherChat.exit).toStrictEqual(AUDIENCE_REFUSED);
        expect(unreadableFrom.exit).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: STORY_SOURCE_UNAVAILABLE_MESSAGE })),
        );

        expect(
          yield* Effect.forEach(
            [privateCircle, selfPair, otherWorkspacePair, otherChat, unreadableFrom],
            ({ storyId }) => createdStory(storyId),
          ),
        ).toEqual([null, null, null, null, null]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
