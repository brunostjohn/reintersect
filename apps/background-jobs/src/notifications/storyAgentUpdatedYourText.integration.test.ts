import type { RedisClientService, WebPush } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { activitySubjectKey, circleStoryGate, type StoryGate } from "@reintersect/effect/schema";
import { AnalyticsTestLayer, RedisTestLayer, WebPushTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import {
  STORY_AGENT_UPDATED_YOUR_TEXT_NOTIFICATION,
  StoryAgentUpdatedYourTextNotification,
  storyOverrideGroupId,
} from "#notifications/storyAgentUpdatedYourText";
import { NotificationsOnWorker } from "#services/notificationsOnWorker";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";

const MORNING = Date.parse("2026-10-24T09:00:00.000Z");

const AFTERNOON = Date.parse("2026-10-24T15:00:00.000Z");

const NEXT_DAY = Date.parse("2026-10-25T09:00:00.000Z");

interface OverriddenBlock {
  readonly blockId: string;
  readonly gate: StoryGate | null;
}

interface OverridePayload {
  readonly storyId: string;
  readonly revisionId: string;
  readonly activityId: string;
  readonly blocks: ReadonlyArray<OverriddenBlock>;
}

interface OverrideOptions {
  readonly storyId: string;
  readonly at: number;
  readonly why: string;
  readonly blocks?: ReadonlyArray<OverriddenBlock>;
}

const runFirst = (payload: OverridePayload) =>
  StoryAgentUpdatedYourTextNotification.first.run(payload as never, {}) as Effect.Effect<
    void,
    unknown,
    NotificationsOnWorker | PrismaService | RedisClientService | WebPush
  >;

const QueueStub = Layer.succeed(NotificationsOnWorker, {
  _tag: "@reintersect/worker/notificationsOnWorker",
  addBulk: () => Effect.succeed([]),
} as never);

const OverrideTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  AnalyticsTestLayer,
  RedisTestLayer,
  WebPushTestLayer,
  QueueStub,
);

const seedOverriddenStory = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedAccessWorld;

  const story = yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "workspace",
      emoji: "📱",
      title: "Mobile app",
      createdByKind: "agent",
    },
    select: { id: true },
  });

  yield* db.storyBlockOrigin.createMany({
    data: [
      {
        storyId: story.id,
        blockId: "b1",
        createdByKind: "agent",
        owner: "writer",
        lastHumanEditorIds: [BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID],
      },
      {
        storyId: story.id,
        blockId: "b2",
        createdByKind: "agent",
        owner: "writer",
        lastHumanEditorIds: [FABIA_MEMBER_ID, AUSTIN_MEMBER_ID],
      },
    ],
  });

  return story.id;
});

const override = ({
  storyId,
  at,
  why,
  blocks = [{ blockId: "b1", gate: null }],
}: OverrideOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const revision = yield* db.storyRevision.create({
      data: { storyId, actorKind: "agent", reason: "scheduled", summary: "Updated the story." },
      select: { id: true },
    });

    yield* db.storyRevisionOp.createMany({
      data: Array.map(blocks, ({ blockId }) => ({
        revisionId: revision.id,
        storyId,
        blockId,
        opKind: "ReviseBlock",
        why,
      })),
    });

    return {
      storyId,
      revisionId: revision.id,
      activityId: createUlid(at),
      blocks,
    } satisfies OverridePayload;
  });

const overrideRows = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.notification.findMany({
      where: { memberId, notificationType: STORY_AGENT_UPDATED_YOUR_TEXT_NOTIFICATION },
      orderBy: { createdAt: "asc" },
      select: { subject: true, body: true, activeEpisodeGroupId: true },
    }),
  );

const overrideActivity = (memberId: string, storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findMany({
      where: { memberId, subjectKey: activitySubjectKey("story", storyId) },
      select: { tier: true, reason: true, reasonActorId: true, sourceKeys: true, summary: true },
    }),
  );

describe("StoryAgentUpdatedYourTextNotification", () => {
  it.effect(
    "keeps one row per story, person and day",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedOverriddenStory;
        const morning = yield* override({
          storyId,
          at: MORNING,
          why: "The launch moved to Monday.",
        });

        const afternoon = yield* override({
          storyId,
          at: AFTERNOON,
          why: "The vendor confirmed Monday.",
        });

        yield* runFirst(morning);
        yield* runFirst(afternoon);

        const sameDay = yield* overrideRows(BRUNO_MEMBER_ID);
        const sameDayActivity = yield* overrideActivity(BRUNO_MEMBER_ID, storyId);

        yield* runFirst(
          yield* override({ storyId, at: NEXT_DAY, why: "The launch slipped to Tuesday." }),
        );

        const nextDay = yield* overrideRows(BRUNO_MEMBER_ID);

        expect(sameDay).toHaveLength(1);
        expect(sameDay[0]).toMatchObject({
          subject: "Reintersect updated what you wrote",
          body: "In 📱 Mobile app: The launch moved to Monday.",
          activeEpisodeGroupId: storyOverrideGroupId(morning),
        });
        expect(nextDay).toHaveLength(2);
        expect(nextDay[1]).toMatchObject({
          body: "In 📱 Mobile app: The launch slipped to Tuesday.",
        });
        expect(sameDayActivity).toStrictEqual([
          {
            tier: "worthKnowing",
            reason: "storyUpdated",
            reasonActorId: null,
            sourceKeys: [
              `storyOverride:${storyId}:${morning.revisionId}`,
              `storyOverride:${storyId}:${afternoon.revisionId}`,
            ],
            summary: null,
          },
        ]);
        expect(yield* overrideActivity(BRUNO_MEMBER_ID, storyId)).toHaveLength(1);
      }).pipe(Effect.provide(OverrideTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "only tells the overridden block's editors who still pass its gate",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedOverriddenStory;

        yield* runFirst(
          yield* override({
            storyId,
            at: MORNING,
            why: "The launch moved to Monday.",
            blocks: [
              { blockId: "b1", gate: circleStoryGate(PRIVATE_CIRCLE_ID) },
              { blockId: "b2", gate: null },
            ],
          }),
        );

        expect(yield* overrideRows(BRUNO_MEMBER_ID)).toHaveLength(1);
        expect(yield* overrideRows(FABIA_MEMBER_ID)).toHaveLength(1);
        expect(yield* overrideRows(AUSTIN_MEMBER_ID)).toHaveLength(1);
      }).pipe(Effect.provide(OverrideTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "leaves out an editor who can't see the block anymore",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedOverriddenStory;

        yield* runFirst(
          yield* override({
            storyId,
            at: MORNING,
            why: "The launch moved to Monday.",
            blocks: [{ blockId: "b1", gate: circleStoryGate(PRIVATE_CIRCLE_ID) }],
          }),
        );

        expect(yield* overrideRows(BRUNO_MEMBER_ID)).toHaveLength(1);
        expect(yield* overrideRows(AUSTIN_MEMBER_ID)).toStrictEqual([]);
        expect(yield* overrideActivity(BRUNO_MEMBER_ID, storyId)).toHaveLength(1);
        expect(yield* overrideActivity(AUSTIN_MEMBER_ID, storyId)).toStrictEqual([]);
      }).pipe(Effect.provide(OverrideTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
