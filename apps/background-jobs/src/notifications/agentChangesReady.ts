import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, Option, Schema } from "effect";
import { changesReadySignals } from "#activity/signals/agents";
import { createNotification } from "#lib/notifications/index";
import {
  AGENT_ATTENTION_TAGS,
  filterAlreadyNotified,
  loadParticipantCandidates,
  loadSettledConversation,
  readMutedMemberIds,
  readViewingMemberIds,
} from "#notifications/agentAttention";
import { NotificationKeys } from "#notifications/utils";

export const AGENT_CHANGES_READY_NOTIFICATION = "agent-changes-ready";

export const loadTurnChanges = Effect.fn("AgentChangesReady.loadTurnChanges")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;

  const conversation = yield* loadSettledConversation(conversationId);
  if (Option.isNone(conversation)) return Option.none();

  const latest = yield* db.memberAgentConversationAssistantMessage
    .findFirst({
      where: { conversationId },
      orderBy: { createdAt: "desc" },
      select: { transcriptSummary: true, triggeredById: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  return Option.flatMap(latest, ({ transcriptSummary, triggeredById }) =>
    Option.map(
      Option.filter(
        Option.fromNullable(transcriptSummary?.fileChangeFingerprints),
        Array.isNonEmptyReadonlyArray,
      ),
      (fingerprints) => ({
        memberId: triggeredById ?? conversation.value.memberId,
        title: conversation.value.title,
        fileCount: fingerprints.length,
      }),
    ),
  );
});

export const AgentChangesReadyNotification = createNotification({
  id: AGENT_CHANGES_READY_NOTIFICATION,
  activity: changesReadySignals,
  payload: Schema.Struct({
    conversationId: Schema.String,
    streamId: Schema.optional(Schema.String),
    runEventId: Schema.optional(Schema.String),
  }),
  membersToNotify: Effect.fn("AgentChangesReadyNotification.membersToNotify")(function* ({
    conversationId,
  }) {
    const changes = yield* loadTurnChanges(conversationId);
    if (Option.isNone(changes)) return [];

    const starter = changes.value.memberId;
    const participants = yield* loadParticipantCandidates(conversationId, starter);
    const recipients = Array.dedupe([starter, ...participants]);
    const muted = yield* readMutedMemberIds(conversationId, recipients);

    return Array.filter(recipients, (memberId) => !muted.has(memberId));
  }),
  membersToCreate: (memberIds, { conversationId }) =>
    filterAlreadyNotified({
      conversationId,
      notificationType: AGENT_CHANGES_READY_NOTIFICATION,
      memberIds,
    }),
  filterAlertRecipients: Effect.fn("AgentChangesReadyNotification.filterAlertRecipients")(
    function* (memberIds, { conversationId }) {
      const viewing = yield* readViewingMemberIds(conversationId);

      return memberIds.filter((memberId) => !viewing.has(memberId));
    },
  ),
  create: Effect.fn("AgentChangesReadyNotification.create")(function* ({ conversationId }) {
    const changes = yield* loadTurnChanges(conversationId);
    if (Option.isNone(changes)) return undefined;

    const { title, fileCount } = changes.value;

    return {
      tags: AGENT_ATTENTION_TAGS,
      deleteKeys: [NotificationKeys.agentConversation(conversationId)],
      readKeys: [NotificationKeys.agentConversation(conversationId)],
      subject: title
        ? m.activity_notify_changes_subject({ title })
        : m.activity_notify_changes_subject_untitled(),
      body: m.activity_notify_changes_body({ count: fileCount }),
      data: {
        conversationId,
        conversationTitle: title,
        fileCount,
        workflow: AGENT_CHANGES_READY_NOTIFICATION,
        tags: AGENT_ATTENTION_TAGS,
      },
      redirectUrl: `${appUrl}/agents/${conversationId}`,
    };
  }),
});
