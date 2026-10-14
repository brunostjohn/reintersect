import type { JSONContent } from "@tiptap/core";
import type { DmAgentOutcome } from "./reply.ts";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { getMentionedPersonIds } from "@reintersect/tiptap/isomorphic";
import { Clock, Effect, Option } from "effect";
import { actionStatus, countWrites, toolkitSlug } from "#circleAgent/turnAnalytics";
import { listDmActions } from "./actions.ts";

export interface DmAgentTurnModelUse {
  readonly provider: string;
  readonly steps: number;
  readonly toolCalls: number;
}

export interface RecordDmAgentTurnOptions {
  readonly turnId: string;
  readonly organizationId: string;
  readonly memberId: string;
  readonly outcome: DmAgentOutcome;
  readonly content: Option.Option<JSONContent>;
  readonly model: Option.Option<DmAgentTurnModelUse>;
  readonly connectionsAvailable: boolean;
  readonly resumedAfterWrite: boolean;
  readonly startedAt: number;
}

const captureDmAgentTurn = Effect.fn("dmExtras.agent.analytics.capture")(function* ({
  turnId,
  organizationId,
  memberId,
  outcome,
  content,
  model,
  connectionsAvailable,
  resumedAfterWrite,
  startedAt,
}: RecordDmAgentTurnOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  if (outcome === "skipped") return;

  const [member, actions, now] = yield* Effect.all([
    db.member.findUnique({ where: { id: memberId }, select: { userId: true } }),
    listDmActions(turnId),
    Clock.currentTimeMillis,
  ]);
  const user = Option.fromNullable(member);

  if (Option.isNone(user)) {
    return yield* Effect.logWarning("Skipped DM agent analytics for a missing member");
  }

  const session = analytics.forSubject({
    memberId,
    orgId: organizationId,
    userId: user.value.userId,
  });

  yield* session.capture("dm_agent_turn_completed", {
    turn_id: turnId,
    outcome,
    model_provider: Option.getOrUndefined(Option.map(model, ({ provider }) => provider)),
    step_count: Option.match(model, { onNone: () => 0, onSome: ({ steps }) => steps }),
    tool_call_count: Option.match(model, {
      onNone: () => 0,
      onSome: ({ toolCalls }) => toolCalls,
    }),
    connection_action_count: countWrites(actions, ["connection"]),
    memory_write_count: countWrites(actions, ["remember", "forget"]),
    mention_count: Option.match(content, {
      onNone: () => 0,
      onSome: (body) => getMentionedPersonIds(body).length,
    }),
    duration_ms: Math.max(0, now - startedAt),
    connections_available: connectionsAvailable,
    resumed_after_write: resumedAfterWrite,
    $insert_id: `dm-agent-turn-${turnId}`,
  });
  yield* Effect.forEach(
    actions,
    (action) =>
      session.capture("dm_agent_action_taken", {
        turn_id: turnId,
        toolkit_slug: toolkitSlug(action),
        effect: action.effect,
        status: actionStatus(action.status),
        $insert_id: `dm-agent-action-${action.id}`,
      }),
    { discard: true },
  );
});

export const recordDmAgentTurnAnalytics = (options: RecordDmAgentTurnOptions) =>
  captureDmAgentTurn(options).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Could not capture DM agent turn analytics", {
        cause,
        turnId: options.turnId,
      }),
    ),
  );
