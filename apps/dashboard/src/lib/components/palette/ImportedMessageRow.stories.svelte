<script module lang="ts">
  import type { ImportedMessageSearchResult } from "$lib/search/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { fn } from "storybook/test";
  import { resultKey } from "$lib/search/types";
  import ImportedMessageRow from "./ImportedMessageRow.svelte";
  import PaletteRowStoryFrame from "./PaletteRowStoryFrame.svelte";
  import { STORY_IMPORTED_MESSAGE, STORY_PROMOTED_IMPORTED_MESSAGE } from "./storyFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Palette/Imported message row",
    component: ImportedMessageRow,
    parameters: { layout: "fullscreen" },
  });

  const onSelect = fn();

  const DISCORD_MESSAGE: ImportedMessageSearchResult = {
    ...STORY_IMPORTED_MESSAGE,
    key: resultKey("importedMessage", "sam_discord"),
    id: "sam_discord",
    provider: "discord",
    title: "Does the palette remember the last search after a restart?",
    channelName: "help-forum",
    snippet: [
      { text: "Does the ", highlighted: false },
      { text: "palette", highlighted: true },
      { text: " remember the last search after a restart?", highlighted: false },
    ],
  };

  const DISCORD_PROMOTED: ImportedMessageSearchResult = {
    ...DISCORD_MESSAGE,
    key: resultKey("importedMessage", "sam_discord_forum"),
    id: "sam_discord_forum",
    title: "Crash on startup after the 0.9 update",
    postId: "post-forum",
    snippet: undefined,
  };
</script>

<Story asChild name="Slack message">
  <PaletteRowStoryFrame>
    <ImportedMessageRow result={STORY_IMPORTED_MESSAGE} {onSelect} />
    <ImportedMessageRow result={STORY_PROMOTED_IMPORTED_MESSAGE} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Discord message">
  <PaletteRowStoryFrame>
    <ImportedMessageRow result={DISCORD_MESSAGE} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Discord forum post opened as a conversation">
  <PaletteRowStoryFrame>
    <ImportedMessageRow result={DISCORD_PROMOTED} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Slack and Discord together">
  <PaletteRowStoryFrame>
    <ImportedMessageRow result={STORY_IMPORTED_MESSAGE} {onSelect} />
    <ImportedMessageRow result={DISCORD_MESSAGE} {onSelect} />
    <ImportedMessageRow result={DISCORD_PROMOTED} {onSelect} />
  </PaletteRowStoryFrame>
</Story>

<Story asChild name="Discord on a phone">
  <div class="w-[375px]">
    <PaletteRowStoryFrame>
      <ImportedMessageRow result={DISCORD_MESSAGE} {onSelect} />
    </PaletteRowStoryFrame>
  </div>
</Story>
