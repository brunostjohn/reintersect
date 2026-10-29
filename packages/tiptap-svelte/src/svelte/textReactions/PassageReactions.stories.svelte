<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PassageReactionsStoryHarness from "./PassageReactionsStoryHarness.svelte";
  import {
    ORPHANED_PASSAGE_ENTRIES,
    PASSAGE_STORY,
    TWO_PASSAGE_ENTRIES,
  } from "./passageReactionsFixtures.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Nodes/Story/Passage reactions",
    component: PassageReactionsStoryHarness,
  });
</script>

<Story name="Two passages" args={{ content: PASSAGE_STORY, entries: TWO_PASSAGE_ENTRIES }} />

<Story
  name="Orphaned passage"
  args={{ content: PASSAGE_STORY, entries: ORPHANED_PASSAGE_ENTRIES }}
/>

<Story name="No passages" args={{ content: PASSAGE_STORY, entries: [] }} />

<Story
  name="Light mode"
  args={{ content: PASSAGE_STORY, entries: TWO_PASSAGE_ENTRIES }}
  parameters={{ darkMode: { current: "light" } }}
/>
