<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
  import { block, line, status, text, uiText } from "#svelte/nodes/blockUi/frame/storyTree.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Data/Status",
    component: BlockUiStoryHarness,
  });

  const STATES = [
    "neutral",
    "queued",
    "running",
    "success",
    "warning",
    "failure",
    "done",
    "cancelled",
    "skipped",
    "blocked",
  ];

  const DEFAULT_WORDS = block(
    "Every state with its default word",
    ...STATES.map((state) => uiText(undefined, status(state))),
  );

  const LABELLED = block(
    "Labels next to the state they always speak",
    uiText(undefined, status("queued", "Waiting for a runner")),
    uiText(undefined, status("running", "Deploying")),
    uiText(undefined, status("failure", "Build failed")),
    uiText(undefined, status("done", "Merged")),
    uiText(undefined, status("blocked", "Blocked on review")),
  );

  const INLINE = block(
    "Statuses in running text",
    uiText(
      undefined,
      text("Production deploy is "),
      status("running", "rolling out"),
      text(" to 3 of 12 regions."),
    ),
    uiText(
      undefined,
      status("failure", "A long status label that wraps as a unit instead of squeezing"),
    ),
    line("Statuses keep their glyph and colour in every theme."),
  );
</script>

<Story name="Default words" args={{ tree: DEFAULT_WORDS }} />
<Story name="Default words, dark" args={{ tree: DEFAULT_WORDS, theme: "dark" }} />
<Story name="Labelled" args={{ tree: LABELLED }} />
<Story name="Inline in text, narrow" args={{ tree: INLINE, width: "narrow" }} />
