import type { CallHeadlineWire } from "@reintersect/effect/schema/callLive";
import type { ListenerCall, RoomSession } from "./types";
import { Array, Effect, Option, pipe, String } from "effect";
import { HEADLINE_MAX_CHARS, MENTION_MIN_NAME_LENGTH } from "./constants";
import { bestEffort, memberIdentitiesOf, publishHeadline } from "./fanout";
import { storeHeadline } from "./headlineStore";
import { nameIndex } from "./moments";

const SURROUNDING_QUOTES = /^["'“”‘’`]+|["'“”‘’`]+$/g;

const TRAILING_PUNCTUATION = /[\s.!…,;:]+$/;

const nameWords = (names: ReadonlyArray<string>) =>
  pipe(
    names,
    Array.flatMap((name) => name.split(/\s+/)),
    Array.filter((word) => word.length >= MENTION_MIN_NAME_LENGTH),
    Array.dedupe,
  );

export const clipAtWord = (text: string, maxChars: number) => {
  if (text.length <= maxChars) return text;

  const cut = text.slice(0, maxChars + 1);

  return cut.slice(0, Math.max(cut.lastIndexOf(" "), 0)).replace(TRAILING_PUNCTUATION, "");
};

const lowerStart = (text: string) => {
  const [first = "", second = ""] = text;

  return second !== "" && second === second.toUpperCase() && /\p{L}/u.test(second)
    ? text
    : `${first.toLowerCase()}${text.slice(1)}`;
};

export interface CleanHeadlineOptions {
  readonly text: string;
  readonly names: ReadonlyArray<string>;
}

export const cleanHeadline = ({ text, names }: CleanHeadlineOptions) =>
  pipe(
    Array.head(text.trim().split("\n")),
    Option.map((line) =>
      line.trim().replace(SURROUNDING_QUOTES, "").replace(TRAILING_PUNCTUATION, "").trim(),
    ),
    Option.map((line) => clipAtWord(line.replaceAll(/\s+/g, " "), HEADLINE_MAX_CHARS)),
    Option.filter(String.isNonEmpty),
    Option.filter((line) =>
      Array.every(nameWords(names), (word) => Option.isNone(nameIndex(line, word))),
    ),
    Option.map(lowerStart),
  );

export interface KeepHeadlineOptions {
  readonly call: ListenerCall;
  readonly session: RoomSession;
  readonly nowMs: number;
  readonly text: string;
  readonly previous: Option.Option<CallHeadlineWire>;
}

export const keepHeadline = Effect.fn("calls.live.headline.keep")(
  function* ({ call, session, nowMs, text }: KeepHeadlineOptions) {
    const headline = { text, atMs: nowMs };

    yield* storeHeadline({ callId: call.callId, headline });
    yield* memberIdentitiesOf(session).pipe(
      Effect.flatMap((destinationIdentities) =>
        publishHeadline({ session, headline, destinationIdentities }),
      ),
      bestEffort("Could not publish the live headline"),
    );

    return Option.some(headline);
  },
  (effect, { call, previous }) =>
    effect.pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Kept the previous live headline", { callId: call.callId, cause }).pipe(
          Effect.as(previous),
        ),
      ),
    ),
);
