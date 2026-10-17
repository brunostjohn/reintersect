<script lang="ts">
  import type { CallChatReaction } from "$lib/components/calls/types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import CallChatReactionChip from "./CallChatReactionChip.svelte";

  interface Props {
    reactions: readonly CallChatReaction[];
    selfIdentity?: string;
    onToggle?: (emoji: string) => void;
    class?: string;
  }

  const { reactions, selfIdentity, onToggle, class: className }: Props = $props();
</script>

{#if reactions.length > 0}
  <ul
    aria-label={m.calls_panel_chat_reactions_label()}
    class={cn("flex flex-wrap gap-1", className)}
  >
    {#each reactions as reaction (reaction.emoji)}
      <li>
        <CallChatReactionChip
          emoji={reaction.emoji}
          count={reaction.count}
          mine={selfIdentity !== undefined && reaction.identities.includes(selfIdentity)}
          {onToggle}
        />
      </li>
    {/each}
  </ul>
{/if}
