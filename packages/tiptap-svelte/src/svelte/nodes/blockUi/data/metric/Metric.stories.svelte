<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
  import { node } from "#svelte/nodes/blockUi/data/storyNodes.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Data/Metric",
    component: BlockUiDataStoryHarness,
  });

  const metrics = (...attrs: ReadonlyArray<Record<string, unknown>>) =>
    node(
      "uiMetrics",
      {},
      attrs.map((metric) => node("uiMetric", metric)),
    );

  const POPULATED = [
    metrics(
      {
        label: "Revenue",
        value: 48_200,
        format: "currency",
        currency: "USD",
        delta: { value: 0.12, percent: true, goodWhen: "up" },
        trend: [31, 34, 33, 38, 41, 40, 44, 48],
      },
      {
        label: "Error rate",
        value: 0.0042,
        format: "percent",
        delta: { value: 0.001, goodWhen: "down" },
        trend: [0.002, 0.0025, 0.0022, 0.003, 0.0041, 0.0038, 0.0042],
      },
      { label: "Open incidents", value: 3, delta: { value: 0 } },
      {
        label: "p95 latency",
        value: 182,
        unit: "ms",
        delta: { value: -24, goodWhen: "down" },
        trend: [240, 231, 228, 210, 199, 190, 182],
      },
    ),
  ];

  const COUNTS = [1, 2, 3, 5, 6].map((count) =>
    metrics(
      ...Array.from({ length: count }, (_, index) => ({
        label: `Region ${index + 1}`,
        value: 1200 * (index + 1),
        unit: "jobs",
      })),
    ),
  );

  const EDGE_CASES = [
    metrics(
      { label: "No delta or trend", value: 1284 },
      {
        label: "A label of thirty-two characters",
        value: 1_234_567_890.12,
        format: "currency",
        currency: "USD",
        delta: { value: 23.45, percent: true, goodWhen: "up" },
        trend: [1, 1],
      },
      { label: "Huge", value: 1e300, unit: "ops" },
      { label: "Tiny", value: 0.000_001 },
    ),
  ];
</script>

<Story name="Populated" args={{ content: POPULATED }} />
<Story name="Balanced counts" args={{ content: COUNTS, width: "wide" }} />
<Story name="Narrow" args={{ content: POPULATED, width: "narrow" }} />
<Story name="Edge cases" args={{ content: EDGE_CASES }} />
<Story name="Edge cases, narrow" args={{ content: EDGE_CASES, width: "narrow" }} />
<Story name="Dark" args={{ content: POPULATED, theme: "dark" }} />
