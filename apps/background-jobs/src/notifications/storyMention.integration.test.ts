import type { RedisClientService, S3Service, WebPush } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { activitySubjectKey, circleStoryGate, STORY_UNGATED_KEY } from "@reintersect/effect/schema";
import {
  AnalyticsTestLayer,
  RedisTestLayer,
  S3TestLayer,
  WebPushTest,
  WebPushTestLayer,
} from "@reintersect/effect/test";
import { appUrl } from "@reintersect/effect/utils";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { STORY_MENTION_NOTIFICATION, StoryMentionNotification } from "#notifications/storyMention";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";

interface RunnableNotification {
  run: (
    payload: { steerId: string; mentionedMemberId: string },
    context: { actorId?: string },
  ) => Effect.Effect<unknown, unknown, PrismaService | RedisClientService | S3Service | WebPush>;
}

const notification = StoryMentionNotification as unknown as RunnableNotification;

const StoryMentionTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  AnalyticsTestLayer,
  RedisTestLayer,
  S3TestLayer,
  WebPushTestLayer,
);

interface SeedMentionOptions {
  readonly gateKey: string;
  readonly audienceTeamId?: string;
}

const seedMention = ({ gateKey, audienceTeamId }: SeedMentionOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* seedAccessWorld;

    const story = yield* db.story.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        audienceKind: audienceTeamId === undefined ? "workspace" : "circle",
        audienceTeamId,
        emoji: "📱",
        title: "Mobile app",
        createdByKind: "agent",
      },
      select: { id: true },
    });
    const steer = yield* db.storySteer.create({
      data: {
        id: `edit:${story.id}-b1-1`,
        organizationId: REINTERSECT_ORG_ID,
        storyId: story.id,
        kind: "edit",
        memberId: BRUNO_MEMBER_ID,
        gateKey,
        blockId: "b1",
        afterText: "Ship it Monday with @Fabia and @Austin.",
      },
      select: { id: true },
    });

    return { storyId: story.id, steerId: steer.id };
  });

const mentionRows = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.notification.findMany({
      where: { memberId, notificationType: STORY_MENTION_NOTIFICATION },
      select: { subject: true, body: true, redirectUrl: true, readKeys: true, deleteKeys: true },
    }),
  );

const mentionActivity = (memberId: string, storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findUnique({
      where: {
        memberId_subjectKey: { memberId, subjectKey: activitySubjectKey("story", storyId) },
      },
    }),
  );

describe("StoryMentionNotification", () => {
  it.effect(
    "tells a mentioned reader who wrote it and where, without a push",
    () =>
      Effect.gen(function* () {
        const webPush = yield* WebPushTest;

        const { storyId, steerId } = yield* seedMention({ gateKey: STORY_UNGATED_KEY });

        yield* notification.run(
          { steerId, mentionedMemberId: FABIA_MEMBER_ID },
          { actorId: BRUNO_MEMBER_ID },
        );

        expect(yield* mentionRows(FABIA_MEMBER_ID)).toStrictEqual([
          {
            subject: "Bruno mentioned you in 📱 Mobile app",
            body: "Ship it Monday with @Fabia and @Austin.",
            redirectUrl: `${appUrl}/stories/${storyId}`,
            readKeys: [`story::${storyId}`],
            deleteKeys: [`story::${storyId}`],
          },
        ]);
        expect(yield* mentionActivity(FABIA_MEMBER_ID, storyId)).toMatchObject({
          subjectKind: "story",
          subjectId: storyId,
          tier: "needsYou",
          reason: "mentioned",
          reasonActorId: BRUNO_MEMBER_ID,
          hasOpenRequest: true,
          title: "Mobile app",
          summary: null,
        });
        expect(yield* webPush.getSentNotifications).toStrictEqual([]);
      }).pipe(Effect.provide(StoryMentionTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "skips someone who can't see the block's gate",
    () =>
      Effect.gen(function* () {
        const { steerId } = yield* seedMention({ gateKey: circleStoryGate(PRIVATE_CIRCLE_ID) });

        yield* notification.run(
          { steerId, mentionedMemberId: AUSTIN_MEMBER_ID },
          { actorId: BRUNO_MEMBER_ID },
        );
        yield* notification.run(
          { steerId, mentionedMemberId: FABIA_MEMBER_ID },
          { actorId: BRUNO_MEMBER_ID },
        );

        expect(yield* mentionRows(AUSTIN_MEMBER_ID)).toStrictEqual([]);
        expect(yield* mentionRows(FABIA_MEMBER_ID)).toHaveLength(1);
      }).pipe(Effect.provide(StoryMentionTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "keeps a gated block's text out of the reader's Activity row",
    () =>
      Effect.gen(function* () {
        const { storyId, steerId } = yield* seedMention({
          gateKey: circleStoryGate(PRIVATE_CIRCLE_ID),
        });

        yield* notification.run(
          { steerId, mentionedMemberId: FABIA_MEMBER_ID },
          { actorId: BRUNO_MEMBER_ID },
        );
        yield* notification.run(
          { steerId, mentionedMemberId: AUSTIN_MEMBER_ID },
          { actorId: BRUNO_MEMBER_ID },
        );

        const reader = yield* mentionActivity(FABIA_MEMBER_ID, storyId);

        expect(reader).toMatchObject({ reason: "mentioned", title: "Mobile app", summary: null });
        expect(JSON.stringify(reader)).not.toContain("Ship it Monday");
        expect(yield* mentionActivity(AUSTIN_MEMBER_ID, storyId)).toBeNull();
      }).pipe(Effect.provide(StoryMentionTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "skips someone who can't open the story",
    () =>
      Effect.gen(function* () {
        const { steerId } = yield* seedMention({
          gateKey: STORY_UNGATED_KEY,
          audienceTeamId: PRIVATE_CIRCLE_ID,
        });

        yield* notification.run(
          { steerId, mentionedMemberId: AUSTIN_MEMBER_ID },
          { actorId: BRUNO_MEMBER_ID },
        );

        expect(yield* mentionRows(AUSTIN_MEMBER_ID)).toStrictEqual([]);
      }).pipe(Effect.provide(StoryMentionTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "never tells the editor about their own mention",
    () =>
      Effect.gen(function* () {
        const { steerId } = yield* seedMention({ gateKey: STORY_UNGATED_KEY });

        yield* notification.run(
          { steerId, mentionedMemberId: BRUNO_MEMBER_ID },
          { actorId: BRUNO_MEMBER_ID },
        );
        yield* notification.run({ steerId, mentionedMemberId: BRUNO_MEMBER_ID }, {});

        expect(yield* mentionRows(BRUNO_MEMBER_ID)).toStrictEqual([]);
      }).pipe(Effect.provide(StoryMentionTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
