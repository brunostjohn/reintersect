import { Array, Either, Option, pipe, Schema } from "effect";
import { captures, linesWith, textAfter, withoutRepair } from "./modelText";

export const CARD_MARKER = "\nConversation card:\n";

const MESSAGES_MARKER = "\nMessages:\n";

const TRANSCRIPT_LINE =
  /^\[(?<id>[^\]]+)\] (?<authorName>.+?) \((?<authorId>[^()]+)\)(?: \(reply to (?<replyToId>[^()]+)\))?: (?<text>.*)$/;

const CARD_TITLE_LINE = /^\[C1\] (?<title>.*)$/m;

const TranscriptLine = Schema.Struct({
  id: Schema.String,
  authorName: Schema.String,
  authorId: Schema.String,
  replyToId: Schema.optional(Schema.String),
  text: Schema.String,
});

export interface TranscriptMessage {
  readonly id: string;
  readonly authorName: string;
  readonly authorId: string;
  readonly replyToId: Option.Option<string>;
  readonly text: string;
}

export const transcriptLines = linesWith((line: string) =>
  Option.map(
    captures(TRANSCRIPT_LINE, TranscriptLine)(line),
    ({ replyToId, ...message }): TranscriptMessage => ({
      ...message,
      replyToId: Option.fromNullable(replyToId),
    }),
  ),
);

export const transcriptOf = (prompt: string) =>
  pipe(
    textAfter(
      Option.getOrElse(textAfter(prompt, CARD_MARKER), () => prompt),
      MESSAGES_MARKER,
    ),
    Option.map((block) => transcriptLines(withoutRepair(block))),
    Option.filter(Array.isNonEmptyArray),
    Either.fromOption(() => 'no message lines under "Messages:"'),
  );

export const cardTitleOf = (prompt: string) =>
  pipe(
    textAfter(prompt, CARD_MARKER),
    Option.flatMap(captures(CARD_TITLE_LINE, Schema.Struct({ title: Schema.String }))),
    Option.map(({ title }) => title.trim()),
    Option.filter((title) => title !== ""),
  );
