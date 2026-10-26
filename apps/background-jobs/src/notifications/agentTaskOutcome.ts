import type { TaskOutcomeKind } from "#ai/taskOutcome";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, Match, Option, Schema } from "effect";
import { taskOutcomeSignals } from "#activity/signals/agents";
import { createNotification } from "#lib/notifications/index";
import {
  AGENT_ATTENTION_BODY_LENGTH_LIMIT,
  AGENT_ATTENTION_TAGS,
  filterAlreadyNotified,
  loadParticipantCandidates,
  loadTaskOutcome,
  readMutedMemberIds,
  readViewingMemberIds,
} from "#notifications/agentAttention";
import { NotificationKeys } from "#notifications/utils";

const outcomeSubject = (kind: TaskOutcomeKind, title: string | null) =>
  Match.value(kind).pipe(
    Match.when("complete", () => (title ? `Finished: ${title}` : "An agent finished its task.")),
    Match.when("failed", () =>
      title ? `Couldn't finish: ${title}` : "An agent could not finish its task.",
    ),
    Match.exhaustive,
  );

export const AgentTaskOutcomeNotification = createNotification({
  id: "agent-task-outcome",
  activity: taskOutcomeSignals,
  payload: Schema.Struct({
    conversationId: Schema.String,
    streamId: Schema.optional(Schema.String),
    runEventId: Schema.optional(Schema.String),
  }),
  membersToNotify: Effect.fn("AgentTaskOutcomeNotification.membersToNotify")(function* ({
    conversationId,
  }) {
    const attention = yield* loadTaskOutcome(conversationId);

    if (Option.isNone(attention)) return [];

    const turnStarter = attention.value.memberId;
    const participants = yield* loadParticipantCandidates(conversationId, turnStarter);
    const recipients = Array.dedupe([turnStarter, ...participants]);

    const viewing = yield* readViewingMemberIds(conversationId);
    const muted = yield* readMutedMemberIds(conversationId, recipients);

    return yield* filterAlreadyNotified({
      conversationId,
      notificationType: "agent-task-outcome",
      memberIds: Array.filter(
        recipients,
        (memberId) => !(viewing.has(memberId) || muted.has(memberId)),
      ),
    });
  }),
  create: Effect.fn("AgentTaskOutcomeNotification.create")(function* ({ conversationId }) {
    const attention = yield* loadTaskOutcome(conversationId);

    if (Option.isNone(attention)) return undefined;

    const { outcome, title } = attention.value;

    return {
      tags: AGENT_ATTENTION_TAGS,
      deleteKeys: [NotificationKeys.agentConversation(conversationId)],
      readKeys: [NotificationKeys.agentConversation(conversationId)],
      subject: outcomeSubject(outcome.kind, title),
      body: outcome.sentence
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, AGENT_ATTENTION_BODY_LENGTH_LIMIT),
      data: {
        conversationId,
        conversationTitle: title,
        outcome: outcome.kind,
        workflow: "agent-task-outcome",
        tags: AGENT_ATTENTION_TAGS,
      },
      redirectUrl: `${appUrl}/agents/${conversationId}`,
    };
  }),
});
