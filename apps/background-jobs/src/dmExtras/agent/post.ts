import type { JSONContent } from "@tiptap/core";
import type { DmPair } from "#dmExtras/types";
import { createId } from "@paralleldrive/cuid2";
import { insertDmAgentMessage } from "@reintersect/zero/mutations";
import { ServerZero } from "@reintersect/zero/server";
import { Effect } from "effect";
import { Notifications } from "#exports/services/notifications";
import { DM_AGENT_REPLIED_NOTIFICATION } from "#notifications/dmAgentReplied";

const ASKER_NOTICE_RETRY = {
  attempts: 3,
  backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
} as const;

export interface PostDmAgentReplyOptions {
  readonly pair: DmPair;
  readonly turn: { readonly id: string; readonly agentMessageId: string };
  readonly mentioner: { readonly memberId: string; readonly userId: string };
  readonly partnerId: string;
  readonly sourceMessageId: string;
  readonly content: JSONContent;
}

export const postDmAgentReply = Effect.fn("dmExtras.agent.postReply")(function* ({
  pair,
  turn,
  mentioner,
  partnerId,
  sourceMessageId,
  content,
}: PostDmAgentReplyOptions) {
  const zero = yield* ServerZero;
  const notify = yield* Notifications;

  yield* zero.runMutator(insertDmAgentMessage, {
    args: {
      id: turn.agentMessageId,
      turnId: turn.id,
      fromMemberId: mentioner.memberId,
      toMemberId: partnerId,
      content,
      replyToMessageId: sourceMessageId,
      conversationId: createId(),
      reverseConversationId: createId(),
    },
    ctx: { memberId: mentioner.memberId, orgId: pair.organizationId, userId: mentioner.userId },
  });
  yield* notify(DM_AGENT_REPLIED_NOTIFICATION, {
    payload: { messageId: turn.agentMessageId },
    idempotencyKey: turn.agentMessageId,
    ...ASKER_NOTICE_RETRY,
  }).pipe(
    Effect.catchTag("AddNotificationError", (cause) =>
      Effect.logWarning("Couldn't tell the asker that Reintersect answered in their DM", {
        cause,
        messageId: turn.agentMessageId,
      }),
    ),
  );
});
