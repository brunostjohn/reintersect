import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { convertToMarkdown, convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Either, Option, Struct } from "effect";
import { MESSAGE_ATTACHMENTS_SELECT } from "#ai/messageAttachments";
import { VOICE_MEMO_TEXT_SELECT, voiceMemoStructuringMap } from "#ai/voiceMemoTexts";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { assetText, assetTextField } from "./assetText";
import { searchAuthorFields } from "./authorFields";
import { getNextReindexCursor, getReindexWhere, REINDEX_PAGE_SIZE } from "./reindexPage";

export const COMMENT_SEARCH_INCLUDE = {
  author: { select: ACTOR_IDENTITY_SELECT },
  attachments: MESSAGE_ATTACHMENTS_SELECT,
  team: { select: { id: true, orgId: true } },
  streamEntry: { select: { id: true } },
  voiceMemos: { select: VOICE_MEMO_TEXT_SELECT },
  post: {
    include: {
      appStream: { select: { id: true, name: true } },
      team: { select: { id: true, orgId: true } },
    },
  },
} as const;

type SearchComment = Prisma.TeamMessageBoardPostCommentGetPayload<{
  include: typeof COMMENT_SEARCH_INCLUDE;
}>;

const commentCircle = ({ team, post }: SearchComment) =>
  Option.orElse(Option.fromNullable(team), () =>
    Option.map(Option.fromNullable(post), (filed) => filed.team),
  );

export const buildCommentDocument = Effect.fn("meilisearch.buildCommentDocument")(function* (
  comment: SearchComment,
) {
  const circle = commentCircle(comment);

  if (Option.isNone(circle)) return Option.none();

  const content = comment.content as JSONContent;
  const voiceMemos = voiceMemoStructuringMap(comment.voiceMemos);
  const authorFields = yield* searchAuthorFields({
    author: comment.author,
    appStream: comment.post?.appStream ?? null,
  });

  return Option.some({
    ...(authorFields.authorKind === "member"
      ? Struct.omit(authorFields, "authorName")
      : authorFields),
    id: comment.id,
    orgId: circle.value.orgId,
    teamId: circle.value.id,
    postId: comment.postId,
    conversationId: comment.postId,
    kind: comment.streamEntry === null ? ("reply" as const) : ("chat" as const),
    streamKey: comment.streamEntry?.id ?? null,
    smallTalk: comment.filing === "machine" && comment.postId === null,
    ...(comment.repliesToId === null ? {} : { parentId: comment.repliesToId }),
    circle: circle.value.id,
    ...(comment.postId === null ? {} : { post: comment.postId }),
    createdAt: Math.floor((comment.saidAt ?? comment.createdAt).getTime() / 1000),
    content: comment.content,
    contentMarkdown: yield* convertToMarkdown("comments", content, { voiceMemos }),
    contentWithoutMarkdown: yield* convertToPlainText("comments", content, { voiceMemos }),
    ...assetTextField(assetText({ content, attachments: comment.attachments })),
  });
});

export const loadCommentDocument = Effect.fn("meilisearch.loadCommentDocument")(function* (
  commentId: string,
) {
  const db = yield* PrismaService;

  const comment = yield* db.teamMessageBoardPostComment
    .findUnique({
      where: { id: commentId, ...PUBLISHED_COMMENT },
      include: COMMENT_SEARCH_INCLUDE,
    })
    .pipe(Effect.map(Option.fromNullable));

  return yield* Option.match(comment, {
    onNone: () => Effect.succeed(Option.none()),
    onSome: buildCommentDocument,
  });
});

export const loadCommentDocumentsPage = Effect.fn("meilisearch.loadCommentDocumentsPage")(
  function* (cursor: Option.Option<string>) {
    const db = yield* PrismaService;

    const comments = yield* db.teamMessageBoardPostComment.findMany({
      include: COMMENT_SEARCH_INCLUDE,
      orderBy: { id: "asc" },
      take: REINDEX_PAGE_SIZE,
      where: { ...getReindexWhere(cursor), ...PUBLISHED_COMMENT },
    });
    const results = yield* Effect.forEach(comments, (comment) =>
      buildCommentDocument(comment).pipe(
        Effect.map((document) => Either.right(document)),
        Effect.catchTags({
          ConvertToTextError: ({ _tag }) =>
            Effect.succeed(Either.left({ errorTag: _tag, id: comment.id })),
          MarkdownConvertError: ({ _tag }) =>
            Effect.succeed(Either.left({ errorTag: _tag, id: comment.id })),
          S3Error: ({ _tag }) => Effect.succeed(Either.left({ errorTag: _tag, id: comment.id })),
        }),
      ),
    );

    return {
      documents: Array.getSomes(Array.getRights(results)),
      nextCursor: getNextReindexCursor(comments),
      skipped: Array.getLefts(results),
    };
  },
);

export const loadLiveCommentDocumentIds = Effect.fn("meilisearch.loadLiveCommentDocumentIds")(
  function* (documentIds: ReadonlyArray<string>) {
    const db = yield* PrismaService;

    const comments = yield* db.teamMessageBoardPostComment.findMany({
      select: { id: true },
      where: { id: { in: Array.fromIterable(documentIds) }, ...PUBLISHED_COMMENT },
    });
    return Array.map(comments, ({ id }) => id);
  },
);
