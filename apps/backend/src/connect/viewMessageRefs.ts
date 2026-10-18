import type { ViewerMessageTarget } from "@reintersect/tiptap/server";
import type { ViewContext } from "./viewContext";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option } from "effect";
import { DbError } from "#errors/index";
import { visibleChatMessageWhere } from "./viewVisibility";

export interface LoadViewMessageRefsOptions {
  readonly context: ViewContext;
  readonly messageIds: ReadonlyArray<string>;
}

export const loadViewMessageRefs = Effect.fn("connect.view.messageRefs")(function* ({
  context,
  messageIds,
}: LoadViewMessageRefsOptions) {
  const db = yield* PrismaService;

  const ids = Array.dedupe(messageIds);

  if (!Array.isNonEmptyReadonlyArray(ids)) return HashMap.empty<string, ViewerMessageTarget>();

  const messages = yield* db.teamMessageBoardPostComment
    .findMany({
      where: { id: { in: ids }, ...visibleChatMessageWhere(context.visibility) },
      select: { id: true },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to check the shared messages" })));

  return HashMap.fromIterable(
    Array.filterMap(messages, ({ id }) =>
      Option.map(context.links.messagePath(id), (url) => [id, { url }] as const),
    ),
  );
});
