import type { BlockPresentation } from "#app/blockTypes";
import type { MetricsPanelLabels } from "./metricsPanelParts";
import { defineBlock } from "#app/block";
import { decodingSchema } from "#effect/schema";
import {
  METRICS_PANEL_INITIAL_STATE,
  METRICS_PANEL_LABELS,
  MetricsPanelPropsSchema,
  MetricsPanelStateSchema,
  MetricsPanelView,
} from "./metricsPanelParts";

export * from "./metricsPanelParts";

export interface MetricsPanelOptions<Type extends string> extends BlockPresentation {
  readonly type: Type;
  readonly labels?: Partial<MetricsPanelLabels>;
}

export const metricsPanel = <const Type extends string>(options: MetricsPanelOptions<Type>) => {
  const { labels: overrides, type, ...presentation } = options;
  const labels = { ...METRICS_PANEL_LABELS, ...overrides };

  return defineBlock({
    title: "Metrics",
    icon: "chart-bar",
    ...presentation,
    type,
    props: decodingSchema(MetricsPanelPropsSchema),
    state: decodingSchema(MetricsPanelStateSchema),
    initialState: METRICS_PANEL_INITIAL_STATE,
  }).render((props, context) => (
    <MetricsPanelView props={props} state={context.state} labels={labels} />
  ));
};
