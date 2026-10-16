<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
  import { node } from "#svelte/nodes/blockUi/data/storyNodes.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Data/Chart",
    component: BlockUiDataStoryHarness,
  });

  const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  const points = (values: ReadonlyArray<number>, labels = WEEK) =>
    values.map((value, index) => ({ label: labels[index] ?? `${index + 1}`, value }));

  const chart = (attrs: Record<string, unknown>, series: ReadonlyArray<unknown>) =>
    node("uiChart", { ...attrs, series });

  const BAR = [
    chart({ kind: "bar", title: "Deploys per day" }, [
      { name: "Deploys", points: points([4, 7, 5, 9, 12, 2, 1]) },
    ]),
  ];

  const GROUPED = [
    chart({ kind: "bar", title: "Tickets opened and closed", unit: "tickets" }, [
      { name: "Opened", points: points([12, 18, 9, 22, 15, 4, 3]) },
      { name: "Closed", points: points([10, 14, 13, 19, 21, 6, 2]) },
      { name: "Reopened", points: points([1, 3, 0, 2, 4, 0, 1]) },
    ]),
  ];

  const DASHED = [
    chart({ kind: "line", title: "p95 latency by surface", unit: "ms" }, [
      { name: "API", points: points([240, 231, 228, 262, 199, 190, 182]) },
      { name: "Web", points: points([310, 290, 305, 280, 260, 250, 255]) },
      { name: "Mobile", points: points([280, 300, 270, 275, 240, 235, 230]) },
    ]),
  ];

  const AREA = [
    chart({ kind: "area", title: "Active members" }, [
      { name: "Members", points: points([820, 860, 910, 940, 990, 760, 700]) },
    ]),
  ];

  const CURRENCY = [
    chart({ kind: "bar", title: "Revenue by week", format: "currency", currency: "USD" }, [
      { name: "Revenue", points: points([18_402, 21_900, 19_250, 24_100, 26_750]) },
    ]),
  ];

  const DONUT = [
    chart({ kind: "donut", title: "Where time went", unit: "h" }, [
      {
        name: "Hours",
        points: [
          { label: "Meetings", value: 12 },
          { label: "Reviews", value: 8 },
          { label: "Building", value: 21 },
          { label: "Support", value: 5 },
          { label: "Hiring", value: 2 },
        ],
      },
    ]),
  ];

  const DONUT_OTHER = [
    chart({ kind: "donut", title: "Traffic by country", format: "percent" }, [
      {
        name: "Share",
        points: [
          { label: "United States", value: 0.62 },
          { label: "Germany", value: 0.21 },
          { label: "Ireland", value: 0.14 },
          { label: "Iceland", value: 0.015 },
          { label: "Malta", value: 0.015 },
        ],
      },
    ]),
  ];

  const EMPTY = [
    chart({ kind: "line", title: "Failed deploys this week" }, [
      { name: "Failures", points: points([0, 0, 0, 0, 0, 0, 0]) },
    ]),
  ];

  const ONE_POINT = [
    chart({ kind: "bar", title: "Signups today" }, [
      { name: "Signups", points: [{ label: "Today", value: 38 }] },
    ]),
    chart({ kind: "line", title: "Error budget left", format: "percent" }, [
      { name: "Budget", points: [{ label: "Now", value: 0.72 }] },
    ]),
  ];

  const MONTHS = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];

  const MANY_POINTS = [
    chart(
      {
        kind: "line",
        title: "Monthly recurring revenue, two years",
        format: "currency",
        currency: "USD",
      },
      [
        {
          name: "MRR",
          points: Array.from({ length: 24 }, (_, index) => ({
            label: `${MONTHS[index % 12]} ${index < 12 ? "2025" : "2026"}`,
            value: 18_000 + index * 1350 + (index % 5) * 900,
          })),
        },
      ],
    ),
  ];

  const showData = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Show data" }));
    await expect(canvas.getByRole("button", { name: "Hide data" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  };
</script>

<Story name="Bar" args={{ content: BAR }} />
<Story name="Grouped bars with patterns" args={{ content: GROUPED }} />
<Story name="Dashed series" args={{ content: DASHED }} />
<Story name="Area" args={{ content: AREA }} />
<Story name="Currency axis" args={{ content: CURRENCY }} />
<Story name="Donut" args={{ content: DONUT }} />
<Story name="Donut Other" args={{ content: DONUT_OTHER }} />
<Story name="Empty" args={{ content: EMPTY }} />
<Story name="One point" args={{ content: ONE_POINT }} />
<Story name="Many points" args={{ content: MANY_POINTS }} />
<Story name="Show data" args={{ content: DASHED }} play={showData} />
<Story name="Narrow" args={{ content: [...GROUPED, ...DASHED, ...DONUT_OTHER], width: "narrow" }} />
<Story name="Dark" args={{ content: [...GROUPED, ...DASHED, ...DONUT], theme: "dark" }} />
