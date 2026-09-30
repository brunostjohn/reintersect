import type { CircleMember, LiveTranscriptSegment } from "./types";
import { Array, Option, Order, pipe, String } from "effect";
import {
  MENTION_MIN_NAME_LENGTH,
  NOTE_CONTINUATION_GAP_MS,
  NOTE_CONTINUATION_LINES,
  NOTE_LEAVE_NOUNS,
  NOTE_LEAVE_VERBS,
  NOTE_LET_KNOW,
  NOTE_MIN_WORDS,
  NOTE_PHRASES,
} from "./constants";
import { escaped, straightened, wordCount } from "./speech";

const NOTE_LEAD = "(?:^|[.!?,;:]\\s*|\\bplease\\s+)";

const WORD_START = "(?<![\\p{L}\\p{N}'])";

const NAME_END = "(?![\\p{L}\\p{N}])";

const NOTE_REST_LEAD = /^[\s,:;.\-–—]*(?:(?:that|to)\s+)?/iu;

const BARE_ADDRESS_REST = /^(?:(?:please|that|to)(?![\p{L}\p{N}]))?[\s.,:;!\-–—]*$/iu;

const phrasePattern = (phrase: string) => phrase.split(" ").map(escaped).join("\\s+");

const anyPhrase = (phrases: ReadonlyArray<string>) => phrases.map(phrasePattern).join("|");

const ADDRESSED_PHRASES = anyPhrase(NOTE_PHRASES);

const LEFT_PHRASE = `(?:${anyPhrase(NOTE_LEAVE_VERBS)})\\s+(?:a\\s+)?(?:${anyPhrase(NOTE_LEAVE_NOUNS)})\\s+for`;

const notePattern = (firstName: string, lastName: Option.Option<string>) => {
  const name = Option.match(lastName, {
    onNone: () => escaped(firstName),
    onSome: (last) => `${escaped(firstName)}\\s+${phrasePattern(last)}`,
  });
  const addressed = `${NOTE_LEAD}(?:a\\s+)?(?:${ADDRESSED_PHRASES})\\s+${name}`;
  const left = `${WORD_START}${LEFT_PHRASE}\\s+${name}`;
  const letKnow = `${WORD_START}${phrasePattern(NOTE_LET_KNOW.before)}\\s+${name}\\s+${phrasePattern(NOTE_LET_KNOW.after)}`;

  return new RegExp(`(?:${addressed}|${left}|${letKnow})${NAME_END}`, "iu");
};

const isNoteBody = (body: string) =>
  wordCount(body) >= NOTE_MIN_WORDS && !String.trim(body).endsWith("?");

export interface ParseNoteOptions {
  readonly text: string;
  readonly firstName: string;
  readonly lastName?: string;
}

const spokenName = (name: string) => String.trim(name).split(/\s+/u).join(" ");

const noteAddress = ({ text, firstName, lastName }: ParseNoteOptions) => {
  const spoken = straightened(text);
  const surname = pipe(
    Option.fromNullable(lastName),
    Option.map(spokenName),
    Option.filter(String.isNonEmpty),
  );

  return Option.map(
    Option.fromNullable(notePattern(String.trim(firstName), surname).exec(spoken)),
    (match) => ({
      index: match.index,
      rest: spoken
        .slice(match.index + match[0].length)
        .replace(NOTE_REST_LEAD, "")
        .trim(),
    }),
  );
};

export const parseNote = (options: ParseNoteOptions) =>
  Option.filter(noteAddress(options), ({ rest }) => isNoteBody(rest));

export const parseBareAddress = (options: ParseNoteOptions) =>
  Option.filter(noteAddress(options), ({ rest }) => BARE_ADDRESS_REST.test(rest));

interface Addressee {
  readonly memberId: string;
  readonly index: number;
}

const byIndex = Order.mapInput(Order.number, ({ index }: Addressee) => index);

const firstNameKey = ({ firstName }: CircleMember) => String.trim(firstName).toLowerCase();

export interface FirstAddresseeOptions {
  readonly text: string;
  readonly speaker: Option.Option<string>;
  readonly circleMembers: ReadonlyArray<CircleMember>;
  readonly parse: typeof parseNote;
}

export const firstAddressee = ({ text, speaker, circleMembers, parse }: FirstAddresseeOptions) => {
  const addressable = Array.filter(
    circleMembers,
    ({ memberId, firstName }) =>
      !Option.contains(speaker, memberId) &&
      String.trim(firstName).length >= MENTION_MIN_NAME_LENGTH,
  );
  const byFirstName = Array.groupBy(addressable, firstNameKey);
  const noteFor = (member: CircleMember) =>
    (byFirstName[firstNameKey(member)]?.length ?? 0) > 1
      ? Option.flatMap(Option.fromNullable(member.lastName), (lastName) =>
          parse({ text, firstName: member.firstName, lastName }),
        )
      : parse({ text, firstName: member.firstName });

  return pipe(
    addressable,
    Array.filterMap((member) =>
      Option.map(noteFor(member), ({ index }): Addressee => ({ memberId: member.memberId, index })),
    ),
    Array.sort(byIndex),
    Array.head,
  );
};

const newestSeqFirst = Order.reverse(
  Order.mapInput(Order.number, ({ seq }: LiveTranscriptSegment) => seq),
);

const spokenText = (lines: ReadonlyArray<Pick<LiveTranscriptSegment, "text">>) =>
  pipe(
    lines,
    Array.map(({ text }) => String.trim(text)),
    Array.filter(String.isNonEmpty),
    Array.join(" "),
  );

interface SpokenRun {
  readonly lines: ReadonlyArray<LiveTranscriptSegment>;
  readonly nextStartMs: number;
  readonly open: boolean;
}

export interface HeldNoteOptions {
  readonly segment: LiveTranscriptSegment;
  readonly earlier: ReadonlyArray<LiveTranscriptSegment>;
  readonly speaker: Option.Option<string>;
  readonly circleMembers: ReadonlyArray<CircleMember>;
}

export const heldNote = ({ segment, earlier, speaker, circleMembers }: HeldNoteOptions) => {
  const start: SpokenRun = { lines: [], nextStartMs: segment.startMs, open: true };
  const spokenBefore = pipe(
    earlier,
    Array.filter(
      ({ final, participantIdentity, seq }) =>
        final && participantIdentity === segment.participantIdentity && seq < segment.seq,
    ),
    Array.sort(newestSeqFirst),
  );
  const run = Array.reduce(
    spokenBefore,
    start,
    (state, line): SpokenRun =>
      state.open &&
      state.lines.length < NOTE_CONTINUATION_LINES &&
      state.nextStartMs - line.endMs <= NOTE_CONTINUATION_GAP_MS
        ? { lines: Array.prepend(state.lines, line), nextStartMs: line.startMs, open: true }
        : { ...state, open: false },
  ).lines;

  return pipe(
    Array.findLast(run, (address, index) =>
      Option.map(
        firstAddressee({ text: address.text, speaker, circleMembers, parse: parseBareAddress }),
        ({ memberId }) => ({ address, memberId, held: Array.drop(run, index + 1) }),
      ),
    ),
    Option.filter(
      ({ held }) =>
        wordCount(spokenText(held)) < NOTE_MIN_WORDS &&
        isNoteBody(spokenText(Array.append(held, segment))),
    ),
    Option.map(({ address, memberId, held }) => ({
      line: { ...address, text: spokenText([address, ...held, segment]) },
      memberId,
    })),
  );
};
