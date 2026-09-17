import type {
  MemoryBenchmarkCase,
  MemoryBenchPerson,
  MemoryBenchSession,
  MemoryBenchTurn,
} from "#evals/memory/bench/types";
import { FileSystem } from "@effect/platform";
import { Array, Effect, Option, Order, ParseResult, pipe, Schema } from "effect";
import { decodeLocomoCases } from "#evals/memory/bench/loaders/locomo";

const CUE_SESSION_ID = "cue";

const TRIGGER_SESSION_ID = "trigger";

const DAY_MS = 86_400_000;

const UTTERANCE_PATTERN = /^([ab])\s*:\s*(.*)$/i;

const TIME_GAP_PATTERN =
  /^(?:about|around|roughly|nearly|almost|over)?\s*([a-z]+|\d+)\s+(days?|weeks?|months?|years?)\s+(?:later|after|on)\b.*$/;

const TIME_GAP_WORDS = new Map<string, number>([
  ["a", 1],
  ["an", 1],
  ["one", 1],
  ["two", 2],
  ["three", 3],
  ["four", 4],
  ["five", 5],
  ["six", 6],
  ["seven", 7],
  ["eight", 8],
  ["nine", 9],
  ["ten", 10],
  ["eleven", 11],
  ["twelve", 12],
  ["several", 3],
  ["few", 3],
  ["couple", 2],
]);

const TIME_GAP_UNIT_DAYS = new Map<string, number>([
  ["day", 1],
  ["days", 1],
  ["week", 7],
  ["weeks", 7],
  ["month", 30],
  ["months", 30],
  ["year", 365],
  ["years", 365],
]);

interface LocomoPlusUtterance {
  readonly speaker: "A" | "B";
  readonly text: string;
}

export const parseLocomoPlusDialogue = (value: string) => {
  const lines = pipe(
    value.split("\n"),
    Array.map((line) => line.trim()),
    Array.filter((line) => line.length > 0),
  );
  const utterances = Array.filterMap(lines, (line) =>
    Option.map(
      Option.fromNullable(UTTERANCE_PATTERN.exec(line)),
      (match) =>
        ({
          speaker: match[1].toLowerCase() === "a" ? "A" : "B",
          text: match[2].trim(),
        }) satisfies LocomoPlusUtterance,
    ),
  );

  if (utterances.length !== lines.length) {
    return Option.none<Array.NonEmptyReadonlyArray<LocomoPlusUtterance>>();
  }

  return Array.isNonEmptyReadonlyArray(utterances)
    ? Option.some(utterances)
    : Option.none<Array.NonEmptyReadonlyArray<LocomoPlusUtterance>>();
};

export const parseLocomoPlusTimeGapDays = (value: string) => {
  const match = TIME_GAP_PATTERN.exec(
    value
      .trim()
      .toLowerCase()
      .replace(/^(a|an)\s+(couple|few)\s+(?:of\s+)?/, "$2 "),
  );
  if (match === null) return Option.none<number>();

  const [, amount, unit] = match;
  const count = /^\d+$/.test(amount)
    ? Option.some(Number(amount))
    : Option.fromNullable(TIME_GAP_WORDS.get(amount));

  return Option.map(
    Option.all([count, Option.fromNullable(TIME_GAP_UNIT_DAYS.get(unit))]),
    ([units, days]) => units * days,
  );
};

const LocomoPlusUtteranceSchema = Schema.Struct({
  speaker: Schema.Literal("A", "B"),
  text: Schema.String,
});

const LocomoPlusDialogueSchema = Schema.transformOrFail(
  Schema.String,
  Schema.NonEmptyArray(LocomoPlusUtteranceSchema),
  {
    strict: true,
    decode: (value, _options, ast) =>
      Option.match(parseLocomoPlusDialogue(value), {
        onNone: () =>
          ParseResult.fail(
            new ParseResult.Type(ast, value, 'expected "A: ..." and "B: ..." dialogue lines'),
          ),
        onSome: ParseResult.succeed,
      }),
    encode: (value, _options, ast) =>
      ParseResult.fail(new ParseResult.Type(ast, value, "locomo-plus dialogue is read only")),
  },
);

const LocomoPlusTimeGapSchema = Schema.transformOrFail(Schema.String, Schema.Number, {
  strict: true,
  decode: (value, _options, ast) =>
    Option.match(parseLocomoPlusTimeGapDays(value), {
      onNone: () =>
        ParseResult.fail(
          new ParseResult.Type(ast, value, 'expected "<count> days|weeks|months later"'),
        ),
      onSome: ParseResult.succeed,
    }),
  encode: (value, _options, ast) =>
    ParseResult.fail(new ParseResult.Type(ast, value, "locomo-plus time gaps are read only")),
});

const LocomoPlusItemSchema = Schema.Struct({
  relation_type: Schema.String,
  cue_dialogue: Schema.String,
  trigger_query: Schema.String,
  time_gap: Schema.String,
});

type LocomoPlusItem = typeof LocomoPlusItemSchema.Type;

const decodeLocomoPlusItems = Schema.decodeUnknown(
  Schema.parseJson(Schema.Array(LocomoPlusItemSchema)),
);

const decodeLocomoPlusDialogue = Schema.decodeUnknown(LocomoPlusDialogueSchema);

const decodeLocomoPlusTimeGapDays = Schema.decodeUnknown(LocomoPlusTimeGapSchema);

const sessionDateOrder = Order.mapInput(Order.number, (session: MemoryBenchSession) =>
  session.date.getTime(),
);

const midpointDate = (sessions: ReadonlyArray<MemoryBenchSession>) =>
  pipe(
    Array.sort(sessions, sessionDateOrder),
    (sorted) => Option.all([Array.head(sorted), Array.last(sorted)]),
    Option.map(
      ([first, last]) => new Date(Math.round((first.date.getTime() + last.date.getTime()) / 2)),
    ),
  );

interface UtteranceSessionOptions {
  readonly date: Date;
  readonly people: ReadonlyArray<MemoryBenchPerson>;
  readonly sessionId: string;
  readonly utterances: ReadonlyArray<LocomoPlusUtterance>;
}

const utteranceSession = ({ date, people, sessionId, utterances }: UtteranceSessionOptions) =>
  ({
    id: sessionId,
    date,
    turns: Array.map(
      utterances,
      (utterance, index) =>
        ({
          id: `${sessionId}:${index + 1}`,
          speaker: utterance.speaker === "A" ? people[0].handle : people[1].handle,
          text: utterance.text,
        }) satisfies MemoryBenchTurn,
    ),
  }) satisfies MemoryBenchSession;

interface LocomoPlusCaseOptions {
  readonly base: MemoryBenchmarkCase;
  readonly index: number;
  readonly item: LocomoPlusItem;
}

const locomoPlusCase = Effect.fn("evals.memory.bench.locomoPlusCase")(function* ({
  base,
  index,
  item,
}: LocomoPlusCaseOptions) {
  const cue = yield* decodeLocomoPlusDialogue(item.cue_dialogue);
  const trigger = yield* decodeLocomoPlusDialogue(item.trigger_query);
  const gapDays = yield* decodeLocomoPlusTimeGapDays(item.time_gap);
  const cueDate = yield* midpointDate(base.sessions);

  const triggerDate = new Date(cueDate.getTime() + gapDays * DAY_MS);
  const cueSession = utteranceSession({
    date: cueDate,
    people: base.people,
    sessionId: CUE_SESSION_ID,
    utterances: cue,
  });
  const triggerSession = utteranceSession({
    date: triggerDate,
    people: base.people,
    sessionId: TRIGGER_SESSION_ID,
    utterances: trigger,
  });
  const caseId = `locomo-plus-${index}`;

  return {
    benchmark: "locomo-plus",
    caseId,
    baseCaseId: base.caseId,
    addedSessionIds: [CUE_SESSION_ID],
    circles: [],
    people: base.people,
    sessions: Array.sort([...base.sessions, cueSession, triggerSession], sessionDateOrder),
    questions: [
      {
        id: `${caseId}-q0`,
        category: "cognitive",
        question: trigger[0].text,
        questionDate: triggerDate,
        answers: Array.empty<string>(),
        rubric: null,
        evidence: {
          sessionIds: [CUE_SESSION_ID],
          turnIds: Array.map(cueSession.turns, (turn) => turn.id),
        },
        extra: { relationType: item.relation_type, timeGap: item.time_gap },
      },
    ],
  } satisfies MemoryBenchmarkCase;
});

interface DecodeLocomoPlusOptions {
  readonly locomoPlusRaw: string;
  readonly locomoRaw: string;
}

export const decodeLocomoPlusCases = Effect.fn("evals.memory.bench.decodeLocomoPlus")(function* ({
  locomoPlusRaw,
  locomoRaw,
}: DecodeLocomoPlusOptions) {
  const bases = yield* decodeLocomoCases(locomoRaw);
  const items = yield* decodeLocomoPlusItems(locomoPlusRaw);

  return yield* Effect.forEach(items, (item, index) =>
    Effect.flatMap(Array.get(bases, index % bases.length), (base) =>
      locomoPlusCase({ base, index, item }),
    ),
  );
});

interface LoadLocomoPlusOptions {
  readonly locomoPath: string;
  readonly locomoPlusPath: string;
}

export const loadLocomoPlusCases = Effect.fn("evals.memory.bench.loadLocomoPlus")(function* ({
  locomoPath,
  locomoPlusPath,
}: LoadLocomoPlusOptions) {
  const fileSystem = yield* FileSystem.FileSystem;

  const locomoRaw = yield* fileSystem.readFileString(locomoPath);
  const locomoPlusRaw = yield* fileSystem.readFileString(locomoPlusPath);

  return yield* decodeLocomoPlusCases({ locomoPlusRaw, locomoRaw });
});
