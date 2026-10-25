import type { StatusAnswer } from "#circleChat/prompts/cards";
import type { ProviderRoute } from "#circleChat/route/types";
import type { RelayCaseInput, RelayScore } from "#evals/structuring/cards/relayCases";
import type { PlannedCall } from "#evals/structuring/frontier/estimate";
import type { CardTaskRunOptions } from "#evals/structuring/types";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { DEFAULT_STATUS_SET } from "@reintersect/chat-structuring/status";
import { Array, Console, Effect, Option } from "effect";
import {
  STRUCTURING_STATUS_PROMPT_VERSION,
  StatusAnswerSchema,
  statusPrompt,
} from "#circleChat/prompts/cards";
import { suiteDirectory, timestampedName, writeRunArtifact } from "#evals/structuring/artifacts";
import {
  RELAY_CASES,
  RELAY_CASES_VERSION,
  relayCaseInput,
  scoreRelay,
} from "#evals/structuring/cards/relayCases";
import { callModel, FRONTIER_CONCURRENCY } from "#evals/structuring/frontier/call";
import { gatePaidRun } from "#evals/structuring/frontier/estimate";
import { loadCardEvalRoutes } from "#evals/structuring/routes";

const RELAY_OUTPUT_TOKENS = 200;

type Relay = StatusAnswer["relayed"][number];

interface RelayCaseRun extends RelayCaseInput {
  readonly id: string;
}

export interface RelayRow {
  readonly id: string;
  readonly expected: ReadonlyArray<Relay>;
  readonly predicted: ReadonlyArray<Relay>;
  readonly score: RelayScore;
}

const relayRuns = () =>
  Array.filterMap(RELAY_CASES, (testCase) =>
    Option.map(relayCaseInput(testCase), (built): RelayCaseRun => ({ id: testCase.id, ...built })),
  );

const relayRow = (run: RelayCaseRun, predicted: ReadonlyArray<Relay>): RelayRow => ({
  id: run.id,
  expected: run.expected,
  predicted,
  score: scoreRelay(run.expected, predicted),
});

const relayCall = (run: RelayCaseRun, route: ProviderRoute): PlannedCall => ({
  label: "relay",
  model: route.model,
  reasoning: route.reasoning,
  prompt: statusPrompt(run.input, DEFAULT_STATUS_SET),
  outputTokens: RELAY_OUTPUT_TOKENS,
});

export const relayTotals = (rows: ReadonlyArray<RelayRow>) => ({
  cases: rows.length,
  expected: Array.reduce(rows, 0, (sum, { expected }) => sum + expected.length),
  hits: Array.reduce(rows, 0, (sum, { score }) => sum + score.hits),
  misses: Array.reduce(rows, 0, (sum, { score }) => sum + score.misses),
  wrong: Array.reduce(rows, 0, (sum, { score }) => sum + score.wrong),
  exact: Array.filter(rows, ({ score }) => score.misses === 0 && score.wrong === 0).length,
});

interface ReportRelayOptions {
  readonly options: CardTaskRunOptions;
  readonly system: string;
  readonly rows: ReadonlyArray<RelayRow>;
  readonly identity: Readonly<Record<string, unknown>>;
}

const reportRelay = Effect.fn("evals.structuring.relay.report")(function* ({
  options,
  system,
  rows,
  identity,
}: ReportRelayOptions) {
  const totals = relayTotals(rows);
  const name = yield* timestampedName(`relay-${system}`);
  const directory = Option.getOrElse(options.out, () => `${suiteDirectory("relay")}/${name}`);
  const artifact = yield* writeRunArtifact({
    directory,
    artifact: {
      mode: "structuring-relay-run",
      identity: {
        system,
        relayCases: RELAY_CASES_VERSION,
        contract: STRUCTURING_CONTRACT_VERSION,
        prompt: STRUCTURING_STATUS_PROMPT_VERSION,
        ...identity,
      },
      totals,
      rows,
    },
  });

  yield* Console.log(
    Array.join(
      [
        `structuring relay run (${system}, cases ${RELAY_CASES_VERSION}): ${totals.exact}/${totals.cases} cases exact`,
        `relays: ${totals.hits}/${totals.expected} found, ${totals.misses} missed, ${totals.wrong} wrong`,
        ...Array.map(
          Array.filter(rows, ({ score }) => score.misses > 0 || score.wrong > 0),
          ({ id, score }) => `  ${id}: ${score.misses} missed, ${score.wrong} wrong`,
        ),
        `artifact ${artifact}`,
      ],
      "\n",
    ),
  );

  return totals;
});

export const runRelayRules = (options: CardTaskRunOptions) =>
  reportRelay({
    options,
    system: "rules",
    rows: Array.map(relayRuns(), (run) => relayRow(run, [])),
    identity: { baseline: "no relays" },
  });

export const relayFrontierCalls = Effect.map(loadCardEvalRoutes, (routes) =>
  Array.map(relayRuns(), (run) => relayCall(run, routes.status)),
);

export const runRelayFrontier = Effect.fn("evals.structuring.relay.frontier")(function* (
  options: CardTaskRunOptions,
) {
  const routes = yield* loadCardEvalRoutes;

  yield* gatePaidRun({ calls: yield* relayFrontierCalls, allowPaid: options.allowPaid });

  const rows = yield* Effect.forEach(
    relayRuns(),
    (run) =>
      callModel({
        call: relayCall(run, routes.status),
        schema: StatusAnswerSchema,
        promptName: "structuring_eval_relay",
        promptVersion: STRUCTURING_STATUS_PROMPT_VERSION,
      }).pipe(Effect.map(({ value }) => relayRow(run, value.relayed))),
    { concurrency: FRONTIER_CONCURRENCY },
  );

  return yield* reportRelay({
    options,
    system: "frontier",
    rows,
    identity: { model: routes.status.model, reasoning: routes.status.reasoning },
  });
});
