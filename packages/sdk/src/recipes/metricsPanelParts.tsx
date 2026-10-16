import { Array, Match, Schema } from "effect";
import {
  Actions,
  Block,
  Button,
  Chart,
  Footer,
  Header,
  Metric,
  Metrics,
  Tab,
  Tabs,
  Text,
  Time,
} from "#components/index";

export const PANEL_METRICS_MAX = 6;

export const PanelNumberDisplaySchema = Schema.Union(
  Schema.Struct({
    format: Schema.optional(Schema.Literal("number")),
    unit: Schema.optional(Schema.String),
  }),
  Schema.Struct({ format: Schema.Literal("currency"), currency: Schema.String }),
  Schema.Struct({ format: Schema.Literal("percent", "duration", "bytes") }),
);

export const PanelDeltaSchema = Schema.Struct({
  value: Schema.Number,
  percent: Schema.optional(Schema.Boolean),
  goodWhen: Schema.optional(Schema.Literal("up", "down")),
});

export const PanelMetricSchema = Schema.extend(
  Schema.Struct({
    label: Schema.String,
    value: Schema.Number,
    delta: Schema.optional(PanelDeltaSchema),
    trend: Schema.optional(Schema.Array(Schema.Number)),
  }),
  PanelNumberDisplaySchema,
);

export const PanelChartSchema = Schema.extend(
  Schema.Struct({
    kind: Schema.Literal("bar", "line", "area", "donut"),
    title: Schema.String,
    series: Schema.Array(
      Schema.Struct({
        name: Schema.String,
        points: Schema.Array(Schema.Struct({ label: Schema.String, value: Schema.Number })),
      }),
    ),
  }),
  PanelNumberDisplaySchema,
);

export const PanelRangeSchema = Schema.Struct({
  label: Schema.String,
  metrics: Schema.Array(PanelMetricSchema).pipe(Schema.maxItems(PANEL_METRICS_MAX)),
  chart: Schema.optional(PanelChartSchema),
});

export const MetricsPanelPropsSchema = Schema.Struct({
  title: Schema.String,
  dashboardUrl: Schema.optional(Schema.String),
});

export const MetricsPanelStateSchema = Schema.Struct({
  ranges: Schema.Array(PanelRangeSchema).pipe(Schema.maxItems(6)),
  updatedAt: Schema.optional(Schema.String),
});

export type PanelMetric = typeof PanelMetricSchema.Type;

export type PanelRange = typeof PanelRangeSchema.Type;

export type MetricsPanelProps = typeof MetricsPanelPropsSchema.Type;

export type MetricsPanelState = typeof MetricsPanelStateSchema.Type;

export interface MetricsPanelLabels {
  readonly empty: string;
  readonly updated: string;
  readonly dashboard: string;
  readonly summary: (title: string, range: PanelRange | undefined) => string;
}

const SUMMARY_NUMBER: Intl.NumberFormatOptions = {
  notation: "compact",
  maximumSignificantDigits: 3,
};

const summaryNumberOptions = (metric: PanelMetric) =>
  Match.value(metric).pipe(
    Match.when(
      { format: "currency" },
      ({ currency }): Intl.NumberFormatOptions => ({
        ...SUMMARY_NUMBER,
        style: "currency",
        currency,
      }),
    ),
    Match.when(
      { format: "percent" },
      (): Intl.NumberFormatOptions => ({ style: "percent", maximumFractionDigits: 1 }),
    ),
    Match.orElse(() => SUMMARY_NUMBER),
  );

export const panelMetricText = (metric: PanelMetric) =>
  new Intl.NumberFormat("en-US", summaryNumberOptions(metric)).format(metric.value);

export const METRICS_PANEL_LABELS: MetricsPanelLabels = {
  empty: "No metrics yet.",
  updated: "Updated",
  dashboard: "Open dashboard",
  summary: (title, range) =>
    range === undefined
      ? title
      : `${title}: ${Array.join(
          Array.map(
            Array.take(range.metrics, 3),
            (metric) => `${metric.label} ${panelMetricText(metric)}`,
          ),
          ", ",
        )}`,
};

export const METRICS_PANEL_INITIAL_STATE: MetricsPanelState = { ranges: [] };

export interface PanelRangeViewProps {
  readonly range: PanelRange;
}

export const PanelRangeView = ({ range }: PanelRangeViewProps) => (
  <>
    {Array.isNonEmptyReadonlyArray(range.metrics) ? (
      <Metrics>{Array.map(range.metrics, (metric) => Metric(metric))}</Metrics>
    ) : null}
    {range.chart === undefined ? null : <Chart {...range.chart} />}
  </>
);

export interface MetricsPanelViewProps {
  readonly props: MetricsPanelProps;
  readonly state: MetricsPanelState;
  readonly labels: MetricsPanelLabels;
}

const PanelBody = ({ labels, state }: Omit<MetricsPanelViewProps, "props">) =>
  Array.match(state.ranges, {
    onEmpty: () => <Text muted>{labels.empty}</Text>,
    onNonEmpty: (ranges) =>
      ranges.length === 1 ? (
        <PanelRangeView range={ranges[0]} />
      ) : (
        <Tabs>
          {Array.map(ranges, (range) =>
            Tab({ label: range.label, children: PanelRangeView({ range }) }),
          )}
        </Tabs>
      ),
  });

export const MetricsPanelView = ({ labels, props, state }: MetricsPanelViewProps) => (
  <Block summary={labels.summary(props.title, state.ranges[0])}>
    <Header>{props.title}</Header>
    <PanelBody labels={labels} state={state} />
    {props.dashboardUrl === undefined ? null : (
      <Actions>
        <Button
          type="link"
          label={labels.dashboard}
          icon="external-link"
          href={props.dashboardUrl}
        />
      </Actions>
    )}
    {state.updatedAt === undefined ? null : (
      <Footer>
        <Text muted>
          {labels.updated} <Time datetime={state.updatedAt} format="relative" />
        </Text>
      </Footer>
    )}
  </Block>
);
