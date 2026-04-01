<script lang="ts">
  import type { crossfade } from "svelte/transition";
  import type { useScrollSpy } from "$lib/components/emojiPicker/scrollSpy.svelte";
  import Clock from "@lucide/svelte/icons/clock";
  import { getContext } from "svelte";
  import { cn, Tooltip } from "$lib/components/ui";

  interface Props {
    isSearchEmpty: boolean;
    transition: ReturnType<typeof crossfade>;
  }

  const { isSearchEmpty, transition }: Props = $props();

  const idx = $props.id();

  const emojiPickerScrollSpy = getContext<{ current: ReturnType<typeof useScrollSpy> }>(
    "emojiPickerScrollSpy",
  );

  const emojiStore = $derived(emojiPickerScrollSpy.current);
  const active = $derived(emojiStore.lastActiveId === "recent");
  const [send, receive] = $derived(transition);
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <button {...props} type="button" class="group relative">
        <Clock
          class={cn(
            "size-4 transition-colors group-hover:text-foreground",
            active ? "text-foreground" : "text-muted-foreground"
          )}
        />
        <span class="sr-only">Recent</span>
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
  <Tooltip.Content>Recent</Tooltip.Content>
</Tooltip.Root>
