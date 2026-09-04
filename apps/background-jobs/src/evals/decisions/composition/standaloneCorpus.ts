import { Path } from "@effect/platform";
import {
  DecisionCompositionContext,
  DecisionConversationSchema,
  prepareDecisionComposition,
  prepareDecisionConversation,
} from "@reintersect/decisions";
import { Array, Effect, Option, Schema } from "effect";
import { countGenerationAttempts } from "#ai/generationObservability";
import { DECISION_MODEL_RETRY } from "#decisions/model";
import { combineDecisionModelUsage } from "#decisions/modelUsage";
import { EvalCorpusError, readJsonFixture } from "#evals/corpus";
import { readDecisionCompositionFixtures } from "#evals/decisions/composition/corpus";
import { mapDecisionConversationIdentifiers } from "#evals/decisions/extraction/identifierMapping";
import { JUDGE_PROMPT_VERSION, judgeStandaloneQuestion } from "#evals/decisions/graph/judge";
import {
  evaluateDecisionRender,
  evaluatePreparedDecisionComposition,
} from "#evals/decisions/pipeline/evaluate";
import { withEvalCaseTrace } from "#evals/observability";

const StandaloneQuestionSchema = Schema.Struct({
  question: Schema.String.pipe(Schema.nonEmptyString()),
  requiredConcepts: Schema.Array(Schema.String.pipe(Schema.nonEmptyString())).pipe(
    Schema.minItems(1),
  ),
  forbiddenConcepts: Schema.optionalWith(
    Schema.Array(Schema.String.pipe(Schema.nonEmptyString())),
    {
      default: () => [],
    },
  ),
});

export const StandaloneQuestionsSchema = Schema.Record({
  key: Schema.String,
  value: Schema.Array(StandaloneQuestionSchema).pipe(Schema.minItems(1)),
});

export const evaluateDecisionStandaloneCorpus = Effect.fn("evals.decisions.standalone.corpus")(
  function* (directory: string) {
    const path = yield* Path.Path;

    const questionsByFixture = yield* readJsonFixture(
      path.join(directory, "standaloneQuestions.json"),
      StandaloneQuestionsSchema,
    );
    const fixtures = yield* readDecisionCompositionFixtures(directory);
    const results = yield* Effect.forEach(fixtures, ({ name, extraction }) =>
      Effect.gen(function* () {
        const questions = questionsByFixture[name];
        if (questions === undefined) {
          return yield* new EvalCorpusError({
            message: `Missing standalone questions for ${name}`,
          });
        }

        const conversation = yield* readJsonFixture(
          path.join(directory, "../extraction", path.basename(name, ".json"), "conversation.json"),
          DecisionConversationSchema,
        );
        const preparedConversation = yield* prepareDecisionConversation(
          mapDecisionConversationIdentifiers({ name, conversation }),
        );
        const preparedComposition = prepareDecisionComposition(extraction, preparedConversation);
        const composed = yield* evaluatePreparedDecisionComposition.pipe(
          Effect.provideService(DecisionCompositionContext, preparedComposition),
        );
        const artifact = yield* evaluateDecisionRender({
          composition: composed.composition,
          preparedComposition,
          preparedConversation,
        });
        const verdicts = yield* Effect.forEach(
          questions,
          (item) =>
            judgeStandaloneQuestion({
              record: artifact.documentText,
              question: item.question,
              requiredConcepts: item.requiredConcepts,
              forbiddenConcepts: item.forbiddenConcepts,
            }).pipe(
              Effect.retry(DECISION_MODEL_RETRY),
              countGenerationAttempts,
              Effect.map((judged) => ({
                question: item.question,
                passed:
                  judged.verdict.answerable &&
                  judged.verdict.missingConcepts.length === 0 &&
                  judged.verdict.forbiddenPresent.length === 0,
                verdict: judged.verdict,
                judgePromptVersion: judged.promptVersion,
                judgeReasoningEffort: judged.reasoningEffort,
                judgeUsage: judged.usage,
              })),
            ),
          { concurrency: 4 },
        );

        return {
          fixture: name,
          compositionModel: composed.model,
          compositionPromptVersion: composed.promptVersion,
          compositionReasoningEffort: composed.reasoningEffort,
          compositionUsage: composed.usage,
          documentText: artifact.documentText,
          questions: verdicts,
          passed: Array.filter(verdicts, (item) => item.passed).length,
          total: verdicts.length,
        };
      }).pipe(withEvalCaseTrace(name)),
    );

    const passed = Array.reduce(results, 0, (count, result) => count + result.passed);
    const total = Array.reduce(results, 0, (count, result) => count + result.total);

    return {
      summary: {
        fixtures: results.length,
        questionsPassed: passed,
        questionsTotal: total,
        standaloneRecall: total === 0 ? 0 : passed / total,
        compositionPromptVersion: Option.getOrNull(
          Array.head(Array.map(results, (result) => result.compositionPromptVersion)),
        ),
        compositionReasoningEffort: Option.getOrNull(
          Array.head(Array.map(results, (result) => result.compositionReasoningEffort)),
        ),
        judgePromptVersion: JUDGE_PROMPT_VERSION,
        judgeReasoningEffort: Option.getOrNull(
          Array.head(
            Array.flatMap(results, (result) =>
              Array.map(result.questions, (question) => question.judgeReasoningEffort),
            ),
          ),
        ),
        compositionUsage: combineDecisionModelUsage(
          Array.map(results, (result) => result.compositionUsage),
        ),
        judgeUsage: combineDecisionModelUsage(
          Array.flatMap(results, (result) => Array.map(result.questions, (q) => q.judgeUsage)),
        ),
      },
      results,
    };
  },
);
