import type { CallMoment, LiveTranscriptSegment, RoomAwayIdentity, RoomIdentity } from "./types";
import { Array, HashSet, Option, Order, pipe, String } from "effect";
import { safeText } from "#memory/callTurns";
import { seatedMemberIds } from "./absent";
import {
  NOTE_BODY_MAX_CHARS,
  NOTE_CONTINUATION_GAP_MS,
  NOTE_CONTINUATION_LINES,
  NOTE_LOOKBACK_MS,
  NOTE_MIN_WORDS,
  NOTE_SETTLE_MS,
} from "./constants";
import { parseBareAddress, parseNote } from "./noteAddress";
import { wordCount } from "./speech";

export interface DropSeatedNotesOptions {
  readonly moments: ReadonlyArray<CallMoment>;
  readonly present: ReadonlyArray<RoomIdentity>;
  readonly away: ReadonlyArray<RoomAwayIdentity>;
}

export const dropSeatedNotes = ({ moments, present, away }: DropSeatedNotesOptions) => {
  const seated = HashSet.fromIterable(seatedMemberIds({ away, present }));

  return Array.filter(
    moments,
    ({ kind, mentionedMemberId }) =>
      kind !== "note" || (mentionedMemberId !== null && !HashSet.has(seated, mentionedMemberId)),
  );
};

export interface DueNotesOptions {
  readonly moments: ReadonlyArray<CallMoment>;
  readonly nowMs: number;
}

export const dueNotes = ({ moments, nowMs }: DueNotesOptions) =>
  Array.filter(
    moments,
    ({ atMs, kind, mentionedMemberId }) =>
      kind === "note" &&
      mentionedMemberId !== null &&
      atMs <= nowMs - NOTE_SETTLE_MS &&
      atMs >= nowMs - NOTE_LOOKBACK_MS,
  );

export interface NoteSegment {
  readonly id: string;
  readonly seq: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
}

interface Continuation {
  readonly body: string;
  readonly lines: number;
  readonly lastEndMs: number;
  readonly open: boolean;
}

const SENTENCE_END = /[.!?\u2026]["'\u201D\u2019)\]]*$/u;

const SENTENCE_START = /^["'\u201C\u2018([]*\p{Lu}/u;

const bySeq = Order.mapInput(Order.number, ({ seq }: NoteSegment) => seq);

const momentSegment = (moment: CallMoment): NoteSegment => ({
  id: moment.id.slice(0, -(moment.kind.length + 1)),
  seq: moment.seq,
  startMs: moment.atMs,
  endMs: moment.atMs,
  text: moment.text,
});

const endsNote = (body: string, next: string) =>
  wordCount(body) >= NOTE_MIN_WORDS &&
  SENTENCE_END.test(body) &&
  SENTENCE_START.test(String.trim(next));

interface ContinuedBodyOptions {
  readonly head: NoteSegment;
  readonly opening: string;
  readonly following: ReadonlyArray<NoteSegment>;
}

const continuedBody = ({ head, opening, following }: ContinuedBodyOptions) => {
  const start: Continuation = { body: opening, lines: 0, lastEndMs: head.endMs, open: true };

  return Array.reduce(
    following,
    start,
    (state, line): Continuation =>
      state.open &&
      state.lines < NOTE_CONTINUATION_LINES &&
      line.startMs - state.lastEndMs <= NOTE_CONTINUATION_GAP_MS &&
      !endsNote(state.body, line.text)
        ? {
            body: String.trim(`${state.body} ${String.trim(line.text)}`),
            lines: state.lines + 1,
            lastEndMs: line.endMs,
            open: true,
          }
        : { ...state, open: false },
  ).body;
};

const clippedBody = (text: string) =>
  text.length <= NOTE_BODY_MAX_CHARS
    ? text
    : `${text.slice(0, NOTE_BODY_MAX_CHARS - 1).trimEnd()}…`;

export interface NoteBodyOptions {
  readonly moment: CallMoment;
  readonly firstName: string;
  readonly lastName?: string;
  readonly window: ReadonlyArray<LiveTranscriptSegment>;
}

export const noteBody = ({ moment, firstName, lastName, window }: NoteBodyOptions) => {
  const spoken = pipe(
    window,
    Array.filter(
      ({ final, participantIdentity }) =>
        final && participantIdentity === moment.participantIdentity,
    ),
    Array.sort(bySeq),
  );
  const head = pipe(
    Array.findFirst(spoken, ({ seq }) => seq === moment.seq),
    Option.getOrElse(() => momentSegment(moment)),
  );
  const following = Array.filter(spoken, ({ seq }) => seq > head.seq);
  const addressed = (parse: typeof parseNote) =>
    pipe(
      Option.flatMap(Option.fromNullable(lastName), (surname) =>
        parse({ text: head.text, firstName, lastName: surname }),
      ),
      Option.orElse(() => parse({ text: head.text, firstName })),
    );

  return pipe(
    addressed(parseNote),
    Option.map(({ rest }) => rest),
    Option.orElse(() => Option.as(addressed(parseBareAddress), "")),
    Option.map((opening) => clippedBody(safeText(continuedBody({ head, opening, following })))),
    Option.filter(String.isNonEmpty),
    Option.map((body) => ({ body, segment: head })),
  );
};
