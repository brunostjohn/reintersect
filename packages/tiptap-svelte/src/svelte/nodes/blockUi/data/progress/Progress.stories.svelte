<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
  import { node } from "#svelte/nodes/blockUi/data/storyNodes.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Data/Progress",
    component: BlockUiDataStoryHarness,
  });

  const POPULATED = [
    node("uiProgress", { label: "Migration", value: 64 }),
    node("uiProgress", { label: "Rollout", value: 3, max: 12, unit: "regions" }),
    node("uiProgress", { label: "Tests passing", value: 412, max: 420 }),
    node("uiProgress", { label: "Jobs processed", value: 18_402, max: 20_000, unit: "jobs" }),
    node("uiProgress", { label: "Sprint", value: 21, max: 21 }),
  ];

  const EDGE_CASES = [
    node("uiProgress", { value: 0 }),
    node("uiProgress", {
      label: "A progress label long enough to wrap onto a second line",
      value: 100,
    }),
    node("uiProgress", { label: "Tiny share", value: 0.4 }),
  ];
</script>

<Story name="Populated" args={{ content: POPULATED }} />
<Story name="Edge cases" args={{ content: EDGE_CASES, width: "narrow" }} />
<Story name="Dark" args={{ content: POPULATED, theme: "dark" }} />
