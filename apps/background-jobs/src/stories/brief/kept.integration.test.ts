import type { StoryBriefSentence } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { circleStoryGate } from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import {
  ACCESS_TEST_TIMEOUT,
  disableMembership,
  PRIVATE_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { keepMemberBriefsReadable } from "./kept.ts";

const WINDOW_ENDED_AT = new Date("2026-10-24T04:00:00.000Z");

const seedStory = (title: string, teamId?: string) =>
  Effect.flatMap(PrismaService, (db) =>
    Effect.map(
      db.story.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          audienceKind: teamId === undefined ? "workspace" : "circle",
          audienceTeamId: teamId ?? null,
          title,
          createdByKind: "agent",
        },
        select: { id: true },
      }),
      ({ id }) => id,
    ),
  );

const sentenceAbout = (storyId: string) => ({
  section: "direction" as const,
  text: `${storyId} moved.`,
  storyIds: [storyId],
  sources: [{ kind: "story" as const, id: storyId }],
  gates: [],
  accessGates: [],
});

const PRIVATE = circleStoryGate(PRIVATE_CIRCLE_ID);

const privateSentenceAbout = (storyId: string) => ({
  section: "waiting" as const,
  text: `Legal flagged the terms behind ${storyId}.`,
  storyIds: [storyId],
  sources: [{ kind: "story" as const, id: storyId }],
  gates: [],
  accessGates: [PRIVATE],
});

interface SentencesSeedOptions {
  readonly memberId: string;
  readonly sentences: ReadonlyArray<StoryBriefSentence>;
}

interface BriefSeedOptions {
  readonly memberId: string;
  readonly storyIds: ReadonlyArray<string>;
}

const signatureKeyOf = (memberId: string) => `kept-${memberId}`;

const seedSentences = ({ memberId, sentences }: SentencesSeedOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberStoryBrief.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        memberId,
        signatureKey: signatureKeyOf(memberId),
        windowEndedAt: WINDOW_ENDED_AT,
        status: "ready",
        sentences: [...sentences],
      },
      select: { id: true },
    }),
  );

const seedBrief = ({ memberId, storyIds }: BriefSeedOptions) =>
  seedSentences({ memberId, sentences: Array.map(storyIds, sentenceAbout) });

const sentencesOf = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    Effect.map(
      db.memberStoryBrief.findMany({
        where: { memberId, signatureKey: signatureKeyOf(memberId) },
        select: { sentences: true },
      }),
      (rows) => Array.map(rows, ({ sentences }) => sentences),
    ),
  );

const leavePrivateCircle = (memberId: string) =>
  Effect.zipRight(
    disableMembership({ memberId, teamId: PRIVATE_CIRCLE_ID }),
    keepMemberBriefsReadable({ organizationId: REINTERSECT_ORG_ID, memberId }),
  );

describe("keepMemberBriefsReadable", () => {
  it.effect(
    "drops the sentences a member can no longer read and leaves everyone else's brief alone",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const pricingId = yield* seedStory("Pricing");
        const launchId = yield* seedStory("Private launch", PRIVATE_CIRCLE_ID);
        const both = [pricingId, launchId];

        yield* seedBrief({ memberId: FABIA_MEMBER_ID, storyIds: both });
        yield* seedBrief({ memberId: BRUNO_MEMBER_ID, storyIds: both });
        yield* seedBrief({ memberId: AUSTIN_MEMBER_ID, storyIds: both });
        yield* leavePrivateCircle(FABIA_MEMBER_ID);

        expect(yield* sentencesOf(FABIA_MEMBER_ID)).toStrictEqual([[sentenceAbout(pricingId)]]);
        expect(yield* sentencesOf(BRUNO_MEMBER_ID)).toStrictEqual([Array.map(both, sentenceAbout)]);
        expect(yield* sentencesOf(AUSTIN_MEMBER_ID)).toStrictEqual([
          Array.map(both, sentenceAbout),
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "drops an unlocked sentence about a workspace story once its reader leaves the circle its private material came from",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const pricingId = yield* seedStory("Pricing");
        const sentences = [sentenceAbout(pricingId), privateSentenceAbout(pricingId)];

        yield* seedSentences({ memberId: FABIA_MEMBER_ID, sentences });
        yield* seedSentences({ memberId: BRUNO_MEMBER_ID, sentences });
        yield* keepMemberBriefsReadable({
          organizationId: REINTERSECT_ORG_ID,
          memberId: BRUNO_MEMBER_ID,
        });
        yield* leavePrivateCircle(FABIA_MEMBER_ID);

        expect(yield* sentencesOf(FABIA_MEMBER_ID)).toStrictEqual([[sentenceAbout(pricingId)]]);
        expect(yield* sentencesOf(BRUNO_MEMBER_ID)).toStrictEqual([sentences]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "removes the brief of a member who can read none of it",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const launchId = yield* seedStory("Private launch", PRIVATE_CIRCLE_ID);

        yield* seedBrief({ memberId: FABIA_MEMBER_ID, storyIds: [launchId] });
        yield* seedBrief({ memberId: BRUNO_MEMBER_ID, storyIds: [launchId] });
        yield* leavePrivateCircle(FABIA_MEMBER_ID);

        expect(yield* sentencesOf(FABIA_MEMBER_ID)).toStrictEqual([]);
        expect(yield* sentencesOf(BRUNO_MEMBER_ID)).toStrictEqual([[sentenceAbout(launchId)]]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "keeps a brief that had nothing to say and removes one that no longer decodes",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;
        yield* seedSentences({ memberId: FABIA_MEMBER_ID, sentences: [] });
        yield* db.memberStoryBrief.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            memberId: BRUNO_MEMBER_ID,
            signatureKey: signatureKeyOf(BRUNO_MEMBER_ID),
            windowEndedAt: WINDOW_ENDED_AT,
            status: "ready",
            sentences: [{ text: "An old shape." }] as never,
          },
        });
        yield* leavePrivateCircle(FABIA_MEMBER_ID);
        yield* keepMemberBriefsReadable({
          organizationId: REINTERSECT_ORG_ID,
          memberId: BRUNO_MEMBER_ID,
        });

        expect(yield* sentencesOf(FABIA_MEMBER_ID)).toStrictEqual([[]]);
        expect(yield* sentencesOf(BRUNO_MEMBER_ID)).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
