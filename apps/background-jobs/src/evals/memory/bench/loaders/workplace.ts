import type {
  MemoryBenchmarkCase,
  MemoryBenchPerson,
  MemoryBenchQuestion,
  MemoryBenchSession,
} from "#evals/memory/bench/types";
import { FileSystem } from "@effect/platform";
import { Array, Effect, pipe, Schema } from "effect";

const WorkplaceTurnSchema = Schema.Struct({
  id: Schema.String,
  speaker: Schema.String,
  text: Schema.String,
});

const WorkplaceSessionSchema = Schema.Struct({
  id: Schema.String,
  date: Schema.String,
  turns: Schema.Array(WorkplaceTurnSchema),
});

const WorkplaceQuestionSchema = Schema.Struct({
  id: Schema.String,
  category: Schema.String,
  question: Schema.String,
  answers: Schema.Array(Schema.String),
  evidence: Schema.Array(Schema.String),
  questionDate: Schema.String,
});

const WorkplaceCircleSchema = Schema.Struct({ handle: Schema.String, name: Schema.String });

const WorkplaceCaseSchema = Schema.Struct({
  caseId: Schema.String,
  owner: Schema.Struct({ handle: Schema.String, name: Schema.String }),
  circles: Schema.optionalWith(Schema.Array(WorkplaceCircleSchema), { default: () => [] }),
  sessions: Schema.Array(WorkplaceSessionSchema),
  questions: Schema.Array(WorkplaceQuestionSchema),
});

const WorkplaceCorpusSchema = Schema.Struct({ cases: Schema.Array(WorkplaceCaseSchema) });

type WorkplaceCase = typeof WorkplaceCaseSchema.Type;

const decodeWorkplaceCorpus = Schema.decodeUnknown(Schema.parseJson(WorkplaceCorpusSchema));

const WORKPLACE_ASSISTANT: MemoryBenchPerson = {
  handle: "a1",
  name: "Assistant",
  role: "agent",
};

const EVIDENCE_SEPARATOR = "/";

const benchDate = (date: string) => new Date(`${date}T00:00:00.000Z`);

const workplaceEvidence = (evidence: ReadonlyArray<string>) => {
  const parts = Array.map(evidence, (entry) => entry.split(EVIDENCE_SEPARATOR));

  return {
    sessionIds: pipe(
      parts,
      Array.filterMap((part) => Array.head(part)),
      Array.dedupe,
    ),
    turnIds: Array.filterMap(parts, (part) => Array.last(part)),
  };
};

const workplaceQuestion = (
  caseId: string,
  question: WorkplaceCase["questions"][number],
): MemoryBenchQuestion => ({
  id: `${caseId}-${question.id}`,
  category: question.category,
  question: question.question,
  questionDate: benchDate(question.questionDate),
  answers: question.answers,
  rubric: null,
  evidence: workplaceEvidence(question.evidence),
  extra: {},
});

const workplaceSession = (session: WorkplaceCase["sessions"][number]): MemoryBenchSession => ({
  id: session.id,
  date: benchDate(session.date),
  turns: session.turns,
});

const workplaceCase = (benchCase: WorkplaceCase): MemoryBenchmarkCase => ({
  benchmark: "workplace",
  caseId: benchCase.caseId,
  baseCaseId: null,
  addedSessionIds: Array.empty<string>(),
  circles: benchCase.circles,
  people: [
    { handle: benchCase.owner.handle, name: benchCase.owner.name, role: "person" },
    WORKPLACE_ASSISTANT,
  ],
  sessions: Array.map(benchCase.sessions, workplaceSession),
  questions: Array.map(benchCase.questions, (question) =>
    workplaceQuestion(benchCase.caseId, question),
  ),
});

export const decodeWorkplaceCases = Effect.fn("evals.memory.bench.decodeWorkplace")(function* (
  raw: string,
) {
  const corpus = yield* decodeWorkplaceCorpus(raw);

  return Array.map(corpus.cases, workplaceCase);
});

export const loadWorkplaceCases = Effect.fn("evals.memory.bench.loadWorkplace")(function* (
  path: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;

  const raw = yield* fileSystem.readFileString(path);

  return yield* decodeWorkplaceCases(raw);
});
