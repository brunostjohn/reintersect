import { Array, Console, Effect } from "effect";
import { evaluateDecisionCompositionCorpus } from "#evals/decisions/composition/corpus";
import { evaluateDecisionExtractionCorpus } from "#evals/decisions/extraction/corpus";

const printJson = (value: unknown) => Console.log(JSON.stringify(value, null, 2));

export const extractionCorpusSummary = (directory: string) =>
  evaluateDecisionExtractionCorpus(directory).pipe(
    Effect.map((corpus) => ({
      summary: corpus.summary,
      results: Array.map(corpus.results, (result) =>
        result.status === "completed"
          ? {
              fixture: result.fixture,
              elapsedMs: result.elapsedMs,
              status: result.status,
              repaired: result.repair !== null,
              usage: result.usage,
              passed: result.evaluation.passed,
              total: result.evaluation.total,
              criticalPassed: result.evaluation.criticalPassed,
              criticalTotal: result.evaluation.criticalTotal,
              fixturePassed: result.evaluation.fixturePassed,
              failedAssertions: Array.filter(
                result.evaluation.assertions,
                (assertion) => !assertion.passed,
              ),
            }
          : {
              fixture: result.fixture,
              elapsedMs: result.elapsedMs,
              status: result.status,
              usage: result.status === "failed" ? null : result.usage,
              passed: result.evaluation.passed,
              total: result.evaluation.total,
              criticalPassed: result.evaluation.criticalPassed,
              criticalTotal: result.evaluation.criticalTotal,
              fixturePassed: result.evaluation.fixturePassed,
              error:
                result.status === "failed"
                  ? result.error
                  : {
                      initial: result.initialError,
                      repair: String(result.repair.error),
                    },
            },
      ),
    })),
    Effect.flatMap(printJson),
  );

export const compositionCorpusSummary = (directory: string) =>
  evaluateDecisionCompositionCorpus(directory).pipe(
    Effect.map((corpus) => ({
      summary: corpus.summary,
      results: Array.map(corpus.results, (result) =>
        result.status === "completed"
          ? {
              fixture: result.fixture,
              elapsedMs: result.elapsedMs,
              status: result.status,
              repaired: result.repair !== null,
              repairValidationError: result.repair?.validationError ?? null,
              usage: result.usage,
              composition: result.composition,
              passed: result.evaluation.passed,
              total: result.evaluation.total,
              diagnostics: result.evaluation.diagnostics,
              failedAssertions: Array.filter(
                result.evaluation.assertions,
                (assertion) => !assertion.passed,
              ),
            }
          : {
              fixture: result.fixture,
              elapsedMs: result.elapsedMs,
              status: result.status,
              usage: result.status === "failed" ? null : result.usage,
              error:
                result.status === "failed"
                  ? result.error
                  : {
                      initial: result.initialError,
                      repair: result.repair.error,
                    },
            },
      ),
    })),
    Effect.flatMap(printJson),
  );
