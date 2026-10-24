import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, TestClock } from "effect";
import { runStructuringSweep } from "./sweep.ts";
import {
  createConversation,
  StructuringTestLayer,
  scheduledJobs,
  send,
  TEAM_ID,
  withConfig,
  withFlagOn,
} from "./testFixtures.ts";
import { CARD_REFRESH_JOB, CARD_STATE_KEY, PLACE_JOB } from "./windows.ts";

const SWEEP_BUCKET_MS = Duration.toMillis(Duration.minutes(5));

const runSweepAfter = (wait: Duration.Duration) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(Date.now() + Duration.toMillis(wait));

    const nowMs = yield* Clock.currentTimeMillis;

    yield* runStructuringSweep;

    return `sweep-${Math.floor(nowMs / SWEEP_BUCKET_MS)}`;
  });

interface SetPhaseOptions {
  readonly postId: string;
  readonly phase: "doing" | "done" | "decided";
}

const setPhase = ({ postId, phase }: SetPhaseOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.conversationCard.update({
      where: { id: postId },
      data: { phase, phaseChangedAt: new Date() },
    }),
  );

const phaseOf = (postId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.conversationCard.findUniqueOrThrow({ where: { id: postId }, select: { phase: true } }),
  ).pipe(Effect.map(({ phase }) => phase));

const payloadsOf = (jobId: string) =>
  Effect.map(
    scheduledJobs(jobId),
    Array.map(({ payload, idempotencyKey }) => ({ payload, idempotencyKey })),
  );

describe("sweep-chat-structuring", () => {
  it.effect(
    "restarts the place window of a circle whose pending message has waited over a minute",
    () =>
      Effect.gen(function* () {
        yield* send({ text: "anyone around?" });

        const restartKey = yield* runSweepAfter(Duration.minutes(2));
        const [job] = yield* payloadsOf(PLACE_JOB);

        expect(job?.payload).toMatchObject({ teamId: TEAM_ID, restartKey, more: 0, wait: 0 });
        expect(job?.idempotencyKey).toMatch(new RegExp(`^${TEAM_ID}-\\d+-${restartKey}$`));
      }).pipe(withFlagOn, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a fresh pending message to its own window",
    () =>
      Effect.gen(function* () {
        yield* send({ text: "anyone around?" });
        yield* runSweepAfter(Duration.seconds(20));

        expect(yield* payloadsOf(PLACE_JOB)).toEqual([]);
      }).pipe(withFlagOn, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "restarts the card window of a conversation that never refreshed after its last message",
    () =>
      Effect.gen(function* () {
        const postId = yield* createConversation("Launch plan");

        yield* send({ text: "who is writing the launch email?", postId });

        const restartKey = yield* runSweepAfter(Duration.minutes(10));

        expect(yield* payloadsOf(CARD_REFRESH_JOB)).toEqual([
          expect.objectContaining({
            payload: expect.objectContaining({ teamId: TEAM_ID, postId, restartKey }),
          }),
          expect.objectContaining({
            payload: expect.objectContaining({
              teamId: TEAM_ID,
              postId,
              restartKey: `${CARD_STATE_KEY}-${restartKey}`,
            }),
          }),
        ]);
      }).pipe(withFlagOn, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves the card of a conversation merged into another one",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const target = yield* createConversation("Launch plan");
        const merged = yield* createConversation("Launch email");

        yield* send({ text: "who is writing the launch email?", postId: merged });
        yield* db.teamMessageBoardPost.update({
          where: { id: merged },
          data: { mergedIntoPostId: target },
        });
        yield* runSweepAfter(Duration.minutes(10));

        const restarted = Array.map(yield* payloadsOf(CARD_REFRESH_JOB), ({ payload }) => payload);

        expect(restarted).toContainEqual(expect.objectContaining({ postId: target }));
        expect(restarted).not.toContainEqual(expect.objectContaining({ postId: merged }));
      }).pipe(withFlagOn, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "moves a conversation idle for five days to Quiet",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* createConversation("Launch plan");

        yield* send({ text: "who is writing the launch email?", postId });
        yield* runSweepAfter(Duration.days(6));

        expect(
          yield* db.conversationCard.findUniqueOrThrow({
            where: { id: postId },
            select: { phase: true, phaseSource: true },
          }),
        ).toEqual({ phase: "quiet", phaseSource: "machine" });
        expect(
          yield* db.conversationStatusChange.count({ where: { postId, toPhase: "quiet" } }),
        ).toBe(1);
      }).pipe(withFlagOn, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "moves an unengaged Discussing conversation to Quiet after three idle days, but not an engaged one",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const solo = yield* createConversation("Launch plan");
        const engaged = yield* createConversation("Launch email");

        yield* send({ text: "the launch email draft is in the doc", postId: solo });
        yield* send({ text: "the launch email goes out Friday", postId: engaged });
        yield* db.conversationCard.update({ where: { id: solo }, data: { engaged: false } });
        yield* db.conversationCard.update({ where: { id: engaged }, data: { engaged: true } });
        yield* runSweepAfter(Duration.days(2));

        expect(yield* phaseOf(solo)).toBe("discussing");
        expect(yield* phaseOf(engaged)).toBe("discussing");

        yield* runSweepAfter(Duration.sum(Duration.days(3), Duration.hours(1)));

        expect(yield* phaseOf(solo)).toBe("quiet");
        expect(yield* phaseOf(engaged)).toBe("discussing");
      }).pipe(withFlagOn, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps Done and Decided conversations through five idle days",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const done = yield* createConversation("Launch plan");
        const decided = yield* createConversation("Launch date");

        yield* send({ text: "the launch email went out", postId: done });
        yield* send({ text: "we launch on the 4th", postId: decided });
        yield* setPhase({ postId: done, phase: "done" });
        yield* setPhase({ postId: decided, phase: "decided" });
        yield* runSweepAfter(Duration.days(6));

        expect(yield* phaseOf(done)).toBe("done");
        expect(yield* phaseOf(decided)).toBe("decided");
        expect(
          yield* db.conversationStatusChange.count({
            where: { postId: { in: [done, decided] }, toPhase: "quiet" },
          }),
        ).toBe(0);
      }).pipe(withFlagOn, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "moves a Doing conversation with no run, pull request or message activity for two days to Discussing",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* createConversation("Launch plan");

        yield* send({ text: "can the agent fix the signup bug?", postId });
        yield* setPhase({ postId, phase: "doing" });
        yield* runSweepAfter(Duration.days(3));

        expect(yield* phaseOf(postId)).toBe("discussing");
        expect(
          yield* db.conversationStatusChange.findMany({
            where: { postId, fromPhase: "doing" },
            select: { fromPhase: true, toPhase: true, source: true, cause: true },
          }),
        ).toEqual([
          { fromPhase: "doing", toPhase: "discussing", source: "machine", cause: "doing_expired" },
        ]);
      }).pipe(withFlagOn, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps Doing while a linked pull request still moves",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* createConversation("Launch plan");
        const { orgId } = yield* db.team.findUniqueOrThrow({
          where: { id: TEAM_ID },
          select: { orgId: true },
        });
        const externalRef = "github:pr:reintersect/app#9";

        yield* send({ text: "can the agent fix the signup bug?", postId });
        yield* setPhase({ postId, phase: "doing" });
        yield* db.connectorResource.create({
          data: {
            organizationId: orgId,
            provider: "Github",
            externalRef,
            url: "https://github.com/reintersect/app/pull/9",
            title: "Fix the signup bug",
            description: "",
            state: "open",
            details: { _tag: "github", kind: "pull_request", merged: false },
            externalUpdatedAt: new Date(Date.now() + Duration.toMillis(Duration.days(2))),
          },
        });
        yield* db.postResource.create({
          data: { organizationId: orgId, postId, provider: "Github", externalRef, boundBy: "post" },
        });
        yield* runSweepAfter(Duration.days(3));

        expect(yield* phaseOf(postId)).toBe("doing");
      }).pipe(withFlagOn, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never quiets a conversation in shadow visibility",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* createConversation("Launch plan");

        yield* send({ text: "who is writing the launch email?", postId });
        yield* runSweepAfter(Duration.days(6));

        expect(
          yield* db.conversationCard.findUniqueOrThrow({
            where: { id: postId },
            select: { phase: true },
          }),
        ).toEqual({ phase: "discussing" });
      }).pipe(
        withFlagOn,
        withConfig([["STRUCTURING_VISIBILITY", "shadow"]]),
        Effect.provide(StructuringTestLayer),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "restarts and quiets nothing in a guest circle, whose structure follows its host",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* createConversation("Launch plan");

        yield* send({ text: "anyone around?" });
        yield* send({ text: "who is writing the launch email?", postId });

        const connection = yield* db.teamConnection.create({ data: {}, select: { id: true } });

        yield* db.teamConnectionPeer.createMany({
          data: [
            {
              connectionId: connection.id,
              kind: "reintersect",
              role: "peer",
              status: "active",
              teamId: TEAM_ID,
              displayName: "All Hands",
            },
            {
              connectionId: connection.id,
              kind: "reintersect",
              role: "host",
              status: "active",
              displayName: "Acme",
            },
          ],
        });
        yield* runSweepAfter(Duration.minutes(10));

        expect(yield* payloadsOf(PLACE_JOB)).toEqual([]);
        expect(yield* payloadsOf(CARD_REFRESH_JOB)).toEqual([]);

        yield* runSweepAfter(Duration.days(6));

        expect(
          yield* db.conversationCard.findUniqueOrThrow({
            where: { id: postId },
            select: { phase: true },
          }),
        ).toEqual({ phase: "discussing" });
      }).pipe(withFlagOn, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "restarts nothing while the circle chat flag is off",
    () =>
      Effect.gen(function* () {
        yield* send({ text: "anyone around?" });
        yield* runSweepAfter(Duration.minutes(2));

        expect(yield* payloadsOf(PLACE_JOB)).toEqual([]);
      }).pipe(withConfig([["IN_PLAYWRIGHT", "true"]]), Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );
});
