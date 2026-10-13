import type { OpenRouterClient } from "@effect/ai-openrouter";
import type { FileSystem, Path } from "@effect/platform";
import type { AiObservability } from "@reintersect/effect/services";
import type { MemoryEvalFixture } from "#evals/memory/extraction/types";
import { Array, Console, Effect, Option, Schema } from "effect";
import { recordMemoryBaseline } from "#evals/memory/artifacts/baselineRecord";
import { rejudgeMemoryExtractionRun } from "#evals/memory/artifacts/rejudge";
import { replayMemoryExtractionRun } from "#evals/memory/artifacts/replay";
import { rescoreMemoryExtractionRun } from "#evals/memory/artifacts/rescore";
import { memoryBenchCommandWithoutModel } from "#evals/memory/commands/benchCommands";
import {
  PRODUCTION_EVAL_USAGE,
  productionCommandWithModel,
  productionCommandWithoutModel,
} from "#evals/memory/commands/productionCommands";
import { failedMemoryEvaluation } from "#evals/memory/extraction/assertions";
import {
  evaluateMemoryExtractionCorpus,
  memoryExtractionCorpusSummary,
} from "#evals/memory/extraction/corpus";
import {
  memoryEvalCorpusHash,
  readMemoryEvalFixtureDirectory,
  readMemoryEvalFixtures,
} from "#evals/memory/extraction/fixtureBundles";
import { evaluateMemoryExtractionCorpusGraded } from "#evals/memory/extraction/gradedCorpus";
import { coreGoldMemories, goldEntities, requiredGoldMemories } from "#evals/memory/judge/gold";
import { executeMemoryExtractionFixture } from "#evals/memory/pipeline/evaluate";
import { makeMemoryEvalModelCallBudget } from "#evals/memory/runs/modelCallBudget";
import { evaluateMemoryCorpusRuns } from "#evals/memory/runs/multiRun";
import { makeEvalProgress } from "#evals/progress";

export { memoryCommandWithBenchmark } from "#evals/memory/commands/benchCommands";

export const MEMORY_EVAL_USAGE = `memory: validate <directory> | replay <run.json> <directory> | rescore <run.json> <judge.json> <directory> | extract <fixtureDirectory> | extract-corpus|extract-corpus-graded|extract-corpus-summary <directory> | extract-corpus-runs <directory> <runs> | rejudge <run.json> <directory> | record-baseline <directory> <codeRevision> | bench-fetch <benchmark> --out=<dataDir> | bench-run <benchmark> <dataDir> --out=<dir> --tier=smoke|standard [--route=openrouter:<model>:<effort>|subscription:<provider>:<model>:<effort>] [--only=<caseIdPrefixes>] [--limit=<k>] [--cap=<usd>] [--concurrency=<1..16>] | bench-report <outDir> [--benchmark=<name>] | bench-gate <outDir> [--cases=<k>] | bench-compare <baselineDir> <candidateDir> [--benchmark=<name>] | ${PRODUCTION_EVAL_USAGE}`;

const printJson = (value: unknown) => Console.log(JSON.stringify(value, null, 2));

const parseRunCount = Schema.decodeUnknownOption(
  Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, 20)),
);

const validationReport = (fixture: MemoryEvalFixture) => {
  const evaluation = failedMemoryEvaluation(fixture);

  return {
    fixture: fixture.name,
    sourceKind: fixture.source.mode.sourceKind,
    personalExtraction: fixture.source.mode.personalExtraction,
    currentDate: fixture.source.currentDate,
    people: fixture.source.people.length,
    circles: fixture.source.circles.length,
    repositories: fixture.source.repositories.length,
    existingMemories: fixture.source.existingMemories.length,
    newMessages: fixture.source.newMessages.length,
    repositoryEvidence: Array.filter(
      fixture.source.newMessages,
      (message) => message.evidenceFor === "repository",
    ).length,
    contextMessages: Array.filter(fixture.source.newMessages, (message) => message.context).length,
    goldMemories: fixture.gold.memories.length,
    requiredGoldMemories: requiredGoldMemories(fixture.gold).length,
    goldEntities: goldEntities(fixture.gold.memories).length,
    goldRelations: fixture.gold.relations.length,
    coreGold: coreGoldMemories(fixture.gold).length,
    critical: fixture.expectation.critical,
    memoryBand: [fixture.expectation.minMemories, fixture.expectation.maxMemories],
    deterministicAssertions: evaluation.total,
    criticalAssertions: evaluation.criticalTotal,
  };
};

const validateMemoryCorpus = (directory: string) =>
  readMemoryEvalFixtures(directory).pipe(
    Effect.map((fixtures) => {
      const reports = Array.map(fixtures, validationReport);
      const sum = (read: (report: (typeof reports)[number]) => number) =>
        Array.reduce(reports, 0, (total, report) => total + read(report));

      return {
        mode: "validate" as const,
        directory,
        corpusHash: memoryEvalCorpusHash(fixtures),
        diagnostic: { modelCalls: 0 as const },
        summary: {
          fixtures: reports.length,
          criticalFixtures: Array.filter(reports, (report) => report.critical).length,
          requiredGoldMemories: sum((report) => report.requiredGoldMemories),
          deterministicAssertions: sum((report) => report.deterministicAssertions),
          criticalAssertions: sum((report) => report.criticalAssertions),
        },
        fixtures: reports,
      };
    }),
  );

export const memoryCommandWithoutModel = (command: string, paths: readonly string[]) => {
  const [first, second, third] = paths;

  if (command === "validate" && first !== undefined) {
    return Option.some(validateMemoryCorpus(first).pipe(Effect.flatMap(printJson)));
  }
  if (command === "replay" && first !== undefined && second !== undefined) {
    return Option.some(
      replayMemoryExtractionRun({ runPath: first, directory: second }).pipe(
        Effect.flatMap(printJson),
      ),
    );
  }
  if (command === "rescore" && first !== undefined && second !== undefined && third !== undefined) {
    return Option.some(
      rescoreMemoryExtractionRun({
        runPath: first,
        judgePath: second,
        directory: third,
      }).pipe(Effect.flatMap(printJson)),
    );
  }

  return Option.orElse(memoryBenchCommandWithoutModel(command, paths), () =>
    productionCommandWithoutModel(command, paths),
  );
};

const extractSingleFixture = (fixtureDirectory: string) =>
  Effect.gen(function* () {
    const fixture = yield* readMemoryEvalFixtureDirectory(fixtureDirectory);
    const budget = yield* makeMemoryEvalModelCallBudget();
    const progress = yield* makeEvalProgress("extract", 1);

    return yield* executeMemoryExtractionFixture({ fixture, budget, progress });
  }).pipe(Effect.flatMap(printJson));

const memoryFixtureCommandWithModel = (
  command: string,
  paths: readonly string[],
): Option.Option<
  Effect.Effect<
    void,
    unknown,
    AiObservability | FileSystem.FileSystem | OpenRouterClient.OpenRouterClient | Path.Path
  >
> => {
  const [first, second] = paths;

  if (first === undefined) {
    return Option.none();
  }
  switch (command) {
    case "extract":
      return Option.some(extractSingleFixture(first));
    case "extract-corpus":
      return Option.some(evaluateMemoryExtractionCorpus(first).pipe(Effect.flatMap(printJson)));
    case "extract-corpus-graded":
      return Option.some(
        evaluateMemoryExtractionCorpusGraded(first).pipe(Effect.flatMap(printJson)),
      );
    case "extract-corpus-summary":
      return Option.some(memoryExtractionCorpusSummary(first).pipe(Effect.flatMap(printJson)));
    case "extract-corpus-runs":
      return Option.map(parseRunCount(second), (runs) =>
        evaluateMemoryCorpusRuns({ directory: first, runs }).pipe(Effect.flatMap(printJson)),
      );
    case "rejudge":
      return second === undefined
        ? Option.none()
        : Option.some(
            rejudgeMemoryExtractionRun({ runPath: first, directory: second }).pipe(
              Effect.flatMap(printJson),
            ),
          );
    case "record-baseline":
      return second === undefined
        ? Option.none()
        : Option.some(
            recordMemoryBaseline({ directory: first, codeRevision: second }).pipe(
              Effect.flatMap(printJson),
            ),
          );
    default:
      return Option.none();
  }
};

export const memoryCommandWithModel = (command: string, paths: readonly string[]) => {
  const fixtureCommand = memoryFixtureCommandWithModel(command, paths);

  return Option.isSome(fixtureCommand)
    ? fixtureCommand
    : productionCommandWithModel(command, paths);
};
