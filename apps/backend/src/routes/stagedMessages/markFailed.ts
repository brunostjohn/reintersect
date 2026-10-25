import type { SessionCtx } from "@reintersect/zero/helpers";
import type { MarkStagedMessageFailed } from "#schema/stagedMessages";
import { PrismaService } from "@reintersect/database";
import { NotFoundError } from "@reintersect/effect/errors";
import { ServerZero } from "@reintersect/zero/server";
import { Effect, Predicate } from "effect";
import { circleChatServerMutators } from "#mutations/server/circleChat";
import { messageServerMutators } from "#mutations/server/message";
import { STAGED_MESSAGE_NOT_FOUND, stagedMessageFailure } from "./failure";

const MARKED = { marked: true } as const;

export interface MarkStagedMessageFailedOptions {
  readonly ctx: SessionCtx;
  readonly messageId: string;
  readonly payload: MarkStagedMessageFailed;
}

export const markStagedMessageFailed = Effect.fn("stagedMessages.markFailed")(function* ({
  ctx,
  messageId,
  payload: { failedLocalIds },
}: MarkStagedMessageFailedOptions) {
  const db = yield* PrismaService;
  const zero = yield* ServerZero;

  yield* Effect.annotateCurrentSpan({
    "staged.message_id": messageId,
    "staged.failed_count": failedLocalIds.length,
  });

  const [comment, directMessage] = yield* Effect.all(
    [
      db.teamMessageBoardPostComment.findFirst({
        where: { id: messageId, authorId: ctx.memberId, uploadStaged: true },
        select: { id: true },
      }),
      db.memberChatMessage.findFirst({
        where: { id: messageId, fromMemberId: ctx.memberId, kind: "message", uploadStaged: true },
        select: { id: true },
      }),
    ],
    { concurrency: 2 },
  ).pipe(Effect.mapError(stagedMessageFailure));

  if (Predicate.isNotNull(comment)) {
    yield* zero
      .runServerMutator(circleChatServerMutators.markStagedFailed, {
        args: { messageId, failedLocalIds },
        ctx,
      })
      .pipe(Effect.mapError(stagedMessageFailure));

    return MARKED;
  }

  if (Predicate.isNotNull(directMessage)) {
    yield* zero
      .runServerMutator(messageServerMutators.markStagedFailed, {
        args: { messageId, failedLocalIds },
        ctx,
      })
      .pipe(Effect.mapError(stagedMessageFailure));

    return MARKED;
  }

  return yield* new NotFoundError({ message: STAGED_MESSAGE_NOT_FOUND });
});
