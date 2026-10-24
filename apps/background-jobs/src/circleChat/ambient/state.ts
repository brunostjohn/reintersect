import type { StructuringMessage } from "#circleChat/types";
import type { AmbientConversationContext } from "./types.ts";
import { modelText } from "@reintersect/chat-structuring/contract";
import { Array, HashMap, HashSet, Option, pipe } from "effect";
import {
  AMBIENT_JEV_STATE_EARLIER_MESSAGES,
  AMBIENT_JEV_STATE_INSTRUCTION_MAX_CHARS,
  AMBIENT_JEV_STATE_INSTRUCTIONS,
  AMBIENT_JEV_STATE_LATEST_MESSAGES,
  AMBIENT_JEV_STATE_MESSAGE_MAX_CHARS,
  AMBIENT_JEV_STATE_TITLE_MAX_CHARS,
} from "./questions.ts";

const clipTo = (max: number) => (text: string) =>
  text.length <= max ? text : `${text.slice(0, max - 1)}…`;

const clipMessage = clipTo(AMBIENT_JEV_STATE_MESSAGE_MAX_CHARS);

export interface AmbientJevStateOptions {
  readonly context: AmbientConversationContext;
  readonly fresh: HashSet.HashSet<string>;
  readonly instructions: ReadonlyArray<string>;
}

export const ambientJevState = ({ context, fresh, instructions }: AmbientJevStateOptions) => {
  const start = Option.getOrElse(
    Array.findFirstIndex(context.messages, ({ message }) => HashSet.has(fresh, message.id)),
    () => context.messages.length,
  );
  const earlier = Array.takeRight(
    Array.take(context.messages, start),
    AMBIENT_JEV_STATE_EARLIER_MESSAGES,
  );
  const latest = Array.takeRight(
    Array.drop(context.messages, start),
    AMBIENT_JEV_STATE_LATEST_MESSAGES,
  );
  const positions = HashMap.fromIterable(
    Array.map([...earlier, ...latest], ({ message }, index) => [message.id, index + 1] as const),
  );
  const entry =
    (offset: number) =>
    ({ message, authorName }: StructuringMessage, index: number) => ({
      position: offset + index + 1,
      author: authorName,
      text: clipMessage(modelText(message).trim()),
      reply_to: pipe(
        Option.fromNullable(message.replyToId),
        Option.flatMap((id) => HashMap.get(positions, id)),
        Option.getOrNull,
      ),
      reactions: Array.dedupe(Array.map(message.reactions, ({ emoji }) => emoji)),
    });

  return {
    instructions: pipe(
      instructions,
      Array.takeRight(AMBIENT_JEV_STATE_INSTRUCTIONS),
      Array.map(clipTo(AMBIENT_JEV_STATE_INSTRUCTION_MAX_CHARS)),
    ),
    conversation: {
      title: clipTo(AMBIENT_JEV_STATE_TITLE_MAX_CHARS)(context.title),
      decided: Option.getOrNull(Option.map(context.decided, clipMessage)),
    },
    earlier: Array.map(earlier, entry(0)),
    latest: Array.map(latest, (message, index) => ({
      ...entry(earlier.length)(message, index),
      new: HashSet.has(fresh, message.message.id),
    })),
  };
};

export type AmbientJevState = ReturnType<typeof ambientJevState>;
