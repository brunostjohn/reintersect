import type { AuthorRow, CircleRow, ConversationRow, ReplyRow } from "./types";
import {
  ReintersectCircleSchema,
  ReintersectConversationSummarySchema,
  ReintersectDocumentSchema,
  ReintersectPublicAuthorSchema,
  ReintersectReplySchema,
} from "@reintersect/api";
import { postCounts } from "@reintersect/database/turnState";
import { resolveActorAvatarUrl, S3Service } from "@reintersect/effect/services";
import { actorIdentity, conversationTitleText } from "@reintersect/effect/utils";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { normalizeDocumentEmojis } from "@reintersect/tiptap/server";
import { Effect, Option, Order, pipe, Schema } from "effect";
import { documentText } from "./documentTraversal";
import { internalError } from "./errors";

const validateResponse = <A, I>(schema: Schema.Schema<A, I>, value: I) =>
  Schema.decodeUnknown(schema)(value).pipe(
    Effect.catchTag("ParseError", () => Effect.fail(internalError("The response is malformed."))),
  );

const storedDocument = (value: unknown) =>
  Schema.decodeUnknown(ReintersectDocumentSchema)(value).pipe(
    Effect.map(normalizeDocumentEmojis),
    Effect.catchTag("ParseError", () =>
      Effect.fail(internalError("A stored document is malformed.")),
    ),
  );

export const toReintersectAuthor = Effect.fn("reintersectApi.dto.author")(function* (
  row: AuthorRow | null,
) {
  const author = yield* Option.fromNullable(row).pipe(
    Effect.map(actorIdentity),
    Effect.catchTag("NoSuchElementException", () =>
      Effect.fail(internalError("The response author is unavailable.")),
    ),
  );
  const avatarUrl = yield* resolveActorAvatarUrl({ avatar: author.avatar, cdn: "apollo" }).pipe(
    Effect.catchTag("S3Error", () =>
      Effect.fail(internalError("Failed to resolve an author image.")),
    ),
  );

  return yield* validateResponse(ReintersectPublicAuthorSchema, {
    id: author.id,
    kind: author.kind,
    displayName: author.name,
    avatarUrl: Option.getOrNull(avatarUrl),
    appStream: Option.getOrNull(author.appStream),
    ...Option.match(author.external, {
      onNone: () => ({}),
      onSome: ({ workspaceName }) => ({ workspaceName }),
    }),
  });
});

export const toReintersectCircle = Effect.fn("reintersectApi.dto.circle")(function* (
  row: CircleRow,
) {
  const s3 = yield* S3Service;

  const imageUrl = yield* s3
    .getFileIfKey({ cdn: "apollo", key: row.image })
    .pipe(
      Effect.catchTag("S3Error", () =>
        Effect.fail(internalError("Failed to resolve a circle image.")),
      ),
    );

  return yield* validateResponse(ReintersectCircleSchema, {
    id: row.id,
    name: row.name,
    description: row.description,
    emoji: row.emoji,
    slug: row.slug,
    imageUrl: imageUrl ?? null,
  });
});

const conversationTitleDocument = ({ title, aiGeneratedTitle }: ConversationRow) =>
  pipe(
    Option.liftPredicate(documentText(title), (written) => written.trim() === ""),
    Option.flatMap(() => conversationTitleText({ written: undefined, machine: aiGeneratedTitle })),
    Option.match({ onNone: () => title, onSome: (machine) => textDocument(machine) }),
  );

export const toReintersectConversationSummary = Effect.fn("reintersectApi.dto.conversationSummary")(
  function* (row: ConversationRow) {
    const [author, title] = yield* Effect.all(
      [toReintersectAuthor(row.author), storedDocument(conversationTitleDocument(row))],
      { concurrency: 2 },
    );
    const counts = postCounts(row);

    return yield* validateResponse(ReintersectConversationSummarySchema, {
      id: row.id,
      circleId: row.teamId,
      title,
      author,
      replyCount: counts.commentCount,
      createdAt: row.createdAt.toISOString(),
      updatedAt: Order.max(Order.Date)(row.updatedAt, counts.updatedAt).toISOString(),
    });
  },
);

export const toReintersectConversation = Effect.fn("reintersectApi.dto.conversation")(function* (
  row: ConversationRow,
) {
  const [summary, content] = yield* Effect.all(
    [toReintersectConversationSummary(row), storedDocument(row.content)],
    { concurrency: 2 },
  );

  return { ...summary, content };
});

export const toReintersectReply = Effect.fn("reintersectApi.dto.reply")(function* (row: ReplyRow) {
  const [author, content] = yield* Effect.all(
    [toReintersectAuthor(row.author), storedDocument(row.content)],
    { concurrency: 2 },
  );

  return yield* validateResponse(ReintersectReplySchema, {
    id: row.id,
    conversationId: row.postId,
    parentReplyId: row.repliesToId,
    content,
    author,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });
});
