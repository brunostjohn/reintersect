import type { CallHeadlineWire } from "@reintersect/effect/schema";
import type { ListenerCall, LiveTranscriptSegment, RoomSession } from "./types";
import { buildCallHeadlinePrompt, CALL_HEADLINE_DECLINED } from "@reintersect/agent-memory/prompts";
import { Array, Effect, Option, pipe, String } from "effect";
import { safeText } from "#memory/callTurns";
import { HEADLINE_MAX_CHARS, HEADLINE_TIMEOUT, MENTION_MIN_NAME_LENGTH } from "./constants";
import { bestEffort, memberIdentitiesOf, publishHeadline } from "./fanout";
import { CallHeadlineModel } from "./headlineModel";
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

const withinLimit = (text: string) => {
  if (text.length <= HEADLINE_MAX_CHARS) return text;

  const cut = text.slice(0, HEADLINE_MAX_CHARS + 1);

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
    Option.filter((line) => line.toUpperCase() !== CALL_HEADLINE_DECLINED),
    Option.map((line) => withinLimit(line.replaceAll(/\s+/g, " "))),
    Option.filter(String.isNonEmpty),
    Option.filter((line) =>
      Array.every(nameWords(names), (word) => Option.isNone(nameIndex(line, word))),
    ),
    Option.map(lowerStart),
  );

export interface RefreshHeadlineOptions {
  readonly call: ListenerCall;
  readonly session: RoomSession;
  readonly nowMs: number;
  readonly segments: ReadonlyArray<LiveTranscriptSegment>;
  readonly names: ReadonlyArray<string>;
  readonly previous: Option.Option<CallHeadlineWire>;
}

export const refreshHeadline = Effect.fn("calls.live.headline.refresh")(
  function* ({ call, session, nowMs, segments, names, previous }: RefreshHeadlineOptions) {
    const model = yield* CallHeadlineModel;

    const lines = pipe(
      segments,
      Array.map(({ text }) => safeText(text)),
      Array.filter(String.isNonEmpty),
    );

    if (!Array.isNonEmptyReadonlyArray(lines)) return previous;

    const generated = yield* model
      .generate(buildCallHeadlinePrompt({ lines }))
      .pipe(Effect.timeout(HEADLINE_TIMEOUT));
    const cleaned = cleanHeadline({
      text: generated,
      names: [...names, ...Array.map(segments, ({ name }) => name)],
    });

    if (Option.isNone(cleaned)) return previous;

    const headline = { text: cleaned.value, atMs: nowMs };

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
