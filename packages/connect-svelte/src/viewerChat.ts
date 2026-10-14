import type {
  ViewChatConversation,
  ViewChatMessage,
  ViewChatPage,
  ViewChatReplyTarget,
  ViewChatRow,
  ViewerChatConversationView,
  ViewerChatMessageView,
  ViewerChatReplyView,
  ViewerChatRowFacts,
  ViewerChatRowView,
  ViewerNeighbour,
  ViewerRun,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { formatChatMessagePermalinkHash } from "@reintersect/effect/schema/replyPermalink";
import { Array, Option, Predicate, pipe, String } from "effect";
import { sameChatDay } from "./viewerChatTime";
import { dedupeById } from "./viewerPages";

export type {
  ViewChatAnchor,
  ViewChatCall,
  ViewChatConversation,
  ViewChatMessage,
  ViewChatPage,
  ViewChatRow,
  ViewerChatCardView,
  ViewerChatConversationView,
  ViewerChatMessageView,
  ViewerChatReplyView,
  ViewerChatRowFacts,
  ViewerChatRowView,
  ViewerChatTabs,
} from "./types";

export const CHAT_GROUP_WINDOW_MS = 300_000;

export const CHAT_ROW_ESTIMATE_PX = 64;

const HASH_PREFIX_LENGTH = 1;

const TEXT_CONTAINERS: ReadonlyArray<unknown> = ["doc", "paragraph"];

export const chatRun = (pages: ReadonlyArray<ViewChatPage>): ViewerRun<ViewChatRow> => ({
  rows: dedupeById(Array.flatMap(pages, ({ items }) => items)),
  provenStart: Option.match(Array.head(pages), {
    onNone: () => true,
    onSome: ({ previousCursor }) => previousCursor === null,
  }),
  provenEnd: Option.match(Array.last(pages), {
    onNone: () => true,
    onSome: ({ nextCursor }) => nextCursor === null,
  }),
});

export const chatMessageRowId = (messageId: string) =>
  formatChatMessagePermalinkHash(messageId).slice(HASH_PREFIX_LENGTH);

export const chatRowId = (row: ViewChatRow) =>
  row.kind === "message" ? chatMessageRowId(row.messageId) : `entry-${row.id}`;

export const chatRowKey = ({ id }: ViewChatRow) => id;

export const chatTargetKey = (rows: ReadonlyArray<ViewChatRow>, target: string) =>
  Option.map(
    Array.findFirst(
      rows,
      (row) => row.id === target || (row.kind === "message" && row.messageId === target),
    ),
    chatRowKey,
  );

export const chatTargetMissing = (pages: ReadonlyArray<ViewChatPage>, target: string | null) =>
  target !== null &&
  Option.isNone(
    chatTargetKey(
      Array.flatMap(pages, ({ items }) => items),
      target,
    ),
  );

export const chatEndReached = (pages: ReadonlyArray<ViewChatPage>) =>
  Option.match(Array.last(pages), {
    onNone: () => true,
    onSome: ({ nextCursor }) => nextCursor === null,
  });

const hrefOf = (viewerPath: string) => (viewerPath === "" ? null : viewerPath);

export const chatConversationTitle = (title: string) =>
  pipe(
    Option.some(String.trim(title)),
    Option.filter(String.isNonEmpty),
    Option.getOrElse(() => m.connect_viewer_untitled_conversation()),
  );

const replyView = (target: ViewChatReplyTarget): ViewerChatReplyView =>
  target.kind === "message"
    ? {
        kind: "message",
        messageId: target.messageId,
        author: target.author,
        snippet: target.snippet,
        attachmentCount: target.attachmentCount,
        href: hrefOf(target.viewerPath),
      }
    : { kind: "unavailable" };

export const chatMessageView = (row: ViewChatMessage): ViewerChatMessageView => ({
  id: row.messageId,
  author: row.author,
  createdAt: row.createdAt,
  editedAt: row.editedAt,
  content: row.content,
  fileIds: row.fileIds,
  gif: row.gif,
  replyTo: Option.getOrNull(Option.map(Option.fromNullable(row.replyTo), replyView)),
  reactions: row.reactions,
  cards: [],
  href: hrefOf(row.viewerPath),
});

export const chatConversationView = ({
  id,
  title,
  viewerPath,
}: ViewChatConversation): ViewerChatConversationView => ({
  id,
  title,
  href: hrefOf(viewerPath),
});

export const chatRowFacts = (row: ViewChatRow): ViewerChatRowFacts => ({
  key: row.id,
  at: row.createdAt,
  authorId: row.kind === "message" ? row.author.id : null,
  replying: row.kind === "message" && row.replyTo !== null,
  conversationId: row.conversation?.id ?? null,
});

export const chatViewFacts = (row: ViewerChatRowView): ViewerChatRowFacts =>
  row.kind === "message"
    ? {
        key: row.key,
        at: row.at,
        authorId: row.message.author.id,
        replying: row.message.replyTo !== null,
        conversationId: row.conversation?.id ?? null,
      }
    : {
        key: row.key,
        at: row.at,
        authorId: null,
        replying: false,
        conversationId: row.conversationId,
      };

interface ChatNeighbourOptions {
  readonly row: ViewerChatRowFacts;
  readonly previous: ViewerNeighbour<ViewerChatRowFacts>;
  readonly local: boolean;
}

export const startsChatDay = ({ row, previous, local }: ChatNeighbourOptions) =>
  previous === undefined || previous === null || !sameChatDay(previous.at, row.at, local);

interface ChatGroupOptions extends ChatNeighbourOptions {
  readonly topic: boolean;
}

export const continuesChatGroup = ({ row, previous, local, topic }: ChatGroupOptions) => {
  if (row.authorId === null || row.replying || topic) return false;
  if (previous === undefined || previous === null) return false;

  const elapsed = Date.parse(row.at) - Date.parse(previous.at);

  return (
    previous.authorId === row.authorId &&
    elapsed >= 0 &&
    elapsed <= CHAT_GROUP_WINDOW_MS &&
    sameChatDay(previous.at, row.at, local)
  );
};

export const chatTopicKeys = (rows: ReadonlyArray<ViewerChatRowFacts>) => {
  const [, shown] = Array.mapAccum(rows, Option.none<string>(), (previousFiled, row) =>
    Option.match(Option.fromNullable(row.conversationId), {
      onNone: () => [previousFiled, Option.none<string>()] as const,
      onSome: (conversationId) =>
        [
          Option.some(conversationId),
          Option.liftPredicate(
            row.key,
            () => row.authorId !== null && !Option.contains(previousFiled, conversationId),
          ),
        ] as const,
    }),
  );

  return new Set(Array.getSomes(shown));
};

const hasVisibleNode = (node: unknown): boolean => {
  if (!Predicate.isRecord(node)) return false;
  if (node.type === "text") return Predicate.isString(node.text) && node.text.trim() !== "";
  if (!Array.contains(TEXT_CONTAINERS, node.type)) return true;

  return Array.isArray(node.content) && Array.some(node.content, hasVisibleNode);
};

export const hasChatBody = (content: unknown) => hasVisibleNode(content);
