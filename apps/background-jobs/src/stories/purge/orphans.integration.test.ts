import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  DECISION_DEMO_LET_IT_RIDE_REPLY_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer, seedPost } from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { seedDecision } from "#circleChat/proactive/detectFixtures";
import { tryRedis } from "#lib/notifications/redis";
import {
  ACCESS_TEST_TIMEOUT,
  DELETED_CHAT_ID,
  PRIVATE_CHAT_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { PURGE_STORY_EVIDENCE_JOB, PurgeStoryEvidencePayload } from "#stories/jobs/contract";
import { StorySchedulingTestLayer, scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { sweepCitationOrphans } from "./orphans.ts";

const OrphanTestLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), StorySchedulingTestLayer);

interface SeedCitedStoryOptions {
  readonly storyId: string;
  readonly absorbedIntoStoryId: string | null;
  readonly refs: ReadonlyArray<readonly [string, string]>;
}

const seedCitedStory = Effect.fn("test.orphans.seedCitedStory")(function* ({
  storyId,
  absorbedIntoStoryId,
  refs,
}: SeedCitedStoryOptions) {
  const db = yield* PrismaService;

  yield* db.story.create({
    data: {
      id: storyId,
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "workspace",
      createdByKind: "agent",
      title: "Launch",
    },
  });
  yield* db.storyDoc.create({
    data: {
      storyId,
      secretSalt: "salt",
      lensVersion: 1,
      schemaFingerprint: "test",
      absorbedIntoStoryId,
    },
  });
  yield* db.storyCitation.createMany({
    data: Array.map(refs, ([refKind, refId], index) => ({
      organizationId: REINTERSECT_ORG_ID,
      storyId,
      blockId: `b${index}`,
      refKind,
      refId,
    })),
  });
});

describe("sweepCitationOrphans", () => {
  it.effect(
    "queues a fresh purge for citations whose source is gone, soft-deleted or tombstoned",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;

        const livePostId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID });

        yield* db.structuringTombstone.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            teamId: ALL_HANDS_TEAM_ID,
            kind: "message",
            entityId: DECISION_DEMO_LET_IT_RIDE_REPLY_ID,
          },
        });
        yield* seedCitedStory({
          storyId: "orphans-live",
          absorbedIntoStoryId: null,
          refs: [
            ["conversation", livePostId],
            ["agentChat", PRIVATE_CHAT_ID],
            ["chatMessage", "orphans-gone-reply"],
            ["agentChat", DELETED_CHAT_ID],
            ["chatMessage", DECISION_DEMO_LET_IT_RIDE_REPLY_ID],
            ["call", "orphans-gone-call"],
          ],
        });
        yield* seedCitedStory({
          storyId: "orphans-absorbed",
          absorbedIntoStoryId: "orphans-live",
          refs: [["chatMessage", "orphans-absorbed-reply"]],
        });

        yield* sweepCitationOrphans;

        const purges = yield* scheduledStoryJobs(
          PURGE_STORY_EVIDENCE_JOB,
          PurgeStoryEvidencePayload,
        );
        const cursor = yield* tryRedis((client) =>
          client.get("reintersect::stories::citation-orphans::cursor"),
        );

        expect(Array.map(purges, ({ payload }) => payload)).toStrictEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            refs: [
              { kind: "agentChat", id: DELETED_CHAT_ID },
              { kind: "call", id: "orphans-gone-call" },
              { kind: "chatMessage", id: DECISION_DEMO_LET_IT_RIDE_REPLY_ID },
              { kind: "chatMessage", id: "orphans-gone-reply" },
            ],
            restartKey: "orphans-0",
          },
        ]);
        expect(cursor).toBeNull();
      }).pipe(Effect.provide(OrphanTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect("treats a call whose recap was deleted and a removed Decision as gone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const supersededPostId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID });
      const removedPostId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID });
      const decided = (postId: string, id: string, at: string) =>
        seedDecision({ id, postId, title: "Ship", summary: "Ship Friday.", at: new Date(at) });

      yield* decided(supersededPostId, "orphans-superseded", "2026-10-01T09:00:00.000Z");
      yield* decided(supersededPostId, "orphans-current", "2026-10-02T09:00:00.000Z");
      yield* decided(removedPostId, "orphans-earlier", "2026-10-01T09:00:00.000Z");
      yield* decided(removedPostId, "orphans-removed", "2026-10-02T09:00:00.000Z");
      yield* db.teamMessageBoardPost.update({
        where: { id: removedPostId },
        data: { currentDecisionId: null },
      });
      yield* Effect.forEach(
        [
          ["orphans-call-kept", null],
          ["orphans-call-erased", new Date("2026-10-03T09:00:00.000Z")],
        ] as const,
        ([id, recapDeletedAt]) =>
          Effect.flatMap(seedPost({ teamId: ALL_HANDS_TEAM_ID }), (postId) =>
            db.call.create({
              data: {
                id,
                organizationId: REINTERSECT_ORG_ID,
                teamId: ALL_HANDS_TEAM_ID,
                postId,
                createdById: BRUNO_MEMBER_ID,
                status: "ended",
                shareToken: `${id}-share`,
                roomName: `call_${id}`,
                recapDeletedAt,
              },
            }),
          ),
        { discard: true },
      );
      yield* seedCitedStory({
        storyId: "orphans-calls-decisions",
        absorbedIntoStoryId: null,
        refs: [
          ["decision", "orphans-superseded"],
          ["decision", "orphans-current"],
          ["decision", "orphans-earlier"],
          ["decision", "orphans-removed"],
          ["call", "orphans-call-kept"],
          ["call", "orphans-call-erased"],
        ],
      });

      yield* sweepCitationOrphans;

      const purges = yield* scheduledStoryJobs(PURGE_STORY_EVIDENCE_JOB, PurgeStoryEvidencePayload);

      expect(Array.map(purges, ({ payload }) => payload.refs)).toStrictEqual([
        [
          { kind: "call", id: "orphans-call-erased" },
          { kind: "decision", id: "orphans-removed" },
        ],
      ]);
    }).pipe(Effect.provide(OrphanTestLayer)),
  );

  it.effect("queues nothing when every cited source still exists", () =>
    Effect.gen(function* () {
      const livePostId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID });

      yield* seedCitedStory({
        storyId: "orphans-none",
        absorbedIntoStoryId: null,
        refs: [["conversation", livePostId]],
      });

      yield* sweepCitationOrphans;

      expect(
        yield* scheduledStoryJobs(PURGE_STORY_EVIDENCE_JOB, PurgeStoryEvidencePayload),
      ).toEqual([]);
    }).pipe(Effect.provide(OrphanTestLayer)),
  );
});
