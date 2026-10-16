<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
  import { block, node, text, uiText } from "#svelte/nodes/blockUi/frame/storyTree.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Text/Duration",
    component: BlockUiStoryHarness,
  });

  const DARK = { darkMode: { current: "dark" } };

  const row = (label: string, ms: number) =>
    uiText(undefined, text(`${label} `), node("uiDuration", { ms }));

  const DURATIONS = block(
    "Durations from zero to days",
    row("Cache warm-up took", 0),
    row("Build took", 252_000),
    row("Migration ran for", 7_500_000),
    row("The incident lasted", 2 * 86_400_000 + 3_600_000 + 61_000),
  );
</script>

<Story name="Durations" args={{ tree: DURATIONS }} />
<Story name="Durations, dark" args={{ tree: DURATIONS }} parameters={DARK} />
