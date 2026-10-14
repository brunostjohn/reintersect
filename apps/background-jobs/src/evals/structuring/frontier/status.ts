import type { CaseOutputs } from "#evals/structuring/frontier/statusRows";
import type { CardTaskRunOptions } from "#evals/structuring/types";
import { StatusOutputSchema } from "@reintersect/chat-structuring/contract";
import { Array, Console, Effect, Option } from "effect";
import { AGREED_JEV_DEFAULT_MODEL, agreedJevModel } from "#circleChat/agreed/questions";
import { SettledAnswerSchema, STRUCTURING_SETTLED_PROMPT_VERSION } from "#circleChat/prompts/cards";
import { callModel, FRONTIER_CONCURRENCY } from "#evals/structuring/frontier/call";
import { gatePaidRun } from "#evals/structuring/frontier/estimate";
import {
  askJevAbout,
  jevIdentity,
  renderJevUsage,
  requireJev,
} from "#evals/structuring/frontier/jev";
import { STRUCTURING_EVAL_CARD_PROMPT_VERSION } from "#evals/structuring/frontier/prompts";
import {
  answerAnchorOf,
  callsFor,
  jevTargetOf,
  type StatusCase,
  settledCall,
  statusCall,
  statusCases,
} from "#evals/structuring/frontier/statusCases";
import { frontierRows } from "#evals/structuring/frontier/statusRows";
import { type CardEvalRoutes, loadCardEvalRoutes } from "#evals/structuring/routes";
import {
  renderStatusJev,
  snapshotRecordOf,
  summarizeStatusJev,
} from "#evals/structuring/status/rescore";
import { reportStatus, STATUS_RESOLUTION } from "#evals/structuring/status/run";

const snapshotKeyOf = ({ expected }: StatusCase) =>
  `${expected.scriptId}/${expected.conversation}@${expected.atMs}`;

interface OutputsForOptions {
  readonly statusCase: StatusCase;
  readonly routes: CardEvalRoutes;
}

const outputsFor = ({ statusCase, routes }: OutputsForOptions) =>
  Option.match(statusCase.input, {
    onNone: () =>
      Effect.succeed<CaseOutputs>({
        statusCase,
        status: Option.none(),
        settled: Option.none(),
        jev: [],
      }),
    onSome: (input) =>
      Effect.gen(function* () {
        const { status, settled, jev } = yield* Effect.all(
          {
            status: callModel({
              call: statusCall(input, routes.status),
              schema: StatusOutputSchema,
              promptName: "structuring_eval_status",
              promptVersion: STRUCTURING_EVAL_CARD_PROMPT_VERSION,
            }),
            settled: Effect.transposeMapOption(
              Option.liftPredicate(input, () => statusCase.plansSettled),
              (planned) =>
                callModel({
                  call: settledCall(planned, routes.settled),
                  schema: SettledAnswerSchema,
                  promptName: "structuring_eval_settled",
                  promptVersion: STRUCTURING_EVAL_CARD_PROMPT_VERSION,
                }),
            ),
            jev: Effect.forEach(statusCase.jevTargets, (candidate) =>
              askJevAbout(snapshotKeyOf(statusCase), jevTargetOf(statusCase, candidate)),
            ),
          },
          { concurrency: 3 },
        );
        const anchorJev = yield* Effect.transposeMapOption(
          Option.flatMap(settled, ({ value }) => answerAnchorOf(statusCase, value)),
          (candidate) => askJevAbout(snapshotKeyOf(statusCase), jevTargetOf(statusCase, candidate)),
        );

        return {
          statusCase,
          status: Option.some(status.value),
          settled: Option.map(settled, ({ value }) => value),
          jev: [...jev, ...Option.toArray(anchorJev)],
        } satisfies CaseOutputs;
      }),
  });

export const statusFrontierCalls = Effect.map(loadCardEvalRoutes, (routes) =>
  Array.flatMap(statusCases(), (statusCase) =>
    callsFor({ statusCase, jevModel: AGREED_JEV_DEFAULT_MODEL, routes }),
  ),
);

export const runStatusFrontier = Effect.fn("evals.structuring.status.frontier")(function* (
  options: CardTaskRunOptions,
) {
  const cases = statusCases();
  const jevModel = yield* agreedJevModel;
  const routes = yield* loadCardEvalRoutes;

  yield* gatePaidRun({
    calls: Array.flatMap(cases, (statusCase) => callsFor({ statusCase, jevModel, routes })),
    allowPaid: options.allowPaid,
  });
  yield* requireJev;

  const outputs = yield* Effect.forEach(cases, (statusCase) => outputsFor({ statusCase, routes }), {
    concurrency: FRONTIER_CONCURRENCY,
  });
  const identity = yield* jevIdentity;
  const rows = frontierRows(outputs, identity.thresholds);

  yield* Console.log(
    Array.join(
      [
        `settled: ${Array.filter(cases, ({ plansSettled: planned }) => planned).length} calls planned and run, ${Array.filter(rows, ({ settled }) => settled !== null).length} used where a card refresh would ask (${Array.filter(rows, ({ settled }) => settled?.trigger === "candidate").length} on a rules candidate, ${Array.filter(rows, ({ settled }) => settled?.trigger === "signal").length} on an agreement signal)`,
        renderJevUsage(Array.flatMap(outputs, ({ jev }) => jev)),
      ],
      "\n",
    ),
  );
  yield* reportStatus({
    options,
    system: "frontier",
    rows,
    identity: {
      resolution: STATUS_RESOLUTION,
      model: routes.status.model,
      reasoning: routes.status.reasoning,
      prompt: STRUCTURING_EVAL_CARD_PROMPT_VERSION,
      settled: {
        model: routes.settled.model,
        reasoning: routes.settled.reasoning,
        prompt: STRUCTURING_SETTLED_PROMPT_VERSION,
      },
      jev: identity,
    },
    snapshots: Array.map(outputs, snapshotRecordOf),
  });
  yield* Console.log(renderStatusJev(summarizeStatusJev(outputs, identity.thresholds)));
});
