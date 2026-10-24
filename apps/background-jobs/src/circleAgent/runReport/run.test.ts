import type { CircleAgentRunReportPayload } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { CircleAgentWrites } from "#circleAgent/turnOutcomeTypes";
import { CircleAgentTurnSteps } from "#circleAgent/turnRunTypes";
import { seedVoiceConversation, VOICE_POST_ID } from "#circleChat/voice/testFixtures";
import { failCircleAgentRunReport, runCircleAgentRunReport } from "./run";
import { loadRunEnd } from "./runEnd";
import { CircleAgentRunReportScheduling, runReportSourceKey } from "./types";

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  Layer.succeed(CircleAgentTurnSteps, {} as never),
  Layer.succeed(CircleAgentWrites, {} as never),
  Layer.succeed(RedisClientService, {} as never),
  Layer.succeed(CircleAgentRunReportScheduling, {
    scheduleRunReport: () => Effect.void,
    scheduleRunReportAfterBusyThread: () => Effect.void,
  }),
);

interface RunFixture {
  readonly live: boolean;
  readonly shared: boolean;
}

const seedRun = Effect.fn("test.runReport.run")(function* ({ live, shared }: RunFixture) {
  const db = yield* PrismaService;

  const runId = createId();

  yield* seedVoiceConversation;
  yield* db.memberAgentConversation.create({
    data: {
      id: runId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      purpose: "execute",
      title: "Execute: Stripe webhook retries",
      initiatedFromPostId: VOICE_POST_ID,
      state: { create: { ongoingStreamId: live ? "stream-2" : null } },
      ...(shared && {
        sharedWithCircles: { create: { teamId: ALL_HANDS_TEAM_ID, permission: "readWrite" } },
      }),
    },
  });

  return {
    runId,
    streamId: "stream-1",
    postId: VOICE_POST_ID,
    failed: false,
  } satisfies CircleAgentRunReportPayload;
});

const seedClaimedTurn = Effect.fn("test.runReport.claimedTurn")(function* (
  payload: CircleAgentRunReportPayload,
) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.circleAgentTurn.create({
    data: {
      id,
      sourceKey: runReportSourceKey(payload),
      organizationId: REINTERSECT_ORG_ID,
      postId: payload.postId,
      trigger: "runReport",
      triggeredByMemberId: BRUNO_MEMBER_ID,
      status: "pending",
      agentReplyId: `${id}-reply`,
      runConversationId: `${id}-run`,
      chatConversationId: `${id}-chat`,
      decisionRunId: `${id}-decision`,
      resultDecisionId: `${id}-result`,
    },
  });
});

const reportTurn = Effect.fn("test.runReport.turn")(function* (
  payload: CircleAgentRunReportPayload,
) {
  const db = yield* PrismaService;

  return yield* db.circleAgentTurn.findUnique({
    where: { sourceKey: runReportSourceKey(payload) },
    select: { status: true, outcome: true },
  });
});

describe("runCircleAgentRunReport", () => {
  it.effect(
    "settles a report turn it already claimed as quiet once the run is generating again",
    () =>
      Effect.gen(function* () {
        const payload = yield* seedRun({ live: true, shared: true });

        yield* seedClaimedTurn(payload);
        yield* runCircleAgentRunReport(payload);

        expect(yield* reportTurn(payload)).toEqual({ status: "completed", outcome: "quiet" });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "settles a report turn as failed when the job runs out of attempts",
    () =>
      Effect.gen(function* () {
        const payload = yield* seedRun({ live: false, shared: true });

        yield* seedClaimedTurn(payload);
        yield* failCircleAgentRunReport(payload);

        expect(yield* reportTurn(payload)).toEqual({ status: "completed", outcome: "failed" });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reports nothing for a run its owner stopped sharing with the circle",
    () =>
      Effect.gen(function* () {
        const payload = yield* seedRun({ live: false, shared: false });

        expect(yield* loadRunEnd(payload)).toStrictEqual(Option.none());

        yield* runCircleAgentRunReport(payload);

        expect(yield* reportTurn(payload)).toBeNull();
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "finds the end of a run that is still shared with the circle",
    () =>
      Effect.gen(function* () {
        const payload = yield* seedRun({ live: false, shared: true });

        const end = yield* loadRunEnd(payload);

        expect(Option.map(end, ({ postId, outcome }) => ({ postId, outcome }))).toStrictEqual(
          Option.some({ postId: VOICE_POST_ID, outcome: "undeclared" }),
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
