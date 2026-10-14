import type { ChatMessage, People } from "@reintersect/chat-structuring/contract";
import type { AgreedCandidate } from "@reintersect/chat-structuring/status";
import { modelText } from "@reintersect/chat-structuring/contract";
import { Array, HashMap, Option, pipe, Record } from "effect";
import {
  AGREED_JEV_STATE_HEAD_MESSAGES,
  AGREED_JEV_STATE_MESSAGE_MAX_CHARS,
  AGREED_JEV_STATE_TAIL_MESSAGES,
} from "#circleChat/agreed/questions";

const PROPOSAL = "proposal";

const UNKNOWN_PERSON = "Someone";

const clip = (text: string) =>
  text.length <= AGREED_JEV_STATE_MESSAGE_MAX_CHARS
    ? text
    : `${text.slice(0, AGREED_JEV_STATE_MESSAGE_MAX_CHARS - 1)}…`;

export interface AgreedJevStateOptions {
  readonly candidate: AgreedCandidate;
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly people: People;
}

export const agreedJevState = ({ candidate, messages, people }: AgreedJevStateOptions) => {
  const nameOf = (personId: string) =>
    Option.getOrElse(Record.get(people, personId), () => UNKNOWN_PERSON);
  const textOf = (message: ChatMessage) => clip(modelText(message).trim());
  const reactionsOf = (message: ChatMessage) =>
    Array.map(message.reactions, ({ emoji, actorIds }) => ({
      emoji,
      people: Array.map(actorIds, nameOf),
    }));
  const proposalIndex = Array.findFirstIndex(messages, ({ id }) => id === candidate.proposalId);
  const proposal = Option.flatMap(proposalIndex, (index) => Array.get(messages, index));
  const after = Option.match(proposalIndex, {
    onNone: () => [],
    onSome: (index) => Array.drop(messages, index + 1),
  });
  const positions = HashMap.fromIterable(
    Array.map(after, ({ id }, index) => [id, index + 1] as const),
  );
  const replyTo = ({ replyToId }: ChatMessage) =>
    pipe(
      Option.fromNullable(replyToId),
      Option.flatMap((id) =>
        id === candidate.proposalId
          ? Option.some<string | number>(PROPOSAL)
          : HashMap.get(positions, id),
      ),
      Option.getOrNull,
    );
  const entries = Array.map(after, (message, index) => ({
    position: index + 1,
    author: nameOf(message.authorId),
    text: textOf(message),
    reply_to: replyTo(message),
    reactions: reactionsOf(message),
  }));
  const kept = AGREED_JEV_STATE_HEAD_MESSAGES + AGREED_JEV_STATE_TAIL_MESSAGES;

  return {
    proposal: Option.match(proposal, {
      onNone: () => ({
        author: nameOf(candidate.proposerId),
        text: "",
        in_reply_to: null,
        reactions: [],
      }),
      onSome: (message) => ({
        author: nameOf(message.authorId),
        text: textOf(message),
        in_reply_to: pipe(
          Option.fromNullable(message.replyToId),
          Option.flatMap((id) => Array.findFirst(messages, (earlier) => earlier.id === id)),
          Option.map((earlier) => ({ author: nameOf(earlier.authorId), text: textOf(earlier) })),
          Option.getOrNull,
        ),
        reactions: reactionsOf(message),
      }),
    }),
    backing: {
      messages: Array.filterMap(candidate.evidenceMessageIds, (id) => HashMap.get(positions, id)),
      reactions: Array.map(candidate.reactionSupporters, nameOf),
    },
    after:
      entries.length <= kept
        ? entries
        : [
            ...Array.take(entries, AGREED_JEV_STATE_HEAD_MESSAGES),
            { skipped_messages: entries.length - kept },
            ...Array.takeRight(entries, AGREED_JEV_STATE_TAIL_MESSAGES),
          ],
  };
};

export type AgreedJevState = ReturnType<typeof agreedJevState>;
