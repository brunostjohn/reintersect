<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { fn } from "storybook/test";
  import PaletteResultRow from "./PaletteResultRow.svelte";
  import PaletteRowStoryFrame from "./PaletteRowStoryFrame.svelte";
  import {
    STORY_RESULT,
    STORY_RESULT_EXCERPT_MATCH,
    STORY_RESULT_LOCKED,
    STORY_RESULT_LONG_TITLE,
    STORY_RESULT_NO_EMOJI,
    STORY_RESULT_NO_WHERE_STANDS,
  } from "./storyResultFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Palette/Row/Story",
    component: PaletteResultRow,
    parameters: { layout: "fullscreen" },
  });

  const onSelect = fn();
</script>

<Story asChild name="Story">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_RESULT} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Story with a long title">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_RESULT_LONG_TITLE} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Story without where it stands">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_RESULT_NO_WHERE_STANDS} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Story matched in its text">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_RESULT_EXCERPT_MATCH} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Story matched in a private part">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_RESULT_LOCKED} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Untitled story without an emoji">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_RESULT_NO_EMOJI} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Stories in a list">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_RESULT} {onSelect} />
    <PaletteResultRow result={STORY_RESULT_EXCERPT_MATCH} {onSelect} />
    <PaletteResultRow result={STORY_RESULT_LOCKED} {onSelect} />
    <PaletteResultRow result={STORY_RESULT_LONG_TITLE} {onSelect} />
    <PaletteResultRow result={STORY_RESULT_NO_WHERE_STANDS} {onSelect} />
    <PaletteResultRow result={STORY_RESULT_NO_EMOJI} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Stories in a list, light" parameters={{ darkMode: { current: "light" } }}>
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_RESULT} {onSelect} />
    <PaletteResultRow result={STORY_RESULT_EXCERPT_MATCH} {onSelect} />
    <PaletteResultRow result={STORY_RESULT_LOCKED} {onSelect} />
    <PaletteResultRow result={STORY_RESULT_LONG_TITLE} {onSelect} />
    <PaletteResultRow result={STORY_RESULT_NO_WHERE_STANDS} {onSelect} />
  </PaletteRowStoryFrame>
</Story>
