import type { JSONContent } from "@tiptap/core";
import type { BoardReplySourceOptions, CircleAgentReplySource } from "#circleAgent/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import { builder } from "@reintersect/zero";
import { Effect, Option } from "effect";
import { replySharedAcrossConnection } from "#circleAgent/connection";

const findThreadRoot = Effect.fn("circleAgent.findThreadRoot")(function* (
  repliesToId: string | null | undefined,
) {
  const tx = yield* TransactionService;

  return yield* Option.match(Option.fromNullable(repliesToId), {
    onNone: () => Effect.succeedNone,
    onSome: (rootId) =>
      tx
        .run(builder.teamMessageBoardPostComment.where("id", "=", rootId).related("author").one())
        .pipe(
          Effect.andThen(Option.fromNullable),
          Effect.andThen((root) =>
            Option.map(Option.fromNullable(root.author), (author) => ({
              id: root.id,
              authorKind: author.kind,
              content: root.content as JSONContent,
            })),
          ),
          Effect.asSome,
        ),
  });
});

export const boardReplySource = Effect.fn("circleAgent.boardReplySource")(function* ({
  id,
  postId,
  content,
  internal,
  repliesToId,
}: BoardReplySourceOptions) {
  const tx = yield* TransactionService;

  const post = yield* tx
    .run(builder.teamMessageBoardPost.where("id", "=", postId).related("author").one())
    .pipe(Effect.andThen(Option.fromNullable));
  const threadRoot = yield* findThreadRoot(repliesToId);
  const sharedAcrossConnection = yield* replySharedAcrossConnection({
    teamId: post.teamId,
    internal,
    rootAuthorKind: Option.map(Option.fromNullable(post.author), ({ kind }) => kind),
    parentAuthorKind: Option.map(threadRoot, ({ authorKind }) => authorKind),
  });

  return {
    kind: "reply",
    id,
    authorKind: "member",
    content,
    threadRoot,
    inlineReplyAuthorKind: Option.none(),
    sharedAcrossConnection,
  } satisfies CircleAgentReplySource;
});
