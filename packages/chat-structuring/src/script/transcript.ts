import type { ScriptMessage } from "./events.ts";
import { Array, Either, HashSet, Option, pipe, Schema, String } from "effect";
import { AttachmentKindSchema, type ChatAttachment } from "#contract/index";

const LINE = /^(\S+)\s+(\S+)\s+(\S+)\s+(\S+)((?:\s+\S+)*?)\s+\|(?: (.*))?$/;

const CLOCK = /^(?:(\d+):)?(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?$/;

const MENTION = /@([a-z][\w-]*)/gi;

const REFERENCE = /\[ref:([^\]\s]+)\]/g;

export class TranscriptParseError extends Schema.TaggedError<TranscriptParseError>()(
  "TranscriptParseError",
  { line: Schema.Number, reason: Schema.String },
) {}

export interface TranscriptOptions {
  readonly transcript: string;
  readonly circleId: string;
  readonly people: ReadonlyArray<{ readonly id: string }>;
}

interface FlagPatch {
  readonly replyToId?: string;
  readonly threadRootId?: string;
  readonly circleId?: string;
  readonly pane?: boolean;
  readonly hard?: boolean;
  readonly startsNewTopic?: boolean;
  readonly attachments?: ReadonlyArray<ChatAttachment>;
}

const EMPTY_PATCH: FlagPatch = {};

const clockMs = (clock: string) =>
  pipe(
    Option.fromNullable(CLOCK.exec(clock)),
    Option.map(([, hours, minutes, seconds, fraction]) => {
      const millis = Number((fraction ?? "").padEnd(3, "0"));

      return ((Number(hours ?? 0) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000 + millis;
    }),
    Either.fromOption(() => `bad clock ${clock}`),
  );

const attachmentFlag = (value: string) => {
  const [kind = "", ...name] = value.split(":");

  return pipe(
    Schema.decodeUnknownEither(AttachmentKindSchema)(kind),
    Either.mapBoth({
      onLeft: () => `bad attachment ${value}`,
      onRight: (decoded): FlagPatch => ({
        attachments: [{ kind: decoded, ...(name.length > 0 ? { name: name.join(":") } : {}) }],
      }),
    }),
  );
};

const parseFlag = (token: string): Either.Either<FlagPatch, string> => {
  const [name = "", ...rest] = token.split("=");
  const value = rest.join("=");

  if (token === "pane") return Either.right({ pane: true });
  if (token === "hard") return Either.right({ hard: true });
  if (token === "topic") return Either.right({ startsNewTopic: true });
  if (name === "reply" && value !== "") return Either.right({ replyToId: value });
  if (name === "thread" && value !== "") return Either.right({ threadRootId: value });
  if (name === "circle" && value !== "") return Either.right({ circleId: value });
  if (name === "attach" && value !== "") return attachmentFlag(value);

  return Either.left(`unknown flag ${token}`);
};

const mentionsIn = (text: string, people: HashSet.HashSet<string>) =>
  pipe(
    Array.fromIterable(text.matchAll(MENTION)),
    Array.map(([, handle = ""]) => String.toLowerCase(handle)),
    Array.dedupe,
    Array.partition((id) => HashSet.has(people, id)),
    ([unknown, known]) =>
      Array.match(unknown, {
        onEmpty: () => Either.right(known),
        onNonEmpty: ([first]) => Either.left(`unknown mention @${first}`),
      }),
  );

interface LineOptions {
  readonly line: string;
  readonly circleId: string;
  readonly people: HashSet.HashSet<string>;
}

const parseLine = ({ line, circleId, people }: LineOptions) =>
  pipe(
    Option.fromNullable(LINE.exec(line)),
    Either.fromOption(() => "expected `<id> <clock> <author> <gold> [flags] | <text>`"),
    Either.flatMap(([, id = "", clock = "", authorId = "", gold = "", flags = "", text = ""]) =>
      Either.all({
        atMs: clockMs(clock),
        mentions: mentionsIn(text, people),
        flags: Either.all(
          Array.map(
            Array.filter(String.split(String.trim(flags), /\s+/), String.isNonEmpty),
            parseFlag,
          ),
        ),
      }).pipe(
        Either.map(({ atMs, mentions, flags: patches }): ScriptMessage => {
          const patch = Array.reduce(patches, EMPTY_PATCH, (merged, next) => ({
            ...merged,
            ...next,
            attachments: [...(merged.attachments ?? []), ...(next.attachments ?? [])],
          }));

          return {
            kind: "message",
            id,
            atMs,
            circleId: patch.circleId ?? circleId,
            authorId,
            text,
            ...(patch.replyToId === undefined ? {} : { replyToId: patch.replyToId }),
            ...(patch.threadRootId === undefined ? {} : { threadRootId: patch.threadRootId }),
            pane: patch.pane ?? false,
            mentions,
            references: Array.map(
              Array.fromIterable(text.matchAll(REFERENCE)),
              ([, key = ""]) => key,
            ),
            attachments: patch.attachments ?? [],
            gold,
            hard: patch.hard ?? false,
            ...(patch.startsNewTopic === true ? { startsNewTopic: true } : {}),
          };
        }),
      ),
    ),
  );

export const parseTranscript = ({ transcript, circleId, people }: TranscriptOptions) => {
  const known = HashSet.fromIterable(Array.map(people, ({ id }) => id));

  return pipe(
    String.split(transcript, "\n"),
    Array.map((line, index) => [String.trim(line), index + 1] as const),
    Array.filter(([line]) => line !== ""),
    Array.map(([line, number]) =>
      Either.mapLeft(
        parseLine({ line, circleId, people: known }),
        (reason) => new TranscriptParseError({ line: number, reason }),
      ),
    ),
    (results) => Either.all(results),
  );
};
