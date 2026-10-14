import type { ActorIdentityRow } from "@reintersect/database";
import type { ConnectViewAuthor, ConnectViewResources } from "@reintersect/effect/schema";
import type { QuoteSource } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type { OwnedFile } from "./chatFiles";
import type { PublicMessageRow } from "./chatRows";
import { connectViewQuoteKey, formatChatMessagePermalinkHash } from "@reintersect/effect/schema";
import { Array, DateTime, HashMap, HashSet, Match, Option, pipe, Record } from "effect";
import { optionalDateTime } from "#connect/viewSummary";

type ViewQuote = ConnectViewResources["quotes"][string];

type VisibleQuote = Extract<ViewQuote, { readonly visible: true }>;

const HIDDEN_QUOTE: ViewQuote = { visible: false };

export interface QuotedOpening {
  readonly postId: string;
  readonly author: ActorIdentityRow;
  readonly createdAt: Date;
  readonly body: JSONContent;
}

export interface ChatQuoteResourcesOptions {
  readonly sources: ReadonlyArray<QuoteSource>;
  readonly rows: ReadonlyArray<PublicMessageRow>;
  readonly owned: ReadonlyArray<OwnedFile>;
  readonly opening: Option.Option<QuotedOpening>;
  readonly pageIds: HashSet.HashSet<string>;
  readonly bodyFor: (messageId: string) => JSONContent;
  readonly authorOf: (author: ActorIdentityRow) => ConnectViewAuthor;
}

export const chatQuoteResources = ({
  sources,
  rows,
  owned,
  opening,
  pageIds,
  bodyFor,
  authorOf,
}: ChatQuoteResourcesOptions) => {
  const rowsById = HashMap.fromIterable(Array.map(rows, (row) => [row.id, row] as const));
  const ownersByFile = HashMap.fromIterable(
    Array.map(owned, (file) => [file.file.id, file] as const),
  );

  const visible = (
    author: ActorIdentityRow,
    quote: Omit<VisibleQuote, "visible" | "authorName" | "authorAvatarUrl">,
  ) => {
    const { name, avatarUrl } = authorOf(author);

    return {
      visible: true,
      authorName: name,
      authorAvatarUrl: avatarUrl,
      ...quote,
    } satisfies VisibleQuote;
  };
  const messageHash = (messageId: string | null) =>
    pipe(
      Option.fromNullable(messageId),
      Option.filter((id) => HashSet.has(pageIds, id)),
      Option.match({ onNone: () => "", onSome: formatChatMessagePermalinkHash }),
    );

  const quoteOf = (source: QuoteSource) =>
    Match.value(source).pipe(
      Match.withReturnType<Option.Option<readonly [string, ViewQuote]>>(),
      Match.when({ kind: "reply" }, (reply) =>
        Option.some([
          connectViewQuoteKey(reply),
          Option.match(HashMap.get(rowsById, reply.id), {
            onNone: () => HIDDEN_QUOTE,
            onSome: (row) =>
              visible(row.author, {
                viewerPath: messageHash(row.id),
                sourceKind: "reply",
                content: HashSet.has(pageIds, row.id) ? bodyFor(row.id) : null,
                createdAt: DateTime.unsafeMake(row.createdAt),
                editedAt: optionalDateTime(row.editedAt),
              }),
          }),
        ] as const),
      ),
      Match.when({ kind: "post" }, (post) =>
        Option.some([
          connectViewQuoteKey(post),
          pipe(
            Option.filter(opening, ({ postId }) => postId === post.id),
            Option.match({
              onNone: () => HIDDEN_QUOTE,
              onSome: ({ author, createdAt, body }) =>
                visible(author, {
                  viewerPath: "",
                  sourceKind: "post",
                  content: body,
                  createdAt: DateTime.unsafeMake(createdAt),
                  editedAt: null,
                }),
            }),
          ),
        ] as const),
      ),
      Match.when({ kind: "video" }, (video) =>
        Option.some([
          connectViewQuoteKey(video),
          Option.match(HashMap.get(ownersByFile, video.id), {
            onNone: () => HIDDEN_QUOTE,
            onSome: ({ author, messageId }) =>
              visible(author, {
                viewerPath: messageHash(messageId),
                sourceKind: "video",
                content: null,
                createdAt: null,
                editedAt: null,
              }),
          }),
        ] as const),
      ),
      Match.orElse(() => Option.none()),
    );

  return Record.fromEntries(Array.filterMap(sources, quoteOf));
};
