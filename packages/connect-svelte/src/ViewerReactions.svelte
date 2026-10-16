<script lang="ts">
  import type { ViewReaction } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import ViewerReactionChip from "./ViewerReactionChip.svelte";

  interface Props {
    reactions: ReadonlyArray<ViewReaction>;
    interactive?: boolean;
    compact?: boolean;
    class?: string;
  }

  const { reactions, interactive = true, compact = false, class: className }: Props = $props();
</script>

{#if reactions.length > 0}
  <ul
    aria-label={m.connect_viewer_reactions_label()}
    class={cn("-m-[3px] flex flex-wrap items-center", className)}
  >
    {#each reactions as reaction (reaction.emoji)}
      <li class="flex">
        <ViewerReactionChip {reaction} {interactive} {compact} />
      </li>
    {/each}
  </ul>
{/if}
