import { Effect, Option, Ref } from "effect";

export interface ProductionSpend {
  readonly capUsd: number;
  readonly spentUsd: number;
  readonly reservedUsd: number;
  readonly completed: number;
  readonly stopped: Option.Option<string>;
}

export interface AdmitProductionSpendOptions {
  readonly spend: ProductionSpend;
  readonly priorEstimateUsd: number;
}

export const admitProductionSpend = ({
  spend,
  priorEstimateUsd,
}: AdmitProductionSpendOptions): readonly [Option.Option<number>, ProductionSpend] => {
  if (Option.isSome(spend.stopped)) return [Option.none(), spend];

  const reservation = Math.max(
    0,
    spend.completed === 0 ? priorEstimateUsd : spend.spentUsd / spend.completed,
  );
  const projected = spend.spentUsd + spend.reservedUsd + reservation;

  if (projected > spend.capUsd) {
    return [
      Option.none(),
      {
        ...spend,
        stopped: Option.some(
          `spent ${spend.spentUsd.toFixed(4)} USD over ${spend.completed} calls with ${spend.reservedUsd.toFixed(4)} USD in flight; the next call would reach about ${projected.toFixed(4)} USD and pass the ${spend.capUsd.toFixed(2)} USD cap`,
        ),
      },
    ];
  }

  return [Option.some(reservation), { ...spend, reservedUsd: spend.reservedUsd + reservation }];
};

export interface SettleProductionSpendOptions {
  readonly spend: ProductionSpend;
  readonly reservation: number;
  readonly costUsd: number | null;
}

export const settleProductionSpend = ({
  spend,
  reservation,
  costUsd,
}: SettleProductionSpendOptions): ProductionSpend => ({
  ...spend,
  reservedUsd: Math.max(0, spend.reservedUsd - reservation),
  spentUsd: spend.spentUsd + (costUsd ?? 0),
  completed: spend.completed + 1,
});

export interface ProductionPriorEstimateOptions {
  readonly capUsd: number;
  readonly concurrency: number;
  readonly estimateUsd: number;
}

export const productionPriorEstimate = ({
  capUsd,
  concurrency,
  estimateUsd,
}: ProductionPriorEstimateOptions) => Math.min(estimateUsd, capUsd / Math.max(concurrency, 1));

export interface MakeProductionSpendCapOptions {
  readonly capUsd: number;
  readonly spentUsd: number;
  readonly completed: number;
}

export const makeProductionSpendCap = Effect.fn("evals.memory.production.spendCap")(function* ({
  capUsd,
  spentUsd,
  completed,
}: MakeProductionSpendCapOptions) {
  const state = yield* Ref.make<ProductionSpend>({
    capUsd,
    spentUsd,
    reservedUsd: 0,
    completed,
    stopped: Option.none(),
  });

  return {
    admit: (priorEstimateUsd: number) =>
      Ref.modify(state, (spend) => admitProductionSpend({ spend, priorEstimateUsd })),
    settle: (reservation: number, costUsd: number | null) =>
      Ref.update(state, (spend) => settleProductionSpend({ spend, reservation, costUsd })),
    current: Ref.get(state),
  };
});

export type ProductionSpendCap = Effect.Effect.Success<ReturnType<typeof makeProductionSpendCap>>;
