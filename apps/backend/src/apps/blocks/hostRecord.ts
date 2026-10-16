import type { JSONContent } from "@tiptap/core";
import type { HostColumns } from "./hostPlan";
import { TransactionService } from "@reintersect/effect/clientServices";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { builder } from "@reintersect/zero";
import { Effect, Match, Option, Schema } from "effect";

export type IntegrationBlockHostRef =
  | { readonly kind: "post"; readonly id: string }
  | { readonly kind: "comment"; readonly id: string }
  | { readonly kind: "message"; readonly id: string };

export interface HostDocument {
  readonly content: JSONContent;
  readonly columns: HostColumns;
  readonly update: (content: JSONContent) => Effect.Effect<void>;
}

const postDocument = Effect.fn("integrationBlocks.postDocument")(function* (id: string) {
  const tx = yield* TransactionService;

  const post = yield* tx
    .run(builder.teamMessageBoardPost.where("id", "=", id).one())
    .pipe(Effect.andThen(Option.fromNullable));

  return {
    content: yield* Schema.decodeUnknown(JsonContentSchema)(post.content).pipe(Effect.orDie),
    columns: { teamId: post.teamId, postId: id, commentId: null, messageId: null },
    update: (content) => tx.mutate.teamMessageBoardPost.update({ id, content }),
  } satisfies HostDocument;
});

const commentDocument = Effect.fn("integrationBlocks.commentDocument")(function* (id: string) {
  const tx = yield* TransactionService;

  const comment = yield* tx
    .run(builder.teamMessageBoardPostComment.where("id", "=", id).related("post").one())
    .pipe(Effect.andThen(Option.fromNullable));
  const teamId = yield* Option.fromNullable(comment.teamId ?? comment.post?.teamId);

  return {
    content: yield* Schema.decodeUnknown(JsonContentSchema)(comment.content).pipe(Effect.orDie),
    columns: { teamId, postId: comment.postId, commentId: id, messageId: null },
    update: (content) => tx.mutate.teamMessageBoardPostComment.update({ id, content }),
  } satisfies HostDocument;
});

const messageDocument = Effect.fn("integrationBlocks.messageDocument")(function* (id: string) {
  const tx = yield* TransactionService;

  const message = yield* tx
    .run(builder.memberChatMessage.where("id", "=", id).one())
    .pipe(Effect.andThen(Option.fromNullable));

  return {
    content: yield* Schema.decodeUnknown(JsonContentSchema)(message.content).pipe(Effect.orDie),
    columns: { teamId: null, postId: null, commentId: null, messageId: id },
    update: (content) => tx.mutate.memberChatMessage.update({ id, content }),
  } satisfies HostDocument;
});

export const loadHostDocument = (host: IntegrationBlockHostRef) =>
  Match.value(host).pipe(
    Match.when({ kind: "post" }, ({ id }) => postDocument(id)),
    Match.when({ kind: "comment" }, ({ id }) => commentDocument(id)),
    Match.when({ kind: "message" }, ({ id }) => messageDocument(id)),
    Match.exhaustive,
  );
