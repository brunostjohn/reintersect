import type { ChatScript } from "@reintersect/chat-structuring/script";
import type { AssignCorpus } from "#evals/structuring/assign/offline";
import type {
  BackfillAnswer,
  BackfillBatch,
  BackfillRouteLabel,
  BackfillRunOptions,
} from "#evals/structuring/backfill/types";
import type { PlannedCall } from "#evals/structuring/frontier/estimate";
import { Array, Console, Effect, HashMap, Option, Ref } from "effect";
import { buildAssignPrompt } from "#circleChat/prompts/assign";
import { assignOutputTokens } from "#evals/structuring/assign/modelCalls";
import { replayScript } from "#evals/structuring/backfill/replay";
import { peopleOf } from "#evals/structuring/cardTasks/conversation";
import {
  estimateCalls,
  gatePaidRun,
  openRouterPrices,
  renderEstimate,
} from "#evals/structuring/frontier/estimate";

export const routeModelName = ({ kind, provider, model }: BackfillRouteLabel) =>
  kind === "openrouter" ? model : `${provider}/${model}`;

interface PlannedBackfillCallOptions {
  readonly batch: BackfillBatch;
  readonly label: BackfillRouteLabel;
  readonly script: ChatScript;
}

const plannedBackfillCall = ({
  batch: { request, pass },
  label,
  script,
}: PlannedBackfillCallOptions): PlannedCall => ({
  label: `backfill ${pass}`,
  model: routeModelName(label),
  reasoning: label.reasoning[pass],
  prompt: buildAssignPrompt({
    request,
    people: peopleOf(script),
    statuses: Option.none(),
    promiseActs: false,
  }).prompt,
  outputTokens: assignOutputTokens(request.targets.length),
});

export interface PlanBackfillOptions {
  readonly corpus: AssignCorpus;
  readonly batch: number;
  readonly streamWindow: number;
  readonly label: BackfillRouteLabel;
}

export const planBackfillCalls = Effect.fn("evals.structuring.backfill.plan")(function* ({
  corpus,
  batch,
  streamWindow,
  label,
}: PlanBackfillOptions) {
  const calls = yield* Ref.make<ReadonlyArray<PlannedCall>>([]);

  yield* Effect.forEach(
    corpus.scripts,
    (script) =>
      replayScript({
        script,
        retrieve: corpus.retrieve,
        batch,
        streamWindow,
        place: (planned) =>
          Ref.update(
            calls,
            Array.append(plannedBackfillCall({ batch: planned, label, script })),
          ).pipe(
            Effect.zipRight(corpus.tiers(planned.request)),
            Effect.map(
              (result): BackfillAnswer => ({ result, failedIds: [], newConversations: [] }),
            ),
          ),
      }),
    { discard: true },
  );

  return yield* Ref.get(calls);
});

const subscriptionEstimate = (calls: ReadonlyArray<PlannedCall>, label: BackfillRouteLabel) => [
  "estimate (prompt characters / 4 for input; expected output plus reasoning allowance):",
  ...Array.map(
    estimateCalls(
      calls,
      HashMap.empty<string, { readonly prompt: number; readonly completion: number }>(),
    ),
    (estimate) =>
      `  ${estimate.label}: ${estimate.calls} calls to ${estimate.model}, about ${estimate.input} input and ${estimate.output} output tokens, $0 on the subscription: they spend this machine's ${label.provider} quota`,
  ),
];

export interface AnnounceBackfillOptions {
  readonly options: BackfillRunOptions;
  readonly corpus: AssignCorpus;
  readonly label: BackfillRouteLabel;
}

export const announceBackfill = Effect.fn("evals.structuring.backfill.announce")(function* ({
  options,
  corpus,
  label,
}: AnnounceBackfillOptions) {
  const calls = yield* planBackfillCalls({
    corpus,
    batch: options.batch,
    streamWindow: options.streamWindow,
    label,
  });

  const count = (pass: string) => Array.filter(calls, (call) => call.label === pass).length;

  yield* Console.log(
    `backfill replay of ${corpus.scripts.length} ${options.corpus} scripts at batch ${options.batch} (stream of the ${options.streamWindow} newest lines up to each batch's last message), the offline cascade standing in for the model: ${count("backfill place")} place calls, exact, and about ${count("backfill recheck")} recheck calls, which depend on how many answers come back unsettled; each invalid answer adds one repair call`,
  );

  if (label.kind === "subscription") {
    return yield* Console.log(Array.join(subscriptionEstimate(calls, label), "\n"));
  }
  if (options.dryRun) {
    const prices = yield* openRouterPrices;

    return yield* Console.log(Array.join(renderEstimate(estimateCalls(calls, prices)), "\n"));
  }

  return yield* gatePaidRun({ calls, allowPaid: options.allowPaid });
});
