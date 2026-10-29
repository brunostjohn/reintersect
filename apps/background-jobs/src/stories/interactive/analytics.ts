import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryAgentRunRecord, StoryRunMetrics } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { gateColumns } from "@reintersect/zero/helpers";
import { Array, Cause, Clock, Effect, Option } from "effect";
import { storyRowGate } from "#stories/write/passes";
import { STORY_AGENT_RUN_SELECT } from "./types.ts";

export type StoryRunAnalyticsOutcome = "written" | "empty" | "failed" | "superseded";

export const NO_RUN_METRICS: StoryRunMetrics = {
  sentences: 0,
  citations: 0,
  firstTextAt: Option.none<number>(),
  voiceRewritten: false,
};

const subjectOf = (run: StoryAgentRunRecord) => ({
  memberId: run.memberId,
  orgId: run.story.organizationId,
  userId: run.member.userId,
  circleId: run.story.audienceTeamId ?? undefined,
});

export interface CaptureRunOutcomeOptions {
  readonly run: StoryAgentRunRecord;
  readonly outcome: StoryRunAnalyticsOutcome;
  readonly metrics: StoryRunMetrics;
  readonly gate: StoryGate | null;
  readonly startedAt: number;
  readonly endedAt: number;
}

export const captureRunOutcome = Effect.fn("stories.interactive.captureOutcome")(
  function* ({ run, outcome, metrics, gate, startedAt, endedAt }: CaptureRunOutcomeOptions) {
    const analytics = yield* AnalyticsService;

    const event = run.kind === "prompt" ? "story_agent_segment_written" : "story_steer_applied";
    const latencyMs = Math.max(0, Math.round(endedAt - startedAt));

    yield* analytics.forSubject(subjectOf(run)).capture(event, {
      story_id: run.storyId,
      run_id: run.id,
      attempt: run.attempt,
      outcome,
      sentences: metrics.sentences,
      citations: metrics.citations,
      ttft_ms: Option.match(metrics.firstTextAt, {
        onNone: () => latencyMs,
        onSome: (at) => Math.max(0, Math.round(at - startedAt)),
      }),
      latency_ms: latencyMs,
      gate_kind: gateColumns(gate).gateKind,
      voice_rewritten: metrics.voiceRewritten,
      $insert_id: `${event}:${run.id}`,
    });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Couldn't record a story run outcome", { cause: Cause.pretty(cause) }),
  ),
);

export const captureRunsSuperseded = Effect.fn("stories.interactive.captureSuperseded")(
  function* (runIds: ReadonlyArray<string>) {
    const db = yield* PrismaService;

    if (!Array.isNonEmptyReadonlyArray(runIds)) return;

    const runs = yield* db.storyAgentRun.findMany({
      where: { id: { in: [...runIds] } },
      select: STORY_AGENT_RUN_SELECT,
    });
    const endedAt = yield* Clock.currentTimeMillis;

    yield* Effect.forEach(
      runs,
      (run) =>
        captureRunOutcome({
          run,
          outcome: "superseded",
          metrics: NO_RUN_METRICS,
          gate: Option.getOrNull(storyRowGate(run.gateKey)),
          startedAt: run.createdAt.getTime(),
          endedAt,
        }),
      { discard: true },
    );
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Couldn't record superseded story runs", { cause: Cause.pretty(cause) }),
  ),
);

export interface CaptureRunUndoneOptions {
  readonly run: StoryAgentRunRecord;
  readonly outcome: "undone" | "conflict" | "narrowed";
}

export const captureRunUndone = Effect.fn("stories.interactive.captureUndone")(
  function* ({ run, outcome }: CaptureRunUndoneOptions) {
    const analytics = yield* AnalyticsService;

    yield* analytics.forSubject(subjectOf(run)).capture("story_run_undone", {
      story_id: run.storyId,
      run_id: run.id,
      kind: run.kind,
      outcome,
      $insert_id: `story_run_undone:${run.id}`,
    });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Couldn't record a story run undo", { cause: Cause.pretty(cause) }),
  ),
);
