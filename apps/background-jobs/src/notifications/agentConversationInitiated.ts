import { PrismaService } from "@reintersect/database";
import { appUrl } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Match, Option, Schema } from "effect";
import { conversationInitiatedSignals } from "#activity/signals/agentNotices";
import { createNotification } from "#lib/notifications/index";
import { filterAlreadyNotified, readMutedMemberIds } from "#notifications/agentAttention";
import { scheduleNotificationRelevance } from "#notifications/relevance";
import { NotificationKeys } from "#notifications/utils";

export const AGENT_CONVERSATION_INITIATED_TYPE = "agent-conversation-initiated";

const AGENT_INITIATION_TAGS = ["agents"];

const AGENT_INITIATION_BODY_LENGTH_LIMIT = 220;

const FALLBACK_BODY = "Open the conversation to take a look.";

const CIRCLE_THREAD_SUBJECT = "Reintersect moved your thread into a chat";

const PRIVATE_REPLY_SUBJECT = "Reintersect sent you what it found";

const WHITESPACE_RUN = /\s+/gu;

const AgentConversationInitiatedPayloadSchema = Schema.Struct({
  conversationId: Schema.String,
  body: Schema.String,
  reason: Schema.optionalWith(Schema.Literal("clarification", "circleThread", "privateReply"), {
    default: () => "clarification",
  }),
});

type AgentConversationInitiatedPayload = typeof AgentConversationInitiatedPayloadSchema.Type;

const oneLine = (text: string) => text.replace(WHITESPACE_RUN, " ").trim();

const notificationBody = (preferred: string, fallback: string | null) => {
  const opener = oneLine(preferred);

  if (opener.length > 0) return opener.slice(0, AGENT_INITIATION_BODY_LENGTH_LIMIT);

  const second = oneLine(fallback ?? "");

  return second.length > 0 ? second.slice(0, AGENT_INITIATION_BODY_LENGTH_LIMIT) : FALLBACK_BODY;
};

const postTitleText = Effect.fn("agentConversationInitiated.postTitle")(function* (title: unknown) {
  const text = yield* convertToPlainText("title", title as never).pipe(
    Effect.catchAll((cause) =>
      Effect.logWarning("Failed to read a post title for an agent initiation notification", {
        cause,
      }).pipe(Effect.as("")),
    ),
  );
  const trimmed = oneLine(text);

  return trimmed.length > 0 ? Option.some(trimmed) : Option.none<string>();
});

export const agentConversationInitiatedRecipients = Effect.fn(
  "agentConversationInitiated.membersToNotify",
)(function* ({ conversationId }: AgentConversationInitiatedPayload) {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation
    .findFirst({
      where: { id: conversationId, deletedAt: null, member: { deactivated: false } },
      select: { memberId: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(conversation)) return [];

  const recipient = conversation.value.memberId;
  const muted = yield* readMutedMemberIds(conversationId, [recipient]);

  return muted.has(recipient) ? [] : [recipient];
});

export const agentConversationInitiatedCreationMembers = (
  memberIds: ReadonlyArray<string>,
  { conversationId }: AgentConversationInitiatedPayload,
) =>
  filterAlreadyNotified({
    conversationId,
    notificationType: AGENT_CONVERSATION_INITIATED_TYPE,
    memberIds,
  });

export const agentConversationInitiatedContent = Effect.fn("agentConversationInitiated.create")(
  function* ({ body, conversationId, reason }: AgentConversationInitiatedPayload) {
    const db = yield* PrismaService;

    const conversation = yield* db.memberAgentConversation
      .findFirst({
        where: { id: conversationId, deletedAt: null },
        select: { title: true, initiatedFromPost: { select: { title: true } } },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(conversation)) return undefined;

    const { initiatedFromPost, title } = conversation.value;
    const content = yield* Match.value(reason).pipe(
      Match.when("circleThread", () =>
        Effect.succeed({
          subject: CIRCLE_THREAD_SUBJECT,
          body: notificationBody(title ?? "", body),
        }),
      ),
      Match.when("privateReply", () =>
        Effect.succeed({ subject: PRIVATE_REPLY_SUBJECT, body: notificationBody(body, title) }),
      ),
      Match.when("clarification", () =>
        Option.match(Option.fromNullable(initiatedFromPost), {
          onNone: () => Effect.succeed(Option.none<string>()),
          onSome: (post) => postTitleText(post.title),
        }).pipe(
          Effect.map((postTitle) => ({
            subject: Option.match(postTitle, {
              onNone: () => "Your agent started a conversation",
              onSome: (value) => `Your agent has a question about ${value}`,
            }),
            body: notificationBody(body, title),
          })),
        ),
      ),
      Match.exhaustive,
    );

    return {
      tags: AGENT_INITIATION_TAGS,
      deleteKeys: [NotificationKeys.agentConversation(conversationId)],
      readKeys: [NotificationKeys.agentConversation(conversationId)],
      ...content,
      data: {
        conversationId,
        workflow: AGENT_CONVERSATION_INITIATED_TYPE,
        tags: AGENT_INITIATION_TAGS,
      },
      redirectUrl: `${appUrl}/agents/${conversationId}`,
    };
  },
);

export const agentConversationInitiatedRelevance = Effect.fn(
  "agentConversationInitiated.afterCreate",
)(function* (
  rows: ReadonlyArray<{ readonly id: string }>,
  { conversationId }: AgentConversationInitiatedPayload,
) {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation
    .findFirst({ where: { id: conversationId }, select: { initiatedFromPostId: true } })
    .pipe(Effect.map(Option.fromNullable));
  const postId = Option.flatMapNullable(conversation, (row) => row.initiatedFromPostId);

  if (Option.isNone(postId)) return;

  yield* scheduleNotificationRelevance({
    notificationIds: Array.map(rows, ({ id }) => id),
    postId: postId.value,
    replyIds: [],
  });
});

export const AgentConversationInitiatedNotification = createNotification({
  id: AGENT_CONVERSATION_INITIATED_TYPE,
  activity: conversationInitiatedSignals,
  payload: AgentConversationInitiatedPayloadSchema,
  membersToNotify: agentConversationInitiatedRecipients,
  membersToCreate: agentConversationInitiatedCreationMembers,
  create: agentConversationInitiatedContent,
  afterCreate: agentConversationInitiatedRelevance,
});
