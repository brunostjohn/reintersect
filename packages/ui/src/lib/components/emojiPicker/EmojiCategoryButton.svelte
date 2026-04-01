<script lang="ts">
  import type { crossfade } from "svelte/transition";
  import type { useScrollSpy } from "$lib/components/emojiPicker/scrollSpy.svelte";
  import type { Category, EmojiCategory } from "$lib/components/emojiPicker/types";
  import { getContext } from "svelte";
  import {
    getEmojiCategoryIcon,
    getEmojiCategoryPrettyName,
  } from "$lib/components/emojiPicker/utils";
  import { cn, Tooltip } from "$lib/components/ui";

  interface Props {
    id: EmojiCategory;
    transition: ReturnType<typeof crossfade>;
    isSearchEmpty: boolean;
  }

  const idx = $props.id();

  const { id, transition, isSearchEmpty }: Props = $props();

  const Icon = $derived(getEmojiCategoryIcon({ id } as Category));
  const prettyName = $derived(getEmojiCategoryPrettyName({ id } as Category));

  const emojiPickerScrollSpy = getContext<{ current: ReturnType<typeof useScrollSpy> }>(
    "emojiPickerScrollSpy",
  );

  const emojiStore = $derived(emojiPickerScrollSpy.current);
  const active = $derived(emojiStore.lastActiveId === id);

  const element = $derived([...emojiStore.targets.values()].find((target) => target.id === id));

  const [send, receive] = $derived(transition);
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <button
        {...props}
        type="button"
        class="group relative"
        onclick={() => element?.scrollIntoView({ behavior: "smooth" })}
      >
        <Icon
          class={cn(
            "size-4 transition-colors group-hover:text-foreground",
            active ? "text-foreground" : "text-muted-foreground"
          )}
        />
        <span class="sr-only">{prettyName}</span>
        {#if active && isSearchEmpty}
          <div
            aria-hidden="true"
            in:send={{ key: idx }}
            out:receive={{ key: idx }}
            class="pointer-events-none absolute -bottom-3 -left-[25%] h-0.5 w-[150%] bg-primary"
          ></div>
        {/if}
      </button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content>{prettyName}</Tooltip.Content>
</Tooltip.Root>
