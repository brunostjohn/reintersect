import type { SessionCtx } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import { findStagedDirectMessage, messageClientMutators } from "@reintersect/zero/mutations";
import { Effect } from "effect";
import { completeDirectMessageSend } from "#dmExtras/sent";
import { validateDmQuotes } from "#mutations/server/dmQuoteValidation";
import { requireFinishedOwnUploads } from "#stagedMessages/uploads";

export interface PublishStagedDirectMessageOptions {
  readonly ctx: SessionCtx;
  readonly messageId: string;
  readonly content: JSONContent;
  readonly conversationId: string;
  readonly reverseConversationId: string;
}

export const publishStagedDirectMessage = Effect.fn("stagedMessages.publishDirectMessage")(
  function* ({
    ctx,
    messageId,
    content: submittedContent,
    conversationId,
    reverseConversationId,
  }: PublishStagedDirectMessageOptions) {
    const staged = yield* findStagedDirectMessage({ messageId, ctx });
    const { content, callQuotes } = yield* validateDmQuotes({
      content: submittedContent,
      partnerMemberId: staged.toMemberId,
      ctx,
    });

    yield* requireFinishedOwnUploads({ ctx, content });

    const published = yield* messageClientMutators.publishStaged.effect({
      args: { messageId, content, conversationId, reverseConversationId },
      ctx,
    });

    yield* completeDirectMessageSend({
      ctx,
      messageId,
      toMemberId: published.toMemberId,
      replyToMessageId: published.replyToMessageId,
      content,
      createdAt: published.createdAt,
      callQuotes,
    });

    return published;
  },
);
