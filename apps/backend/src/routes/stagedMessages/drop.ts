import type { SessionCtx } from "@reintersect/zero/helpers";
import { PrismaService } from "@reintersect/database";
import { ServerZero } from "@reintersect/zero/server";
import { Effect, Predicate } from "effect";
import { circleChatServerMutators } from "#mutations/server/circleChat";
import { messageServerMutators } from "#mutations/server/message";
import { stagedMessageFailure } from "./failure";

export interface DropStagedMessageOptions {
  readonly ctx: SessionCtx;
  readonly messageId: string;
}

export const dropStagedMessage = Effect.fn("stagedMessages.drop")(function* ({
  ctx,
  messageId,
}: DropStagedMessageOptions) {
  const db = yield* PrismaService;
  const zero = yield* ServerZero;

  yield* Effect.annotateCurrentSpan({ "staged.message_id": messageId });

  const [comment, directMessage] = yield* Effect.all(
    [
      db.teamMessageBoardPostComment.findFirst({
        where: { id: messageId, authorId: ctx.memberId, uploadStaged: true },
        select: { id: true },
      }),
      db.memberChatMessage.findFirst({
        where: { id: messageId, fromMemberId: ctx.memberId, uploadStaged: true },
        select: { id: true },
      }),
    ],
    { concurrency: 2 },
  ).pipe(Effect.mapError(stagedMessageFailure));
  const stagedComment = Predicate.isNotNull(comment);
  const stagedDirectMessage = Predicate.isNotNull(directMessage);

  yield* zero
    .runServerMutator(circleChatServerMutators.dropStaged, { args: { messageId }, ctx })
    .pipe(
      Effect.mapError(stagedMessageFailure),
      Effect.when(() => stagedComment),
    );
  yield* zero.runServerMutator(messageServerMutators.dropStaged, { args: { messageId }, ctx }).pipe(
    Effect.mapError(stagedMessageFailure),
    Effect.when(() => stagedDirectMessage),
  );

  return { dropped: stagedComment || stagedDirectMessage };
});
