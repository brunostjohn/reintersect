import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import { PURGE_STORY_EVIDENCE_JOB, PurgeStoryEvidencePayload } from "#stories/jobs/contract";
import { StorySchedulingTestLayer, scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { sweepCitationOrphans } from "./orphans.ts";
import { scrubStoryRows } from "./rows.ts";

const CodingPurgeTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  StorySchedulingTestLayer,
);

const STORY_ID = "coding-purge-story";

const LIVE_SESSION_ID = "coding-purge-live";

const GONE_SESSION_ID = "coding-purge-gone";

const seedCodingStory = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* Effect.forEach([LIVE_SESSION_ID, GONE_SESSION_ID], (id) =>
    db.agentCodingSession.create({
      data: {
        id,
        organizationId: REINTERSECT_ORG_ID,
        memberId: BRUNO_MEMBER_ID,
        host: "claudeCode",
        hostSessionId: id,
        lastEventAt: new Date("2026-10-20T09:00:00.000Z"),
      },
    }),
  );
  yield* db.story.create({
    data: {
      id: STORY_ID,
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "member",
      audienceMemberId: BRUNO_MEMBER_ID,
      createdByKind: "agent",
      title: "Digest fix",
      whereStands: "The fix is in review.",
      whereStandsSources: [
        { kind: "codingSession", id: GONE_SESSION_ID },
        { kind: "codingSession", id: LIVE_SESSION_ID },
      ],
    },
  });
  yield* db.storyDoc.create({
    data: { storyId: STORY_ID, secretSalt: "salt", lensVersion: 1, schemaFingerprint: "test" },
  });
  yield* db.storyCitation.createMany({
    data: [
      {
        organizationId: REINTERSECT_ORG_ID,
        storyId: STORY_ID,
        blockId: "p1",
        refKind: "codingSession",
        refId: LIVE_SESSION_ID,
      },
      {
        organizationId: REINTERSECT_ORG_ID,
        storyId: STORY_ID,
        blockId: "p2",
        refKind: "codingSession",
        refId: GONE_SESSION_ID,
      },
    ],
  });
});

describe("coding session evidence purge", () => {
  it.effect(
    "clears a where-it-stands line that cites a deleted coding session",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedCodingStory;

        const scrubbed = yield* scrubStoryRows({
          organizationId: REINTERSECT_ORG_ID,
          refs: [{ kind: "codingSession", id: GONE_SESSION_ID }],
          citingStoryIds: [],
        });
        const story = yield* db.story.findUniqueOrThrow({
          where: { id: STORY_ID },
          select: { whereStands: true, whereStandsSources: true },
        });

        expect(scrubbed.clearedStoryIds).toStrictEqual([STORY_ID]);
        expect(story).toStrictEqual({ whereStands: null, whereStandsSources: null });
      }).pipe(Effect.provide(CodingPurgeTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "queues a purge once a cited coding session is deleted, and leaves a live one alone",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedCodingStory;
        yield* db.agentCodingSession.delete({ where: { id: GONE_SESSION_ID } });
        yield* sweepCitationOrphans;

        const purges = yield* scheduledStoryJobs(
          PURGE_STORY_EVIDENCE_JOB,
          PurgeStoryEvidencePayload,
        );

        expect(Array.map(purges, ({ payload }) => payload.refs)).toStrictEqual([
          [{ kind: "codingSession", id: GONE_SESSION_ID }],
        ]);
      }).pipe(Effect.provide(CodingPurgeTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
