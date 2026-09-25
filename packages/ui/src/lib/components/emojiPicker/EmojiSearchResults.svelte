<script lang="ts">
  import type { Emoji } from "#lib/components/emojiPicker/types.js";
  import { m } from "@reintersect/copy/messages";
  import { emojiFrecency } from "#lib/components/emojiPicker/EmojiPicker.svelte";

  interface Props {
    searchResults: Emoji[];
    searchQuery: string;
    onSelect: (emoji: Emoji) => void;
  }

  const { searchResults, searchQuery, onSelect }: Props = $props();

  const handleClick = (emoji: Emoji) => {
    emojiFrecency.save({
      searchQuery,
      selectedId: emoji.id,
    });
    onSelect(emoji);
  };
</script>

<div class="flex flex-col pb-4 pt-1">
  <p class="sticky top-[3.5rem] px-[1rem] py-1 text-sm font-medium text-muted-foreground">
    {m.ui_emoji_picker_search_results()}
  </p>

  <div class="grid max-w-fit grid-cols-9 px-2">
    {#each searchResults as emoji (emoji.id)}
      <button
        type="button"
        onclick={() => handleClick(emoji)}
        class="aspect-square max-w-fit rounded-full p-2 text-xl leading-none transition-all hover:bg-muted"
      >
        {emoji.skins[0].native}
      </button>
    {/each}
  </div>
</div>
