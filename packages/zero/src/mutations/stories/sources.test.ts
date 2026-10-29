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
import { agentChatStoryGate, circleStoryGate } from "@reintersect/effect/schema";
import { Effect, Exit } from "effect";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runMutator,
  runTransaction,
  sandboxBrunoCtx,
  seedConversation,
  seedDecision,
  seedStory,
  seedStorySource,
  storySeedMinute,
} from "#__test__/index";
import { AlreadyExistsException, NotAllowedException } from "#effect/errors";
import { STORY_UNAVAILABLE_MESSAGE } from "#mutations/stories/access";
import { storySourceClientMutators } from "#mutations/stories/sources";
import { STORY_SOURCE_UNAVAILABLE_MESSAGE } from "#mutations/stories/sourceTargets";

type Ctx = typeof BRUNO_CTX;

type AddableKind = "conversation" | "call" | "decision" | "agentChat" | "codingSession";

interface AddSourceOptions {
  readonly storyId: string;
  readonly kind: AddableKind;
  readonly targetId: string;
}

const addSource = (ctx: Ctx, { storyId, kind, targetId }: AddSourceOptions) =>
  runMutator(storySourceClientMutators.addSource, {
    args: { id: createId(), storyId, kind, targetId },
    ctx,
  }).pipe(Effect.exit);

const removeSource = (ctx: Ctx, sourceId: string) =>
  runTransaction(storySourceClientMutators.removeSource.effect({ args: { sourceId }, ctx })).pipe(
    Effect.exit,
  );

const sourcesOf = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storySource.findMany({ where: { storyId }, orderBy: { sourceKey: "asc" } }),
  );

const SOURCE_UNAVAILABLE = Exit.fail(
  new NotAllowedException({ message: STORY_SOURCE_UNAVAILABLE_MESSAGE }),
);

describe("[zero.client] stories.addSource", () => {
  it.effect(
    "adds a conversation and its decision with the circle's gate, once each",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const decisionId = yield* seedDecision({
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          titleText: "Ship the mobile app on Friday",
        });

        expect(
          yield* addSource(FABIA_CTX, {
            storyId: story.id,
            kind: "conversation",
            targetId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          }),
        ).toStrictEqual(Exit.void);
        expect(
          yield* addSource(FABIA_CTX, {
            storyId: story.id,
            kind: "decision",
            targetId: decisionId,
          }),
        ).toStrictEqual(Exit.void);
        expect(yield* sourcesOf(story.id)).toMatchObject([
          {
            kind: "conversation",
            sourceKey: `conv:${ALL_HANDS_LAUNCH_RETRO_POST_ID}`,
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            gateKind: "circle",
            gateKey: circleStoryGate(ALL_HANDS_TEAM_ID),
            gateTeamId: ALL_HANDS_TEAM_ID,
            assignedBy: "person",
            assignedRule: "person",
            assignedByMemberId: FABIA_MEMBER_ID,
            state: "active",
          },
          {
            kind: "decision",
            sourceKey: `decision:${decisionId}`,
            decisionId,
            gateKind: "circle",
            gateTeamId: ALL_HANDS_TEAM_ID,
          },
        ]);
        expect(
          yield* addSource(FABIA_CTX, {
            storyId: story.id,
            kind: "conversation",
            targetId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          }),
        ).toStrictEqual(
          Exit.fail(
            new AlreadyExistsException({
              message: "That's already part of this story.",
              entityName: "storySource",
            }),
          ),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "gates an agent chat to the chat and refuses chats the caller can't read",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: storySeedMinute(5),
        });

        expect(
          yield* addSource(FABIA_CTX, {
            storyId: story.id,
            kind: "agentChat",
            targetId: conversationId,
          }),
        ).toStrictEqual(SOURCE_UNAVAILABLE);
        expect(
          yield* addSource(BRUNO_CTX, {
            storyId: story.id,
            kind: "agentChat",
            targetId: conversationId,
          }),
        ).toStrictEqual(Exit.void);
        expect(yield* sourcesOf(story.id)).toMatchObject([
          {
            kind: "agentChat",
            sourceKey: `agent:${conversationId}`,
            agentConversationId: conversationId,
            gateKind: "agentChat",
            gateKey: agentChatStoryGate(conversationId),
            gateAgentConversationId: conversationId,
            lastActivityAt: storySeedMinute(5),
          },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses stories in other workspaces and private circles the caller isn't in",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const circleStory = yield* seedStory({
          audienceKind: "circle",
          audienceTeamId: BRUNO_TEAM_ID,
        });
        const outsider = yield* sandboxBrunoCtx;
        const unavailable = Exit.fail(
          new NotAllowedException({ message: STORY_UNAVAILABLE_MESSAGE }),
        );
        const conversation = {
          kind: "conversation",
          targetId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        } as const;

        expect(yield* addSource(outsider, { storyId: story.id, ...conversation })).toStrictEqual(
          unavailable,
        );
        expect(
          yield* addSource(FABIA_CTX, { storyId: circleStory.id, ...conversation }),
        ).toStrictEqual(unavailable);
        expect(yield* sourcesOf(story.id)).toEqual([]);
        expect(yield* sourcesOf(circleStory.id)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("[zero.client] stories.removeSource and stories.restoreSource", () => {
  it.effect(
    "removes and restores a source, recording who changed it",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const source = yield* seedStorySource({ storyId: story.id });
        const restore = (ctx: Ctx, sourceId: string) =>
          runTransaction(
            storySourceClientMutators.restoreSource.effect({ args: { sourceId }, ctx }),
          ).pipe(Effect.exit);

        expect(yield* removeSource(FABIA_CTX, source.id)).toStrictEqual(
          Exit.succeed({ changed: true }),
        );
        expect(yield* sourcesOf(story.id)).toMatchObject([
          { state: "removed", stateChangedByMemberId: FABIA_MEMBER_ID },
        ]);
        expect(yield* removeSource(BRUNO_CTX, source.id)).toStrictEqual(
          Exit.succeed({ changed: false }),
        );
        expect(yield* restore(BRUNO_CTX, source.id)).toStrictEqual(Exit.succeed({ changed: true }));
        expect(yield* sourcesOf(story.id)).toMatchObject([
          { state: "active", stateChangedByMemberId: BRUNO_MEMBER_ID },
        ]);
        expect(yield* restore(BRUNO_CTX, source.id)).toStrictEqual(
          Exit.succeed({ changed: false }),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses gated sources the caller doesn't pass and stories outside their workspace",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const gated = yield* seedStorySource({
          storyId: story.id,
          gate: circleStoryGate(BRUNO_TEAM_ID),
        });
        const open = yield* seedStorySource({ storyId: story.id });
        const outsider = yield* sandboxBrunoCtx;

        expect(yield* removeSource(FABIA_CTX, gated.id)).toStrictEqual(SOURCE_UNAVAILABLE);
        expect(yield* removeSource(outsider, open.id)).toStrictEqual(SOURCE_UNAVAILABLE);
        expect(yield* sourcesOf(story.id)).toMatchObject([
          { state: "active" },
          { state: "active" },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
