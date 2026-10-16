import type { BlockPresentation } from "#app/blockTypes";
import type { MetricsPanelLabels } from "./metricsPanelParts";
import { defineBlock } from "#effect/block";
import {
  METRICS_PANEL_INITIAL_STATE,
  METRICS_PANEL_LABELS,
  MetricsPanelPropsSchema,
  MetricsPanelStateSchema,
  MetricsPanelView,
} from "./metricsPanelParts";

export interface EffectMetricsPanelOptions<Type extends string> extends BlockPresentation {
  readonly type: Type;
  readonly labels?: Partial<MetricsPanelLabels>;
}

export const metricsPanel = <const Type extends string>(
  options: EffectMetricsPanelOptions<Type>,
) => {
  const { labels: overrides, type, ...presentation } = options;
  const labels = { ...METRICS_PANEL_LABELS, ...overrides };

  return defineBlock({
    title: "Metrics",
    icon: "chart-bar",
    ...presentation,
    type,
    props: MetricsPanelPropsSchema,
    state: MetricsPanelStateSchema,
    initialState: METRICS_PANEL_INITIAL_STATE,
  }).render((props, context) => (
    <MetricsPanelView props={props} state={context.state} labels={labels} />
  ));
};
