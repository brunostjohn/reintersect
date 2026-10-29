import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  circleStoryGate,
  conversationSourceKey,
  decisionSourceKey,
} from "@reintersect/effect/schema";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { STORY_SOURCE_UNAVAILABLE_MESSAGE } from "@reintersect/zero/mutations";
import { Effect, Exit } from "effect";
import {
  BRUNO_CTX,
  createServerTestLayer,
  FABIA_CTX,
  MockConfigProvider,
  seedConversation,
  seedDecision,
  seedStory,
  seedStorySource,
  storySeedMinute,
} from "#__test__/index";
import { storySourceServerMutators } from "#mutations/server/stories/sources";
import {
  runStoryMutation,
  storyEvents,
  storyJobs,
  storyLabelsOf,
} from "#mutations/server/stories/testFixtures";

const WRITE_JOB = "write-story";

const shareWithCircle = Effect.fn("test.shareWithCircle")(function* (
  conversationId: string,
  teamId: string,
) {
  const db = yield* PrismaService;

  yield* db.sharedCircleToMemberAgentConversation.create({
    data: { teamId, conversationId, permission: "read", grantedById: BRUNO_MEMBER_ID },
  });
});

const sourceOf = (id: string) =>
  Effect.flatMap(PrismaService, (db) => db.storySource.findUniqueOrThrow({ where: { id } }));

describe("[zero.server] stories.addSource", () => {
  it.live(
    "regates an agent chat to the widest circle it's shared with, labels it and marks the story dirty",
    Effect.fn(
      function* () {
        const story = yield* seedStory();
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: storySeedMinute(5),
        });
        const id = createId();

        yield* shareWithCircle(conversationId, BRUNO_TEAM_ID);
        yield* shareWithCircle(conversationId, ALL_HANDS_TEAM_ID);

        expect(
          yield* runStoryMutation(
            storySourceServerMutators.addSource.effect({
              args: { id, storyId: story.id, kind: "agentChat", targetId: conversationId },
              ctx: BRUNO_CTX,
            }),
          ),
        ).toStrictEqual(Exit.void);
        expect(yield* sourceOf(id)).toMatchObject({
          kind: "agentChat",
          gateKind: "circle",
          gateKey: circleStoryGate(ALL_HANDS_TEAM_ID),
          gateTeamId: ALL_HANDS_TEAM_ID,
          gateAgentConversationId: null,
        });
        expect(yield* storyLabelsOf(story.id)).toMatchObject({
          corrections: [
            {
              kind: "addSource",
              payload: {
                sourceId: id,
                sourceKey: `agent:${conversationId}`,
                sourceKind: "agentChat",
              },
            },
          ],
          steers: [
            {
              kind: "sourceAdded",
              gateKey: circleStoryGate(ALL_HANDS_TEAM_ID),
              sourceRef: `agent:${conversationId}`,
            },
          ],
        });
        expect(yield* storyJobs(WRITE_JOB)).toMatchObject([
          { payload: { storyId: story.id, reason: "window", urgency: "normal" } },
        ]);
        expect(yield* storyEvents("story_corrected")).toMatchObject([
          { story_id: story.id, kind: "addSource", source_kind: "agentChat" },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.live(
    "keeps a private circle conversation's gate and refuses a target the caller can't read",
    Effect.fn(
      function* () {
        const story = yield* seedStory();
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: storySeedMinute(5),
        });
        const id = createId();

        expect(
          yield* runStoryMutation(
            storySourceServerMutators.addSource.effect({
              args: {
                id,
                storyId: story.id,
                kind: "conversation",
                targetId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              },
              ctx: BRUNO_CTX,
            }),
          ),
        ).toStrictEqual(Exit.void);
        expect(yield* sourceOf(id)).toMatchObject({
          gateKind: "circle",
          gateKey: circleStoryGate(ALL_HANDS_TEAM_ID),
        });
        expect(
          yield* runStoryMutation(
            storySourceServerMutators.addSource.effect({
              args: {
                id: createId(),
                storyId: story.id,
                kind: "agentChat",
                targetId: conversationId,
              },
              ctx: FABIA_CTX,
            }),
          ),
        ).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: STORY_SOURCE_UNAVAILABLE_MESSAGE })),
        );
        expect(yield* storyEvents("story_corrected")).toHaveLength(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.server] stories.removeSource and stories.restoreSource", () => {
  it.live(
    "labels a removal and a restore under the source's gate, each once",
    Effect.fn(
      function* () {
        const story = yield* seedStory();
        const gate = circleStoryGate(BRUNO_TEAM_ID);
        const source = yield* seedStorySource({ storyId: story.id, gate });
        const args = { sourceId: source.id };

        yield* runStoryMutation(
          storySourceServerMutators.removeSource.effect({ args, ctx: BRUNO_CTX }),
        );
        yield* runStoryMutation(
          storySourceServerMutators.removeSource.effect({ args, ctx: BRUNO_CTX }),
        );
        yield* runStoryMutation(
          storySourceServerMutators.restoreSource.effect({ args, ctx: BRUNO_CTX }),
        );

        const { steers, corrections } = yield* storyLabelsOf(story.id);

        expect(corrections).toHaveLength(2);
        expect(corrections).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ kind: "removeSource" }),
            expect.objectContaining({
              kind: "addSource",
              payload: expect.objectContaining({ restored: true }),
            }),
          ]),
        );
        expect(steers).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ kind: "sourceRemoved", gateKey: gate }),
            expect.objectContaining({ kind: "sourceAdded", gateKey: gate, outcome: "restored" }),
          ]),
        );
        expect(yield* storyJobs(WRITE_JOB)).not.toHaveLength(0);
        expect(yield* storyEvents("story_corrected")).toMatchObject([
          { story_id: story.id, kind: "removeSource", source_kind: "conversation" },
          { story_id: story.id, kind: "addSource", source_kind: "conversation" },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.live(
    "retires the Decisions a removed conversation brought in, in the same transaction",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const story = yield* seedStory();
        const other = yield* seedStory();
        const decisionId = yield* seedDecision({
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          titleText: "Ship the launch plan",
        });
        const conversation = yield* db.storySource.create({
          data: {
            storyId: story.id,
            organizationId: REINTERSECT_ORG_ID,
            kind: "conversation",
            sourceKey: conversationSourceKey(ALL_HANDS_LAUNCH_RETRO_POST_ID),
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            assignedBy: "machine",
            assignedRule: "similar",
            state: "active",
            occurredAt: storySeedMinute(0),
            lastActivityAt: storySeedMinute(0),
          },
        });
        const decisionRow = (storyId: string, assignedRule: "derived" | "person") =>
          db.storySource.create({
            data: {
              storyId,
              organizationId: REINTERSECT_ORG_ID,
              kind: "decision",
              sourceKey: decisionSourceKey(decisionId),
              decisionId,
              assignedBy: assignedRule === "derived" ? "machine" : "person",
              assignedRule,
              state: "active",
              occurredAt: storySeedMinute(1),
              lastActivityAt: storySeedMinute(1),
            },
          });
        const derived = yield* decisionRow(story.id, "derived");
        const elsewhere = yield* decisionRow(other.id, "derived");

        expect(
          yield* runStoryMutation(
            storySourceServerMutators.removeSource.effect({
              args: { sourceId: conversation.id },
              ctx: BRUNO_CTX,
            }),
          ),
        ).toStrictEqual(Exit.void);
        expect(yield* sourceOf(derived.id)).toMatchObject({
          state: "gone",
          stateChangedByMemberId: BRUNO_MEMBER_ID,
        });
        expect((yield* sourceOf(elsewhere.id)).state).toBe("active");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});
