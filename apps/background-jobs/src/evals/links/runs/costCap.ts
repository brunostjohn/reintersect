import { FileSystem, Path } from "@effect/platform";
import { Config, Effect, Option, Ref } from "effect";

const LINK_EVAL_DEFAULT_COST_CAP_USD = 15;

export const LINK_EVAL_STOP_FILE = "STOPPED.json";

export const linkEvalCostCapUsd = Config.number("LINK_EVAL_COST_CAP_USD").pipe(
  Config.withDefault(LINK_EVAL_DEFAULT_COST_CAP_USD),
);

export interface LinkEvalCostTotals {
  readonly fixtures: number;
  readonly costUsd: number;
}

const LINK_EVAL_ZERO_COST: LinkEvalCostTotals = { fixtures: 0, costUsd: 0 };

interface LinkEvalCostStopOptions {
  readonly capUsd: number;
  readonly totals: LinkEvalCostTotals;
}

export const linkEvalCostStop = ({ capUsd, totals }: LinkEvalCostStopOptions) => {
  if (totals.fixtures === 0) return Option.none<string>();

  const meanUsd = totals.costUsd / totals.fixtures;
  const projectedUsd = totals.costUsd + meanUsd;

  if (projectedUsd <= capUsd) return Option.none<string>();

  return Option.some(
    `spent ${totals.costUsd.toFixed(4)} USD over ${totals.fixtures} fixtures at ${meanUsd.toFixed(4)} USD a fixture, so the next fixture would reach about ${projectedUsd.toFixed(4)} USD and pass the ${capUsd.toFixed(2)} USD cap`,
  );
};

export const makeLinkEvalCostCap = Effect.fn("evals.links.costCap")(function* (capUsd: number) {
  const spent = yield* Ref.make(LINK_EVAL_ZERO_COST);
  const stopped = yield* Ref.make(Option.none<string>());

  const stop = Ref.get(spent).pipe(
    Effect.map((totals) => linkEvalCostStop({ capUsd, totals })),
    Effect.tap((reason) => Effect.when(Ref.set(stopped, reason), () => Option.isSome(reason))),
  );

  return {
    capUsd,
    record: (costUsd: number | null) =>
      Ref.update(spent, (totals) => ({
        fixtures: totals.fixtures + 1,
        costUsd: totals.costUsd + (costUsd ?? 0),
      })),
    stop,
    stopped: Ref.get(stopped),
    totals: Ref.get(spent),
  };
});

export type LinkEvalCostCap = Effect.Effect.Success<ReturnType<typeof makeLinkEvalCostCap>>;

interface WriteLinkEvalStopOptions {
  readonly cap: LinkEvalCostCap;
  readonly directory: string;
  readonly reason: string;
  readonly skipped: ReadonlyArray<string>;
}

export const writeLinkEvalStop = Effect.fn("evals.links.costCap.writeStop")(function* ({
  cap,
  directory,
  reason,
  skipped,
}: WriteLinkEvalStopOptions) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const totals = yield* cap.totals;
  const stopPath = path.join(directory, LINK_EVAL_STOP_FILE);
  const stop = {
    kind: "cost_cap" as const,
    reason,
    capUsd: cap.capUsd,
    spentUsd: totals.costUsd,
    fixturesCompleted: totals.fixtures,
    skippedFixtures: skipped,
  };

  yield* fileSystem.makeDirectory(directory, { recursive: true });
  yield* fileSystem.writeFileString(stopPath, `${JSON.stringify(stop, null, 2)}\n`);

  return { path: stopPath, stop };
});
