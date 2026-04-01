<script lang="ts">
  import type { useScrollSpy } from "$lib/components/emojiPicker/scrollSpy.svelte";
  import type { Emoji, EmojiMartData } from "$lib/components/emojiPicker/types";
  import { getContext } from "svelte";

  interface Props {
    emoji: EmojiMartData;
    onSelect: (emoji: Emoji) => void;
  }

  const { emoji, onSelect }: Props = $props();

  const emojiPickerScrollSpy = getContext<{ current: ReturnType<typeof useScrollSpy> }>(
    "emojiPickerScrollSpy",
  );

  const emojiStore = $derived(emojiPickerScrollSpy.current);

  const getRecentEmoji = () => {
    const recentEmoji = window.localStorage.getItem("reintersect::recentEmoji");
    if (!recentEmoji) return null;
    return JSON.parse(recentEmoji) as Emoji[];
  };

  const fallbackEmoji = Object.values(emoji.emojis).slice(0, 9);

  const recentEmoji = $derived(getRecentEmoji() ?? fallbackEmoji);

  const handleClick = (emoji: Emoji) => {
    onSelect(emoji);
  };
</script>

<div class="flex flex-col pb-1 pt-1" id="recent" {@attach emojiStore.spy}>
  <p class="sticky top-[3.5rem] px-[1rem] py-1 text-sm font-medium text-muted-foreground">Recent</p>

  <div class="grid max-w-fit grid-cols-9 px-2">
    {#each recentEmoji as emoji (emoji.id)}
      <button
        type="button"
        class="aspect-square max-w-fit rounded-full p-2 text-xl leading-none transition-all hover:bg-muted"
        onclick={() => handleClick(emoji)}
      >
        {emoji.skins[0].native}
      </button>
    {/each}
  </div>
</div>
