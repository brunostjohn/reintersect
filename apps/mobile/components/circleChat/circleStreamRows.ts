import type { CircleChatStreamCardRow, CircleChatStreamRow } from "@reintersect/zero";
import type { TeamHeadSource, TeamMemberReadStateSource } from "@reintersect/zero/helpers";
import type { ConversationMark, StreamMarkItem } from "@/components/chat/model/chatGrouping";
import type { StreamContext } from "@/components/chat/model/rowSources";
import type { ChatReplyTarget } from "@/components/chat/model/surface";
import type { ChatMessageRow, ChatRow } from "@/components/chat/model/types";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { teamHead, teamMemberReadState } from "@reintersect/zero/helpers";
import { Array, Option, pipe } from "effect";
import { streamRow, streamRowCards } from "@/components/chat/model/rows";

export const streamRowKey = (entry: CircleChatStreamRow) => entry.messageId ?? entry.id;

type StartedCard = Pick<CircleChatStreamCardRow, "createdAt">;

export const streamMarkItem = (
  entry: CircleChatStreamRow,
  cards: ReadonlyMap<string, StartedCard>,
): StreamMarkItem => {
  const postId = entry.message?.postId ?? null;
  const card = postId === null ? undefined : cards.get(postId);

  return {
    key: streamRowKey(entry),
    kind: entry.kind === "conversation" ? "anchor" : entry.kind,
    conversationId: entry.message?.postId ?? entry.postId ?? entry.call?.postId ?? null,
    createdAt: entry.createdAt,
    startsConversation:
      entry.message !== undefined &&
      card !== undefined &&
      entry.message.createdAt <= card.createdAt,
  };
};

interface MembershipReadSource extends TeamMemberReadStateSource {
  readonly team?: TeamHeadSource | undefined;
}

interface ReadWatermarks {
  readonly chatReadEntryId: string | null;
  readonly latestStreamEntryId: string | null;
}

export const unreadRange = ({
  chatReadEntryId: after,
  latestStreamEntryId: through,
}: ReadWatermarks) =>
  after !== null && through !== null && through > after ? { after, through } : null;

export const unreadRangeOf = (membership: MembershipReadSource | undefined) =>
  membership?.team === undefined
    ? null
    : unreadRange({
        chatReadEntryId: teamMemberReadState(membership).chatReadEntryId,
        latestStreamEntryId: teamHead(membership.team).latestStreamEntryId,
      });

interface UnreadRangeOptions {
  readonly membership: MembershipReadSource | undefined;
  readonly settled: boolean;
}

export const latchableUnreadRange = ({ membership, settled }: UnreadRangeOptions) =>
  settled || membership?.team !== undefined ? unreadRangeOf(membership) : undefined;

export const replyTargetOf = (row: ChatMessageRow): ChatReplyTarget => ({
  kind: "message",
  messageId: row.messageId,
  streamEntryId: row.entryId,
  author: row.author,
  snippet: row.plainText,
  attachmentCount: row.attachments.length,
});

export const latestAgentMessageId = (entries: ReadonlyArray<CircleChatStreamRow>) =>
  pipe(
    Array.findLast(entries, ({ message }) => message?.authorId === CIRCLE_AGENT_ACTOR_ID),
    Option.flatMap(({ message }) => Option.fromNullable(message?.id)),
    Option.getOrNull,
  );

interface CachedStreamRow extends ReturnType<typeof streamRowCards> {
  readonly viewerId: string;
  readonly teamSlug: string;
  readonly row: ChatRow | null;
}

const isCurrent = (cached: CachedStreamRow, current: Omit<CachedStreamRow, "row">) =>
  cached.viewerId === current.viewerId &&
  cached.teamSlug === current.teamSlug &&
  cached.card === current.card &&
  cached.related === current.related;

export type StreamRowMemos = WeakMap<CircleChatStreamRow, CachedStreamRow>;

interface StreamRowCacheOptions {
  readonly context: StreamContext;
  readonly memos: StreamRowMemos;
}

export const streamRowCache = ({ context, memos }: StreamRowCacheOptions) => {
  const rowOf = (entry: CircleChatStreamRow) => {
    const { viewerId, teamSlug } = context;
    const current = { viewerId, teamSlug, ...streamRowCards(entry, context) };
    const cached = memos.get(entry);
    if (cached !== undefined && isCurrent(cached, current)) return cached.row;

    const row = streamRow(entry, context);
    memos.set(entry, { ...current, row });

    return row;
  };

  const neighbourOf = (entry: CircleChatStreamRow | undefined) =>
    entry === undefined ? undefined : rowOf(entry);

  return { rowOf, neighbourOf };
};

export const sameMarks = (
  first: ReadonlyMap<string, ConversationMark>,
  second: ReadonlyMap<string, ConversationMark>,
) =>
  first.size === second.size && Array.every([...first], ([key, mark]) => second.get(key) === mark);
