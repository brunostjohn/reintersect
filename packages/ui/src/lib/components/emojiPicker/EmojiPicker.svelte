<script lang="ts" module>
  import type { FuseIndex, default as FuseType } from "fuse.js";
  import emojiIndexJson from "$lib/emojiPickerIndex.json" with { type: "json" };
  import emojisJson from "./emojiData.json" with { type: "json" };

  const indexMemo = { current: null } as { current: FuseIndex<Emoji> | null };
  const emojisMemo = { current: null } as { current: EmojiMartData | null };
  const emojiListMemo = { current: null } as { current: Emoji[] | null };
  const emojiFuseMemo = { current: null } as { current: FuseType<Emoji> | null };

  const getIndex = () => {
    if (indexMemo.current) return indexMemo.current as FuseIndex<Emoji>;
    const index = Fuse.parseIndex(emojiIndexJson as any);
    indexMemo.current = index;
    return index;
  };

  const getEmojis = () => {
    if (emojisMemo.current) return emojisMemo.current;
    const emojis = emojisJson as EmojiMartData;
    emojisMemo.current = emojis;
    return emojis;
  };

  const getEmojiList = () => {
    if (emojiListMemo.current) return emojiListMemo.current;
    const emojis = emojisJson as EmojiMartData;
    emojiListMemo.current = Object.values(emojis.emojis);
    return emojiListMemo.current;
  };

  const getEmojiFuse = () => {
    if (emojiFuseMemo.current) return emojiFuseMemo.current;
    const fuse = new Fuse(
      getEmojiList(),
      {
        keys: [
          { name: "name", weight: 1 },
          { name: "keywords", weight: 0.5 },
          { name: "emoticons", weight: 0.2 },
        ],
        shouldSort: true,
        threshold: 0.3,
        isCaseSensitive: false,
        includeScore: true,
        minMatchCharLength: 1,
      },
      getIndex()
    );
    emojiFuseMemo.current = fuse;
    return fuse;
  };

  export const emojiFrecency = new Frecency<Emoji>({
    key: "emoji",
  });
</script>

<script lang="ts">
  import { Card } from "../ui";
  import EmojiCategory from "./EmojiCategory.svelte";
  import EmojiCategoryButton from "./EmojiCategoryButton.svelte";
  import EmojiSearch from "./EmojiSearch.svelte";
  import type { Emoji, EmojiMartData } from "./types";
  import { setContext } from "svelte";
  import { useScrollSpy } from "./scrollSpy.svelte";
  import { crossfade, fade } from "svelte/transition";
  import Fuse from "fuse.js";
  import { Debounced } from "runed";
  import EmojiSearchResults from "./EmojiSearchResults.svelte";
  import Frecency from "frecency";
  import RecentEmojiButton from "./RecentEmojiButton.svelte";
  import RecentEmoji from "./RecentEmoji.svelte";

  interface Props {
    emojis?: EmojiMartData;
    emojiIndex?: any;
    renderInCard?: boolean;
    onSelect?: (emoji: Emoji) => void;
  }

  const { emojis, emojiIndex, renderInCard = false, onSelect: onSelectProp }: Props = $props();

  let scrollDiv: HTMLDivElement | null = $state(null);

  const emojiPickerScrollSpy = useScrollSpy(() => ({ rootMargin: "-50% 0px", root: scrollDiv }));
  const spyStore = $state({ current: emojiPickerScrollSpy });

  setContext("emojiPickerScrollSpy", spyStore);

  const transition = crossfade({ fallback: (e) => fade(e, { duration: 100 }) });

  let searchValue = $state("");
  let debouncedSearchValue = new Debounced(() => searchValue, 100);
  const isSearchEmpty = $derived(!searchValue?.trim()?.length);

  const fuse = $derived(
    !emojis
      ? getEmojiFuse()
      : new Fuse(
          Object.values(emojis.emojis),
          {
            keys: [
              { name: "name", weight: 1 },
              { name: "keywords", weight: 0.5 },
              { name: "emoticons", weight: 0.2 },
            ],
            shouldSort: true,
            threshold: 0.3,
            isCaseSensitive: false,
            includeScore: true,
            minMatchCharLength: 1,
          },
          emojiIndex ? Fuse.parseIndex(emojiIndex) : getIndex()
        )
  );

  const searchResults = $derived(
    debouncedSearchValue.current
      ? fuse.search(debouncedSearchValue.current).map((result) => result.item)
      : []
  );

  const sortedSearchResults = $derived(
    // @ts-expect-error - this is fine
    emojiFrecency.sort({ searchQuery: debouncedSearchValue.current, results: searchResults })
  );

  const onSelect = (emoji: Emoji) => {
    onSelectProp?.(emoji);

    const recentEmoji = window.localStorage.getItem("reintersect::recentEmoji");
    if (!recentEmoji) {
      window.localStorage.setItem("reintersect::recentEmoji", JSON.stringify([emoji]));
    } else {
      const recentEmojiArray = JSON.parse(recentEmoji) as Emoji[];
      const index = recentEmojiArray.findIndex((e) => e.id === emoji.id);
      if (index !== -1) {
        recentEmojiArray.splice(index, 1);
      }
      recentEmojiArray.unshift(emoji);
      while (recentEmojiArray.length > 10) {
        recentEmojiArray.pop();
      }
      window.localStorage.setItem("reintersect::recentEmoji", JSON.stringify(recentEmojiArray));
    }
  };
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
      {#each (emojis ?? getEmojis()).categories as category (category.id)}
        <EmojiCategoryButton id={category.id} {transition} {isSearchEmpty} />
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
        <EmojiSearch bind:value={searchValue} />
        {#if sortedSearchResults.length > 0}
          <EmojiSearchResults
            searchResults={sortedSearchResults}
            searchQuery={searchValue}
            {onSelect}
          />
        {:else}
          <RecentEmoji emoji={emojis ?? getEmojis()} {onSelect} />
          {#each (emojis ?? getEmojis()).categories as category (category.id)}
            <EmojiCategory {category} emojis={emojis ?? getEmojis()} {onSelect} />
          {/each}
        {/if}
      </div>
    </div>
  </div>
{/snippet}
