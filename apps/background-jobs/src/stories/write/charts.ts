import type { ConversationPhase } from "@reintersect/database/generatedClient";
import type { StoryChartPoint, StoryOp } from "#stories/write/contract";
import type { StoryPassContext } from "#stories/write/types";
import { PrismaService } from "@reintersect/database";
import {
  STORY_CHART_MAX_SOURCES,
  STORY_NODE,
  StoryChartAttrsSchema,
  StoryNodeJsonSchema,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, DateTime, Effect, Match, Option, pipe, Schema } from "effect";
import { whenAny } from "#stories/assign/rows";
import { STORY_CHART_MAX_POINTS, STORY_CHART_MIN_POINTS } from "#stories/write/contract";
import { citedSources } from "#stories/write/nodes";
import { storyRowGate } from "#stories/write/passes";

type InsertChart = Extract<StoryOp, { readonly kind: "InsertChart" }>;

type StoryChartMetric = Extract<InsertChart["data"], { readonly source: "metric" }>["metric"];

const SERIES_NAME_MAX = 24;

const METRIC_SERIES_NAMES: Readonly<Record<StoryChartMetric, string>> = {
  activityByWeek: "Activity",
  decisionsByMonth: "Decisions",
  conversationsByPhase: "Conversations",
};

const CONVERSATION_PHASE_LABELS: Readonly<Record<ConversationPhase, string>> = {
  discussing: "Discussing",
  waiting: "Waiting",
  agreed: "Agreed",
  decided: "Decided",
  doing: "Doing",
  done: "Done",
  quiet: "Quiet",
};

const CONVERSATION_PHASE_ORDER: ReadonlyArray<ConversationPhase> = [
  "discussing",
  "waiting",
  "agreed",
  "decided",
  "doing",
  "done",
  "quiet",
];

interface MetricOptions {
  readonly ctx: StoryPassContext;
  readonly metric: StoryChartMetric;
}

const isCovered = (ctx: StoryPassContext) => (row: { readonly gateKey: string }) =>
  Option.exists(storyRowGate(row.gateKey), ctx.covered);

interface PeriodEntry {
  readonly at: Date;
  readonly weight: number;
}

interface PeriodPointsOptions {
  readonly entries: ReadonlyArray<PeriodEntry>;
  readonly starts: ReadonlyArray<DateTime.Utc>;
  readonly next: (start: DateTime.Utc) => DateTime.Utc;
  readonly label: (start: DateTime.Utc) => string;
}

const periodPoints = ({ entries, starts, next, label }: PeriodPointsOptions) =>
  pipe(
    Array.map(starts, (start) => {
      const from = DateTime.toEpochMillis(start);
      const to = DateTime.toEpochMillis(next(start));

      return {
        label: label(start),
        value: Array.reduce(
          Array.filter(entries, ({ at }) => at.getTime() >= from && at.getTime() < to),
          0,
          (total, { weight }) => total + weight,
        ),
      };
    }),
    Array.dropWhile(({ value }) => value === 0),
  );

const activityByWeek = Effect.fn("stories.write.chart.activityByWeek")(function* (
  ctx: StoryPassContext,
) {
  const db = yield* PrismaService;

  const first = DateTime.startOf(
    DateTime.subtract(ctx.now, { weeks: STORY_CHART_MAX_POINTS - 1 }),
    "week",
    { weekStartsOn: 1 },
  );
  const days = yield* db.storyActivityDay.findMany({
    where: { storyId: ctx.storyId, day: { gte: DateTime.toDateUtc(first) } },
    select: { day: true, gateKey: true, count: true },
  });

  return periodPoints({
    entries: Array.map(Array.filter(days, isCovered(ctx)), ({ day, count }) => ({
      at: day,
      weight: count,
    })),
    starts: Array.makeBy(STORY_CHART_MAX_POINTS, (offset) =>
      DateTime.add(first, { weeks: offset }),
    ),
    next: DateTime.add({ weeks: 1 }),
    label: (start) =>
      DateTime.formatUtc(start, { locale: "en-US", month: "short", day: "numeric" }),
  });
});

const decisionsByMonth = Effect.fn("stories.write.chart.decisionsByMonth")(function* (
  ctx: StoryPassContext,
) {
  const db = yield* PrismaService;

  const first = DateTime.startOf(
    DateTime.subtract(ctx.now, { months: STORY_CHART_MAX_POINTS - 1 }),
    "month",
  );
  const sources = yield* db.storySource.findMany({
    where: { storyId: ctx.storyId, kind: "decision", state: "active" },
    select: { occurredAt: true, gateKey: true },
  });

  return periodPoints({
    entries: Array.map(Array.filter(sources, isCovered(ctx)), ({ occurredAt }) => ({
      at: occurredAt,
      weight: 1,
    })),
    starts: Array.makeBy(STORY_CHART_MAX_POINTS, (offset) =>
      DateTime.add(first, { months: offset }),
    ),
    next: DateTime.add({ months: 1 }),
    label: (start) =>
      DateTime.formatUtc(start, { locale: "en-US", month: "short", year: "numeric" }),
  });
});

const conversationsByPhase = Effect.fn("stories.write.chart.conversationsByPhase")(function* (
  ctx: StoryPassContext,
) {
  const db = yield* PrismaService;

  const sources = yield* db.storySource.findMany({
    where: { storyId: ctx.storyId, kind: "conversation", state: "active" },
    select: { postId: true, gateKey: true },
  });
  const postIds = Array.dedupe(
    Array.filterMap(Array.filter(sources, isCovered(ctx)), ({ postId }) =>
      Option.fromNullable(postId),
    ),
  );
  const cards = yield* whenAny(
    postIds,
    db.conversationCard.findMany({ where: { id: { in: postIds } }, select: { phase: true } }),
  );

  return Array.filterMap(CONVERSATION_PHASE_ORDER, (phase) =>
    Option.map(
      Option.liftPredicate(
        Array.filter(cards, (card) => card.phase === phase).length,
        (count) => count > 0,
      ),
      (value) => ({ label: CONVERSATION_PHASE_LABELS[phase], value }),
    ),
  );
});

const metricPoints = ({ ctx, metric }: MetricOptions) =>
  Match.value(metric).pipe(
    Match.when("activityByWeek", () => activityByWeek(ctx)),
    Match.when("decisionsByMonth", () => decisionsByMonth(ctx)),
    Match.when("conversationsByPhase", () => conversationsByPhase(ctx)),
    Match.exhaustive,
  );

interface ChartNodeOptions {
  readonly ctx: StoryPassContext;
  readonly op: InsertChart;
  readonly points: ReadonlyArray<StoryChartPoint>;
  readonly seriesName: string;
}

const chartNode = ({ ctx, op, points, seriesName }: ChartNodeOptions) =>
  pipe(
    {
      blockId: null,
      chart: {
        kind: op.chartKind,
        title: op.title.text,
        series: [{ name: seriesName, points }],
      },
      sources: Array.take(
        citedSources(ctx, [
          ...op.title.cite,
          ...(op.data.source === "evidence" ? op.data.cite : []),
        ]),
        STORY_CHART_MAX_SOURCES,
      ),
    },
    Option.liftPredicate(Schema.is(StoryChartAttrsSchema)),
    Option.filter(() => points.length >= STORY_CHART_MIN_POINTS),
    Option.flatMap((attrs) =>
      Schema.decodeUnknownOption(Schema.parseJson(StoryNodeJsonSchema))(
        JSON.stringify({ type: STORY_NODE.chart, attrs }),
      ),
    ),
  );

export interface StoryChartNodeOptions {
  readonly ctx: StoryPassContext;
  readonly op: InsertChart;
}

export const storyChartNode = Effect.fn("stories.write.chartNode")(function* ({
  ctx,
  op,
}: StoryChartNodeOptions) {
  const { data } = op;

  if (data.source === "evidence") {
    return chartNode({
      ctx,
      op,
      points: data.points,
      seriesName: op.title.text.slice(0, SERIES_NAME_MAX).trim(),
    });
  }

  const points = yield* metricPoints({ ctx, metric: data.metric });

  return chartNode({ ctx, op, points, seriesName: METRIC_SERIES_NAMES[data.metric] });
});
