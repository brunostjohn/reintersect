// i18n-ignore-file: opt-in developer console log, never shown to users
import type { LegendListState } from "@legendapp/list/react-native";
import { Array, Option, Order } from "effect";
import { useEffect, useState } from "react";

const LIST_AUDIT_ENABLED =
  process.env.NODE_ENV !== "production" && process.env.EXPO_PUBLIC_LIST_AUDIT === "1";

const AUDIT_REPORT_EVERY = 50;

interface EstimateSample {
  readonly type: string;
  readonly error: number;
}

interface EstimateSummary {
  readonly type: string;
  readonly count: number;
  readonly median: number;
  readonly p90: number;
}

const quantile = (sorted: ReadonlyArray<number>, fraction: number) =>
  Option.getOrElse(
    Array.get(sorted, Math.min(sorted.length - 1, Math.floor(fraction * sorted.length))),
    () => 0,
  );

const summarizeEstimates = (samples: ReadonlyArray<EstimateSample>) =>
  Array.map(
    Object.entries(Array.groupBy(samples, ({ type }) => type)),
    ([type, group]): EstimateSummary => ({
      type,
      count: group.length,
      median: quantile(
        Array.sort(
          Array.map(group, ({ error }) => error),
          Order.number,
        ),
        0.5,
      ),
      p90: quantile(
        Array.sort(
          Array.map(group, ({ error }) => Math.abs(error)),
          Order.number,
        ),
        0.9,
      ),
    }),
  );

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

const summaryLine = ({ type, count, median, p90 }: EstimateSummary) =>
  `${type} n=${count} median=${percent(median)} p90|err|=${percent(p90)}`;

interface EstimateAuditOptions<TItem> {
  readonly scope: string;
  readonly typeOf: (item: TItem) => string;
  readonly estimate: (item: TItem) => number | undefined;
}

interface AuditLog {
  samples: ReadonlyArray<EstimateSample>;
  reported: number;
}

const createEstimateAudit = (scope: string) => {
  const sampled = new Set<string>();
  const log: AuditLog = { samples: [], reported: 0 };

  const report = () => {
    if (log.samples.length === log.reported) return;

    log.reported = log.samples.length;
    // biome-ignore lint/suspicious/noConsole: opt-in dev log behind EXPO_PUBLIC_LIST_AUDIT
    console.info(
      `[list-audit] ${scope} | ${Array.map(summarizeEstimates(log.samples), summaryLine).join(" · ")}`,
    );
  };

  const scan = <TItem>(state: LegendListState, options: EstimateAuditOptions<TItem>) => {
    const fresh = Array.filterMap([...state.sizes], ([key, size]) => {
      const index = state.indexByKey(key);
      const item: TItem | undefined = index === undefined ? undefined : state.data[index];
      if (sampled.has(key) || item === undefined || size <= 0) return Option.none();

      sampled.add(key);

      return Option.map(Option.fromNullable(options.estimate(item)), (estimate) => ({
        type: options.typeOf(item),
        error: (estimate - size) / size,
      }));
    });

    log.samples = [...log.samples, ...fresh];
    if (log.samples.length - log.reported >= AUDIT_REPORT_EVERY) report();
  };

  return { scan, report };
};

export const useEstimateAudit = <TItem>(options: EstimateAuditOptions<TItem>) => {
  const [audit] = useState(() => (LIST_AUDIT_ENABLED ? createEstimateAudit(options.scope) : null));

  useEffect(() => () => audit?.report(), [audit]);

  return audit === null ? undefined : (state: LegendListState) => audit.scan(state, options);
};
