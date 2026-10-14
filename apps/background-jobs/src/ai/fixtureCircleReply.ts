import { Array, Option, pipe } from "effect";

export const CIRCLE_REPLY_FIXTURE_MODEL_ID = "fixture:circle-reply";

export const CIRCLE_REPLY_FIXTURE_ENDING =
  "and this is the scripted answer from the Reintersect fixture model.";

const READ_TOOL_NAMES = ["ReadDirectMessages", "GetCircles"];

const REPLY_TOOL_NAME = "Reply";

const REQUEST_BLOCK = /<request>\n([\s\S]*?)\n<\/request>/g;

const LABELLED_MENTION = /<Mention\b[^>]*\blabel="([^"]*)"[^>]*\/>/g;

const UNLABELLED_MENTION = /<Mention\b[^>]*\/>/g;

const FIRST_SENTENCE = /^.*?[.!?](?=\s|$)/;

const SLOW_MARKER = /e2e-slow(?:-(\d{1,5}))?/;

const QUESTION_MAX_LENGTH = 160;

const SLOW_DEFAULT_MS = 1500;

const SLOW_MAX_MS = 10_000;

export type CircleReplyStep =
  | {
      readonly _tag: "ToolCall";
      readonly toolCallId: string;
      readonly toolName: string;
      readonly input: string;
    }
  | { readonly _tag: "Text"; readonly text: string };

export interface CircleReplyStepOptions {
  readonly message: string;
  readonly toolResults: number;
  readonly offers: (toolName: string) => boolean;
}

const requestOf = (message: string) =>
  pipe(
    Array.last(Array.fromIterable(message.matchAll(REQUEST_BLOCK))),
    Option.flatMapNullable((match) => match[1]),
    Option.getOrElse(() => message),
  );

export const circleReplyQuestion = (message: string) => {
  const flat = requestOf(message)
    .replace(LABELLED_MENTION, "@$1")
    .replace(UNLABELLED_MENTION, "")
    .replaceAll("`", "'")
    .replace(/\s+/g, " ")
    .trim();

  return (FIRST_SENTENCE.exec(flat)?.[0] ?? flat).slice(0, QUESTION_MAX_LENGTH).trim();
};

export const circleReplyText = (message: string) =>
  `You asked \`${circleReplyQuestion(message)}\` ${CIRCLE_REPLY_FIXTURE_ENDING}`;

export const circleReplyDelayMs = (message: string) =>
  pipe(
    Option.fromNullable(SLOW_MARKER.exec(requestOf(message))),
    Option.map((match) =>
      Math.min(match[1] === undefined ? SLOW_DEFAULT_MS : Number(match[1]), SLOW_MAX_MS),
    ),
    Option.getOrElse(() => 0),
  );

export const circleReplyStep = ({
  message,
  toolResults,
  offers,
}: CircleReplyStepOptions): CircleReplyStep => {
  const text = circleReplyText(message);
  const readTool = Option.filter(Array.findFirst(READ_TOOL_NAMES, offers), () => toolResults === 0);

  if (Option.isSome(readTool)) {
    return {
      _tag: "ToolCall",
      toolCallId: "fixturecircleread",
      toolName: readTool.value,
      input: "{}",
    };
  }

  return offers(REPLY_TOOL_NAME)
    ? {
        _tag: "ToolCall",
        toolCallId: `fixturecirclereply${toolResults}`,
        toolName: REPLY_TOOL_NAME,
        input: JSON.stringify({ message: text }),
      }
    : { _tag: "Text", text };
};
