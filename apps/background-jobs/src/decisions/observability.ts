import type { DecisionRunFailureCode } from "@reintersect/decisions";
import type { AiTraceInit } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { DECISION_PIPELINE_VERSION } from "@reintersect/decisions";
import { AiObservability, makeAiTraceContext, provideAiTrace } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Effect } from "effect";

interface DecisionRunRequester {
  readonly userId: string;
  readonly organizationId: string;
}

export interface DecisionRunTraceSource {
  readonly id: string;
  readonly postId: string;
  readonly createdAt: Date;
  readonly post: { readonly teamId: string };
  readonly requestedByMember: DecisionRunRequester | null;
}

export const DECISION_RUN_REQUESTER_SELECT = {
  select: { userId: true, organizationId: true },
} as const;

export const decisionRunTraceInit = (run: DecisionRunTraceSource): AiTraceInit => ({
  name: "decision_run",
  traceId: run.id,
  sessionId: run.postId,
  distinctId: run.requestedByMember?.userId,
  groups: {
    ...(run.requestedByMember === null ? {} : { company: run.requestedByMember.organizationId }),
    team: run.post.teamId,
  },
  startedAt: run.createdAt.getTime(),
  properties: {
    feature: "decisions",
    decision_run_id: run.id,
    post_id: run.postId,
    team_id: run.post.teamId,
    pipeline_version: DECISION_PIPELINE_VERSION,
  },
});

const decisionRunTraceContext = (run: DecisionRunTraceSource) =>
  Effect.flatMap(AiObservability, (observability) =>
    makeAiTraceContext({
      ...decisionRunTraceInit(run),
      defaultSource: observability.settings.source,
    }),
  );

export const withDecisionRunTraceContext =
  (run: DecisionRunTraceSource) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.flatMap(decisionRunTraceContext(run), (trace) => provideAiTrace(trace)(effect));

export type DecisionRunTraceStatus = "published" | "insufficient" | "failed";

interface CaptureDecisionRunTraceOptions {
  readonly decisionRunId: string;
  readonly status: DecisionRunTraceStatus;
  readonly failureCode: DecisionRunFailureCode | null;
}

export const captureDecisionRunTrace = Effect.fn("decision.captureRunTrace")(
  function* ({ decisionRunId, status, failureCode }: CaptureDecisionRunTraceOptions) {
    const db = yield* PrismaService;
    const observability = yield* AiObservability;

    const run = yield* db.teamMessageBoardPostDecisionRun.findUniqueOrThrow({
      where: { id: decisionRunId },
      select: {
        id: true,
        postId: true,
        createdAt: true,
        failureReason: true,
        post: { select: { teamId: true } },
        requestedByMember: DECISION_RUN_REQUESTER_SELECT,
      },
    });
    const trace = yield* decisionRunTraceContext(run);
    const now = yield* Clock.currentTimeMillis;

    yield* observability.captureTrace({
      trace,
      latencyMs: now - run.createdAt.getTime(),
      output: { status, failure_code: failureCode },
      error:
        status === "failed"
          ? { tag: failureCode ?? undefined, message: run.failureReason ?? status }
          : undefined,
    });
  },
  (effect, { decisionRunId }) =>
    effect.pipe(
      logAndIgnoreFailure({
        label: "Failed to capture decision run trace",
        context: { decisionRunId },
      }),
    ),
);
