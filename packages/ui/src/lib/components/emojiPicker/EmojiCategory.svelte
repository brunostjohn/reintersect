<script lang="ts">
  import { useScrollSpy } from "./scrollSpy.svelte";
  import { getContext } from "svelte";
  import type { Category, EmojiMartData } from "./types";
  import { getEmojiCategoryPrettyName } from "./utils";

  interface Props {
    category: Category;
    emojis: EmojiMartData;
  }

  const { category, emojis }: Props = $props();

  const prettyName = $derived(getEmojiCategoryPrettyName(category));

  const emojiPickerScrollSpy = getContext<{ current: ReturnType<typeof useScrollSpy> }>(
    "emojiPickerScrollSpy"
  );

  const emojiStore = $derived(emojiPickerScrollSpy.current);
</script>

<div class="flex flex-col pb-4 pt-1" id={category.id} {@attach emojiStore.spy}>
  <p class="text-muted-foreground sticky top-[3.5rem] px-[1rem] py-1 text-sm font-medium">
    {prettyName}
  </p>

  <div class="grid max-w-fit grid-cols-9 px-2">
    {#each category.emojis as emojiCode (emojiCode)}
      {@const emoji = emojis.emojis[emojiCode]}

      <button
        class="hover:bg-muted aspect-square max-w-fit rounded-full p-2 text-xl leading-none transition-all"
        >{emoji.skins[0].native}</button
      >
    {/each}
  </div>
</div>
