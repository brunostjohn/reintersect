import type {
  ViewerChatMessageView,
  ViewerChatReplyView,
  ViewerChatRowView,
} from "@reintersect/connect-svelte/types";
import type {
  PublicChatItemSchema,
  PublicChatMessageSchema,
  PublicChatOpeningSchema,
} from "@reintersect/effect/types/publicLink";
import { formatChatMessagePermalinkHash } from "@reintersect/effect/schema/replyPermalink";
import { Array, HashMap, Option } from "effect";

export type PublicChatMessageWire = typeof PublicChatMessageSchema.Encoded;

export type PublicChatOpeningWire = typeof PublicChatOpeningSchema.Encoded;

export type PublicChatItemWire = typeof PublicChatItemSchema.Encoded;

export type PublicChatEventWire = Exclude<PublicChatItemWire, { readonly _tag: "message" }>;

const replyView = (replyTo: PublicChatMessageWire["replyTo"]): ViewerChatReplyView | null => {
  if (replyTo === null) return null;
  if (replyTo._tag === "unavailable") return { kind: "unavailable" };
  if (!replyTo.onPage) return { kind: "offPage", author: replyTo.author };

  return {
    kind: "message",
    messageId: replyTo.messageId,
    author: replyTo.author,
    snippet: replyTo.snippet,
    attachmentCount: replyTo.attachmentCount,
    href: formatChatMessagePermalinkHash(replyTo.messageId),
  };
};

export const chatMessageView = (message: PublicChatMessageWire): ViewerChatMessageView => ({
  id: message.id,
  author: message.author,
  createdAt: message.createdAt,
  editedAt: message.editedAt,
  content: message.content,
  fileIds: message.fileIds,
  gif: message.gif,
  replyTo: replyView(message.replyTo),
  reactions: message.reactions,
  cards: message.cards,
  href: null,
});

const openingMessageView = (
  postId: string,
  opening: PublicChatOpeningWire,
): ViewerChatMessageView => ({
  id: postId,
  author: opening.author,
  createdAt: opening.createdAt,
  editedAt: null,
  content: opening.content,
  fileIds: opening.fileIds,
  gif: false,
  replyTo: null,
  reactions: [],
  cards: [],
  href: null,
});

const messageRow = (message: ViewerChatMessageView) =>
  ({
    kind: "message",
    key: message.id,
    at: message.createdAt,
    message,
    conversation: null,
  }) satisfies ViewerChatRowView;

const itemRow = (item: PublicChatItemWire) =>
  item._tag === "message"
    ? messageRow(chatMessageView(item))
    : ({
        kind: "other",
        key: item.id,
        at: item.at,
        conversationId: null,
      } satisfies ViewerChatRowView);

export interface ConversationRowsOptions {
  readonly postId: string;
  readonly opening: PublicChatOpeningWire | null;
  readonly items: ReadonlyArray<PublicChatItemWire>;
}

export const conversationRows = ({
  postId,
  opening,
  items,
}: ConversationRowsOptions): ReadonlyArray<ViewerChatRowView> => [
  ...Option.toArray(
    Option.map(Option.fromNullable(opening), (first) =>
      messageRow(openingMessageView(postId, first)),
    ),
  ),
  ...Array.map(items, itemRow),
];

export const conversationEvents = (items: ReadonlyArray<PublicChatItemWire>) =>
  HashMap.fromIterable(
    Array.filterMap(items, (item) =>
      item._tag === "message" ? Option.none() : Option.some([item.id, item] as const),
    ),
  );
