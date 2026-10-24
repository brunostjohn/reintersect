import type { ProviderRoute } from "#circleChat/route/types";
import type { SettledExample } from "#evals/structuring/settled/examples";
import type { CardTaskRunOptions } from "#evals/structuring/types";
import { SettledOutputSchema } from "@reintersect/chat-structuring/contract";
import {
  actOver,
  agreedProposals,
  latestAgreement,
  settledViolations,
} from "@reintersect/chat-structuring/status";
import { Array, Console, Effect, Option } from "effect";
import { cardFor } from "#evals/structuring/cardTasks/conversation";
import { callModel, FRONTIER_CONCURRENCY, MESSAGE_WINDOW } from "#evals/structuring/frontier/call";
import { gatePaidRun } from "#evals/structuring/frontier/estimate";
import {
  STRUCTURING_EVAL_CARD_PROMPT_VERSION,
  settledPrompt,
} from "#evals/structuring/frontier/prompts";
import { loadEvalRoute } from "#evals/structuring/routes";
import { anchoredAgreement, settledCaseOf } from "#evals/structuring/settled/gate";
import { renderSettledGate, summarizeSettledGate } from "#evals/structuring/settled/rescore";
import { loadSettledExamples, reportSettled, settledRowOf } from "#evals/structuring/settled/run";

const SETTLED_OUTPUT_TOKENS = 400;

const callFor = (example: SettledExample, route: ProviderRoute) => ({
  label: "settled",
  model: route.model,
  reasoning: route.reasoning,
  prompt: settledPrompt({
    card: cardFor({ id: "c1", title: example.title, messages: example.messages }),
    messages: Array.takeRight(example.messages, MESSAGE_WINDOW),
    people: example.people,
    at: Array.lastNonEmpty(example.messages).createdAt,
  }),
  outputTokens: SETTLED_OUTPUT_TOKENS,
});

const candidateKindOf = (example: SettledExample) =>
  Option.match(latestAgreement(actOver(example.messages)), {
    onNone: () => "none" as const,
    onSome: ({ implied }) => (implied ? ("implied" as const) : ("explicit" as const)),
  });

const plannedRequests = Effect.gen(function* () {
  const examples = yield* loadSettledExamples;
  const route = yield* loadEvalRoute("settled");

  return {
    cases: Array.map(examples, settledCaseOf),
    route,
    calls: Array.map(examples, (example) => callFor(example, route)),
  };
});

export const settledFrontierCalls = Effect.map(plannedRequests, ({ calls }) => calls);

export const runSettledFrontier = Effect.fn("evals.structuring.settled.frontier")(function* (
  options: CardTaskRunOptions,
) {
  const { cases, calls, route } = yield* plannedRequests;

  yield* gatePaidRun({ calls, allowPaid: options.allowPaid });

  const rows = yield* Effect.forEach(
    cases,
    (settledCase) =>
      Effect.gen(function* () {
        const { example, ask } = settledCase;
        const { value } = yield* callModel({
          call: callFor(example, route),
          schema: SettledOutputSchema,
          promptName: "structuring_eval_settled",
          promptVersion: STRUCTURING_EVAL_CARD_PROMPT_VERSION,
        });
        const passed = Array.last(agreedProposals({ output: value, messages: settledCase.window }));
        const valid =
          settledViolations({ output: value, messages: settledCase.window }).length === 0;

        return {
          ...settledRowOf(example, {
            agreed: valid && Option.isSome(passed),
            evidenceMessageIds: Option.match(passed, {
              onNone: () => [],
              onSome: ({ candidate }) => candidate.evidenceMessageIds,
            }),
          }),
          trace: {
            candidate: candidateKindOf(example),
            answer: value,
            valid,
            trigger: Option.getOrNull(Option.map(ask, ({ trigger }) => trigger)),
            signals: Option.match(ask, {
              onNone: () => [],
              onSome: (asked) =>
                asked.trigger === "signal" ? Array.map(asked.signals, ({ kind }) => kind) : [],
            }),
            asked: Option.getOrNull(
              Option.flatMap(ask, (asked) =>
                asked.trigger === "candidate"
                  ? Option.some(asked.candidate.proposalId)
                  : Option.none(),
              ),
            ),
            gated: Option.isSome(anchoredAgreement(settledCase, value)),
          },
        };
      }),
    { concurrency: FRONTIER_CONCURRENCY },
  );

  yield* reportSettled({
    options,
    system: "frontier",
    rows,
    identity: {
      model: route.model,
      reasoning: route.reasoning,
      prompt: STRUCTURING_EVAL_CARD_PROMPT_VERSION,
    },
  });
  yield* Console.log(renderSettledGate(summarizeSettledGate(rows)));
});
