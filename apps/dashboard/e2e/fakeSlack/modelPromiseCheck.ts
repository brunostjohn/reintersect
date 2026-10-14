import { COMPLETION, normalizedText, PROMISE_CHANGE } from "@reintersect/chat-structuring/acts";
import { Array, Either, Option, pipe, Schema } from "effect";
import { dueIn, type FakeDue, promisedText, releases, takesBack } from "./modelPromiseText";
import {
  allCaptures,
  captures,
  FAKE_CONFIDENCE,
  type FakeAnswer,
  linesWith,
  withoutRepair,
} from "./modelText";

const MESSAGES_HEADING = /^Messages, oldest first.*\n(?<lines>[\s\S]*)$/m;

const MADE_BY_LINE = /^- made by (?<parties>.*)$/m;

const PARTY_ID = /\((?<id>[^()]+)\)(?= to |,|$)/g;

const STORED_LINE = /^- stored as: "(?<text>.*)"$/m;

const CHECK_LINE =
  /^(?<mark>PROMISE )?\[(?<id>[^\]]+)\] \w{3} (?<date>\d{4}-\d{2}-\d{2}) \d{2}:\d{2} .+? \((?<authorId>[^()]+)\)(?: \(reply to [^()]+\))?: (?<text>.*)$/;

const RECEIVED = /\b(?:got it|received|have it now)\b/;

const CheckLine = Schema.Struct({
  mark: Schema.optional(Schema.String),
  id: Schema.String,
  date: Schema.String,
  authorId: Schema.String,
  text: Schema.String,
});

type CheckLine = typeof CheckLine.Type;

interface Parties {
  readonly ownerId: string;
  readonly counterpartIds: ReadonlyArray<string>;
  readonly stored: Option.Option<string>;
}

interface Verdict {
  readonly verdict: "stands" | "moved" | "closed" | "done";
  readonly evidenceMessageId: string | null;
  readonly text: string | null;
  readonly due: FakeDue | null;
  readonly kind: null;
  readonly confidence: number;
}

const STANDS: Verdict = {
  verdict: "stands",
  evidenceMessageId: null,
  text: null,
  due: null,
  kind: null,
  confidence: FAKE_CONFIDENCE,
};

const ended = (verdict: "done" | "closed", { id }: CheckLine): Verdict => ({
  ...STANDS,
  verdict,
  evidenceMessageId: id,
});

const ownerVerdict = (line: CheckLine, { stored }: Parties) => {
  const normalized = normalizedText(line.text);
  const moved = pipe(
    Option.filter(dueIn(line.text, line.date), () => PROMISE_CHANGE.test(normalized)),
    Option.map(
      (due): Verdict => ({
        ...STANDS,
        verdict: "moved",
        evidenceMessageId: line.id,
        text: Option.getOrElse(stored, () => promisedText(line.text)),
        due,
      }),
    ),
  );

  return pipe(
    Option.liftPredicate(ended("done", line), () => COMPLETION.test(normalized)),
    Option.orElse(() => moved),
    Option.orElse(() => Option.liftPredicate(ended("closed", line), () => takesBack(line.text))),
  );
};

const counterpartVerdict = (line: CheckLine) =>
  pipe(
    Option.liftPredicate(ended("done", line), () => RECEIVED.test(normalizedText(line.text))),
    Option.orElse(() => Option.liftPredicate(ended("closed", line), () => releases(line.text))),
  );

const verdictOn = (parties: Parties) => (line: CheckLine) => {
  if (line.authorId === parties.ownerId) return ownerVerdict(line, parties);

  return Array.contains(parties.counterpartIds, line.authorId)
    ? counterpartVerdict(line)
    : Option.none<Verdict>();
};

const partiesOf = (prompt: string) =>
  pipe(
    captures(MADE_BY_LINE, Schema.Struct({ parties: Schema.String }))(prompt),
    Option.map(({ parties }) =>
      Array.map(
        allCaptures(PARTY_ID, Schema.Struct({ id: Schema.String }))(parties),
        ({ id }) => id,
      ),
    ),
    Option.filter(Array.isNonEmptyArray),
    Option.map(
      ([ownerId, ...counterpartIds]): Parties => ({
        ownerId,
        counterpartIds,
        stored: Option.map(
          captures(STORED_LINE, Schema.Struct({ text: Schema.String }))(prompt),
          ({ text }) => text,
        ),
      }),
    ),
  );

const laterLines = (prompt: string) =>
  pipe(
    captures(MESSAGES_HEADING, Schema.Struct({ lines: Schema.String }))(prompt),
    Option.map(({ lines }) => linesWith(captures(CHECK_LINE, CheckLine))(lines)),
    Option.filter(Array.isNonEmptyArray),
    Option.map((lines) =>
      Option.match(
        Array.findFirstIndex(lines, ({ mark }) => mark !== undefined),
        {
          onNone: () => Array.empty<CheckLine>(),
          onSome: (index) => Array.drop(lines, index + 1),
        },
      ),
    ),
  );

export const promiseCheckAnswer = (rawPrompt: string): FakeAnswer => {
  const prompt = withoutRepair(rawPrompt);

  return pipe(
    Option.all({ parties: partiesOf(prompt), later: laterLines(prompt) }),
    Either.fromOption(() => 'no "- made by" line or no lines under "Messages, oldest first"'),
    Either.map(({ parties, later }) =>
      pipe(
        Array.findFirst(Array.reverse(later), verdictOn(parties)),
        Option.getOrElse(() => STANDS),
      ),
    ),
  );
};
