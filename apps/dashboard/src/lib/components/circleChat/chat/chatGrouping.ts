import type { ChatMessageRow, ChatRow } from "$lib/components/circleChat/types";
import { m } from "@reintersect/copy/messages";
import { Array, Option, pipe } from "effect";

export const CHAT_GROUP_WINDOW_MS = 300_000;
export const CHAT_RESUME_GAP_MS = 7_200_000;

export type ChatNeighbour = ChatRow | null | undefined;

export type ConversationMark = "label" | "tag" | "none";

export const chatRowKey = (row: ChatRow) => (row.kind === "message" ? row.messageId : row.entryId);

export const chatRowConversationId = (row: ChatRow) => row.conversation?.conversationId ?? null;

export const isMovedMessage = ({ saidAt }: ChatMessageRow) => saidAt != null;

export const chatRowTime = (row: ChatRow) =>
  row.kind === "message" ? (row.saidAt ?? row.createdAt) : row.createdAt;

export const sameLocalDay = (first: number, second: number) =>
  new Date(first).toDateString() === new Date(second).toDateString();

const CHAT_LOCALE = "en-US";

const CHAT_TIME_FORMAT = new Intl.DateTimeFormat(CHAT_LOCALE, {
  hour: "numeric",
  minute: "2-digit",
});

const CHAT_SHORT_DATE_FORMAT = new Intl.DateTimeFormat(CHAT_LOCALE, {
  month: "short",
  day: "numeric",
});

interface ChatDayOptions {
  readonly at: number;
  readonly now: number;
  readonly locale?: string;
}

export const formatLastActivity = ({ at, now }: Omit<ChatDayOptions, "locale">) =>
  sameLocalDay(at, now) ? CHAT_TIME_FORMAT.format(at) : CHAT_SHORT_DATE_FORMAT.format(at);

export const formatChatDay = ({ at, now, locale = CHAT_LOCALE }: ChatDayOptions) => {
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);

  if (sameLocalDay(at, now)) return m.circle_chat_stream_day_today();
  if (sameLocalDay(at, yesterday.getTime())) return m.circle_chat_stream_day_yesterday();

  const sameYear = new Date(at).getFullYear() === new Date(now).getFullYear();

  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    month: "long",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(at);
};

interface NeighbourOptions {
  readonly row: ChatRow;
  readonly previous: ChatNeighbour;
}

export const startsChatDay = ({ row, previous }: NeighbourOptions) => {
  if (previous === undefined) return true;
  if (previous === null) return false;

  return !sameLocalDay(chatRowTime(previous), chatRowTime(row));
};

interface GroupOptions extends NeighbourOptions {
  readonly mark: ConversationMark;
  readonly firstUnread: boolean;
}

export const continuesChatGroup = ({ row, previous, mark, firstUnread }: GroupOptions) => {
  if (row.kind !== "message" || row.replyTo !== null || row.invocation != null) return false;
  if (mark === "label" || firstUnread || previous === undefined) return false;
  if (previous === null) return true;
  if (previous.kind !== "message") return false;
  if (previous.proactive !== null) return false;
  if (isMovedMessage(previous) !== isMovedMessage(row)) return false;

  const saidBefore = chatRowTime(previous);
  const said = chatRowTime(row);
  const elapsed = said - saidBefore;

  return (
    previous.author.actorId === row.author.actorId &&
    elapsed >= 0 &&
    elapsed <= CHAT_GROUP_WINDOW_MS &&
    sameLocalDay(saidBefore, said)
  );
};

export interface StreamMarkItem {
  readonly key: string;
  readonly kind: ChatRow["kind"];
  readonly conversationId: string | null;
  readonly createdAt: number;
  readonly startsConversation: boolean;
}

interface MarkState {
  readonly previousFiled: string | null | undefined;
  readonly lastSeen: ReadonlyMap<string, number>;
}

export const resumesConversation = (lastSeenAt: number | undefined, createdAt: number) =>
  lastSeenAt !== undefined &&
  (createdAt - lastSeenAt >= CHAT_RESUME_GAP_MS || !sameLocalDay(lastSeenAt, createdAt));

const markFor = (state: MarkState, item: StreamMarkItem, conversationId: string) => {
  if (item.kind !== "message") return "none";
  if (
    item.startsConversation ||
    resumesConversation(state.lastSeen.get(conversationId), item.createdAt)
  ) {
    return "label";
  }
  if (state.previousFiled === undefined || state.previousFiled === conversationId) return "none";

  return "tag";
};

interface ConversationMarksOptions {
  readonly items: ReadonlyArray<StreamMarkItem>;
  readonly provenStart: boolean;
}

export const conversationMarks = ({ items, provenStart }: ConversationMarksOptions) => {
  const initial: MarkState = {
    previousFiled: provenStart ? null : undefined,
    lastSeen: new Map(),
  };
  const [, marks] = Array.mapAccum(items, initial, (state, item) =>
    pipe(
      Option.fromNullable(item.conversationId),
      Option.match({
        onNone: () => [state, [item.key, "none"] as const] as const,
        onSome: (conversationId) =>
          [
            {
              previousFiled: conversationId,
              lastSeen: new Map([...state.lastSeen, [conversationId, item.createdAt]]),
            },
            [item.key, markFor(state, item, conversationId)] as const,
          ] as const,
      }),
    ),
  );

  return new Map<string, ConversationMark>(marks);
};
