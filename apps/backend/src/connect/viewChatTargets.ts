import type { Prisma } from "@reintersect/database/generatedClient";
import type { ViewVisibility } from "./viewVisibility";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap } from "effect";
import { DbError } from "#errors/index";
import { visibleChatMessageWhere } from "./viewVisibility";

const REPLY_TARGET_SELECT = {
  id: true,
  content: true,
  author: { select: ACTOR_IDENTITY_SELECT },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

export type ViewReplyTarget = Prisma.TeamMessageBoardPostCommentGetPayload<{
  select: typeof REPLY_TARGET_SELECT;
}>;

export interface LoadReplyTargetsOptions {
  readonly visibility: ViewVisibility;
  readonly messageIds: ReadonlyArray<string>;
}

export const loadReplyTargets = Effect.fn("connect.view.replyTargets")(function* ({
  visibility,
  messageIds,
}: LoadReplyTargetsOptions) {
  const db = yield* PrismaService;

  const ids = Array.dedupe(messageIds);

  if (!Array.isNonEmptyReadonlyArray(ids)) return HashMap.empty<string, ViewReplyTarget>();

  const rows = yield* db.teamMessageBoardPostComment
    .findMany({
      where: { id: { in: ids }, ...visibleChatMessageWhere(visibility) },
      select: REPLY_TARGET_SELECT,
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the shared chat" })));

  return HashMap.fromIterable(Array.map(rows, (row) => [row.id, row] as const));
});
