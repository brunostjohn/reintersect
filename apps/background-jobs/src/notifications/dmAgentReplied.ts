import type { JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { getMessagePermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Option, Schema } from "effect";
import { dmAgentRepliedSignals } from "#activity/signals/directMessages";
import { createNotification } from "#lib/notifications/index";
import {
  inline,
  NOTIFICATION_EXCERPT_MAX_LENGTH,
  notificationText,
} from "#lib/notifications/notificationText";
import {
  directMessagePushBody,
  isRecipientViewingConversation,
} from "#notifications/newDirectMessage";
import { NotificationKeys } from "#notifications/utils";

export const DM_AGENT_REPLIED_NOTIFICATION = "dm-agent-replied";

const DM_AGENT_TAGS = ["messages"];

const loadAgentReply = Effect.fn("DmAgentRepliedNotification.loadReply")(function* (
  messageId: string,
) {
  const db = yield* PrismaService;

  const message = yield* db.memberChatMessage.findFirst({
    where: { id: messageId, kind: "agent", fromMember: { deactivated: false } },
    select: {
      content: true,
      fromMemberId: true,
      toMemberId: true,
      toMember: { select: { user: { select: { firstName: true } } } },
    },
  });

  return Option.fromNullable(message);
});

const askerIsViewing = (askerId: string, partnerId: string) =>
  isRecipientViewingConversation(partnerId, askerId).pipe(
    Effect.catchAll((cause) =>
      Effect.logWarning("Failed to check direct-message viewing presence", {
        cause,
        recipientId: askerId,
      }).pipe(Effect.as(false)),
    ),
  );

export const DmAgentRepliedNotification = createNotification({
  id: DM_AGENT_REPLIED_NOTIFICATION,
  activity: dmAgentRepliedSignals,
  ephemeral: true,
  payload: Schema.Struct({ messageId: Schema.String }),
  membersToNotify: Effect.fn("DmAgentRepliedNotification.membersToNotify")(function* ({
    messageId,
  }) {
    const reply = yield* loadAgentReply(messageId);
    if (Option.isNone(reply)) return [];

    const { fromMemberId: askerId, toMemberId: partnerId } = reply.value;
    const viewing = yield* askerIsViewing(askerId, partnerId);

    return viewing ? [] : [askerId];
  }),
  create: Effect.fn("DmAgentRepliedNotification.create")(function* ({ messageId }) {
    const reply = yield* loadAgentReply(messageId);
    if (Option.isNone(reply)) return undefined;

    const { content, toMemberId: partnerId, toMember } = reply.value;
    const body = yield* notificationText([inline(content)], {
      type: "comments",
      maxLength: NOTIFICATION_EXCERPT_MAX_LENGTH,
    });

    return {
      ephemeralId: messageId,
      tags: DM_AGENT_TAGS,
      deleteKeys: [],
      readKeys: [NotificationKeys.conversation(partnerId)],
      subject: Option.match(Option.fromNullable(toMember.user.firstName), {
        onNone: () => m.activity_notify_dm_agent_subject_unattributed(),
        onSome: (name) => m.activity_notify_dm_agent_subject({ name }),
      }),
      body: directMessagePushBody(body.plain, content as JSONContent),
      richBody: body.rich,
      redirectUrl: getMessagePermalink({ origin: appUrl, personId: partnerId, messageId }),
      data: {
        messageId,
        partnerMemberId: partnerId,
        workflow: DM_AGENT_REPLIED_NOTIFICATION,
        tags: DM_AGENT_TAGS,
      },
    };
  }),
});
