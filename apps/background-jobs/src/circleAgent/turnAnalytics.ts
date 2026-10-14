import type { CircleAgentTurn } from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";
import type { CircleAgentTurnSummary } from "./turnRunTypes";
import type { CircleAgentActionRecord } from "./turnTypes";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { getMentionedPersonIds } from "@reintersect/tiptap/isomorphic";
import { Array, Clock, Effect, Match, Option } from "effect";
import { listActions } from "./turnState";

const MEMORY_TOOLKIT_SLUG = "memory";

const BOOKMARKS_TOOLKIT_SLUG = "bookmarks";

const CHECK_BACK_TOOLKIT_SLUG = "check_back";

const UNKNOWN_TOOLKIT_SLUG = "unknown";

export type CircleAgentAnalyticsTurn = Pick<
  CircleAgentTurn,
  | "id"
  | "organizationId"
  | "postId"
  | "sourceReplyId"
  | "trigger"
  | "triggeredByMemberId"
  | "agentReplyId"
>;

export interface CaptureCircleAgentTurnOptions {
  readonly turn: CircleAgentAnalyticsTurn;
  readonly circleId: string;
  readonly summary: CircleAgentTurnSummary;
  readonly startedAt: number;
}

export const countWrites = (
  actions: ReadonlyArray<CircleAgentActionRecord>,
  kinds: ReadonlyArray<CircleAgentActionRecord["kind"]>,
) =>
  Array.length(
    Array.filter(
      actions,
      (action) => action.effect === "write" && Array.contains(kinds, action.kind),
    ),
  );

export const toolkitSlug = (action: CircleAgentActionRecord) =>
  Match.value(action.kind).pipe(
    Match.when("connection", () => Option.getOrElse(action.toolkit, () => UNKNOWN_TOOLKIT_SLUG)),
    Match.whenOr("remember", "forget", () => MEMORY_TOOLKIT_SLUG),
    Match.when("bookmark", () => BOOKMARKS_TOOLKIT_SLUG),
    Match.when("checkBack", () => CHECK_BACK_TOOLKIT_SLUG),
    Match.exhaustive,
  );

const replyMentionCount = Effect.fn("circleAgent.analytics.mentions")(function* (replyId: string) {
  const db = yield* PrismaService;

  const reply = yield* db.teamMessageBoardPostComment.findUnique({
    where: { id: replyId },
    select: { content: true },
  });

  return Option.match(Option.fromNullable(reply), {
    onNone: () => 0,
    onSome: ({ content }) => getMentionedPersonIds(content as JSONContent).length,
  });
});

const turnSource = Effect.fn("circleAgent.analytics.source")(function* (
  sourceReplyId: string | null,
) {
  const db = yield* PrismaService;

  if (sourceReplyId === null) return "post" as const;

  const reply = yield* db.teamMessageBoardPostComment.findUnique({
    where: { id: sourceReplyId },
    select: { replyToMessage: { select: { author: { select: { kind: true } } } } },
  });

  return reply?.replyToMessage?.author.kind === "agent"
    ? ("inline_reply" as const)
    : ("reply" as const);
});

export const actionStatus = (status: CircleAgentActionRecord["status"]) =>
  status === "started" ? "unknown" : status;

interface CaptureTurnEventsOptions extends CaptureCircleAgentTurnOptions {
  readonly userId: string;
}

const captureTurnEvents = Effect.fn("circleAgent.analytics.events")(function* ({
  turn,
  circleId,
  summary,
  startedAt,
  userId,
}: CaptureTurnEventsOptions) {
  const analytics = yield* AnalyticsService;

  const [actions, mentions, source, now] = yield* Effect.all([
    listActions(turn.id),
    replyMentionCount(turn.agentReplyId),
    turnSource(turn.sourceReplyId),
    Clock.currentTimeMillis,
  ]);
  const session = analytics.forSubject({
    circleId,
    memberId: turn.triggeredByMemberId,
    orgId: turn.organizationId,
    userId,
  });

  yield* session.capture("circle_agent_turn_completed", {
    turn_id: turn.id,
    post_id: turn.postId,
    source,
    trigger: turn.trigger,
    outcome: summary.outcome,
    failure_reason: Option.getOrUndefined(summary.failureReason),
    agent_kind: Option.getOrUndefined(Option.map(summary.run, ({ agent }) => agent)),
    agent_unavailable_reason: Option.getOrUndefined(
      Option.flatMap(summary.run, ({ unavailable }) => unavailable),
    ),
    model_provider: Option.getOrUndefined(Option.map(summary.model, ({ provider }) => provider)),
    step_count: Option.match(summary.model, { onNone: () => 0, onSome: ({ steps }) => steps }),
    tool_call_count: Option.match(summary.model, {
      onNone: () => 0,
      onSome: ({ toolCalls }) => toolCalls,
    }),
    connection_action_count: countWrites(actions, ["connection"]),
    memory_write_count: countWrites(actions, ["remember", "forget"]),
    mention_count: mentions,
    duration_ms: Math.max(0, now - startedAt),
    connections_available: summary.connectionsAvailable,
    $insert_id: `circle-agent-turn-${turn.id}`,
  });

  yield* Effect.forEach(
    actions,
    (action) =>
      session.capture("circle_agent_action_taken", {
        turn_id: turn.id,
        post_id: turn.postId,
        trigger: turn.trigger,
        toolkit_slug: toolkitSlug(action),
        effect: action.effect,
        status: actionStatus(action.status),
        $insert_id: `circle-agent-action-${action.id}`,
      }),
    { discard: true },
  );
});

const captureCircleAgentTurn = Effect.fn("circleAgent.analytics.capture")(function* (
  options: CaptureCircleAgentTurnOptions,
) {
  const db = yield* PrismaService;

  const member = yield* db.member.findUnique({
    where: { id: options.turn.triggeredByMemberId },
    select: { userId: true },
  });

  yield* Option.match(Option.fromNullable(member), {
    onNone: () => Effect.logWarning("Skipped circle agent analytics for a missing member"),
    onSome: ({ userId }) => captureTurnEvents({ ...options, userId }),
  });
});

export const recordCircleAgentTurnAnalytics = (options: CaptureCircleAgentTurnOptions) =>
  captureCircleAgentTurn(options).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Could not capture circle agent turn analytics", {
        cause,
        turnId: options.turn.id,
      }),
    ),
  );
