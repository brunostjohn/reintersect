import type { CircleAgentRunReportOutcome } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { conversationTurnStateSelect } from "@reintersect/database/turnState";
import { Array, Clock, Effect, Match, Option, Schema } from "effect";
import { isRunLive, runHasError } from "./liveness";
import { RUN_REPORT_WAITING_MAX } from "./types";

const MultiChoiceInput = Schema.Struct({
  questions: Schema.Array(Schema.Struct({ title: Schema.String })),
});

const ConnectionInput = Schema.Struct({ purpose: Schema.String });

type RunEndSummary = Pick<
  PrismaJson.AgentTranscriptSummary,
  "pendingClientTools" | "outcome" | "lastText"
>;

interface RunEndFacts {
  readonly failed: boolean;
  readonly summary: Option.Option<RunEndSummary>;
  readonly pendingApprovals: ReadonlyArray<string>;
}

const pendingAsks = (summary: Option.Option<RunEndSummary>) =>
  Option.match(summary, {
    onNone: () => Array.empty<string>(),
    onSome: ({ pendingClientTools }) =>
      Array.flatMap(pendingClientTools, ({ type, input }) =>
        Match.value(type).pipe(
          Match.when("tool-multiChoice", () =>
            Option.match(Schema.decodeUnknownOption(MultiChoiceInput)(input), {
              onNone: () => Array.empty<string>(),
              onSome: ({ questions }) => Array.map(questions, ({ title }) => title),
            }),
          ),
          Match.when("tool-createConnection", () =>
            Option.match(Schema.decodeUnknownOption(ConnectionInput)(input), {
              onNone: () => Array.empty<string>(),
              onSome: ({ purpose }) => [purpose],
            }),
          ),
          Match.exhaustive,
        ),
      ),
  });

export const runEndOutcome = ({ failed, summary, pendingApprovals }: RunEndFacts) => {
  const waitingOn = Array.take(
    [...pendingAsks(summary), ...pendingApprovals],
    RUN_REPORT_WAITING_MAX,
  );
  const declared = Option.flatMap(summary, (stored) => Option.fromNullable(stored.outcome));
  const outcome = Match.value({ failed, waiting: Array.isNonEmptyReadonlyArray(waitingOn) }).pipe(
    Match.when({ failed: true }, (): CircleAgentRunReportOutcome => "failed"),
    Match.when({ waiting: true }, (): CircleAgentRunReportOutcome => "waiting"),
    Match.orElse(() =>
      Option.match(declared, {
        onNone: (): CircleAgentRunReportOutcome => "undeclared",
        onSome: ({ kind }): CircleAgentRunReportOutcome => kind,
      }),
    ),
  );

  return {
    outcome,
    waitingOn,
    sentence: Option.map(declared, ({ sentence }) => sentence),
    finalMessage: Option.flatMap(summary, ({ lastText }) => Option.fromNullable(lastText)),
  };
};

export interface LoadRunEndOptions {
  readonly runId: string;
  readonly failed: boolean;
}

export const loadRunEnd = Effect.fn("circleAgent.runReport.loadRunEnd")(function* ({
  runId,
  failed,
}: LoadRunEndOptions) {
  const db = yield* PrismaService;

  const nowMs = yield* Clock.currentTimeMillis;
  const run = yield* db.memberAgentConversation
    .findFirst({
      where: { id: runId, purpose: "execute", parentId: null, deletedAt: null },
      select: {
        id: true,
        memberId: true,
        organizationId: true,
        title: true,
        initiatedFromPostId: true,
        createdAt: true,
        initiatedFromPost: { select: { teamId: true } },
        sharedWithCircles: { select: { teamId: true } },
        ...conversationTurnStateSelect,
      },
    })
    .pipe(Effect.map(Option.fromNullable));
  const shared = Option.exists(run, ({ initiatedFromPost, sharedWithCircles }) =>
    Array.some(sharedWithCircles, ({ teamId }) => teamId === initiatedFromPost?.teamId),
  );

  yield* Effect.annotateCurrentSpan({
    "gen_ai.conversation.id": runId,
    "circle_agent.run_found": Option.isSome(run),
    "circle_agent.run_shared": shared,
  });

  if (Option.isNone(run) || !shared) return Option.none();

  const postId = Option.fromNullable(run.value.initiatedFromPostId);

  if (Option.isNone(postId) || isRunLive(run.value, nowMs)) return Option.none();

  const latest = yield* db.memberAgentConversationEvent.findFirst({
    where: { conversationId: runId, parentId: null, assistantMessageId: { not: null } },
    orderBy: { sortPath: "desc" },
    select: { assistantMessage: { select: { transcriptSummary: true } } },
  });
  const approvals = yield* db.agentToolApproval.findMany({
    where: { conversationId: runId, status: "Pending", expiresAt: { gt: new Date(nowMs) } },
    select: { toolName: true },
    take: RUN_REPORT_WAITING_MAX,
  });
  const end = runEndOutcome({
    failed: failed || runHasError(run.value),
    summary: Option.fromNullable(latest?.assistantMessage?.transcriptSummary),
    pendingApprovals: Array.map(approvals, ({ toolName }) => toolName),
  });

  return Option.some({
    runId,
    ownerMemberId: run.value.memberId,
    organizationId: run.value.organizationId,
    title: run.value.title,
    postId: postId.value,
    startedAt: run.value.createdAt,
    ...end,
  });
});

export type RunEnd = Option.Option.Value<Effect.Effect.Success<ReturnType<typeof loadRunEnd>>>;
