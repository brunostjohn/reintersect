<script lang="ts">
  import { Card } from "../ui";
  import EmojiCategory from "./EmojiCategory.svelte";
  import EmojiCategoryButton from "./EmojiCategoryButton.svelte";
  import EmojiSearch from "./EmojiSearch.svelte";
  import { createScrollSpy } from "@dexq/svelte-scrollspy";
  import type { EmojiMartData } from "./types";
  import { setContext } from "svelte";
  import { useScrollSpy } from "./scrollSpy.svelte";
  import { crossfade } from "svelte/transition";

  interface Props {
    emojis: EmojiMartData;
    renderInCard?: boolean;
  }

  const { emojis, renderInCard = false }: Props = $props();

  let scrollDiv: HTMLDivElement | null = $state(null);

  const emojiPickerScrollSpy = useScrollSpy(() => ({ rootMargin: "-50% 0px", root: scrollDiv }));
  const spyStore = $state({ current: emojiPickerScrollSpy });

  setContext("emojiPickerScrollSpy", spyStore);

  $effect(() => {
    spyStore.current = emojiPickerScrollSpy;
  });

  const transition = crossfade({});
</script>

{#if renderInCard}
  <Card.Root class="w-fit">
    {@render picker()}
  </Card.Root>
{:else}
  {@render picker()}
{/if}

{#snippet picker()}
  <div class="w-fit">
    <div class="flex w-full justify-around gap-2 border-b p-3">
      {#each emojis.categories as category (category.id)}
        <EmojiCategoryButton id={category.id} {transition} />
      {/each}
    </div>
    <div class="relative">
      <div
        class="pointer-events-none absolute left-0 top-0 z-0 h-[5.5rem] min-h-[5.5rem] w-full backdrop-blur-md backdrop-saturate-150"
        aria-hidden="true"
      ></div>
      <div
        class="flex h-80 max-h-80 w-fit flex-col overflow-y-auto overflow-x-hidden"
        bind:this={scrollDiv}
      >
        <EmojiSearch />
        {#each emojis.categories as category (category.id)}
          <EmojiCategory {category} {emojis} />
        {/each}
      </div>
    </div>
  </div>
{/snippet}
