<script lang="ts">
  import type { useScrollSpy } from "$lib/components/emojiPicker/scrollSpy.svelte";
  import type { Category, Emoji, EmojiMartData } from "$lib/components/emojiPicker/types";
  import { getContext } from "svelte";
  import { getEmojiCategoryPrettyName } from "$lib/components/emojiPicker/utils";
  import { cn } from "$lib/utils";

  interface Props {
    category: Category;
    emojis: EmojiMartData;
    fullWidth?: boolean;
    onSelect: (emoji: Emoji) => void;
  }

  const { category, emojis, fullWidth = false, onSelect }: Props = $props();

  const prettyName = $derived(getEmojiCategoryPrettyName(category));

  const emojiPickerScrollSpy = getContext<{ current: ReturnType<typeof useScrollSpy> }>(
    "emojiPickerScrollSpy",
  );

  const emojiStore = $derived(emojiPickerScrollSpy.current);

  const handleClick = (emoji: Emoji) => {
    onSelect(emoji);
  };
</script>

<div class="flex scroll-mt-12 flex-col pb-4 pt-1" id={category.id} {@attach emojiStore.spy}>
  <p class="sticky top-[3.5rem] px-[1rem] py-1 text-sm font-medium text-muted-foreground">
    {prettyName}
  </p>

  <div
    class={cn(
      "grid px-2",
      fullWidth ? "w-full grid-cols-8 sm:grid-cols-9" : "max-w-fit grid-cols-9"
    )}
  >
    {#each category.emojis as emojiCode (emojiCode)}
      {@const emoji = emojis.emojis[emojiCode]}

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
