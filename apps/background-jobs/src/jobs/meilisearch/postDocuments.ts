import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import {
  conversationTitleMarkdown,
  conversationTitlePlainText,
  convertToMarkdown,
  convertToPlainText,
} from "@reintersect/tiptap/server";
import { Array, Effect, Either, Option } from "effect";
import removeMarkdown from "remove-markdown";
import { decisionDocumentText } from "#decisions/decisionText";
import { searchAuthorFields } from "./authorFields";
import { getNextReindexCursor, getReindexWhere, REINDEX_PAGE_SIZE } from "./reindexPage";

export const POST_SEARCH_INCLUDE = {
  author: { select: ACTOR_IDENTITY_SELECT },
  appStream: { select: { id: true, name: true } },
  currentDecision: {
    select: {
      titleText: true,
      document: true,
      createdAt: true,
    },
  },
  team: { select: { orgId: true } },
} as const;

export type SearchPost = Prisma.TeamMessageBoardPostGetPayload<{
  include: typeof POST_SEARCH_INCLUDE;
}>;

const decisionDocumentFields = Effect.fn("meilisearch.decisionPostFields")(function* (
  decision: SearchPost["currentDecision"],
) {
  if (decision === null) return {};

  return {
    decisionTitle: decision.titleText,
    decisionDocumentText: yield* decisionDocumentText(decision.document as JSONContent),
    decidedAt: Math.floor(decision.createdAt.getTime() / 1000),
  };
});

export const buildPostDocument = Effect.fn("meilisearch.buildPostDocument")(function* (
  post: SearchPost,
) {
  const title = post.title as JSONContent;
  const content = post.content as JSONContent;
  const summary = post.aiGeneratedSummary ?? "";
  const decisionFields = yield* decisionDocumentFields(post.currentDecision);
  const authorFields = yield* searchAuthorFields({
    author: post.author,
    appStream: post.appStream,
  });

  return {
    ...decisionFields,
    ...authorFields,
    id: post.id,
    orgId: post.team.orgId,
    teamId: post.teamId,
    appConversation: post.appStreamId !== null,
    promoted: post.promotedAt !== null,
    circle: post.teamId,
    title: post.title,
    titleMarkdown: yield* conversationTitleMarkdown({
      title,
      aiGeneratedTitle: post.aiGeneratedTitle,
    }),
    titleWithoutMarkdown: yield* conversationTitlePlainText({
      title,
      aiGeneratedTitle: post.aiGeneratedTitle,
    }),
    content: post.content,
    contentMarkdown: yield* convertToMarkdown("posts", content),
    contentWithoutMarkdown: yield* convertToPlainText("posts", content),
    summary,
    summaryWithoutMarkdown: removeMarkdown(summary),
    betterTitle: post.aiGeneratedTitle ?? "",
    createdAt: Math.floor(post.createdAt.getTime() / 1000),
  };
});

export const loadPostDocument = Effect.fn("meilisearch.loadPostDocument")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost
    .findUnique({ where: { id: postId }, include: POST_SEARCH_INCLUDE })
    .pipe(Effect.map(Option.fromNullable));

  return yield* Option.match(post, {
    onNone: () => Effect.succeed(Option.none()),
    onSome: (value) => buildPostDocument(value).pipe(Effect.map(Option.some)),
  });
});

export const loadPostDocumentsPage = Effect.fn("meilisearch.loadPostDocumentsPage")(function* (
  cursor: Option.Option<string>,
) {
  const db = yield* PrismaService;

  const posts = yield* db.teamMessageBoardPost.findMany({
    include: POST_SEARCH_INCLUDE,
    orderBy: { id: "asc" },
    take: REINDEX_PAGE_SIZE,
    where: getReindexWhere(cursor),
  });
  const results = yield* Effect.forEach(posts, (post) =>
    buildPostDocument(post).pipe(
      Effect.map((document) => Either.right(document)),
      Effect.catchTags({
        ConvertToTextError: ({ _tag }) =>
          Effect.succeed(Either.left({ errorTag: _tag, id: post.id })),
        MarkdownConvertError: ({ _tag }) =>
          Effect.succeed(Either.left({ errorTag: _tag, id: post.id })),
        S3Error: ({ _tag }) => Effect.succeed(Either.left({ errorTag: _tag, id: post.id })),
      }),
    ),
  );

  return {
    documents: Array.getRights(results),
    nextCursor: getNextReindexCursor(posts),
    skipped: Array.getLefts(results),
  };
});

export const loadLivePostDocumentIds = Effect.fn("meilisearch.loadLivePostDocumentIds")(function* (
  documentIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const posts = yield* db.teamMessageBoardPost.findMany({
    select: { id: true },
    where: { id: { in: Array.fromIterable(documentIds) } },
  });
  return Array.map(posts, ({ id }) => id);
});
