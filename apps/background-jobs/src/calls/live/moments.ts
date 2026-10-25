import type { CallMoment, CircleMember, LiveTranscriptSegment } from "./types";
import { parseCallIdentity } from "@reintersect/effect/calls";
import { Array, Option, Order, pipe, String } from "effect";
import {
  AGREEMENT_PHRASES,
  MENTION_MIN_NAME_LENGTH,
  MOMENT_TEXT_MAX_CHARS,
  PROMISE_PHRASES,
  REQUEST_PHRASES,
} from "./constants";
import { firstAddressee, heldNote, parseNote } from "./noteAddress";
import { escaped, straightened } from "./speech";

const normalized = (text: string) => straightened(text).toLowerCase();

const wordPattern = (word: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}'])${escaped(word)}(?![\\p{L}\\p{N}])`, "u");

const matchIndex = (text: string, word: string) =>
  pipe(
    Option.fromNullable(wordPattern(word).exec(text)),
    Option.map(({ index }) => index),
  );

export const wordIndex = (text: string, word: string) =>
  matchIndex(normalized(text), normalized(word));

export const nameIndex = (text: string, name: string) =>
  matchIndex(straightened(text), straightened(name));

const saysAny = (text: string, phrases: ReadonlyArray<string>) =>
  Array.some(phrases, (phrase) => Option.isSome(wordIndex(text, phrase)));

const clipped = (text: string) =>
  text.length <= MOMENT_TEXT_MAX_CHARS ? text : `${text.slice(0, MOMENT_TEXT_MAX_CHARS - 1)}…`;

const speakerMemberId = (identity: string) =>
  pipe(
    parseCallIdentity(identity),
    Option.filter(({ kind }) => kind === "member"),
    Option.map(({ id }) => id),
  );

interface Mention {
  readonly memberId: string;
  readonly index: number;
}

const byIndex = Order.mapInput(Order.number, ({ index }: Mention) => index);

interface FirstMentionOptions {
  readonly text: string;
  readonly speaker: Option.Option<string>;
  readonly circleMembers: ReadonlyArray<CircleMember>;
}

const firstMention = ({ text, speaker, circleMembers }: FirstMentionOptions) =>
  pipe(
    circleMembers,
    Array.filter(
      ({ memberId, firstName, inCircle }) =>
        inCircle &&
        !Option.contains(speaker, memberId) &&
        String.trim(firstName).length >= MENTION_MIN_NAME_LENGTH,
    ),
    Array.filterMap(({ memberId, firstName }) =>
      Option.map(nameIndex(text, String.trim(firstName)), (index) => ({ memberId, index })),
    ),
    Array.sort(byIndex),
    Array.head,
  );

export const spokenFirstName = (name: string) =>
  pipe(
    Array.head(String.trim(name).split(/\s+/u)),
    Option.filter(String.isNonEmpty),
    Option.getOrElse(() => name),
  );

interface CitedMomentOptions {
  readonly line: LiveTranscriptSegment;
  readonly kind: CallMoment["kind"];
  readonly mentionedMemberId: string | null;
}

const citedMoment = ({ line, kind, mentionedMemberId }: CitedMomentOptions): CallMoment => ({
  id: `${line.id}_${kind}`,
  kind,
  atMs: line.startMs,
  seq: line.seq,
  participantIdentity: line.participantIdentity,
  name: line.name,
  text: clipped(line.text.trim()),
  mentionedMemberId,
});

export interface DetectMomentsOptions {
  readonly segment: LiveTranscriptSegment;
  readonly earlier: ReadonlyArray<LiveTranscriptSegment>;
  readonly circleMembers: ReadonlyArray<CircleMember>;
}

export const detectMoments = ({ segment, earlier, circleMembers }: DetectMomentsOptions) => {
  const speaker = Option.orElse(Option.fromNullable(segment.memberId), () =>
    speakerMemberId(segment.participantIdentity),
  );
  const moment = (kind: CallMoment["kind"], mentionedMemberId: string | null) =>
    citedMoment({ line: segment, kind, mentionedMemberId });

  return Array.getSomes([
    Option.liftPredicate(moment("agreement", null), () => saysAny(segment.text, AGREEMENT_PHRASES)),
    Option.liftPredicate(
      moment("promise", null),
      () => Option.isSome(speaker) && saysAny(segment.text, PROMISE_PHRASES),
    ),
    Option.map(firstMention({ text: segment.text, speaker, circleMembers }), ({ memberId }) =>
      moment("mention", memberId),
    ),
    pipe(
      firstAddressee({ text: segment.text, speaker, circleMembers, parse: parseNote }),
      Option.map(({ memberId }) => moment("note", memberId)),
      Option.orElse(() =>
        Option.map(heldNote({ segment, earlier, speaker, circleMembers }), ({ line, memberId }) =>
          citedMoment({ line, kind: "note", mentionedMemberId: memberId }),
        ),
      ),
      Option.filter(() => Option.isSome(speaker)),
    ),
    Option.liftPredicate(moment("request", null), () => saysAny(segment.text, REQUEST_PHRASES)),
  ]);
};
