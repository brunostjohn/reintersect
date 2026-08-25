import type { ReasoningEffort } from "#ai";
import type { DecisionEvalFixture } from "#evals/decisions/extraction/types";
import { EXTRACTION_PROMPT_VERSION } from "@reintersect/decisions";
import { Array, ConfigProvider, Effect, Schema } from "effect";
import {
  DECISION_MODEL_RETRY_POLICY_VERSION,
  decisionExtractionModelMetadata,
} from "#decisions/model";
import { evalCorpusConcurrency } from "#evals/corpus";
import {
  decisionEvalCorpusHash,
  readDecisionEvalFixtures,
} from "#evals/decisions/extraction/fixtureBundles";
import { decisionJudgeModelMetadata, JUDGE_PROMPT_VERSION } from "#evals/decisions/graph/judge";
import {
  DECISION_EVAL_PROFILES,
  type DecisionEvalProfile,
  type DecisionEvalProfileName,
  missingDecisionEvalProfileSelectors,
  resolveDecisionEvalProfile,
} from "#evals/decisions/runs/profiles";
import {
  DECISION_EVAL_METRICS_VERSION,
  DECISION_EXTRACTION_SCHEMA_VERSION,
} from "#evals/decisions/versions";

export class DecisionEvalProfileRunError extends Schema.TaggedError<DecisionEvalProfileRunError>()(
  "DecisionEvalProfileRunError",
  { message: Schema.String },
) {}

export interface DecisionEvalProfileRunMetadata {
  readonly mode: "fresh";
  readonly profile: DecisionEvalProfileName;
  readonly selectedFixtureNames: readonly string[];
  readonly corpusHash: string;
  readonly concurrency: number;
  readonly metricVersion: string;
  readonly extractionSchemaVersion: string;
  readonly retryPolicyVersion: string;
  readonly runCount: number;
  readonly graphGrading: boolean;
  readonly extractionPromptVersion: string;
  readonly extractionModel: string;
  readonly extractionReasoningEffort: ReasoningEffort;
  readonly judgePromptVersion: string | null;
  readonly judgeModel: string | null;
  readonly judgeReasoningEffort: ReasoningEffort | null;
}

export interface DecisionEvalProfileExecutionOptions {
  readonly directory: string;
  readonly fixtures: readonly DecisionEvalFixture[];
  readonly profile: DecisionEvalProfile;
}

interface RunDecisionEvalProfileOptions<A extends Record<string, unknown>, E, R> {
  readonly directory: string;
  readonly profile: string;
  readonly onlyFlagPresent: boolean;
  readonly execute: (options: DecisionEvalProfileExecutionOptions) => Effect.Effect<A, E, R>;
}

const profileSelectors = (profile: DecisionEvalProfile) =>
  profile.selectors === null ? Array.empty<string>() : profile.selectors;

export const readDecisionEvalProfileFixtures = Effect.fn("evals.decisions.readProfileFixtures")(
  function* ({ directory, profile }: { directory: string; profile: DecisionEvalProfile }) {
    const selectors = profileSelectors(profile);
    const fixtures = yield* readDecisionEvalFixtures(directory).pipe(
      Effect.withConfigProvider(
        ConfigProvider.fromMap(new Map([["DECISION_EVAL_ONLY", Array.join(selectors, ",")]])),
      ),
    );
    const fixtureNames = Array.map(fixtures, ({ name }) => name);
    const missingSelectors = missingDecisionEvalProfileSelectors(profile, fixtureNames);

    if (Array.isNonEmptyReadonlyArray(missingSelectors)) {
      return yield* new DecisionEvalProfileRunError({
        message: `Profile ${profile.name} is missing fixtures for selectors: ${Array.join(missingSelectors, ", ")}`,
      });
    }

    return fixtures;
  },
);

export const runDecisionEvalProfile = Effect.fn("evals.decisions.runProfile")(function* <
  A extends Record<string, unknown>,
  E,
  R,
>({
  directory,
  profile: profileName,
  onlyFlagPresent,
  execute,
}: RunDecisionEvalProfileOptions<A, E, R>) {
  if (onlyFlagPresent) {
    return yield* new DecisionEvalProfileRunError({
      message: `Named profile ${profileName} cannot be combined with --only`,
    });
  }

  const profile = yield* resolveDecisionEvalProfile(profileName);
  const fixtures = yield* readDecisionEvalProfileFixtures({ directory, profile });
  const extractionMetadata = yield* decisionExtractionModelMetadata;
  const judgeMetadata = profile.graded ? yield* decisionJudgeModelMetadata : null;
  const concurrency = yield* evalCorpusConcurrency;
  const execution = yield* execute({ directory, fixtures, profile });

  return {
    ...execution,
    mode: "fresh" as const,
    profile: profile.name,
    selectedFixtureNames: Array.map(fixtures, ({ name }) => name),
    corpusHash: decisionEvalCorpusHash(fixtures),
    concurrency,
    metricVersion: DECISION_EVAL_METRICS_VERSION,
    extractionSchemaVersion: DECISION_EXTRACTION_SCHEMA_VERSION,
    retryPolicyVersion: DECISION_MODEL_RETRY_POLICY_VERSION,
    runCount: profile.runs,
    graphGrading: profile.graded,
    extractionPromptVersion: EXTRACTION_PROMPT_VERSION,
    extractionModel: extractionMetadata.model,
    extractionReasoningEffort: extractionMetadata.reasoningEffort,
    judgePromptVersion: profile.graded ? JUDGE_PROMPT_VERSION : null,
    judgeModel: judgeMetadata?.model ?? null,
    judgeReasoningEffort: judgeMetadata?.reasoningEffort ?? null,
  } satisfies DecisionEvalProfileRunMetadata & A;
});

export { DECISION_EVAL_PROFILES };
