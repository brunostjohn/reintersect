import type { JSONContent } from "@tiptap/core";
import type { AppStreamEvent } from "./types";
import { firstLineTitle } from "@reintersect/tiptap/server";
import { Array, Option, pipe, String } from "effect";
import { AppStreamEventBody } from "./types";

interface ConversationTitleOptions {
  readonly event: AppStreamEvent;
  readonly content: JSONContent;
  readonly streamName: string;
}

export const firstText = (node: JSONContent): Option.Option<string> =>
  pipe(
    Option.fromNullable(node.text),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
    Option.orElse(() => Array.findFirst(node.content ?? [], firstText)),
  );

export const conversationTitle = ({ event, content, streamName }: ConversationTitleOptions) =>
  pipe(
    event.title,
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
    Option.orElse(() =>
      AppStreamEventBody.$match(event.body, {
        Markdown: ({ markdown }) =>
          Option.liftPredicate(firstLineTitle(markdown), String.isNonEmpty),
        Document: () => Option.none(),
      }),
    ),
    Option.orElse(() => firstText(content)),
    Option.getOrElse(() => streamName),
  );

export const documentType = (thread: Option.Option<unknown>) =>
  Option.isSome(thread) ? "comments" : "posts";
