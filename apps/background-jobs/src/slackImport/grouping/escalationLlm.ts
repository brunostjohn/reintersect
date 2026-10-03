import type {
  DraftCircle,
  EscalationAnswer,
  EscalationCandidate,
  LlmEscalationOutput,
} from "@reintersect/slack-export/grouping";
import type { ReasoningEffort } from "#ai";
import {
  escalationPrompt,
  GROUPING_PROMPT_VERSION,
  LlmEscalationSchema,
} from "@reintersect/slack-export/grouping";
import { Array, Effect, Match, Number, Option } from "effect";
import { generateObject } from "#ai";
import { makeModelRetrySchedule, withModelRetry } from "#ai/modelResilience";
import {
  SLACK_GROUPING_ESCALATION_BATCH_SIZE,
  SLACK_GROUPING_ESCALATION_DEFAULT_REASONING,
  SLACK_GROUPING_ESCALATION_LLM_CONCURRENCY,
} from "#slackImport/grouping/config";

const CONFIDENT_PLACEMENT = 0.8;

const UNSURE_PLACEMENT = 0.4;

const CONFIDENT_IMPORTANT = 0.85;

const CONFIDENT_UNIMPORTANT = 0.15;

const UNSURE_IMPORTANCE = 0.5;

type LlmEscalationEntry = LlmEscalationOutput["answers"][number];

interface EscalationHandles {
  readonly channelHandles: ReadonlyMap<string, string>;
  readonly circleHandles: ReadonlyMap<string, string>;
}

const withEscalationRetry = withModelRetry(
  makeModelRetrySchedule({
    base: "1 second",
    delayCap: "10 seconds",
    totalBudget: "1 minute",
  }),
);

const importanceOf = (entry: LlmEscalationEntry) =>
  Match.value(entry).pipe(
    Match.when({ confident: false }, () => UNSURE_IMPORTANCE),
    Match.when({ important: true }, () => CONFIDENT_IMPORTANT),
    Match.orElse(() => CONFIDENT_UNIMPORTANT),
  );

const answersOf = (
  output: LlmEscalationOutput,
  { channelHandles, circleHandles }: EscalationHandles,
) =>
  Array.dedupeWith(
    Array.filterMap(output.answers, (entry) =>
      Option.all({
        slackChannelId: Option.fromNullable(channelHandles.get(entry.handle)),
        circleKey: Option.fromNullable(circleHandles.get(entry.circle)),
      }).pipe(
        Option.map(({ slackChannelId, circleKey }) => {
          const confidence = entry.confident ? CONFIDENT_PLACEMENT : UNSURE_PLACEMENT;

          return {
            slackChannelId,
            circleKey: Option.some(circleKey),
            circleConfidence: confidence,
            kind: entry.kind,
            kindConfidence: confidence,
            important: importanceOf(entry),
          };
        }),
      ),
    ),
    (first: EscalationAnswer, second: EscalationAnswer) =>
      first.slackChannelId === second.slackChannelId,
  );

export interface ClassifyWithLlmOptions {
  readonly workspaceName: string;
  readonly circles: ReadonlyArray<DraftCircle>;
  readonly candidates: ReadonlyArray<EscalationCandidate>;
  readonly model: string;
  readonly providerOrder?: ReadonlyArray<string>;
  readonly allowFallbacks?: boolean;
  readonly reasoningEffort?: ReasoningEffort;
}

export const classifyWithLlm = Effect.fn("slackImport.grouping.escalation.llm")(function* ({
  workspaceName,
  circles,
  candidates,
  model,
  providerOrder,
  allowFallbacks,
  reasoningEffort = SLACK_GROUPING_ESCALATION_DEFAULT_REASONING,
}: ClassifyWithLlmOptions) {
  const outcomes = yield* Effect.forEach(
    Array.chunksOf(candidates, SLACK_GROUPING_ESCALATION_BATCH_SIZE),
    (batch) => {
      const { prompt, ...handles } = escalationPrompt({
        workspaceName,
        circles,
        candidates: batch,
      });

      return generateObject({
        model,
        prompt,
        schema: LlmEscalationSchema,
        reasoningEffort,
        providerOrder,
        allowFallbacks,
        observability: {
          spanName: "slack_grouping_escalation",
          prompt: { name: "slack_grouping_escalation", version: GROUPING_PROMPT_VERSION },
        },
      }).pipe(
        withEscalationRetry,
        Effect.map((response) => ({
          answers: answersOf(response.value, handles),
          costUsd: Option.fromNullable(response.costUsd),
        })),
        Effect.mapError((error) => ({ channels: batch.length, reason: error._tag })),
        Effect.either,
      );
    },
    { concurrency: SLACK_GROUPING_ESCALATION_LLM_CONCURRENCY },
  );
  const [failures, answered] = Array.separate(outcomes);

  yield* Effect.annotateCurrentSpan({
    "slack_grouping.escalation.llm_batches": outcomes.length,
    "slack_grouping.escalation.llm_failed_batches": failures.length,
  });
  yield* Effect.when(
    Effect.logWarning(
      "Slack grouping escalation batches failed, placing their channels by best fit",
      {
        failedBatches: failures.length,
        channels: Number.sumAll(Array.map(failures, (failure) => failure.channels)),
        reasons: Array.join(Array.dedupe(Array.map(failures, (failure) => failure.reason)), ","),
      },
    ),
    () => Array.isNonEmptyReadonlyArray(failures),
  );

  return {
    answers: Array.flatMap(answered, (batch) => batch.answers),
    costUsd: Array.match(Array.getSomes(Array.map(answered, (batch) => batch.costUsd)), {
      onEmpty: () => null,
      onNonEmpty: Number.sumAll,
    }),
  };
});
