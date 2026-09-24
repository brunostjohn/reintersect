import type { UIMessage } from "ai";
import { withoutTypographicDashes } from "@reintersect/effect/schema";
import { stripSystemMetadata } from "@reintersect/effect/utils";
import { Array, Effect, Option, pipe, Schedule, Schema, String } from "effect";

export const PLACEHOLDER_TITLE = "New Chat";
export const GENERATED_TITLE_MAX_LENGTH = 80;
export const GENERATED_TITLE_MAX_WORDS = 12;
export const STORED_TITLE_MAX_LENGTH = 200;
export const FALLBACK_TITLE_MAX_LENGTH = 60;

const TITLE_PREFIX = /^title\s*:\s*/iu;
const WRAPPING_CHARACTERS = /^[\s"'`*_#]+|[\s"'`*_.]+$/gu;
const WHITESPACE_RUN = /\s+/gu;
const LEADING_MARKDOWN = /^(?:[#>*-]+|\d+\.)\s+/u;
const MENTION_TAG = /<Mention\b(?:[^>]*?\slabel="([^"]*)")?[^>]*\/>/gu;
const EXTERNAL_REFERENCE_TAG = /<ExternalReference\b[^>]*?\sidentifier="([^"]+)"[^>]*\/>/gu;
const RESAMPLE_SCHEDULE = Schedule.recurs(1);

export class ConversationTitleRejected extends Schema.TaggedError<ConversationTitleRejected>()(
  "ConversationTitleRejected",
  { reason: Schema.Literal("empty", "multiline", "too_long") },
) {}

const collapseWhitespace = (text: string) => text.replaceAll(WHITESPACE_RUN, " ").trim();
const stripWrapping = (text: string) => text.replaceAll(WRAPPING_CHARACTERS, "");
const wordCount = (text: string) => text.split(" ").length;

export const firstMessageText = (uiMessages: ReadonlyArray<UIMessage>) =>
  pipe(
    Array.head(uiMessages),
    Option.map(({ parts }) =>
      pipe(
        parts,
        Array.filterMap((part) =>
          part.type === "text" ? Option.some(part.text) : Option.none<string>(),
        ),
        Array.join(""),
      ),
    ),
    Option.map(stripSystemMetadata),
    Option.map(String.trim),
    Option.getOrElse(() => ""),
  );

export const normalizeGeneratedTitle = (raw: string) => {
  const trimmed = raw.trim();

  if (trimmed.includes("\n")) {
    return Effect.fail(new ConversationTitleRejected({ reason: "multiline" }));
  }

  const title = pipe(
    trimmed,
    stripWrapping,
    (text) => text.replace(TITLE_PREFIX, ""),
    stripWrapping,
    collapseWhitespace,
    withoutTypographicDashes,
  );

  if (title.length === 0) return Effect.fail(new ConversationTitleRejected({ reason: "empty" }));
  if (title.length > GENERATED_TITLE_MAX_LENGTH || wordCount(title) > GENERATED_TITLE_MAX_WORDS) {
    return Effect.fail(new ConversationTitleRejected({ reason: "too_long" }));
  }

  return Effect.succeed(title);
};

const truncateAtWord = (text: string) => {
  const cut = text.slice(0, FALLBACK_TITLE_MAX_LENGTH);
  const boundary = cut.lastIndexOf(" ");

  return `${boundary > FALLBACK_TITLE_MAX_LENGTH / 2 ? cut.slice(0, boundary) : cut}…`;
};

export const fallbackTitle = (message: string) =>
  pipe(
    message
      .replaceAll(MENTION_TAG, (_tag, label: string | undefined) => label ?? "")
      .replaceAll(EXTERNAL_REFERENCE_TAG, "$1"),
    String.split("\n"),
    Array.map((line) =>
      withoutTypographicDashes(collapseWhitespace(line.replace(LEADING_MARKDOWN, ""))),
    ),
    Array.findFirst((line) => line.length > 0),
    Option.map((line) => (line.length <= FALLBACK_TITLE_MAX_LENGTH ? line : truncateAtWord(line))),
    Option.getOrElse(() => PLACEHOLDER_TITLE),
  );

const isStoredTitle = (title: string) =>
  title.length > 0 &&
  title !== PLACEHOLDER_TITLE &&
  !title.includes("\n") &&
  title.length <= STORED_TITLE_MAX_LENGTH;

export const needsGeneratedTitle = (title: string | null | undefined) =>
  Option.fromNullable(title).pipe(Option.filter(isStoredTitle), Option.isNone);

export interface GenerateValidatedTitleOptions<E, R> {
  readonly generate: Effect.Effect<string, E, R>;
  readonly message: string;
}

export const generateValidatedTitle = <E, R>({
  generate,
  message,
}: GenerateValidatedTitleOptions<E, R>) =>
  generate.pipe(
    Effect.flatMap(normalizeGeneratedTitle),
    Effect.retry({ schedule: RESAMPLE_SCHEDULE, while: Schema.is(ConversationTitleRejected) }),
    Effect.catchIf(Schema.is(ConversationTitleRejected), ({ reason }) =>
      Effect.logWarning("Generated conversation title was rejected, titling from the message", {
        reason,
      }).pipe(Effect.as(fallbackTitle(message))),
    ),
  );
