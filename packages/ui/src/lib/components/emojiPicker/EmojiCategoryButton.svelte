<script lang="ts">
  import { cn, Tooltip } from "../ui";
  import type { Category, EmojiCategory } from "./types";
  import { getEmojiCategoryIcon, getEmojiCategoryPrettyName } from "./utils";
  import { getContext } from "svelte";
  import { useScrollSpy } from "./scrollSpy.svelte";
  import { crossfade } from "svelte/transition";

  interface Props {
    id: EmojiCategory;
    transition: ReturnType<typeof crossfade>;
    isSearchEmpty: boolean;
  }

  const { id, transition, isSearchEmpty }: Props = $props();

  const Icon = $derived(getEmojiCategoryIcon({ id } as Category));
  const prettyName = $derived(getEmojiCategoryPrettyName({ id } as Category));

  const emojiPickerScrollSpy = getContext<{ current: ReturnType<typeof useScrollSpy> }>(
    "emojiPickerScrollSpy"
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
        class="group relative"
        onclick={() => element?.scrollIntoView({ behavior: "smooth" })}
      >
        <Icon
          class={cn(
            "group-hover:text-foreground size-4 transition-colors",
            active ? "text-foreground" : "text-muted-foreground"
          )}
        />
        <span class="sr-only">{prettyName}</span>
        {#if active && isSearchEmpty}
          <div
            aria-hidden="true"
            in:send={{}}
            out:receive={{}}
            class="bg-primary pointer-events-none absolute -bottom-3 -left-[25%] h-0.5 w-[150%]"
          ></div>
        {/if}
      </button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content>{prettyName}</Tooltip.Content>
</Tooltip.Root>
