<script lang="ts">
  import type { useScrollSpy } from "$lib/components/emojiPicker/scrollSpy.svelte";
  import type { Emoji, EmojiMartData } from "$lib/components/emojiPicker/types";
  import { getContext } from "svelte";
  import { cn } from "$lib/utils";

  interface Props {
    emoji: EmojiMartData;
    fullWidth?: boolean;
    onSelect: (emoji: Emoji) => void;
  }

  const { emoji: emojiData, fullWidth = false, onSelect }: Props = $props();

  const emojiPickerScrollSpy = getContext<{ current: ReturnType<typeof useScrollSpy> }>(
    "emojiPickerScrollSpy",
  );

  const emojiStore = $derived(emojiPickerScrollSpy.current);

  const getRecentEmoji = () => {
    const recentEmoji = window.localStorage.getItem("reintersect::recentEmoji");
    if (!recentEmoji) return null;
    return JSON.parse(recentEmoji) as Emoji[];
  };

  const fallbackEmoji = $derived(Object.values(emojiData.emojis).slice(0, 9));

  const recentEmoji = $derived(getRecentEmoji() ?? fallbackEmoji);

  const handleClick = (selectedEmoji: Emoji) => {
    onSelect(selectedEmoji);
  };
</script>

<div class="flex flex-col pb-1 pt-1" id="recent" {@attach emojiStore.spy}>
  <p class="sticky top-[3.5rem] px-[1rem] py-1 text-sm font-medium text-muted-foreground">Recent</p>

  <div
    class={cn(
      "grid px-2",
      fullWidth ? "w-full grid-cols-8 sm:grid-cols-9" : "max-w-fit grid-cols-9"
    )}
  >
    {#each recentEmoji as emoji (emoji.id)}
      <button
        type="button"
        class={cn(
          "aspect-square rounded-full p-2 text-xl leading-none transition-all hover:bg-muted",
          fullWidth ? "size-11" : "max-w-fit"
        )}
        onclick={() => handleClick(emoji)}
      >
        {emoji.skins[0].native}
      </button>
    {/each}
  </div>
</div>
