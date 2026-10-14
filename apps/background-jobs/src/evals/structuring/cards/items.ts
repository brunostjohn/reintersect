import type { ChatMessage, People } from "@reintersect/chat-structuring/contract";
import { CORPUS } from "@reintersect/chat-structuring/corpus";
import { scriptDurationMs } from "@reintersect/chat-structuring/script";
import { Array, Option } from "effect";
import {
  conversationMessagesAt,
  goldTitleOf,
  nonEmptyMessages,
  peopleOf,
} from "#evals/structuring/cardTasks/conversation";

export type CardField = "title" | "line";

export interface CardItem {
  readonly id: string;
  readonly field: CardField;
  readonly conversation: string;
  readonly title: string;
  readonly people: People;
  readonly messages: Array.NonEmptyReadonlyArray<ChatMessage>;
  readonly gold: string;
}

export const cardItems = () =>
  Array.flatMap(CORPUS, (script) => {
    const people = peopleOf(script);
    const end = scriptDurationMs(script);
    const titles = Array.filterMap(script.conversations, ({ key, title }) =>
      Option.map(
        nonEmptyMessages(conversationMessagesAt({ script, conversation: key, atMs: end })),
        (messages): CardItem => ({
          id: `${script.id}/${key}`,
          field: "title",
          conversation: key,
          title,
          people,
          messages,
          gold: title,
        }),
      ),
    );
    const lines = Array.filterMap(script.expectations.status, ({ conversation, atMs, line }) =>
      Option.flatMap(Option.fromNullable(line), (gold) =>
        Option.map(
          nonEmptyMessages(conversationMessagesAt({ script, conversation, atMs })),
          (messages): CardItem => ({
            id: `${script.id}/${conversation}@${atMs}`,
            field: "line",
            conversation,
            title: Option.getOrElse(goldTitleOf(script, conversation), () => conversation),
            people,
            messages,
            gold,
          }),
        ),
      ),
    );

    return [...titles, ...lines];
  });
