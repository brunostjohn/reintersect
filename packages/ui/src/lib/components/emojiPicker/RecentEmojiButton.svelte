<script lang="ts">
  import { getContext } from "svelte";
  import { cn, Tooltip } from "../ui";
  import type { useScrollSpy } from "./scrollSpy.svelte";
  import { Clock } from "lucide-svelte";
  import { crossfade } from "svelte/transition";
  import type { EmojiMartData } from "./types";

  interface Props {
    isSearchEmpty: boolean;
    transition: ReturnType<typeof crossfade>;
  }

  const { isSearchEmpty, transition }: Props = $props();

  const emojiPickerScrollSpy = getContext<{ current: ReturnType<typeof useScrollSpy> }>(
    "emojiPickerScrollSpy"
  );

  const emojiStore = $derived(emojiPickerScrollSpy.current);
  const active = $derived(emojiStore.lastActiveId === "recent");
  const [send, receive] = $derived(transition);
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <button {...props} class="group relative">
        <Clock
          class={cn(
            "group-hover:text-foreground size-4 transition-colors",
            active ? "text-foreground" : "text-muted-foreground"
          )}
        />
        <span class="sr-only">Recent</span>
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
  <Tooltip.Content>Recent</Tooltip.Content>
</Tooltip.Root>
