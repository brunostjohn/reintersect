<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppMentionStoryHarness from "./AppMentionStoryHarness.svelte";

  const { Story } = defineMeta({ title: "Tiptap/Mentions/App mention" });
</script>

<Story name="Chips">
  <AppMentionStoryHarness />
</Story>
