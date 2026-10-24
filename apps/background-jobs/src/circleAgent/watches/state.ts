import type { WatchConversation, WatchSubject } from "./types.ts";
import { modelText } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe } from "effect";
import { toStructuringMessage } from "#circleChat/load/messages";
import { loadCardMessageRows } from "#circleChat/load/rows";
import { WATCH_JEV_STATE_MESSAGE_MAX_CHARS, WATCH_JEV_STATE_MESSAGES } from "./questions.ts";

const clip = (text: string) =>
  text.length <= WATCH_JEV_STATE_MESSAGE_MAX_CHARS
    ? text
    : `${text.slice(0, WATCH_JEV_STATE_MESSAGE_MAX_CHARS - 1)}…`;

export interface WatchJevStateOptions {
  readonly watch: WatchSubject;
  readonly conversation: WatchConversation;
}

export const watchJevState = ({ watch, conversation }: WatchJevStateOptions) => ({
  watch: { topic: watch.topic, description: watch.description, terms: [...watch.terms] },
  conversation: {
    title: conversation.title,
    messages: Array.map(conversation.messages, clip),
  },
});

export type WatchJevState = ReturnType<typeof watchJevState>;

export const loadWatchConversation = Effect.fn("circleAgent.watches.conversation")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findUnique({
    where: { id: postId },
    select: { aiGeneratedTitle: true, card: { select: { titleText: true } } },
  });
  const rows = yield* loadCardMessageRows(postId, WATCH_JEV_STATE_MESSAGES);
  const title = pipe(
    Option.fromNullable(post?.card?.titleText),
    Option.orElse(() => Option.fromNullable(post?.aiGeneratedTitle)),
    Option.getOrElse(() => ""),
  );
  const messages = pipe(
    rows,
    Array.map((row) => modelText(toStructuringMessage(row).message).trim()),
    Array.filter((text) => text !== ""),
  );

  return { title, messages } satisfies WatchConversation;
});
