import type { CircleAgentLevel } from "@reintersect/effect/schema";
import type { DetectAndScheduleOptions } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { MeilisearchTest } from "@reintersect/effect/test";
import { Array, Duration, Effect, Option, Ref, Schema, TestClock } from "effect";
import { UnpromptedAnchor, UnpromptedDetectionSchema } from "#circleAgent/unpromptedTypes";
import { circleScope } from "#circleChat/testFixtures";
import { detectAndSchedule } from "./detect.ts";
import {
  callHit,
  detectTestLayer,
  JUDGE_COST_USD,
  JudgeCalls,
  seedChat,
  seedCircle,
  seedDecision,
  UnpromptedScheduleRecorder,
  withConfig,
} from "./detectFixtures.ts";
import { hoursAgo, PROACTIVE_NOW, seedConversation, seedProactive } from "./testFixtures.ts";

const NOW = PROACTIVE_NOW;

const DECISION_ID = "decision-digest-hourly";

const EM_DASH = String.fromCodePoint(0x20_14);

const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000);

interface ScopeFixture {
  readonly visibility?: "public" | "private";
  readonly external?: boolean;
  readonly agentLevel?: CircleAgentLevel;
}

const scopeOf = (teamId: string, fixture: ScopeFixture = {}) =>
  circleScope({ teamId, organizationId: REINTERSECT_ORG_ID, visibility: "public", ...fixture });

type DetectFixture = Pick<DetectAndScheduleOptions, "scope" | "postId"> &
  Partial<DetectAndScheduleOptions>;

const detect = (fixture: DetectFixture) =>
  detectAndSchedule({
    lane: "ambient",
    anchorMessageId: Option.none(),
    act: "ask",
    connectionMemberId: Option.none(),
    ...fixture,
  });

const detectionRows = Effect.fn("test.detect.rows")(function* (teamId: string) {
  const db = yield* PrismaService;

  return yield* db.circleTaskLog.findMany({
    where: { teamId, task: "ambient" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      pass: true,
      requestKey: true,
      output: true,
      outcome: true,
      costUsd: true,
    },
  });
});

const exportsIncident = Effect.fn("test.detect.incident")(function* (agentLevel: CircleAgentLevel) {
  const teamId = yield* seedCircle({ visibility: "public", agentLevel });
  const { postId, messageIds } = yield* seedChat({
    teamId,
    title: "Acme exports",
    lines: [
      {
        authorId: AUSTIN_MEMBER_ID,
        text: "Exports are failing for Acme since this morning",
        at: minutesAgo(2),
      },
    ],
  });

  return { teamId, postId, anchorMessageId: Array.headNonEmpty(messageIds) };
});

const digestRevisit = Effect.fn("test.detect.revisit")(function* () {
  const teamId = yield* seedCircle({ visibility: "public", agentLevel: "high" });
  const { postId, messageIds } = yield* seedChat({
    teamId,
    title: "Digest windows",
    lines: [
      { authorId: BRUNO_MEMBER_ID, text: "Daily digests from now on", at: hoursAgo(80) },
      {
        authorId: AUSTIN_MEMBER_ID,
        text: "Can we move the digest back to hourly?",
        at: minutesAgo(2),
      },
    ],
  });

  yield* seedDecision({
    id: DECISION_ID,
    postId,
    title: "Digests go out daily",
    summary: "Send one digest a day at 9am instead of hourly ones.",
    at: hoursAgo(72),
    participantIds: [FABIA_MEMBER_ID],
  });

  return { teamId, postId, anchorMessageId: Array.lastNonEmpty(messageIds) };
});

describe("detectAndSchedule", () => {
  it.effect(
    "stops at the kill switch before anything else and logs nothing",
    () =>
      Effect.gen(function* () {
        const recorder = yield* UnpromptedScheduleRecorder;
        const meilisearch = yield* MeilisearchTest;

        yield* TestClock.setTime(NOW);

        const { teamId, postId, anchorMessageId } = yield* exportsIncident("high");
        const result = yield* detect({
          scope: scopeOf(teamId, { agentLevel: "high" }),
          postId,
          act: "incident",
          anchorMessageId: Option.some(anchorMessageId),
        }).pipe(withConfig([["CIRCLE_AGENT_PROACTIVE", "false"]]));

        expect(result).toMatchObject({ _tag: "Skipped", reason: "disabled" });
        expect(yield* detectionRows(teamId)).toEqual([]);
        expect(yield* Ref.get(recorder)).toEqual([]);
        expect(yield* meilisearch.getSearchRequests).toEqual([]);
      }).pipe(Effect.provide(detectTestLayer({}))),
    { timeout: 60_000 },
  );

  it.effect(
    "checks level, voice, spend and budget in that order, logging each exit before any search",
    () =>
      Effect.gen(function* () {
        const recorder = yield* UnpromptedScheduleRecorder;
        const meilisearch = yield* MeilisearchTest;

        yield* TestClock.setTime(NOW);

        const teamId = yield* seedCircle({ visibility: "public", agentLevel: "low" });
        const held = yield* seedChat({
          teamId,
          title: "Pricing page",
          lines: [
            { authorId: BRUNO_MEMBER_ID, text: "Is the pricing page live?", at: minutesAgo(9) },
          ],
        });
        const quiet = yield* seedChat({
          teamId,
          title: "Onboarding emails",
          lines: [{ authorId: BRUNO_MEMBER_ID, text: "Who writes the emails?", at: minutesAgo(8) }],
        });

        yield* seedProactive({ at: minutesAgo(5), teamId, postId: held.postId, kind: "triage" });

        const low = scopeOf(teamId, { agentLevel: "low" });
        const zeroCap = withConfig([["STRUCTURING_PROACTIVE_DAILY_USD_CAP", "0"]]);
        const later = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
          Effect.zipLeft(effect, TestClock.adjust(Duration.seconds(1)));
        const mentions = yield* later(
          detect({ scope: scopeOf(teamId, { external: true }), postId: held.postId }).pipe(zeroCap),
        );
        const voice = yield* later(detect({ scope: low, postId: held.postId }).pipe(zeroCap));
        const spend = yield* later(detect({ scope: low, postId: quiet.postId }).pipe(zeroCap));
        const budget = yield* later(detect({ scope: low, postId: quiet.postId }));

        expect([mentions, voice, spend, budget]).toMatchObject([
          { _tag: "Skipped", reason: "mentions" },
          { _tag: "Skipped", reason: "voice" },
          { _tag: "Skipped", reason: "spend" },
          { _tag: "Skipped", reason: "spacing" },
        ]);
        expect(Array.map(yield* detectionRows(teamId), ({ output }) => output)).toEqual([
          { verdict: "below", reason: "mentions", scene: null },
          { verdict: "voice", reason: "voice", scene: null },
          { verdict: "budget", reason: "spend", scene: null },
          { verdict: "budget", reason: "spacing", scene: null },
        ]);
        expect(yield* meilisearch.getSearchRequests).toEqual([]);
        expect(yield* Ref.get(recorder)).toEqual([]);
      }).pipe(Effect.provide(detectTestLayer({}))),
    { timeout: 60_000 },
  );

  it.effect(
    "logs a look that turned up nothing as below",
    () =>
      Effect.gen(function* () {
        const recorder = yield* UnpromptedScheduleRecorder;
        const meilisearch = yield* MeilisearchTest;

        yield* TestClock.setTime(NOW);

        const teamId = yield* seedCircle({ visibility: "public", agentLevel: "high" });
        const { postId, messageIds } = yield* seedChat({
          teamId,
          title: "Team lunch",
          lines: [{ authorId: BRUNO_MEMBER_ID, text: "Pizza or tacos?", at: minutesAgo(1) }],
        });
        const result = yield* detect({
          scope: scopeOf(teamId, { agentLevel: "high" }),
          postId,
          anchorMessageId: Option.some(Array.headNonEmpty(messageIds)),
        });

        expect(result).toMatchObject({ _tag: "Skipped", reason: "no_signal" });
        expect(yield* meilisearch.getSearchRequests).toHaveLength(3);
        expect(Array.map(yield* detectionRows(teamId), ({ output }) => output)).toEqual([
          { verdict: "below", reason: "no_signal", scene: null },
        ]);
        expect(yield* Ref.get(recorder)).toEqual([]);
      }).pipe(Effect.provide(detectTestLayer({}))),
    { timeout: 60_000 },
  );

  it.effect(
    "schedules one scene, the strongest, keyed to the post, scene and anchor",
    () =>
      Effect.gen(function* () {
        const recorder = yield* UnpromptedScheduleRecorder;
        const meilisearch = yield* MeilisearchTest;

        yield* TestClock.setTime(NOW);

        const { teamId, postId, anchorMessageId } = yield* exportsIncident("high");

        yield* meilisearch.setSearchResponses([
          [],
          [],
          [callHit({ circleId: teamId, speakerMemberId: FABIA_MEMBER_ID, score: 0.7 })],
        ]);

        const result = yield* detect({
          scope: scopeOf(teamId, { agentLevel: "high" }),
          postId,
          act: "incident",
          anchorMessageId: Option.some(anchorMessageId),
        });
        const rows = yield* detectionRows(teamId);
        const calls = yield* Ref.get(recorder);
        const detectionId = rows[0]?.id;

        expect(rows).toHaveLength(1);
        expect(result).toMatchObject({ _tag: "Scheduled", scene: "triage", detectionId });
        expect(calls).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            circleId: teamId,
            sourceKey: `${postId}-triage-${anchorMessageId}`,
            anchor: UnpromptedAnchor.Thread({
              postId,
              anchorMessageId: Option.some(anchorMessageId),
            }),
            origin: {
              _tag: "Proactive",
              lane: "ambient",
              scene: "triage",
              detectionId,
              anchorMessageId,
              connectionMemberId: AUSTIN_MEMBER_ID,
            },
            connectionMemberId: Option.some(AUSTIN_MEMBER_ID),
          },
        ]);
        expect(rows[0]).toMatchObject({
          pass: "ambient",
          requestKey: `ambient-incident-${postId}-${anchorMessageId}`,
          outcome: "applied",
          costUsd: null,
        });

        const detection = Schema.decodeUnknownSync(UnpromptedDetectionSchema)(rows[0]?.output);

        expect(detection.candidateMemberIds).toEqual([FABIA_MEMBER_ID]);
        expect(detection.brief).toContain("Why now: Someone reported a problem here");
        expect(detection.brief).toContain("Fabia");
        expect(detection.brief).not.toContain(EM_DASH);
      }).pipe(Effect.provide(detectTestLayer({}))),
    { timeout: 60_000 },
  );

  it.effect(
    "skips a scene kind calibration has quieted and takes the next one",
    () =>
      Effect.gen(function* () {
        const recorder = yield* UnpromptedScheduleRecorder;
        const meilisearch = yield* MeilisearchTest;

        yield* TestClock.setTime(NOW);

        const { teamId, postId, anchorMessageId } = yield* exportsIncident("high");

        yield* Effect.forEach([48, 72, 96], (hours) =>
          seedProactive({
            at: hoursAgo(hours),
            teamId,
            kind: "triage",
            outcome: "ignored",
            scoredAt: hoursAgo(24),
          }),
        );
        yield* meilisearch.setSearchResponses([
          [],
          [],
          [callHit({ circleId: teamId, speakerMemberId: null, score: 0.7 })],
        ]);

        const result = yield* detect({
          scope: scopeOf(teamId, { agentLevel: "high" }),
          postId,
          act: "incident",
          anchorMessageId: Option.some(anchorMessageId),
        });
        const calls = yield* Ref.get(recorder);

        expect(result).toMatchObject({ _tag: "Scheduled", scene: "call_recall" });
        expect(Array.map(calls, ({ sourceKey }) => sourceKey)).toEqual([
          `${postId}-call_recall-${anchorMessageId}`,
        ]);
        expect(Array.map(calls, ({ connectionMemberId }) => connectionMemberId)).toEqual([
          Option.none(),
        ]);
      }).pipe(Effect.provide(detectTestLayer({}))),
    { timeout: 60_000 },
  );

  it.effect(
    "stays quiet when the judge finds the message consistent with the Decision, logging its cost",
    () =>
      Effect.gen(function* () {
        const recorder = yield* UnpromptedScheduleRecorder;
        const judgeCalls = yield* JudgeCalls;
        const meilisearch = yield* MeilisearchTest;

        yield* TestClock.setTime(NOW);

        const { teamId, postId, anchorMessageId } = yield* digestRevisit();

        yield* meilisearch.setSearchResponses([[{ id: DECISION_ID, _rankingScore: 0.8 }], [], []]);

        const result = yield* detect({
          scope: scopeOf(teamId, { agentLevel: "high" }),
          postId,
          act: "revisit",
          anchorMessageId: Option.some(anchorMessageId),
        });
        const rows = yield* detectionRows(teamId);

        expect(result).toMatchObject({ _tag: "Skipped", reason: "judge_rejected" });
        expect(yield* Ref.get(judgeCalls)).toBe(1);
        expect(rows).toMatchObject([
          {
            output: { verdict: "judge_rejected", reason: "judge_rejected", scene: "reopens" },
            costUsd: JUDGE_COST_USD,
          },
        ]);
        expect(yield* Ref.get(recorder)).toEqual([]);
      }).pipe(
        Effect.provide(
          detectTestLayer({
            judgeAnswer: { relation: "consistent", decisionId: DECISION_ID, evidence: "" },
          }),
        ),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "doesn't pay the judge twice for the same conversation and Decisions within a day",
    () =>
      Effect.gen(function* () {
        const judgeCalls = yield* JudgeCalls;
        const meilisearch = yield* MeilisearchTest;

        yield* TestClock.setTime(NOW);

        const { teamId, postId, anchorMessageId } = yield* digestRevisit();
        const revisit = detect({
          scope: scopeOf(teamId, { agentLevel: "high" }),
          postId,
          act: "revisit",
          anchorMessageId: Option.some(anchorMessageId),
        });

        yield* meilisearch.setSearchResponses([[{ id: DECISION_ID, _rankingScore: 0.8 }], [], []]);

        const first = yield* revisit;

        yield* TestClock.adjust(Duration.minutes(5));
        yield* meilisearch.setSearchResponses([[{ id: DECISION_ID, _rankingScore: 0.8 }], [], []]);

        const second = yield* revisit;
        const rows = yield* detectionRows(teamId);

        expect(first).toMatchObject({ _tag: "Skipped", reason: "judge_rejected" });
        expect(second).toMatchObject({ _tag: "Skipped", reason: "judged_recently" });
        expect(yield* Ref.get(judgeCalls)).toBe(1);
        expect(rows).toMatchObject([
          { output: { verdict: "judge_rejected", reason: "judge_rejected", scene: "reopens" } },
          {
            output: { verdict: "judge_rejected", reason: "judged_recently", scene: "reopens" },
            costUsd: null,
          },
        ]);
      }).pipe(
        Effect.provide(
          detectTestLayer({
            judgeAnswer: { relation: "consistent", decisionId: DECISION_ID, evidence: "" },
          }),
        ),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "asks the judge again once a day has passed or the Decisions change",
    () =>
      Effect.gen(function* () {
        const judgeCalls = yield* JudgeCalls;
        const meilisearch = yield* MeilisearchTest;

        yield* TestClock.setTime(NOW);

        const { teamId, postId, anchorMessageId } = yield* digestRevisit();
        const weeklyPostId = yield* seedConversation(teamId);
        const revisit = detect({
          scope: scopeOf(teamId, { agentLevel: "high" }),
          postId,
          act: "revisit",
          anchorMessageId: Option.some(anchorMessageId),
        });

        yield* seedDecision({
          id: "decision-digest-weekly",
          postId: weeklyPostId,
          title: "Weekly digest on Mondays",
          summary: "Send a weekly roundup every Monday.",
          at: hoursAgo(70),
          participantIds: [FABIA_MEMBER_ID],
        });
        yield* meilisearch.setSearchResponses([[{ id: DECISION_ID, _rankingScore: 0.8 }], [], []]);
        yield* revisit;
        yield* meilisearch.setSearchResponses([
          [
            { id: DECISION_ID, _rankingScore: 0.8 },
            { id: "decision-digest-weekly", _rankingScore: 0.7 },
          ],
          [],
          [],
        ]);
        yield* revisit;

        expect(yield* Ref.get(judgeCalls)).toBe(2);

        yield* TestClock.adjust(Duration.hours(25));
        yield* meilisearch.setSearchResponses([[{ id: DECISION_ID, _rankingScore: 0.8 }], [], []]);
        yield* revisit;

        expect(yield* Ref.get(judgeCalls)).toBe(3);
      }).pipe(
        Effect.provide(
          detectTestLayer({
            judgeAnswer: { relation: "consistent", decisionId: DECISION_ID, evidence: "" },
          }),
        ),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "schedules the decision tripwire when the judge says the message reopens it",
    () =>
      Effect.gen(function* () {
        const recorder = yield* UnpromptedScheduleRecorder;
        const meilisearch = yield* MeilisearchTest;

        yield* TestClock.setTime(NOW);

        const { teamId, postId, anchorMessageId } = yield* digestRevisit();

        yield* meilisearch.setSearchResponses([[{ id: DECISION_ID, _rankingScore: 0.8 }], [], []]);

        const result = yield* detect({
          scope: scopeOf(teamId, { agentLevel: "high" }),
          postId,
          act: "revisit",
          anchorMessageId: Option.some(anchorMessageId),
        });
        const rows = yield* detectionRows(teamId);
        const detection = Schema.decodeUnknownSync(UnpromptedDetectionSchema)(rows[0]?.output);

        expect(result).toMatchObject({ _tag: "Scheduled", scene: "reopens" });
        expect(rows).toMatchObject([{ costUsd: JUDGE_COST_USD, outcome: "applied" }]);
        expect(detection.brief).toContain('the Decision "Digests go out daily"');
        expect(detection.brief).toContain('"back to hourly"');
        expect(detection.candidateMemberIds).toEqual([FABIA_MEMBER_ID]);
        expect(Array.some(detection.citations, (url) => url.includes(postId))).toBe(true);
        expect(Array.map(yield* Ref.get(recorder), ({ origin }) => origin)).toMatchObject([
          { _tag: "Proactive", scene: "reopens", lane: "ambient", connectionMemberId: null },
        ]);
      }).pipe(
        Effect.provide(
          detectTestLayer({
            judgeAnswer: {
              relation: "reopens",
              decisionId: DECISION_ID,
              evidence: "back to hourly",
            },
          }),
        ),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the scheduled row out of applied when the turn was already queued",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* TestClock.setTime(NOW);

        const { teamId, postId, anchorMessageId } = yield* exportsIncident("high");

        yield* meilisearch.setSearchResponses([[], [], []]);

        const result = yield* detect({
          scope: scopeOf(teamId, { agentLevel: "high" }),
          postId,
          act: "incident",
          anchorMessageId: Option.some(anchorMessageId),
        });

        expect(result).toMatchObject({ _tag: "Duplicate", scene: "triage" });
        expect(yield* detectionRows(teamId)).toMatchObject([
          { output: { verdict: "scheduled" }, outcome: "logged" },
        ]);
      }).pipe(Effect.provide(detectTestLayer({ outcome: "duplicate" }))),
    { timeout: 60_000 },
  );
});
