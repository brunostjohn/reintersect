import type { ConnectViewResources } from "@reintersect/effect/schema";
import type {
  PublicChatCard,
  PublicChatConversationPayload,
  PublicChatItem,
  PublicChatMessage,
  PublicChatMessagePayload,
} from "@reintersect/effect/types";
import { Array, HashSet, Option, Record } from "effect";
import { withoutDeadQuotes } from "#publicLinks/snapshot/chatBody";
import { hideDeletedQuotes, quotedReplyIds } from "./liveQuotes";

const UNAVAILABLE_REPLY = { _tag: "unavailable" } as const;

const replyTargetIds = ({ replyTo }: Pick<PublicChatMessage, "replyTo">) =>
  replyTo?._tag === "message" ? [replyTo.messageId] : [];

export interface ReplyLiveness {
  readonly live: HashSet.HashSet<string>;
  readonly filed: HashSet.HashSet<string>;
}

const replyTargetAlive = (
  replyTo: Extract<PublicChatMessage["replyTo"], { readonly _tag: "message" }>,
  { live, filed }: ReplyLiveness,
) => HashSet.has(replyTo.onPage ? filed : live, replyTo.messageId);

const withLiveReplyTarget = <M extends Pick<PublicChatMessage, "replyTo">>(
  message: M,
  liveness: ReplyLiveness,
) =>
  message.replyTo?._tag === "message" && !replyTargetAlive(message.replyTo, liveness)
    ? { ...message, replyTo: UNAVAILABLE_REPLY }
    : message;

export const chatMessageIds = ({ message, resources }: PublicChatMessagePayload) => [
  ...replyTargetIds(message),
  ...quotedReplyIds(resources),
];

export const pruneChatMessage = (
  payload: PublicChatMessagePayload,
  live: HashSet.HashSet<string>,
) => ({
  ...payload,
  message: withLiveReplyTarget(payload.message, { live, filed: live }),
  resources: hideDeletedQuotes(payload.resources, live),
});

const itemsOf = (payload: PublicChatConversationPayload) =>
  payload.shape === "whole" ? payload.items : [];

export const chatConversationIds = (payload: PublicChatConversationPayload) => [
  ...Array.flatMap(itemsOf(payload), (item) =>
    item._tag === "message" ? [item.id, ...replyTargetIds(item)] : [],
  ),
  ...Array.map(payload.card.openQuestions, ({ messageId }) => messageId),
  ...quotedReplyIds(payload.resources),
];

export interface ChatConversationLiveness extends ReplyLiveness {
  readonly decisionRemoved: boolean;
}

interface LiveCardOptions extends ChatConversationLiveness {
  readonly card: PublicChatCard;
  readonly dropped: number;
}

const liveCard = ({ card, filed, decisionRemoved, dropped }: LiveCardOptions) => ({
  ...card,
  decision: decisionRemoved ? null : card.decision,
  messageCount: Math.max(0, card.messageCount - dropped),
  openQuestions: Array.filter(card.openQuestions, ({ messageId }) => HashSet.has(filed, messageId)),
});

interface DroppedMessages {
  readonly ids: ReadonlyArray<string>;
  readonly fileIds: ReadonlyArray<string>;
}

const withoutKeys = <V>(record: Record.ReadonlyRecord<string, V>, keys: ReadonlyArray<string>) =>
  Record.filter(record, (_, key) => !Array.contains(keys, key));

interface LiveResourcesOptions extends ChatConversationLiveness {
  readonly resources: ConnectViewResources;
  readonly dropped: DroppedMessages;
}

const liveResources = ({ resources, filed, decisionRemoved, dropped }: LiveResourcesOptions) => {
  const quotes = hideDeletedQuotes(resources, filed);

  return {
    ...quotes,
    files: withoutKeys(quotes.files, dropped.fileIds),
    videos: withoutKeys(quotes.videos, dropped.fileIds),
    textReactions: withoutKeys(quotes.textReactions, dropped.ids),
    referenceWhy: withoutKeys(quotes.referenceWhy, dropped.ids),
    decisions: decisionRemoved
      ? {}
      : Record.map(quotes.decisions, (decision) => ({
          ...decision,
          document: withoutDeadQuotes(decision.document, filed),
        })),
  };
};

const keepsItem = (item: PublicChatItem, { filed, decisionRemoved }: ChatConversationLiveness) => {
  if (item._tag === "message") return HashSet.has(filed, item.id);

  return !(item._tag === "decision" && decisionRemoved);
};

const liveItem = (item: PublicChatItem, liveness: ChatConversationLiveness): PublicChatItem =>
  item._tag === "message"
    ? {
        ...withLiveReplyTarget(item, liveness),
        content: withoutDeadQuotes(item.content, liveness.filed),
      }
    : item;

export const pruneChatConversation = (
  payload: PublicChatConversationPayload,
  liveness: ChatConversationLiveness,
): PublicChatConversationPayload => {
  if (payload.shape === "outcome") {
    return {
      ...payload,
      card: liveCard({ card: payload.card, ...liveness, dropped: 0 }),
      resources: liveResources({
        resources: payload.resources,
        ...liveness,
        dropped: { ids: [], fileIds: [] },
      }),
    };
  }

  const [gone, shown] = Array.partition(payload.items, (item) => keepsItem(item, liveness));
  const droppedMessages = Array.filterMap(gone, (item) =>
    item._tag === "message" ? Option.some(item) : Option.none(),
  );
  const dropped = {
    ids: Array.map(droppedMessages, ({ id }) => id),
    fileIds: Array.flatMap(droppedMessages, ({ fileIds }) => fileIds),
  };

  return {
    ...payload,
    card: liveCard({ card: payload.card, ...liveness, dropped: dropped.ids.length }),
    opening:
      payload.opening === null
        ? null
        : {
            ...payload.opening,
            content: withoutDeadQuotes(payload.opening.content, liveness.filed),
          },
    items: Array.map(shown, (item) => liveItem(item, liveness)),
    resources: liveResources({ resources: payload.resources, ...liveness, dropped }),
  };
};
