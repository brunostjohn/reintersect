<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { fn } from "storybook/test";
  import {
    STORY_APP_OBJECT,
    STORY_APP_OBJECT_BODY_MATCH,
    STORY_APP_OBJECT_SUBTITLE_MATCH,
    STORY_APP_OBJECT_WITH_ICON,
  } from "./appObjectStoryFixtures";
  import PaletteResultRow from "./PaletteResultRow.svelte";
  import PaletteRowStoryFrame from "./PaletteRowStoryFrame.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Palette/Row/App object",
    component: PaletteResultRow,
    parameters: { layout: "fullscreen" },
  });

  const onSelect = fn();
</script>

<Story asChild name="App object">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_APP_OBJECT} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="App object with an uploaded icon">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_APP_OBJECT_WITH_ICON} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="App object matched on its subtitle">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_APP_OBJECT_SUBTITLE_MATCH} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="App object matched on its body">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_APP_OBJECT_BODY_MATCH} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="App objects in a list">
  <PaletteRowStoryFrame>
    <PaletteResultRow result={STORY_APP_OBJECT} {onSelect} />
    <PaletteResultRow result={STORY_APP_OBJECT_SUBTITLE_MATCH} {onSelect} />
    <PaletteResultRow result={STORY_APP_OBJECT_BODY_MATCH} {onSelect} />
  </PaletteRowStoryFrame>
</Story>
