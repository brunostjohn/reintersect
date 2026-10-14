import { COMMITMENT, normalizedText, PROMISE_CHANGE } from "@reintersect/chat-structuring/acts";
import { Array, Either, Option, pipe, Schema, String } from "effect";
import { dueIn, type FakeDue, promisedText, releases, takesBack } from "./modelPromiseText";
import {
  allCaptures,
  captures,
  FAKE_CONFIDENCE,
  type FakeAnswer,
  linesWith,
  textAfter,
  textBefore,
  withoutRepair,
} from "./modelText";

const PEOPLE_MARKER = "\nPeople:\n";

const CONTEXT_MARKER = "  context:\n";

const MESSAGE_MARKER = "  message:\n";

const TARGET_HEADING = /^Target \d+$/m;

const PERSON_LINE = /^- .+ \((?<id>[^()]+)\), time zone \S+$/gm;

const OPEN_PROMISE_LINE = /^- (?<alias>P\d+): .*?: "(?<text>.*)", (?:no due date|due .*)$/gm;

const MESSAGE_LINE =
  /^ {2}\[(?<id>[^\]]+)\] \w{3} (?<date>\d{4}-\d{2}-\d{2}) \d{2}:\d{2} .+? \((?<authorId>[^()]+)\): (?<text>.*)$/;

const CAN_CHANGE_LINE = /^ {2}can change: (?<aliases>.*)$/m;

const CAN_RELEASE_LINE = /^ {2}can release: (?<aliases>.*)$/m;

const CAN_LINES = /\n {2}can (?:change|release): /;

const Person = Schema.Struct({ id: Schema.String });

const OpenPromise = Schema.Struct({ alias: Schema.String, text: Schema.String });

const PromiseLine = Schema.Struct({
  id: Schema.String,
  date: Schema.String,
  authorId: Schema.String,
  text: Schema.String,
});

const Aliases = Schema.Struct({ aliases: Schema.String });

type PromiseLine = typeof PromiseLine.Type;

type OpenPromise = typeof OpenPromise.Type;

interface PromiseTarget {
  readonly context: ReadonlyArray<PromiseLine>;
  readonly message: PromiseLine;
  readonly canChange: ReadonlyArray<string>;
  readonly canRelease: ReadonlyArray<string>;
}

interface FoundPromise {
  readonly key: string;
  readonly messageId: string;
  readonly ownerId: string;
  readonly counterpartIds: ReadonlyArray<string>;
  readonly text: string;
  readonly due: FakeDue | null;
  readonly confidence: number;
  readonly replaces: string | null;
}

interface Withdrawal {
  readonly messageId: string;
  readonly promise: string;
  readonly confidence: number;
}

interface Extraction {
  readonly promises: ReadonlyArray<FoundPromise>;
  readonly withdrawals: ReadonlyArray<Withdrawal>;
}

const NOTHING_FOUND: Extraction = { promises: [], withdrawals: [] };

const promiseLines = linesWith(captures(MESSAGE_LINE, PromiseLine));

const aliasesOn = (pattern: RegExp, block: string) =>
  pipe(
    captures(pattern, Aliases)(block),
    Option.map(({ aliases }) => Array.filter(aliases.split(", "), String.isNonEmpty)),
    Option.getOrElse(Array.empty<string>),
  );

const targetOf = (block: string) =>
  pipe(
    textAfter(block, MESSAGE_MARKER),
    Option.flatMap((lines) =>
      Array.head(promiseLines((lines.split(CAN_LINES)[0] ?? lines).trimEnd())),
    ),
    Option.map((message) => ({
      context: pipe(
        textAfter(block, CONTEXT_MARKER),
        Option.map((lines) => promiseLines(textBefore(lines, MESSAGE_MARKER).trimEnd())),
        Option.getOrElse(Array.empty<PromiseLine>),
      ),
      message,
      canChange: aliasesOn(CAN_CHANGE_LINE, block),
      canRelease: aliasesOn(CAN_RELEASE_LINE, block),
    })),
  );

const counterpartsOf = (people: ReadonlyArray<string>, { context, message }: PromiseTarget) => {
  const others = Array.filter(people, (id) => id !== message.authorId);

  return others.length === 1
    ? others
    : Array.dedupe(
        Array.filter(
          Array.map(context, ({ authorId }) => authorId),
          (id) => Array.contains(others, id),
        ),
      );
};

interface ReadOptions {
  readonly found: Extraction;
  readonly target: PromiseTarget;
  readonly people: ReadonlyArray<string>;
  readonly open: ReadonlyArray<OpenPromise>;
}

const withdrawn = ({ found, target }: ReadOptions, promise: string) => ({
  ...found,
  withdrawals: Array.append(found.withdrawals, {
    messageId: target.message.id,
    promise,
    confidence: FAKE_CONFIDENCE,
  }),
});

interface PromisedOptions {
  readonly read: ReadOptions;
  readonly due: Option.Option<FakeDue>;
  readonly replaces: Option.Option<string>;
}

const promised = ({ read: { found, target, people, open }, due, replaces }: PromisedOptions) => {
  const stored = Option.flatMap(replaces, (alias) =>
    Array.findFirst(open, (promise) => promise.alias === alias),
  );

  return {
    ...found,
    promises: Array.append(found.promises, {
      key: `N${found.promises.length + 1}`,
      messageId: target.message.id,
      ownerId: target.message.authorId,
      counterpartIds: counterpartsOf(people, target),
      text: Option.match(stored, {
        onNone: () => promisedText(target.message.text),
        onSome: ({ text }) => text,
      }),
      due: Option.getOrNull(due),
      confidence: FAKE_CONFIDENCE,
      replaces: Option.getOrNull(replaces),
    }),
  } satisfies Extraction;
};

const readTarget = (read: ReadOptions) => {
  const { found, target } = read;
  const { text, date } = target.message;
  const normalized = normalizedText(text);
  const due = dueIn(text, date);
  const changeable = Option.filter(Array.head(target.canChange), () =>
    PROMISE_CHANGE.test(normalized),
  );

  if (Option.isSome(changeable) && Option.isSome(due)) {
    return promised({ read, due, replaces: changeable });
  }
  if (Option.isSome(changeable) && takesBack(text)) return withdrawn(read, changeable.value);
  if (Array.isNonEmptyReadonlyArray(target.canRelease) && releases(text)) {
    return withdrawn(read, Array.headNonEmpty(target.canRelease));
  }

  return COMMITMENT.test(normalized) ? promised({ read, due, replaces: Option.none() }) : found;
};

export const promiseAnswer = (rawPrompt: string): FakeAnswer => {
  const prompt = withoutRepair(rawPrompt);
  const [, ...blocks] = prompt.split(TARGET_HEADING);
  const targets = Array.filterMap(blocks, targetOf);
  const people = pipe(
    textAfter(prompt, PEOPLE_MARKER),
    Option.map((block) => allCaptures(PERSON_LINE, Person)(textBefore(block, "\n\n"))),
    Option.getOrElse(Array.empty<typeof Person.Type>),
    Array.map(({ id }) => id),
  );
  const open = allCaptures(OPEN_PROMISE_LINE, OpenPromise)(prompt);

  return pipe(
    Option.liftPredicate(targets, Array.isNonEmptyArray),
    Either.fromOption(() => 'no "Target n" blocks with a message line'),
    Either.map((known) =>
      Array.reduce(known, NOTHING_FOUND, (found, target) =>
        readTarget({ found, target, people, open }),
      ),
    ),
  );
};
