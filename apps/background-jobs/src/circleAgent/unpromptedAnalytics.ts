import type { ProactiveCase } from "@reintersect/effect/schema";
import type { ProactiveAnalyticsLane } from "@reintersect/effect/services";
import type { CircleAgentTurnSummary } from "./turnRunTypes";
import type { UnpromptedClaimedTurn } from "./unpromptedState";
import type { CircleAgentUnpromptedTurnPayload, UnpromptedAnchor } from "./unpromptedTypes";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { sharedConversationIds } from "@reintersect/zero/mutations";
import { Array, Cause, Clock, Effect, Option } from "effect";
import { STRUCTURING_CIRCLE_SELECT, scopeOf } from "#circleChat/place/circle";
import { loadCalibration } from "#circleChat/proactive/calibration";
import { connectedCircleIds } from "#services/connectedCircles";
import { replyMentionCount, turnCompletedProperties } from "./turnAnalytics";
import { listActions } from "./turnState";
import { anchorPostIds } from "./unpromptedState";

export interface CaptureProactivePostedOptions {
  readonly organizationId: string;
  readonly teamId: string;
  readonly proactiveId: string;
  readonly postId: string;
  readonly kind: ProactiveCase;
  readonly lane: ProactiveAnalyticsLane;
  readonly mentionCount: number;
  readonly turnId: string;
}

export const captureProactivePosted = Effect.fn("circleAgent.unprompted.proactivePosted")(
  function* (options: CaptureProactivePostedOptions) {
    const db = yield* PrismaService;
    const analytics = yield* AnalyticsService;

    const nowMs = yield* Clock.currentTimeMillis;
    const team = yield* db.team
      .findUnique({ where: { id: options.teamId }, select: STRUCTURING_CIRCLE_SELECT })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(team)) return;

    const connected = yield* connectedCircleIds([options.teamId]);
    const { level } = scopeOf(team.value, connected);
    const calibration = yield* loadCalibration({ teamId: options.teamId, nowMs });

    yield* analytics
      .forAgent({ orgId: options.organizationId, circleId: options.teamId })
      .capture("circle_chat_proactive_posted", {
        proactive_id: options.proactiveId,
        conversation_id: options.postId,
        proactive_case: options.kind,
        lane: options.lane,
        level,
        effective_level: calibration.effectiveLevel(level),
        mention_count: options.mentionCount,
        turn_id: options.turnId,
        $insert_id: `circle_chat_proactive_posted:${options.proactiveId}`,
      });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Couldn't record an unprompted Reintersect post", {
      cause: Cause.pretty(cause),
    }),
  ),
);

export interface CaptureSharedConversationStartedOptions {
  readonly organizationId: string;
  readonly teamId: string;
  readonly postId: string;
}

export const captureSharedConversationStarted = Effect.fn(
  "circleAgent.unprompted.sharedConversationStarted",
)(
  function* ({ organizationId, teamId, postId }: CaptureSharedConversationStartedOptions) {
    const analytics = yield* AnalyticsService;

    yield* analytics
      .forAgent({ orgId: organizationId, circleId: teamId })
      .capture("circle_chat_conversation_started", {
        conversation_id: postId,
        message_count: 1,
        pass: "overlap",
        $insert_id: `circle_chat_conversation_started:${postId}`,
      });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Couldn't record a shared conversation start", {
      cause: Cause.pretty(cause),
    }),
  ),
);

export interface RecordUnpromptedTurnAnalyticsOptions {
  readonly turn: UnpromptedClaimedTurn;
  readonly payload: CircleAgentUnpromptedTurnPayload;
  readonly summary: CircleAgentTurnSummary;
  readonly startedAt: number;
}

const postedMessageId = (turn: UnpromptedClaimedTurn, anchor: UnpromptedAnchor) =>
  anchor._tag === "Overlap"
    ? sharedConversationIds(turn.plannedPostId).openerMessageId
    : turn.messageId;

export const recordUnpromptedTurnAnalytics = Effect.fn("circleAgent.unprompted.turnCompleted")(
  function* ({ turn, payload, summary, startedAt }: RecordUnpromptedTurnAnalyticsOptions) {
    const analytics = yield* AnalyticsService;

    const [actions, mentions, now] = yield* Effect.all([
      listActions(turn.id),
      replyMentionCount(postedMessageId(turn, payload.anchor)),
      Clock.currentTimeMillis,
    ]);

    yield* analytics
      .forAgent({ orgId: payload.organizationId, circleId: payload.circleId })
      .capture(
        "circle_agent_turn_completed",
        turnCompletedProperties({
          turnId: turn.id,
          postId: Array.head(anchorPostIds(payload.anchor)),
          source: "origin",
          trigger: turn.trigger,
          summary,
          actions,
          mentions,
          durationMs: now - startedAt,
        }),
      );
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Couldn't record an unprompted Reintersect turn", {
      cause: Cause.pretty(cause),
    }),
  ),
);
