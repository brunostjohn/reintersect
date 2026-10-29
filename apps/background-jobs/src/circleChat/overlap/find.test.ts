import type { Prisma } from "@reintersect/database";
import type { CircleAgentLevel } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { circleStoryGate, conversationSourceKey } from "@reintersect/effect/schema";
import { MeilisearchTest } from "@reintersect/effect/test";
import { sharedConversationIds } from "@reintersect/zero/mutations";
import { Array, Duration, Effect, Option, Order, Ref, Schema, TestClock } from "effect";
import { storyPermalink } from "#ai/tools/stories/links";
import { UnpromptedAnchor, UnpromptedDetectionSchema } from "#circleAgent/unpromptedTypes";
import { utcDay } from "#circleChat/periodicJobs";
import {
  JUDGE_COST_USD,
  JudgeCalls,
  seedOutsider,
  UnpromptedScheduleRecorder,
  withConfig,
} from "#circleChat/proactive/detectFixtures";
import { hoursAgo, seedProactive } from "#circleChat/proactive/testFixtures";
import { findConversationOverlap } from "./find.ts";
import {
  OVERLAP_NOW,
  overlapRows,
  overlapTestLayer,
  seedOverlapCard,
  seedOverlapCircle,
  seedUsablePool,
} from "./testFixtures.ts";
import { OverlapLogInputSchema } from "./types.ts";

const EM_DASH = String.fromCodePoint(0x20_14);

const SAME = { relation: "same", confidence: 0.95 };

const minutesAgo = (minutes: number) => new Date(OVERLAP_NOW - minutes * 60_000);

interface PairFixture {
  readonly sourceLevel?: CircleAgentLevel;
  readonly otherLevel?: CircleAgentLevel;
}

const seedPair = Effect.fn("test.overlap.pair")(function* ({
  sourceLevel = "high",
  otherLevel = "high",
}: PairFixture = {}) {
  const meilisearch = yield* MeilisearchTest;

  yield* TestClock.setTime(OVERLAP_NOW);
  yield* seedUsablePool;

  const dana = yield* seedOutsider({ name: "Dana Ortiz", deactivated: false });
  const sourceTeamId = yield* seedOverlapCircle({
    agentLevel: sourceLevel,
    memberIds: [BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID],
  });
  const otherTeamId = yield* seedOverlapCircle({
    agentLevel: otherLevel,
    memberIds: [FABIA_MEMBER_ID, dana],
  });
  const otherPostId = yield* seedOverlapCard({
    teamId: otherTeamId,
    title: "Usage based billing",
    whereStands: "Drafting the metering events for the new usage plan.",
    createdAt: hoursAgo(48),
    authors: [
      { memberId: FABIA_MEMBER_ID, messageCount: 4 },
      { memberId: dana, messageCount: 1 },
    ],
  });
  const sourcePostId = yield* seedOverlapCard({
    teamId: sourceTeamId,
    title: "Metered pricing",
    whereStands: "Picking which API calls count toward the metered plan.",
    createdAt: hoursAgo(5),
    authors: [
      { memberId: BRUNO_MEMBER_ID, messageCount: 3 },
      { memberId: AUSTIN_MEMBER_ID, messageCount: 2 },
    ],
  });

  yield* meilisearch.setSimilarResponse([{ id: otherPostId, _rankingScore: 0.82 }]);
  yield* meilisearch.setSearchResponses([[{ id: otherPostId, _rankingScore: 0.7 }]]);

  return { sourceTeamId, sourcePostId, otherTeamId, otherPostId, dana };
});

const inputOf = (input: unknown) => Schema.decodeUnknownSync(OverlapLogInputSchema)(input);

interface StorySourceSeed {
  readonly postId: string;
  readonly gateTeamId?: string;
}

interface SharedStorySeed {
  readonly id: string;
  readonly sources: ReadonlyArray<StorySourceSeed>;
  readonly data?: Partial<Prisma.StoryUncheckedCreateInput>;
}

const seedStoryOver = Effect.fn("test.overlap.story")(function* ({
  id,
  sources,
  data = {},
}: SharedStorySeed) {
  const db = yield* PrismaService;

  yield* db.story.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "workspace",
      createdByKind: "agent",
      title: "Metering",
      phase: "doing",
      whereStands: "Metering lands next week.",
      lastActivityAt: new Date(OVERLAP_NOW),
      ...data,
    },
  });
  yield* db.storySource.createMany({
    data: Array.map(sources, ({ postId, gateTeamId }) => ({
      storyId: id,
      organizationId: REINTERSECT_ORG_ID,
      kind: "conversation" as const,
      sourceKey: conversationSourceKey(postId),
      postId,
      assignedBy: "person" as const,
      assignedRule: "person" as const,
      occurredAt: new Date(OVERLAP_NOW),
      lastActivityAt: new Date(OVERLAP_NOW),
      ...(gateTeamId === undefined
        ? {}
        : { gateKind: "circle" as const, gateKey: circleStoryGate(gateTeamId), gateTeamId }),
    })),
  });
});

const scheduledDetection = Effect.fn("test.overlap.scheduledDetection")(function* (
  pair: Effect.Effect.Success<ReturnType<typeof seedPair>>,
) {
  const result = yield* findConversationOverlap({
    teamId: pair.sourceTeamId,
    postId: pair.sourcePostId,
  });
  const rows = yield* overlapRows([pair.sourceTeamId, pair.otherTeamId]);

  expect(result).toMatchObject({ _tag: "Scheduled" });

  return yield* Schema.decodeUnknown(UnpromptedDetectionSchema)(rows[0]?.output).pipe(Effect.orDie);
});

describe("findConversationOverlap", () => {
  it.effect(
    "schedules one overlap turn in the circle whose card started first",
    () =>
      Effect.gen(function* () {
        const recorder = yield* UnpromptedScheduleRecorder;

        const pair = yield* seedPair();
        const result = yield* findConversationOverlap({
          teamId: pair.sourceTeamId,
          postId: pair.sourcePostId,
        });
        const rows = yield* overlapRows([pair.sourceTeamId, pair.otherTeamId]);
        const detectionId = rows[0]?.id ?? "";

        expect(result).toMatchObject({ _tag: "Scheduled", detectionId, outcome: "scheduled" });
        expect(rows).toMatchObject([
          {
            teamId: pair.otherTeamId,
            pass: "overlap",
            outcome: "applied",
            costUsd: JUDGE_COST_USD,
          },
        ]);
        expect(yield* Ref.get(recorder)).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            circleId: pair.otherTeamId,
            sourceKey: `${Array.join(Array.sort([pair.sourcePostId, pair.otherPostId], Order.string), "-")}-${utcDay(OVERLAP_NOW)}`,
            anchor: UnpromptedAnchor.Overlap({
              homeTeamId: pair.otherTeamId,
              homePostId: pair.otherPostId,
              otherTeamId: pair.sourceTeamId,
              otherPostId: pair.sourcePostId,
            }),
            origin: {
              _tag: "Overlap",
              detectionId,
              homePostId: pair.otherPostId,
              otherPostId: pair.sourcePostId,
            },
            connectionMemberId: Option.none(),
          },
        ]);

        const detection = Schema.decodeUnknownSync(UnpromptedDetectionSchema)(rows[0]?.output);

        expect(detection.candidateMemberIds).toEqual([
          FABIA_MEMBER_ID,
          BRUNO_MEMBER_ID,
          AUSTIN_MEMBER_ID,
        ]);
        expect(detection.citations).toHaveLength(2);
        expect(detection.citations[0]).toContain(pair.otherPostId);
        expect(detection.citations[1]).toContain(pair.sourcePostId);
        expect(detection.brief).toContain('"Usage based billing"');
        expect(detection.brief).toContain("Drafting the metering events");
        expect(detection.brief).toContain('"Metered pricing"');
        expect(detection.brief).toContain("Driving it in");
        expect(detection.brief).toContain("0.95 confidence");
        expect(detection.brief).not.toContain(EM_DASH);
      }).pipe(Effect.provide(overlapTestLayer({ judgeAnswer: SAME }))),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a workspace with the agent turned off out without logging or judging",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const recorder = yield* UnpromptedScheduleRecorder;
        const judgeCalls = yield* JudgeCalls;

        const pair = yield* seedPair();

        yield* db.organization.update({
          where: { id: REINTERSECT_ORG_ID },
          data: { metadata: JSON.stringify({ e2eWorkerFlagsOn: ["circle-chat"] }) },
        });

        const result = yield* findConversationOverlap({
          teamId: pair.sourceTeamId,
          postId: pair.sourcePostId,
        }).pipe(withConfig([["IN_PLAYWRIGHT", "true"]]));

        expect(result).toMatchObject({ _tag: "Ineligible", reason: "agent_off" });
        expect(yield* overlapRows([pair.sourceTeamId, pair.otherTeamId])).toEqual([]);
        expect(yield* Ref.get(judgeCalls)).toBe(0);
        expect(yield* Ref.get(recorder)).toEqual([]);
      }).pipe(Effect.provide(overlapTestLayer({ judgeAnswer: SAME }))),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps private, external, connected and Mentions sources out without logging or searching",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* TestClock.setTime(OVERLAP_NOW);
        yield* seedUsablePool;

        const sources = [
          { fixture: { visibility: "private" as const }, reason: "private" },
          { fixture: { external: true }, reason: "external" },
          { fixture: { connected: true }, reason: "connected" },
          { fixture: { agentLevel: "mentions" as const }, reason: "mentions" },
        ];
        const results = yield* Effect.forEach(sources, ({ fixture }) =>
          Effect.gen(function* () {
            const teamId = yield* seedOverlapCircle({
              ...fixture,
              memberIds: [BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID],
            });
            const postId = yield* seedOverlapCard({
              teamId,
              title: "Metered pricing",
              createdAt: hoursAgo(5),
              authors: [
                { memberId: BRUNO_MEMBER_ID, messageCount: 3 },
                { memberId: AUSTIN_MEMBER_ID, messageCount: 2 },
              ],
            });
            const result = yield* findConversationOverlap({ teamId, postId });

            return { teamId, result };
          }),
        );

        expect(Array.map(results, ({ result }) => result)).toMatchObject(
          Array.map(sources, ({ reason }) => ({ _tag: "Ineligible", reason })),
        );
        expect(yield* overlapRows(Array.map(results, ({ teamId }) => teamId))).toEqual([]);
        expect(yield* meilisearch.getSearchRequests).toEqual([]);
        expect(yield* meilisearch.getSimilarRequests).toEqual([]);
      }).pipe(Effect.provide(overlapTestLayer({ judgeAnswer: SAME }))),
    { timeout: 60_000 },
  );

  it.effect(
    "never pairs with a private, external, connected or Mentions circle",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;
        const judgeCalls = yield* JudgeCalls;
        const recorder = yield* UnpromptedScheduleRecorder;

        const pair = yield* seedPair();
        const closed = yield* Effect.forEach(
          [
            { visibility: "private" as const },
            { external: true },
            { connected: true },
            { agentLevel: "mentions" as const },
          ],
          (fixture) =>
            Effect.gen(function* () {
              const teamId = yield* seedOverlapCircle({
                ...fixture,
                memberIds: [FABIA_MEMBER_ID],
              });
              const postId = yield* seedOverlapCard({
                teamId,
                title: "Usage based billing",
                createdAt: hoursAgo(48),
                authors: [{ memberId: FABIA_MEMBER_ID, messageCount: 4 }],
              });

              return { teamId, postId };
            }),
        );

        yield* meilisearch.setSimilarResponse(
          Array.map(closed, ({ postId }) => ({ id: postId, _rankingScore: 0.9 })),
        );
        yield* meilisearch.setSearchResponses([[]]);

        const result = yield* findConversationOverlap({
          teamId: pair.sourceTeamId,
          postId: pair.sourcePostId,
        });
        const filter = String((yield* meilisearch.getSimilarRequests)[0]?.filter ?? "");

        expect(result).toMatchObject({
          _tag: "Skipped",
          verdict: { verdict: "below", reason: "no_candidate" },
        });
        expect(filter).toContain(pair.otherTeamId);
        expect(Array.filter(closed, ({ teamId }) => filter.includes(teamId))).toEqual([]);
        expect(yield* Ref.get(judgeCalls)).toBe(0);
        expect(yield* Ref.get(recorder)).toEqual([]);
      }).pipe(Effect.provide(overlapTestLayer({ judgeAnswer: SAME }))),
    { timeout: 60_000 },
  );

  it.effect(
    "holds a match to the stricter circle's confidence",
    () =>
      Effect.gen(function* () {
        const recorder = yield* UnpromptedScheduleRecorder;

        const pair = yield* seedPair({ sourceLevel: "low", otherLevel: "high" });
        const result = yield* findConversationOverlap({
          teamId: pair.sourceTeamId,
          postId: pair.sourcePostId,
        });
        const rows = yield* overlapRows([pair.sourceTeamId, pair.otherTeamId]);

        expect(result).toMatchObject({
          _tag: "Skipped",
          verdict: { verdict: "judge_rejected", reason: "no_match" },
        });
        expect(rows).toHaveLength(1);
        expect(inputOf(rows[0]?.input).pairs).toEqual([
          {
            postId: pair.otherPostId,
            teamId: pair.otherTeamId,
            score: 0.82,
            result: "same",
            confidence: 0.87,
            threshold: 0.9,
          },
        ]);
        expect(yield* Ref.get(recorder)).toEqual([]);
      }).pipe(
        Effect.provide(overlapTestLayer({ judgeAnswer: { relation: "same", confidence: 0.87 } })),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "logs a judge failure as jev_failed and stops judging",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;
        const recorder = yield* UnpromptedScheduleRecorder;

        const pair = yield* seedPair();
        const thirdPostId = yield* seedOverlapCard({
          teamId: pair.otherTeamId,
          title: "Billing exports",
          createdAt: hoursAgo(30),
          authors: [{ memberId: FABIA_MEMBER_ID, messageCount: 3 }],
        });

        yield* meilisearch.setSimilarResponse([
          { id: pair.otherPostId, _rankingScore: 0.82 },
          { id: thirdPostId, _rankingScore: 0.6 },
        ]);

        const result = yield* findConversationOverlap({
          teamId: pair.sourceTeamId,
          postId: pair.sourcePostId,
        });
        const rows = yield* overlapRows([pair.sourceTeamId, pair.otherTeamId]);

        expect(result).toMatchObject({
          _tag: "Skipped",
          verdict: { verdict: "jev_failed", reason: "judge_failed" },
        });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
          teamId: pair.sourceTeamId,
          output: { verdict: "jev_failed", reason: "judge_failed" },
        });
        expect(
          Array.map(inputOf(rows[0]?.input).pairs, ({ postId, result: judged }) => [
            postId,
            judged,
          ]),
        ).toEqual([[pair.otherPostId, "judge_failed"]]);
        expect(yield* Ref.get(recorder)).toEqual([]);
      }).pipe(Effect.provide(overlapTestLayer({ judgeAnswer: {} }))),
    { timeout: 60_000 },
  );

  it.effect(
    "logs voice and schedules nothing when either conversation has the voice",
    () =>
      Effect.gen(function* () {
        const recorder = yield* UnpromptedScheduleRecorder;

        const pair = yield* seedPair();

        yield* seedProactive({
          at: minutesAgo(5),
          teamId: pair.sourceTeamId,
          postId: pair.sourcePostId,
          kind: "triage",
        });

        const result = yield* findConversationOverlap({
          teamId: pair.sourceTeamId,
          postId: pair.sourcePostId,
        });
        const rows = yield* overlapRows([pair.sourceTeamId, pair.otherTeamId]);

        expect(result).toMatchObject({
          _tag: "Skipped",
          verdict: { verdict: "voice", reason: "voice" },
        });
        expect(rows).toMatchObject([
          { teamId: pair.otherTeamId, output: { verdict: "voice", reason: "voice" } },
        ]);
        expect(yield* Ref.get(recorder)).toEqual([]);
      }).pipe(Effect.provide(overlapTestLayer({ judgeAnswer: SAME }))),
    { timeout: 60_000 },
  );

  it.effect(
    "writes one row for a pass that judged every candidate",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;
        const judgeCalls = yield* JudgeCalls;

        const pair = yield* seedPair();
        const extraPostIds = yield* Effect.forEach(["Billing exports", "Invoice emails"], (title) =>
          seedOverlapCard({
            teamId: pair.otherTeamId,
            title,
            createdAt: hoursAgo(30),
            authors: [{ memberId: FABIA_MEMBER_ID, messageCount: 3 }],
          }),
        );

        yield* meilisearch.setSimilarResponse([
          { id: pair.otherPostId, _rankingScore: 0.82 },
          ...Array.map(extraPostIds, (id) => ({ id, _rankingScore: 0.6 })),
        ]);

        const result = yield* findConversationOverlap({
          teamId: pair.sourceTeamId,
          postId: pair.sourcePostId,
        });
        const rows = yield* overlapRows([pair.sourceTeamId, pair.otherTeamId]);

        expect(result).toMatchObject({ _tag: "Skipped", verdict: { verdict: "judge_rejected" } });
        expect(yield* Ref.get(judgeCalls)).toBe(3);
        expect(rows).toHaveLength(1);
        expect(inputOf(rows[0]?.input).pairs).toHaveLength(3);
        expect(rows[0]?.costUsd).toBeCloseTo(3 * JUDGE_COST_USD);
      }).pipe(
        Effect.provide(overlapTestLayer({ judgeAnswer: { relation: "related", confidence: 0.6 } })),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "doesn't judge a pair again within 3 days of the judge calling it different",
    () =>
      Effect.gen(function* () {
        const judgeCalls = yield* JudgeCalls;

        const pair = yield* seedPair();
        const first = yield* findConversationOverlap({
          teamId: pair.sourceTeamId,
          postId: pair.sourcePostId,
        });

        yield* TestClock.adjust(Duration.days(1));

        const second = yield* findConversationOverlap({
          teamId: pair.sourceTeamId,
          postId: pair.sourcePostId,
        });

        expect(first).toMatchObject({ _tag: "Skipped", verdict: { verdict: "judge_rejected" } });
        expect(second).toMatchObject({
          _tag: "Skipped",
          verdict: { verdict: "below", reason: "no_candidate" },
        });
        expect(yield* Ref.get(judgeCalls)).toBe(1);
      }).pipe(
        Effect.provide(
          overlapTestLayer({ judgeAnswer: { relation: "different", confidence: 0.9 } }),
        ),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "doesn't raise a pair whose shared conversation opened 3 days ago",
    () =>
      Effect.gen(function* () {
        const judgeCalls = yield* JudgeCalls;

        const pair = yield* seedPair();
        const sharedPostId = yield* seedOverlapCard({
          teamId: pair.otherTeamId,
          title: "Metering, together",
          createdAt: hoursAgo(72),
          authors: [],
        });
        const ids = sharedConversationIds(sharedPostId);
        const notes = [
          {
            teamId: pair.otherTeamId,
            postId: sharedPostId,
            relatedPostId: pair.sourcePostId,
            messageId: ids.openerMessageId,
          },
          {
            teamId: pair.otherTeamId,
            postId: pair.otherPostId,
            relatedPostId: sharedPostId,
            messageId: ids.pointerMessageIds.home,
          },
          {
            teamId: pair.sourceTeamId,
            postId: pair.sourcePostId,
            relatedPostId: sharedPostId,
            messageId: ids.pointerMessageIds.other,
          },
        ];

        yield* Effect.forEach(notes, (note) =>
          seedProactive({ ...note, at: hoursAgo(72), kind: "overlap" }),
        );

        const result = yield* findConversationOverlap({
          teamId: pair.sourceTeamId,
          postId: pair.sourcePostId,
        });

        expect(result).toMatchObject({
          _tag: "Skipped",
          verdict: { verdict: "below", reason: "no_candidate" },
        });
        expect(yield* Ref.get(judgeCalls)).toBe(0);
      }).pipe(Effect.provide(overlapTestLayer({ judgeAnswer: SAME }))),
    { timeout: 60_000 },
  );

  it.effect(
    "stops at the kill switch without logging",
    () =>
      Effect.gen(function* () {
        const pair = yield* seedPair();
        const result = yield* findConversationOverlap({
          teamId: pair.sourceTeamId,
          postId: pair.sourcePostId,
        }).pipe(withConfig([["CIRCLE_AGENT_PROACTIVE", "false"]]));

        expect(result).toMatchObject({ _tag: "Ineligible", reason: "disabled" });
        expect(yield* overlapRows([pair.sourceTeamId, pair.otherTeamId])).toEqual([]);
      }).pipe(Effect.provide(overlapTestLayer({ judgeAnswer: SAME }))),
    { timeout: 60_000 },
  );

  it.effect(
    "names the workspace story both conversations already belong to and cites it",
    () =>
      Effect.gen(function* () {
        const pair = yield* seedPair();

        yield* seedStoryOver({
          id: "overlap-shared-story",
          data: { emoji: "📏" },
          sources: [{ postId: pair.sourcePostId }, { postId: pair.otherPostId }],
        });

        const detection = yield* scheduledDetection(pair);

        expect(detection.brief).toContain(
          `Both conversations already belong to one story: 📏 Metering: Doing. Metering lands next week. (${storyPermalink("overlap-shared-story")})`,
        );
        expect(detection.citations).toHaveLength(3);
        expect(detection.citations[2]).toBe(storyPermalink("overlap-shared-story"));
      }).pipe(Effect.provide(overlapTestLayer({ judgeAnswer: SAME }))),
    { timeout: 60_000 },
  );

  it.effect(
    "names no story unless both conversations are ungated sources of one workspace story",
    () =>
      Effect.gen(function* () {
        const pair = yield* seedPair();
        const both = [{ postId: pair.sourcePostId }, { postId: pair.otherPostId }];

        yield* seedStoryOver({
          id: "overlap-one-side",
          sources: [{ postId: pair.sourcePostId }],
        });
        yield* seedStoryOver({
          id: "overlap-circle-story",
          data: { audienceKind: "circle", audienceTeamId: pair.otherTeamId },
          sources: both,
        });
        yield* seedStoryOver({
          id: "overlap-gated-source",
          sources: [
            { postId: pair.sourcePostId },
            { postId: pair.otherPostId, gateTeamId: pair.otherTeamId },
          ],
        });
        yield* seedStoryOver({
          id: "overlap-dismissed",
          data: { dismissedAt: new Date(OVERLAP_NOW) },
          sources: both,
        });

        const detection = yield* scheduledDetection(pair);

        expect(detection.brief).not.toContain("belong to one story");
        expect(detection.citations).toHaveLength(2);
      }).pipe(Effect.provide(overlapTestLayer({ judgeAnswer: SAME }))),
    { timeout: 60_000 },
  );
});
