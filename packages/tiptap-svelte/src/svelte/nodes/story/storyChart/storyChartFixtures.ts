import type { JSONContent } from "@tiptap/core";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic";
import {
  STORY_FIXTURE_GATES,
  storyDocument,
  storyTitleNode,
} from "#svelte/nodes/story/storiesFixtures.ts";

const paragraph = (blockId: string, value: string): JSONContent => ({
  type: "paragraph",
  attrs: { blockId },
  content: [{ type: "text", text: value }],
});

const reply = (ref: string, quote: string) => ({ kind: "reply", ref, quote });

const SOURCES = [
  reply("reply-ada", "Signups doubled the week the invite flow shipped."),
  reply("reply-grace", "We had 312 signups last week, the most since launch."),
  reply("reply-katherine", "Paid ads paused in week 3, so that dip is expected."),
];

const storyChart = (
  blockId: string,
  chart: unknown,
  sources: ReadonlyArray<unknown> = [],
): JSONContent => ({
  type: STORY_NODE.chart,
  attrs: { blockId, chart, sources },
});

const WEEKS = ["Sep 8", "Sep 15", "Sep 22", "Sep 29", "Oct 6", "Oct 13"];

const points = (values: ReadonlyArray<number>) =>
  values.map((value, index) => ({ label: WEEKS[index] ?? `Week ${index + 1}`, value }));

const BAR_CHART = {
  kind: "bar",
  title: "Signups per week",
  series: [{ name: "Signups", points: points([142, 168, 121, 233, 287, 312]) }],
};

const LINE_CHART = {
  kind: "line",
  title: "p95 page load by platform",
  unit: "ms",
  series: [
    { name: "Web", points: points([1840, 1720, 1690, 1410, 1260, 1190]) },
    { name: "iOS", points: points([1320, 1290, 1350, 1180, 1050, 980]) },
  ],
};

const DONUT_CHART = {
  kind: "donut",
  title: "Where support time went this month",
  unit: "h",
  series: [
    {
      name: "Hours",
      points: [
        { label: "Billing", value: 18 },
        { label: "Onboarding", value: 11 },
        { label: "Sync bugs", value: 7 },
        { label: "Exports", value: 3 },
      ],
    },
  ],
};

const AREA_CHART = {
  kind: "area",
  title: "Weekly active teams",
  series: [{ name: "Teams", points: points([38, 41, 44, 52, 57, 61]) }],
};

const NO_VALUES_CHART = {
  kind: "bar",
  title: "Failed deploys per week",
  series: [{ name: "Failures", points: points([0, 0, 0, 0, 0, 0]) }],
};

const TWO_SERIES_DONUT = {
  ...DONUT_CHART,
  series: [...DONUT_CHART.series, { ...DONUT_CHART.series[0], name: "Tickets" }],
};

const UNKNOWN_KIND = { ...BAR_CHART, kind: "pie" };

const LEAD = paragraph(
  "block-lead",
  "Growth picked up once the invite flow shipped, and support load moved to billing.",
);

const AFTER = paragraph("block-after", "We'll check these again after the pricing change lands.");

const chartStory = (...charts: ReadonlyArray<JSONContent>) =>
  storyDocument(storyTitleNode("Growth after the invite flow", "📈"), LEAD, ...charts, AFTER);

export const STORY_CHART_BAR = chartStory(storyChart("block-chart-bar", BAR_CHART, SOURCES));

export const STORY_CHART_LINE = chartStory(
  storyChart("block-chart-line", LINE_CHART, SOURCES.slice(0, 1)),
);

export const STORY_CHART_DONUT = chartStory(
  storyChart("block-chart-donut", DONUT_CHART, SOURCES.slice(0, 2)),
);

export const STORY_CHART_NO_VALUES = chartStory(storyChart("block-chart-zeros", NO_VALUES_CHART));

export const STORY_CHART_EMPTY = chartStory(
  storyChart("block-chart-null", null),
  storyChart("block-chart-blank", {}),
);

export const STORY_CHART_MALFORMED = chartStory(
  storyChart("block-chart-two-series-donut", TWO_SERIES_DONUT, SOURCES),
  storyChart("block-chart-unknown-kind", UNKNOWN_KIND, SOURCES),
  storyChart("block-chart-bad-sources", AREA_CHART, [{ kind: "rumour", ref: "" }]),
);

export const STORY_CHART_PRIVATE = storyDocument(
  storyTitleNode("Growth after the invite flow", "📈"),
  LEAD,
  {
    type: STORY_NODE.privateSection,
    attrs: { blockId: "block-private", gate: STORY_FIXTURE_GATES.circle },
    content: [
      paragraph("block-private-lead", "Billing tickets are why support time doubled."),
      storyChart("block-chart-private-donut", DONUT_CHART, SOURCES.slice(0, 2)),
      storyChart("block-chart-private-line", LINE_CHART, SOURCES),
    ],
  },
  AFTER,
);

export const STORY_CHART_EVERY_KIND = chartStory(
  storyChart("block-chart-bar", BAR_CHART, SOURCES),
  storyChart("block-chart-line", LINE_CHART, SOURCES.slice(0, 1)),
  storyChart("block-chart-area", AREA_CHART),
  storyChart("block-chart-donut", DONUT_CHART, SOURCES.slice(0, 2)),
);
