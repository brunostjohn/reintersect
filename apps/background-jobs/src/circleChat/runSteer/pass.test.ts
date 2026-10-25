import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { TypeSafeUnavailableError } from "@reintersect/effect/errors";
import { TypeSafe } from "@reintersect/effect/services";
import { Array, Effect, Layer, Record, Ref, Schema, TestClock } from "effect";
import {
  AMBIENT_NOW,
  AMBIENT_TEST_TIMEOUT,
  mentioningReintersect,
  secondsAgo,
  seedAgentMessage,
  seedMemoMessage,
  seedMessage,
} from "#circleChat/ambient/testFixtures";
import {
  detectTestLayer,
  seedChat,
  seedCircle,
  withConfig,
} from "#circleChat/proactive/detectFixtures";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { QueuedMessageScheduling } from "#services/queuedMessageScheduling";
import { RunSteerPassOutputSchema } from "./log";
import { runSteerPass } from "./pass";

const answers = (steers: number, aside: number) =>
  Record.map({ steers, aside }, (score) => ({ type: "noul", noul: score }));

const scriptedJev = (respond: () => Effect.Effect<unknown, TypeSafeUnavailableError>) =>
  Layer.unwrapEffect(
    Effect.gen(function* () {
      const calls = yield* Ref.make(0);

      return Layer.succeed(
        TypeSafe,
        TypeSafe.make({
          isConfigured: true,
          systemOne: () =>
            Ref.update(calls, (count) => count + 1).pipe(
              Effect.zipRight(respond()),
              Effect.map((scores) => ({
                model: "jev-test",
                answers: scores,
                usage: { input_tokens: 90, output_tokens: 4 },
              })),
            ) as never,
        }),
      );
    }),
  );

const drainStub = Layer.succeed(QueuedMessageScheduling, {
  scheduleQueueDrain: () => Effect.void,
  scheduleQueueDrainSafetyNet: () => Effect.void,
});

const steerLayer = (respond: () => Effect.Effect<unknown, TypeSafeUnavailableError>) =>
  Layer.mergeAll(detectTestLayer({}), scriptedJev(respond), drainStub);

const RELEVANT = steerLayer(() => Effect.succeed(answers(0.95, 0.05)));

const ASIDE = steerLayer(() => Effect.succeed(answers(0.3, 0.9)));

const UNAVAILABLE = steerLayer(() =>
  Effect.fail(new TypeSafeUnavailableError({ message: "Jev is down" })),
);

interface RunFixture {
  readonly live: boolean;
  readonly kind?: "chat" | "posts";
  readonly shared?: boolean;
}

const seedRun = Effect.fn("test.runSteer.run")(function* ({
  live,
  kind = "chat",
  shared = true,
}: RunFixture) {
  const db = yield* PrismaService;

  yield* TestClock.setTime(AMBIENT_NOW);

  const teamId = yield* seedCircle({ visibility: "public" });

  yield* db.team.update({ where: { id: teamId }, data: { kind } });

  const { postId } = yield* seedChat({
    teamId,
    title: "Stripe webhook retries",
    lines: [{ authorId: BRUNO_MEMBER_ID, text: "Webhooks keep failing", at: secondsAgo(600) }],
  });
  const runId = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id: runId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      purpose: "execute",
      title: "Execute: Stripe webhook retries",
      initiatedFromPostId: postId,
      lastMessageAt: secondsAgo(300),
      createdAt: secondsAgo(300),
      ...(shared && {
        sharedWithCircles: { create: { teamId, permission: "readWrite" } },
      }),
    },
  });
  yield* db.memberAgentConversationState.create({
    data: { id: runId, ongoingStreamId: live ? "stream-1" : null },
  });

  return { teamId, postId, runId };
});

interface SteerMessageFixture {
  readonly teamId: string;
  readonly postId: string;
  readonly authorId: string;
  readonly text?: string;
  readonly content?: JSONContent;
}

const say = ({ teamId, postId, authorId, text, content }: SteerMessageFixture) =>
  seedMessage({ teamId, postId, authorId, at: secondsAgo(5), text, content });

const pass = (runId: string) =>
  runSteerPass({ runId, requestKey: `circle-run-steer-${runId}-1` }).pipe(
    Effect.locally(MemoryFeatureGateOverride, true),
  );

const steersFor = Effect.fn("test.runSteer.steers")(function* (runId: string) {
  const db = yield* PrismaService;

  return yield* db.memberAgentConversationQueuedMessage.findMany({
    where: { conversationId: runId, kind: "Steer" },
    select: { id: true, authorId: true, content: true },
  });
});

const notesFor = Effect.fn("test.runSteer.notes")(function* (teamId: string) {
  const db = yield* PrismaService;

  return yield* db.proactiveMessage.findMany({
    where: { teamId, kind: "run_steer" },
    select: { anchorMessageId: true },
  });
});

const logsFor = Effect.fn("test.runSteer.logs")(function* (postId: string) {
  const db = yield* PrismaService;

  return yield* db.circleTaskLog.findMany({
    where: { task: "run_steer", postIds: { has: postId } },
    select: { outcome: true, messageIds: true, output: true, privacy: true },
  });
});

const runParticipation = Effect.fn("test.runSteer.participation")(function* (runId: string) {
  const db = yield* PrismaService;

  return yield* db.memberAgentConversation.findUniqueOrThrow({
    where: { id: runId },
    select: { hasMultipleParticipants: true },
  });
});

const contentText = (content: unknown) => JSON.stringify(content);

const passOutput = (output: unknown) => Schema.decodeUnknownSync(RunSteerPassOutputSchema)(output);

describe("runSteerPass", () => {
  it.effect(
    "forwards a teammate's correction as attributed input and notes it under the message",
    () =>
      Effect.gen(function* () {
        const { teamId, postId, runId } = yield* seedRun({ live: true });
        const messageId = yield* say({
          teamId,
          postId,
          authorId: AUSTIN_MEMBER_ID,
          text: "Skip the e2e tests, staging is down today",
        });

        const result = yield* pass(runId);
        const steers = yield* steersFor(runId);

        expect(result).toBe("forwarded");
        expect(steers).toHaveLength(1);
        expect(steers[0]?.authorId).toBe(AUSTIN_MEMBER_ID);
        expect(contentText(steers[0]?.content)).toContain("Treat it as input from");
        expect(contentText(steers[0]?.content)).toContain("Skip the e2e tests");
        expect(yield* notesFor(teamId)).toEqual([{ anchorMessageId: messageId }]);
        expect(yield* logsFor(postId)).toMatchObject([
          { outcome: "applied", messageIds: [messageId], privacy: false },
        ]);
        expect(yield* runParticipation(runId)).toEqual({ hasMultipleParticipants: false });
      }).pipe(Effect.provide(RELEVANT)),
    AMBIENT_TEST_TIMEOUT,
  );

  it.effect(
    "forwards the owner's own words without the teammate framing",
    () =>
      Effect.gen(function* () {
        const { teamId, postId, runId } = yield* seedRun({ live: true });

        yield* say({ teamId, postId, authorId: BRUNO_MEMBER_ID, text: "Also retry on 502s" });

        yield* pass(runId);

        const steers = yield* steersFor(runId);

        expect(contentText(steers[0]?.content)).toContain("who started this run");
        expect(contentText(steers[0]?.content)).not.toContain("Treat it as input from");
      }).pipe(Effect.provide(RELEVANT)),
    AMBIENT_TEST_TIMEOUT,
  );

  it.effect(
    "never judges agent messages or mentions, which get their own turn",
    () =>
      Effect.gen(function* () {
        const { teamId, postId, runId } = yield* seedRun({ live: true });

        yield* seedAgentMessage({ teamId, postId, at: secondsAgo(5), text: "On it" });
        yield* say({
          teamId,
          postId,
          authorId: AUSTIN_MEMBER_ID,
          content: mentioningReintersect("tell the run to skip e2e"),
        });

        const result = yield* pass(runId);

        expect(result).toBe("quiet");
        expect(yield* steersFor(runId)).toEqual([]);
        expect(yield* logsFor(postId)).toEqual([]);
      }).pipe(Effect.provide(RELEVANT)),
    AMBIENT_TEST_TIMEOUT,
  );

  it.effect(
    "judges a voice memo once its transcript is ready, not while it is transcribing",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { teamId, postId, runId } = yield* seedRun({ live: true });
        const memo = yield* seedMemoMessage({
          teamId,
          postId,
          authorId: AUSTIN_MEMBER_ID,
          at: secondsAgo(5),
          words: "Skip the e2e tests, staging is down today",
          transcribedAt: null,
        });

        const transcribing = yield* pass(runId);

        yield* db.voiceMemo.update({
          where: { id: memo.memoId },
          data: { status: "ready", transcribedAt: secondsAgo(1) },
        });

        const ready = yield* runSteerPass({
          runId,
          requestKey: `circle-run-steer-${runId}-2`,
        }).pipe(Effect.locally(MemoryFeatureGateOverride, true));
        const steers = yield* steersFor(runId);

        expect([transcribing, ready]).toEqual(["quiet", "forwarded"]);
        expect(contentText(steers[0]?.content)).toContain("Skip the e2e tests");
        expect(yield* logsFor(postId)).toMatchObject([{ messageIds: [memo.id] }]);
      }).pipe(Effect.provide(RELEVANT)),
    AMBIENT_TEST_TIMEOUT,
  );

  it.effect(
    "logs a rejected aside and forwards nothing",
    () =>
      Effect.gen(function* () {
        const { teamId, postId, runId } = yield* seedRun({ live: true });

        yield* say({ teamId, postId, authorId: AUSTIN_MEMBER_ID, text: "lunch at noon?" });

        const result = yield* pass(runId);
        const [log] = yield* logsFor(postId);

        expect(result).toBe("judged");
        expect(yield* steersFor(runId)).toEqual([]);
        expect(log?.outcome).toBe("logged");
        expect(Array.map(passOutput(log?.output).verdicts, ({ accepted }) => accepted)).toEqual([
          false,
        ]);
      }).pipe(Effect.provide(ASIDE)),
    AMBIENT_TEST_TIMEOUT,
  );

  it.effect(
    "forwards nothing when Jev is unavailable",
    () =>
      Effect.gen(function* () {
        const { teamId, postId, runId } = yield* seedRun({ live: true });

        yield* say({ teamId, postId, authorId: AUSTIN_MEMBER_ID, text: "Use the v2 endpoint" });

        yield* pass(runId);

        const [log] = yield* logsFor(postId);

        expect(yield* steersFor(runId)).toEqual([]);
        expect(passOutput(log?.output).verdicts[0]?.failure).toBe("TypeSafeUnavailableError");
      }).pipe(Effect.provide(UNAVAILABLE)),
    AMBIENT_TEST_TIMEOUT,
  );

  it.effect(
    "drops the window silently once the run has ended",
    () =>
      Effect.gen(function* () {
        const { teamId, postId, runId } = yield* seedRun({ live: false });

        yield* say({ teamId, postId, authorId: AUSTIN_MEMBER_ID, text: "Use the v2 endpoint" });

        expect(yield* pass(runId)).toBe("ended");
        expect(yield* logsFor(postId)).toEqual([]);
      }).pipe(Effect.provide(RELEVANT)),
    AMBIENT_TEST_TIMEOUT,
  );

  it.effect(
    "takes no steers once the owner stops sharing the run with the circle",
    () =>
      Effect.gen(function* () {
        const { teamId, postId, runId } = yield* seedRun({ live: true, shared: false });

        yield* say({ teamId, postId, authorId: AUSTIN_MEMBER_ID, text: "Use the v2 endpoint" });

        expect(yield* pass(runId)).toBe("ended");
        expect(yield* steersFor(runId)).toEqual([]);
        expect(yield* notesFor(teamId)).toEqual([]);
        expect(yield* logsFor(postId)).toEqual([]);
      }).pipe(Effect.provide(RELEVANT)),
    AMBIENT_TEST_TIMEOUT,
  );

  it.effect(
    "leaves runs in posts circles alone, where no note could show what was passed on",
    () =>
      Effect.gen(function* () {
        const { teamId, postId, runId } = yield* seedRun({ live: true, kind: "posts" });

        yield* say({ teamId, postId, authorId: AUSTIN_MEMBER_ID, text: "Use the v2 endpoint" });

        expect(yield* pass(runId)).toBe("posts_circle");
        expect(yield* steersFor(runId)).toEqual([]);
        expect(yield* logsFor(postId)).toEqual([]);
      }).pipe(Effect.provide(RELEVANT)),
    AMBIENT_TEST_TIMEOUT,
  );

  it.effect(
    "forwards nothing while the proactive kill switch is off",
    () =>
      Effect.gen(function* () {
        const { teamId, postId, runId } = yield* seedRun({ live: true });

        yield* say({ teamId, postId, authorId: AUSTIN_MEMBER_ID, text: "Use the v2 endpoint" });

        const result = yield* pass(runId).pipe(withConfig([["CIRCLE_AGENT_PROACTIVE", "false"]]));

        expect(result).toBe("disabled");
        expect(yield* steersFor(runId)).toEqual([]);
      }).pipe(Effect.provide(RELEVANT)),
    AMBIENT_TEST_TIMEOUT,
  );
});
