<script lang="ts">
  import type { ReactionDisplay } from "$lib/components/replica/types";
  import Icon from "$lib/components/Icon.svelte";
  import { EASE_OUT, lerp } from "$lib/components/replica/base/motion";
  import { reactionEdge, reactionTintStyle } from "./reactionTints";

  interface Props {
    reactions: readonly ReactionDisplay[];
  }

  const { reactions }: Props = $props();

  const shown = $derived(reactions.filter((reaction) => reaction.progress > 0));

  const chipStyle = (progress: number) => {
    const eased = EASE_OUT(progress);

    return `opacity: ${eased}; transform: scale(${lerp([0.6, 1], eased)});`;
  };
</script>

<div class="mt-1 flex min-h-7 flex-wrap items-center gap-x-0 gap-y-1" data-chat-reactions="">
  {#each shown as reaction (reaction.emoji)}
    <span class="inline-block overflow-hidden" style={chipStyle(reaction.progress)}>
      <span
        class="reaction-chip relative m-[3px] flex min-h-6 select-none items-center justify-center rounded-full"
        style:--emoji-edge={reactionEdge(reaction.emoji)}
        data-reacted={reaction.reacted ? "" : undefined}
      >
        <span class="reaction-glass" aria-hidden="true">
          <span class="reaction-tint" style={reactionTintStyle(reaction.emoji)}></span>
        </span>
        <span class="relative flex items-center gap-1.5 px-2 py-[3px]">
          <span class="text-sm leading-none">{reaction.emoji}</span>
          <span
            class="block min-w-[1ch] text-center text-xs font-medium leading-none text-foreground tabular-nums"
          >
            {reaction.count}
          </span>
        </span>
      </span>
    </span>
  {/each}

  <span
    class="ml-1 inline-flex size-6 items-center justify-center rounded-full p-0.5 text-muted-foreground"
  >
    <Icon id="smile-plus" size={18} />
  </span>
</div>

<style>
  .reaction-chip {
    --glass-edge: hsl(0 0% 100% / 0.06);
    --glass-ring-width: 0px;
    --glass-shadow: hsl(0 0% 0% / 0.28);
    --glass-tint-opacity: 0.175;
  }

  .reaction-chip[data-reacted] {
    --glass-tint-opacity: 0.3;
    --glass-edge: color-mix(
      in srgb,
      var(--emoji-edge, hsl(var(--foreground) / 0.5)) 70%,
      hsl(var(--foreground) / 0.5)
    );
    --glass-ring-width: 1.5px;
  }

  .reaction-glass {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
    border-radius: inherit;
    background: linear-gradient(
      to bottom,
      hsl(var(--foreground) / 0.09),
      hsl(var(--foreground) / 0.035)
    );
    box-shadow:
      0 0 0 var(--glass-ring-width) var(--glass-edge),
      0 1px 2px var(--glass-shadow);
    backdrop-filter: blur(8px) saturate(1.2);
  }

  .reaction-tint {
    position: absolute;
    inset: 0;
    opacity: var(--glass-tint-opacity);
  }
</style>
