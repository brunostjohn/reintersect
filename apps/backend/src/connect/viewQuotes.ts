import type { ActorIdentityRow } from "@reintersect/database";
import type { ConnectViewResources } from "@reintersect/effect/schema";
import type {
  QuoteConversationSource,
  QuoteSource,
  QuoteVideoSource,
} from "@reintersect/tiptap/isomorphic";
import type { ViewerDocumentScope } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type { ViewContext } from "./viewContext";
import type { VisibleViewFile } from "./viewFiles";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { connectViewQuoteKey, videoMomentSearch } from "@reintersect/effect/schema";
import {
  QuoteConversationSourceSchema,
  QuoteVideoSourceSchema,
} from "@reintersect/tiptap/isomorphic";
import { sanitizeViewerDocument } from "@reintersect/tiptap/server";
import { Array, DateTime, Effect, HashMap, Match, Option, Record, Schema } from "effect";
import { DbError } from "#errors/index";
import { opensInChat, VIEW_CHAT_PLACE_SELECT } from "./viewChat";
import { loadViewDocumentScope } from "./viewDocument";
import { viewPath } from "./viewPaths";
import { optionalDateTime, toViewAuthor } from "./viewSummary";
import { visibleCommentWhere, visiblePostsWhere } from "./viewVisibility";

type ViewQuote = ConnectViewResources["quotes"][string];

type VisibleViewQuote = Extract<ViewQuote, { readonly visible: true }>;

type ViewQuoteSource = QuoteConversationSource | QuoteVideoSource;

const isViewQuoteSource: (source: QuoteSource) => source is ViewQuoteSource = Schema.is(
  Schema.Union(QuoteConversationSourceSchema, QuoteVideoSourceSchema),
);

const QUOTED_MESSAGE_SELECT = {
  id: true,
  content: true,
  createdAt: true,
  editedAt: true,
  author: { select: ACTOR_IDENTITY_SELECT },
} as const;

const quoteFailure = () => new DbError({ message: "Failed to resolve the shared quotes" });

interface QuotedMessage {
  readonly content: JSONContent;
  readonly createdAt: Date;
  readonly editedAt: Date | null;
}

interface QuotedTextOptions {
  readonly scope: ViewerDocumentScope;
  readonly message: Option.Option<QuotedMessage>;
}

const quotedText = ({ scope, message }: QuotedTextOptions) =>
  Option.match(message, {
    onNone: () => ({ content: null, createdAt: null, editedAt: null }),
    onSome: ({ content, createdAt, editedAt }) => ({
      content: sanitizeViewerDocument(scope, content),
      createdAt: DateTime.unsafeMake(createdAt),
      editedAt: optionalDateTime(editedAt),
    }),
  });

interface VisibleQuoteOptions extends QuotedTextOptions {
  readonly context: ViewContext;
  readonly author: ActorIdentityRow;
  readonly viewerPath: string;
  readonly sourceKind: VisibleViewQuote["sourceKind"];
}

const visibleQuote = ({
  context,
  author,
  viewerPath,
  sourceKind,
  ...text
}: VisibleQuoteOptions) => {
  const { name, avatarUrl } = toViewAuthor({ author, context });

  return {
    visible: true,
    authorName: name,
    authorAvatarUrl: avatarUrl,
    viewerPath,
    sourceKind,
    ...quotedText(text),
  } satisfies VisibleViewQuote;
};

const conversationTarget = (postId: string) => ({ postId, replyId: null });

export interface LoadViewQuotesOptions {
  readonly context: ViewContext;
  readonly quotes: ReadonlyArray<QuoteSource>;
  readonly videos: HashMap.HashMap<string, VisibleViewFile>;
}

export const loadViewQuotes = Effect.fn("connect.view.quotes")(function* ({
  context,
  quotes,
  videos,
}: LoadViewQuotesOptions) {
  const db = yield* PrismaService;

  const { visibility } = context;
  const sources = Array.filter(quotes, isViewQuoteSource);

  if (!Array.isNonEmptyReadonlyArray(sources)) return Record.empty<string, ViewQuote>();

  const idsOf = (kind: "post" | "reply") =>
    Array.dedupe(
      Array.filterMap(sources, (source) =>
        Option.liftPredicate(source.id, () => source.kind === kind),
      ),
    );

  const [posts, replies] = yield* Effect.all(
    [
      db.teamMessageBoardPost.findMany({
        where: { id: { in: idsOf("post") }, ...visiblePostsWhere(visibility) },
        select: QUOTED_MESSAGE_SELECT,
      }),
      db.teamMessageBoardPostComment.findMany({
        where: { id: { in: idsOf("reply") }, ...visibleCommentWhere(visibility) },
        select: { ...QUOTED_MESSAGE_SELECT, postId: true, ...VIEW_CHAT_PLACE_SELECT },
      }),
    ],
    { concurrency: 2 },
  ).pipe(Effect.mapError(quoteFailure));
  const scope = yield* loadViewDocumentScope({
    context,
    documents: Array.map([...posts, ...replies], ({ content }) => content),
  });

  const postsById = HashMap.fromIterable(Array.map(posts, (post) => [post.id, post] as const));
  const repliesById = HashMap.fromIterable(
    Array.map(replies, (reply) => [reply.id, reply] as const),
  );

  const quoteResource = (source: ViewQuoteSource) =>
    Match.value(source).pipe(
      Match.withReturnType<Option.Option<ViewQuote>>(),
      Match.when({ kind: "video" }, ({ id, timeMs }) =>
        Option.map(HashMap.get(videos, id), ({ location }) =>
          visibleQuote({
            context,
            scope,
            author: location.author,
            viewerPath: viewPath({
              context,
              target: location,
              search: videoMomentSearch({ fileUploadId: id, timeMs }),
            }),
            sourceKind: "video",
            message: Option.none(),
          }),
        ),
      ),
      Match.when({ kind: "reply" }, ({ id }) =>
        Option.map(HashMap.get(repliesById, id), (reply) =>
          visibleQuote({
            context,
            scope,
            author: reply.author,
            viewerPath: viewPath({
              context,
              target: {
                postId: reply.postId,
                replyId: reply.id,
                streamed: opensInChat(reply),
              },
            }),
            sourceKind: "reply",
            message: Option.some(reply),
          }),
        ),
      ),
      Match.when({ kind: "post" }, ({ id }) =>
        Option.map(HashMap.get(postsById, id), (post) =>
          visibleQuote({
            context,
            scope,
            author: post.author,
            viewerPath: viewPath({ context, target: conversationTarget(id) }),
            sourceKind: "post",
            message: Option.some(post),
          }),
        ),
      ),
      Match.exhaustive,
      Option.getOrElse((): ViewQuote => ({ visible: false })),
    );

  return Record.fromEntries(
    Array.map(sources, (source) => [connectViewQuoteKey(source), quoteResource(source)] as const),
  );
});
