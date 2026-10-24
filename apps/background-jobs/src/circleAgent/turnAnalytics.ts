import type { CircleAgentTrigger, CircleAgentTurn } from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";
import type { CircleAgentRequester } from "./contextTypes";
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

const NOTES_TOOLKIT_SLUG = "notes";

const ROUTINES_TOOLKIT_SLUG = "routines";

const WATCHES_TOOLKIT_SLUG = "watches";

const DIRECT_MESSAGES_TOOLKIT_SLUG = "direct_messages";

const RUN_STEER_TOOLKIT_SLUG = "run_steer";

const CONVERSATION_STATUS_TOOLKIT_SLUG = "conversation_status";

const UNKNOWN_TOOLKIT_SLUG = "unknown";

export type CircleAgentAnalyticsTurn = Pick<
  CircleAgentTurn,
  "id" | "organizationId" | "sourceReplyId" | "trigger" | "agentReplyId"
> & {
  readonly postId: string;
  readonly requester: Option.Option<CircleAgentRequester>;
};

export interface CaptureCircleAgentTurnOptions {
  readonly turn: CircleAgentAnalyticsTurn;
  readonly circleId: string;
  readonly summary: CircleAgentTurnSummary;
  readonly startedAt: number;
}

export type CircleAgentTurnSource = "post" | "reply" | "inline_reply" | "origin";

export interface TurnCompletedPropertiesOptions {
  readonly turnId: string;
  readonly postId: Option.Option<string>;
  readonly source: CircleAgentTurnSource;
  readonly trigger: CircleAgentTrigger;
  readonly summary: CircleAgentTurnSummary;
  readonly actions: ReadonlyArray<CircleAgentActionRecord>;
  readonly mentions: number;
  readonly durationMs: number;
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
    Match.when("note", () => NOTES_TOOLKIT_SLUG),
    Match.when("routine", () => ROUTINES_TOOLKIT_SLUG),
    Match.when("watch", () => WATCHES_TOOLKIT_SLUG),
    Match.when("dmRead", () => DIRECT_MESSAGES_TOOLKIT_SLUG),
    Match.when("steer", () => RUN_STEER_TOOLKIT_SLUG),
    Match.when("status", () => CONVERSATION_STATUS_TOOLKIT_SLUG),
    Match.exhaustive,
  );

export const replyMentionCount = Effect.fn("circleAgent.analytics.mentions")(function* (
  replyId: string,
) {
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

export const turnCompletedProperties = ({
  turnId,
  postId,
  source,
  trigger,
  summary,
  actions,
  mentions,
  durationMs,
}: TurnCompletedPropertiesOptions) => ({
  turn_id: turnId,
  post_id: Option.getOrUndefined(postId),
  source,
  trigger,
  outcome: summary.outcome,
  failure_reason: Option.getOrUndefined(summary.failureReason),
  agent_kind: Option.getOrUndefined(Option.map(summary.run, ({ agent }) => agent)),
  agent_unavailable_reason: Option.getOrUndefined(
    Option.flatMap(summary.run, ({ unavailable }) => unavailable),
  ),
  model_provider: Option.getOrUndefined(Option.map(summary.model, ({ provider }) => provider)),
  model_owner: Option.getOrUndefined(Option.map(summary.model, ({ owner }) => owner)),
  pool_fallback_reason: Option.getOrUndefined(
    Option.flatMap(summary.model, ({ poolFallbackReason }) => poolFallbackReason),
  ),
  step_count: Option.match(summary.model, { onNone: () => 0, onSome: ({ steps }) => steps }),
  tool_call_count: Option.match(summary.model, {
    onNone: () => 0,
    onSome: ({ toolCalls }) => toolCalls,
  }),
  connection_action_count: countWrites(actions, ["connection"]),
  memory_write_count: countWrites(actions, ["remember", "forget"]),
  mention_count: mentions,
  duration_ms: Math.max(0, durationMs),
  connections_available: summary.connectionsAvailable,
  $insert_id: `circle-agent-turn-${turnId}`,
});

interface CaptureTurnEventsOptions extends CaptureCircleAgentTurnOptions {
  readonly requester: CircleAgentRequester;
}

const captureTurnEvents = Effect.fn("circleAgent.analytics.events")(function* ({
  turn,
  circleId,
  summary,
  startedAt,
  requester,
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
    memberId: requester.memberId,
    orgId: turn.organizationId,
    userId: requester.userId,
  });

  yield* session.capture(
    "circle_agent_turn_completed",
    turnCompletedProperties({
      turnId: turn.id,
      postId: Option.some(turn.postId),
      source,
      trigger: turn.trigger,
      summary,
      actions,
      mentions,
      durationMs: now - startedAt,
    }),
  );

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
  yield* Option.match(options.turn.requester, {
    onNone: () => Effect.logWarning("Skipped circle agent analytics for a missing member"),
    onSome: (requester) => captureTurnEvents({ ...options, requester }),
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
