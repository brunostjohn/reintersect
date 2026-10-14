import type { AgreedCandidate } from "@reintersect/chat-structuring/status";
import type { ProviderRoute } from "#circleChat/route/types";
import type { JevTarget } from "#evals/structuring/frontier/jev";
import type { SettledExample } from "#evals/structuring/settled/examples";
import type { SettledCase } from "#evals/structuring/settled/gate";
import type { CardTaskRunOptions } from "#evals/structuring/types";
import { SettledOutputSchema } from "@reintersect/chat-structuring/contract";
import { actOver, latestAgreement, settledViolations } from "@reintersect/chat-structuring/status";
import { Array, Console, Effect, Option } from "effect";
import { agreedJevModel } from "#circleChat/agreed/questions";
import { cardFor } from "#evals/structuring/cardTasks/conversation";
import { callModel, FRONTIER_CONCURRENCY, MESSAGE_WINDOW } from "#evals/structuring/frontier/call";
import { gatePaidRun } from "#evals/structuring/frontier/estimate";
import {
  askJevAbout,
  jevIdentity,
  plannedJevCall,
  renderJevUsage,
  requireJev,
} from "#evals/structuring/frontier/jev";
import {
  STRUCTURING_EVAL_CARD_PROMPT_VERSION,
  settledPrompt,
} from "#evals/structuring/frontier/prompts";
import { loadEvalRoute } from "#evals/structuring/routes";
import { anchoredAgreement, askTarget, settledCaseOf } from "#evals/structuring/settled/gate";
import { renderSettledJev, summarizeSettledJev } from "#evals/structuring/settled/rescore";
import { loadSettledExamples, reportSettled, settledRowOf } from "#evals/structuring/settled/run";

const SETTLED_OUTPUT_TOKENS = 200;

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

const jevTargetOf = ({ example, window }: SettledCase, candidate: AgreedCandidate): JevTarget => ({
  candidate,
  messages: window,
  people: example.people,
});

const candidateKindOf = (example: SettledExample) =>
  Option.match(latestAgreement(actOver(example.messages)), {
    onNone: () => "none" as const,
    onSome: ({ implied }) => (implied ? ("implied" as const) : ("explicit" as const)),
  });

const proposerOf = (example: SettledExample) =>
  Option.match(latestAgreement(actOver(example.messages)), {
    onNone: () => ({}),
    onSome: ({ proposerId }) => ({ proposerId }),
  });

const plannedRequests = Effect.gen(function* () {
  const examples = yield* loadSettledExamples;
  const model = yield* agreedJevModel;
  const route = yield* loadEvalRoute("settled");
  const cases = Array.map(examples, settledCaseOf);

  return {
    cases,
    route,
    calls: [
      ...Array.map(examples, (example) => callFor(example, route)),
      ...Array.filterMap(cases, (settledCase) =>
        Option.map(askTarget(settledCase), (candidate) =>
          plannedJevCall(model, jevTargetOf(settledCase, candidate)),
        ),
      ),
    ],
  };
});

export const settledFrontierCalls = Effect.map(plannedRequests, ({ calls }) => calls);

export const runSettledFrontier = Effect.fn("evals.structuring.settled.frontier")(function* (
  options: CardTaskRunOptions,
) {
  const { cases, calls, route } = yield* plannedRequests;

  yield* gatePaidRun({ calls, allowPaid: options.allowPaid });
  yield* requireJev;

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
        const agreement = anchoredAgreement(settledCase, value);
        const jevRecord = yield* Effect.transposeMapOption(
          Option.orElse(
            Option.map(agreement, ({ candidate }) => candidate),
            () => askTarget(settledCase),
          ),
          (candidate) => askJevAbout(example.id, jevTargetOf(settledCase, candidate)),
        );

        return {
          ...settledRowOf(example, {
            agreed:
              value.agreed &&
              settledViolations({
                output: value,
                messages: example.messages,
                ...proposerOf(example),
              }).length === 0,
            evidenceMessageIds: value.evidenceMessageIds,
          }),
          trace: {
            candidate: candidateKindOf(example),
            agreed: value.agreed,
            confidence: value.confidence,
            validIgnoringConfidence:
              settledViolations({
                output: value,
                messages: example.messages,
                minConfidence: 0,
                ...proposerOf(example),
              }).length === 0,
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
            gated: Option.isSome(agreement),
          },
          jev: Option.getOrNull(jevRecord),
        };
      }),
    { concurrency: FRONTIER_CONCURRENCY },
  );
  const identity = yield* jevIdentity;

  yield* reportSettled({
    options,
    system: "frontier",
    rows,
    identity: {
      model: route.model,
      reasoning: route.reasoning,
      prompt: STRUCTURING_EVAL_CARD_PROMPT_VERSION,
      jev: identity,
    },
  });
  yield* Console.log(
    Array.join(
      [
        renderJevUsage(Array.filterMap(rows, ({ jev: record }) => Option.fromNullable(record))),
        renderSettledJev(summarizeSettledJev(rows, identity.thresholds)),
      ],
      "\n",
    ),
  );
});
