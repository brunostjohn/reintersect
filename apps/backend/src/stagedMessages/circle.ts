import type { SessionCtx } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import {
  circleChatClientMutators,
  findLockedAccessibleTeamById,
  findStagedChatMessage,
  lockPostMentionParticipants,
} from "@reintersect/zero/mutations";
import { Effect, Option, Schema } from "effect";
import { rejectAgentBlock } from "#circleAgent/trigger";
import { requireCircleChat } from "#circleChat/availability";
import { completeChatMessageSend } from "#circleChat/effects";
import { withCircleChatHooks } from "#circleChat/hooks";
import { validateQuotes } from "#mutations/server/quoteValidation";
import { rejectInvalidTables } from "#mutations/server/tableValidation";
import { requireFinishedOwnUploads } from "#stagedMessages/uploads";

export interface PublishStagedChatMessageOptions {
  readonly ctx: SessionCtx;
  readonly messageId: string;
  readonly content: JSONContent;
}

export const publishStagedChatMessage = Effect.fn("stagedMessages.publishChatMessage")(function* ({
  ctx,
  messageId,
  content: submittedContent,
}: PublishStagedChatMessageOptions) {
  const staged = yield* findStagedChatMessage({ messageId, ctx });

  yield* rejectAgentBlock(submittedContent);
  yield* rejectInvalidTables(submittedContent);
  yield* requireCircleChat({ teamId: staged.teamId, ctx });
  yield* Effect.transposeMapOption(Option.fromNullable(staged.postId), (sourcePostId) =>
    lockPostMentionParticipants({ sourcePostId, content: submittedContent, ctx }),
  );
  yield* findLockedAccessibleTeamById({ teamId: staged.teamId, ctx, access: "member" });

  const storedContent = yield* Schema.decodeUnknown(JsonContentSchema)(staged.content);
  const { content, count: quoteCount } = yield* validateQuotes({
    content: submittedContent,
    storedContent,
    ctx,
  });

  yield* requireFinishedOwnUploads({ ctx, content });

  const published = yield* circleChatClientMutators.publishStaged
    .effect({ args: { messageId, content }, ctx })
    .pipe(withCircleChatHooks);

  yield* completeChatMessageSend({
    ctx,
    teamId: published.teamId,
    messageId,
    postId: published.postId,
    replyToMessageId: published.replyToMessageId,
    content,
    createdAt: published.createdAt,
    eventId: published.eventId,
    quoteCount,
  });

  return published;
});
