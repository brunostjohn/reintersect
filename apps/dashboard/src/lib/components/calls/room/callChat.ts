import type { CallChatMessageInvalidReason } from "@reintersect/effect/errors";
import type {
  CallChatAuthor,
  CallChatCustomEmoji,
  CallChatMessage,
  CallChatReaction,
  CallChatReactionChange,
  CallParticipantView,
} from "$lib/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { Array, Match } from "effect";
import { parseCallIdentity } from "./participantView";

export const CALL_CHAT_CAP = 500;

export type CallChatAction =
  | { readonly type: "history"; readonly messages: readonly CallChatMessage[] }
  | { readonly type: "received"; readonly message: CallChatMessage }
  | { readonly type: "sent_optimistic"; readonly message: CallChatMessage }
  | { readonly type: "confirmed"; readonly tempId: string; readonly message: CallChatMessage }
  | {
      readonly type: "failed";
      readonly tempId: string;
      readonly refusedReason?: CallChatMessageInvalidReason;
    }
  | { readonly type: "retried"; readonly tempId: string }
  | {
      readonly type: "reaction_toggled";
      readonly messageId: string;
      readonly identity: string;
      readonly emoji: string;
    }
  | { readonly type: "reaction_changed"; readonly change: CallChatReactionChange }
  | {
      readonly type: "reactions_settled";
      readonly messageId: string;
      readonly reactions: readonly CallChatReaction[];
    };

const settle = (messages: readonly CallChatMessage[]) => {
  const byId = new Map(messages.map((message) => [message.id, message]));

  return [...byId.values()]
    .toSorted((left, right) => left.createdAt - right.createdAt)
    .slice(-CALL_CHAT_CAP);
};

const authorKey = (author: CallChatAuthor) =>
  Match.value(author.kind).pipe(
    Match.when("member", () => `member:${author.memberId}`),
    Match.orElse(() => `participant:${author.participantId}`),
  );

export const sameAuthor = (left: CallChatAuthor, right: CallChatAuthor) =>
  authorKey(left) === authorKey(right);

const isEcho = (candidate: CallChatMessage, message: CallChatMessage) =>
  candidate.pending === true &&
  sameAuthor(candidate, message) &&
  JSON.stringify(candidate.body) === JSON.stringify(message.body);

const withoutFirstEcho = (state: readonly CallChatMessage[], message: CallChatMessage) => {
  const echoIndex = state.findIndex((candidate) => isEcho(candidate, message));

  return echoIndex === -1 ? state : state.toSpliced(echoIndex, 1);
};

interface ReactionEdit {
  readonly identity: string;
  readonly emoji: string;
  readonly present: boolean;
}

const withReaction = (
  reactions: readonly CallChatReaction[],
  { identity, emoji, present }: ReactionEdit,
) => {
  const existing = reactions.find((reaction) => reaction.emoji === emoji);
  const identities = existing?.identities ?? [];

  if (identities.includes(identity) === present) return reactions;

  const next = present
    ? [...identities, identity]
    : identities.filter((candidate) => candidate !== identity);
  const edited = { emoji, count: next.length, identities: next };

  if (existing === undefined) return [...reactions, edited];
  if (next.length === 0) return reactions.filter((reaction) => reaction !== existing);

  return reactions.map((reaction) => (reaction === existing ? edited : reaction));
};

interface HasReactedOptions {
  readonly identity: string;
  readonly emoji: string;
}

export const hasReacted = (
  message: Pick<CallChatMessage, "reactions">,
  { identity, emoji }: HasReactedOptions,
) =>
  message.reactions.some(
    (reaction) => reaction.emoji === emoji && reaction.identities.includes(identity),
  );

const updateReactions = (
  state: readonly CallChatMessage[],
  messageId: string,
  update: (message: CallChatMessage) => readonly CallChatReaction[],
) =>
  state.map((message) =>
    message.id === messageId ? { ...message, reactions: update(message) } : message,
  );

const withLegend = (
  message: CallChatMessage,
  entries: readonly CallChatCustomEmoji[],
): CallChatMessage =>
  entries.length === 0
    ? message
    : {
        ...message,
        customEmoji: Array.dedupeWith(
          [...(message.customEmoji ?? []), ...entries],
          (left, right) => left.id === right.id,
        ),
      };

interface ChatAuthorOfOptions {
  readonly identity: string;
  readonly participantId: string | undefined;
  readonly self:
    | (Pick<CallParticipantView, "name" | "image"> &
        Partial<Pick<CallParticipantView, "imageTransformedAt">>)
    | undefined;
}

export const chatAuthorOf = ({
  identity,
  participantId,
  self,
}: ChatAuthorOfOptions): CallChatAuthor => {
  const parsed = parseCallIdentity(identity);

  return {
    participantId: participantId ?? (parsed.kind === "guest" ? parsed.id : identity),
    kind: parsed.kind,
    memberId: parsed.kind === "member" ? parsed.id : null,
    name: self?.name ?? m.common_labels_you(),
    image: self?.image ?? null,
    imageTransformedAt: self?.imageTransformedAt ?? null,
  };
};

export const reduceCallChat = (state: readonly CallChatMessage[], action: CallChatAction) => {
  switch (action.type) {
    case "history":
      return settle([...action.messages, ...state]);
    case "received":
      return settle([...withoutFirstEcho(state, action.message), action.message]);
    case "sent_optimistic":
      return settle([...state, { ...action.message, pending: true, failed: false }]);
    case "confirmed":
      return settle([...state.filter(({ id }) => id !== action.tempId), action.message]);
    case "failed":
      return state.map((message) =>
        message.id === action.tempId
          ? { ...message, pending: false, failed: true, refusedReason: action.refusedReason }
          : message,
      );
    case "retried":
      return state.map((message) =>
        message.id === action.tempId
          ? { ...message, pending: true, failed: false, refusedReason: undefined }
          : message,
      );
    case "reaction_toggled": {
      const { identity, emoji } = action;

      return updateReactions(state, action.messageId, (message) =>
        withReaction(message.reactions, {
          identity,
          emoji,
          present: !hasReacted(message, { identity, emoji }),
        }),
      );
    }
    case "reaction_changed":
      return state.map((message) =>
        message.id === action.change.messageId
          ? withLegend(
              {
                ...message,
                reactions: withReaction(message.reactions, {
                  ...action.change,
                  present: action.change.action === "added",
                }),
              },
              action.change.customEmoji,
            )
          : message,
      );
    case "reactions_settled":
      return updateReactions(state, action.messageId, () => action.reactions);
  }
};
