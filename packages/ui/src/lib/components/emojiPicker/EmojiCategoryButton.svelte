<script lang="ts">
  import type { crossfade } from "svelte/transition";
  import type { PickerCategoryId } from "#lib/components/emojiPicker/types.js";
  import { getEmojiPickerNavigationContext } from "#lib/components/emojiPicker/emojiPickerContext.js";
  import {
    getEmojiCategoryIcon,
    getEmojiCategoryPrettyName,
  } from "#lib/components/emojiPicker/utils.js";
  import * as Tooltip from "#lib/components/ui/tooltip/index.js";
  import { cn } from "#lib/utils.js";

  interface Props {
    id: PickerCategoryId;
    transition: ReturnType<typeof crossfade>;
    isSearchEmpty: boolean;
  }

  const idx = $props.id();

  const { id, transition, isSearchEmpty }: Props = $props();

  const Icon = $derived(getEmojiCategoryIcon(id));
  const prettyName = $derived(getEmojiCategoryPrettyName(id));

  const emojiPickerNavigation = getEmojiPickerNavigationContext();

  const active = $derived(emojiPickerNavigation.activeId === id);

  const [send, receive] = $derived(transition);

  const handleClick = () => {
    emojiPickerNavigation.scrollToCategory(id);
  };
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props: _triggerProps })}
      <button
        {..._triggerProps}
        type="button"
        aria-current={active && isSearchEmpty ? "true" : undefined}
        class="group relative flex size-9 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        onclick={handleClick}
      >
        <Icon
          class={cn(
            "size-7 rounded-md p-1.5 transition-colors group-hover:bg-muted group-hover:text-foreground",
            active ? "text-foreground" : "text-muted-foreground"
          )}
        />
        <span class="sr-only">{prettyName}</span>
        {#if active && isSearchEmpty}
          <div
            aria-hidden="true"
            in:send={{ key: idx }}
            out:receive={{ key: idx }}
            class="pointer-events-none absolute bottom-0 left-1/2 h-0.5 w-6 -translate-x-1/2 bg-primary"
          ></div>
        {/if}
      </button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content class="[@media(pointer:coarse)]:hidden">{prettyName}</Tooltip.Content>
</Tooltip.Root>
