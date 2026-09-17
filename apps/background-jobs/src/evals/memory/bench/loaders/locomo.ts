import type {
  MemoryBenchmarkCase,
  MemoryBenchPerson,
  MemoryBenchSession,
  MemoryBenchTurn,
} from "#evals/memory/bench/types";
import { FileSystem } from "@effect/platform";
import { Array, Effect, Option, Order, ParseResult, pipe, Schema } from "effect";

const LOCOMO_MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
] as const;

const LOCOMO_SESSION_DATE_PATTERN =
  /^(\d{1,2}):(\d{2})\s*(am|pm)\s+on\s+(\d{1,2})\s+([a-z]+),?\s+(\d{4})$/;

const LOCOMO_SESSION_KEY_PATTERN = /^session_(\d+)$/;

const LOCOMO_EVIDENCE_PATTERN = /^d(\d+):/i;

const LOCOMO_CATEGORY_NAMES = {
  1: "multi-hop",
  2: "temporal",
  3: "open-domain",
  4: "single-hop",
  5: "adversarial",
} as const;

export const parseLocomoSessionDate = (value: string) => {
  const match = LOCOMO_SESSION_DATE_PATTERN.exec(value.trim().toLowerCase());
  if (match === null) return Option.none<Date>();

  const [, hour, minute, meridiem, day, month, year] = match;
  const monthIndex = Array.findFirstIndex(LOCOMO_MONTHS, (name) => name === month);
  const hours = (Number(hour) % 12) + (meridiem === "pm" ? 12 : 0);

  return Option.map(
    monthIndex,
    (index) => new Date(Date.UTC(Number(year), index, Number(day), hours, Number(minute))),
  );
};

const LocomoSessionDateSchema = Schema.transformOrFail(Schema.String, Schema.ValidDateFromSelf, {
  strict: true,
  decode: (value, _options, ast) =>
    Option.match(parseLocomoSessionDate(value), {
      onNone: () =>
        ParseResult.fail(
          new ParseResult.Type(ast, value, 'expected "h:mm am on D Month, YYYY" session date'),
        ),
      onSome: ParseResult.succeed,
    }),
  encode: (value, _options, ast) =>
    ParseResult.fail(new ParseResult.Type(ast, value, "locomo session dates are read only")),
});

const LocomoTurnSchema = Schema.Struct({
  speaker: Schema.String,
  dia_id: Schema.String,
  text: Schema.String,
  blip_caption: Schema.optional(Schema.NullOr(Schema.String)),
});

const LocomoQuestionSchema = Schema.Struct({
  question: Schema.String,
  answer: Schema.optional(Schema.Union(Schema.String, Schema.Number)),
  adversarial_answer: Schema.optional(Schema.String),
  evidence: Schema.optional(Schema.Array(Schema.String)),
  category: Schema.Literal(1, 2, 3, 4, 5),
});

const LocomoConversationSchema = Schema.Struct(
  { speaker_a: Schema.String, speaker_b: Schema.String },
  Schema.Record({ key: Schema.String, value: Schema.Unknown }),
);

const LocomoSampleSchema = Schema.Struct({
  sample_id: Schema.String,
  conversation: LocomoConversationSchema,
  qa: Schema.Array(LocomoQuestionSchema),
});

type LocomoConversation = typeof LocomoConversationSchema.Type;

type LocomoQuestion = typeof LocomoQuestionSchema.Type;

type LocomoSample = typeof LocomoSampleSchema.Type;

const decodeLocomoSamples = Schema.decodeUnknown(
  Schema.parseJson(Schema.Array(LocomoSampleSchema)),
);

const decodeLocomoTurns = Schema.decodeUnknown(Schema.Array(LocomoTurnSchema));

const decodeLocomoSessionDate = Schema.decodeUnknown(LocomoSessionDateSchema);

const locomoSessionId = (session: number) => `session-${session}`;

const locomoPeople = (conversation: LocomoConversation) =>
  [
    { handle: "m1", name: conversation.speaker_a, role: "person" },
    { handle: "m2", name: conversation.speaker_b, role: "person" },
  ] satisfies ReadonlyArray<MemoryBenchPerson>;

const speakerHandle = (people: ReadonlyArray<MemoryBenchPerson>, speaker: string) =>
  pipe(
    Array.findFirst(
      people,
      (person) => person.name.trim().toLowerCase() === speaker.trim().toLowerCase(),
    ),
    Option.map((person) => person.handle),
    Option.getOrElse(() => speaker),
  );

const locomoTurnText = (turn: typeof LocomoTurnSchema.Type) =>
  turn.blip_caption === undefined || turn.blip_caption === null || turn.blip_caption.length === 0
    ? turn.text
    : `${turn.text} (shared an image: ${turn.blip_caption})`;

interface LocomoSessionOptions {
  readonly conversation: LocomoConversation;
  readonly people: ReadonlyArray<MemoryBenchPerson>;
  readonly session: number;
}

const locomoSession = Effect.fn("evals.memory.bench.locomoSession")(function* ({
  conversation,
  people,
  session,
}: LocomoSessionOptions) {
  const turns = yield* decodeLocomoTurns(conversation[`session_${session}`]);
  const date = yield* decodeLocomoSessionDate(conversation[`session_${session}_date_time`]);

  return {
    id: locomoSessionId(session),
    date,
    turns: Array.map(
      turns,
      (turn) =>
        ({
          id: turn.dia_id,
          speaker: speakerHandle(people, turn.speaker),
          text: locomoTurnText(turn),
        }) satisfies MemoryBenchTurn,
    ),
  } satisfies MemoryBenchSession;
});

const locomoSessionNumbers = (conversation: LocomoConversation) =>
  pipe(
    Object.keys(conversation),
    Array.filterMap((key) =>
      Option.map(Option.fromNullable(LOCOMO_SESSION_KEY_PATTERN.exec(key)), (match) =>
        Number(match[1]),
      ),
    ),
    Array.sort(Order.number),
  );

const locomoEvidence = (evidence: ReadonlyArray<string>) => ({
  sessionIds: pipe(
    evidence,
    Array.filterMap((id) =>
      Option.map(Option.fromNullable(LOCOMO_EVIDENCE_PATTERN.exec(id)), (match) =>
        locomoSessionId(Number(match[1])),
      ),
    ),
    Array.dedupe,
  ),
  turnIds: evidence,
});

const locomoAnswers = (question: LocomoQuestion) => {
  const reference = question.answer ?? question.adversarial_answer;
  if (reference === undefined) return Array.empty<string>();

  const text = String(reference);
  return question.category === 3 ? [text.split(";")[0].trim()] : [text];
};

interface LocomoQuestionOptions {
  readonly caseId: string;
  readonly index: number;
  readonly question: LocomoQuestion;
}

const locomoQuestion = ({ caseId, index, question }: LocomoQuestionOptions) => ({
  id: `${caseId}-q${index}`,
  category: LOCOMO_CATEGORY_NAMES[question.category],
  question: question.question,
  questionDate: null,
  answers: locomoAnswers(question),
  rubric: null,
  evidence: locomoEvidence(question.evidence ?? Array.empty<string>()),
  extra: { categoryId: question.category },
});

const locomoCase = Effect.fn("evals.memory.bench.locomoCase")(function* (sample: LocomoSample) {
  const people = locomoPeople(sample.conversation);
  const sessions = yield* Effect.forEach(locomoSessionNumbers(sample.conversation), (session) =>
    locomoSession({ conversation: sample.conversation, people, session }),
  );
  const caseId = `locomo-${sample.sample_id}`;

  return {
    benchmark: "locomo",
    caseId,
    baseCaseId: null,
    addedSessionIds: Array.empty<string>(),
    circles: [],
    people,
    sessions,
    questions: Array.map(sample.qa, (question, index) =>
      locomoQuestion({ caseId, index, question }),
    ),
  } satisfies MemoryBenchmarkCase;
});

export const decodeLocomoCases = Effect.fn("evals.memory.bench.decodeLocomo")(function* (
  raw: string,
) {
  const samples = yield* decodeLocomoSamples(raw);

  return yield* Effect.forEach(samples, locomoCase);
});

export const loadLocomoCases = Effect.fn("evals.memory.bench.loadLocomo")(function* (path: string) {
  const fileSystem = yield* FileSystem.FileSystem;

  const raw = yield* fileSystem.readFileString(path);

  return yield* decodeLocomoCases(raw);
});
