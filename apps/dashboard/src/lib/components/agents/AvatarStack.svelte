<script lang="ts">
  import type { AvatarStackEntry } from "./shareEntries";
  import { cn } from "@reintersect/ui";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";

  interface Props {
    entries: readonly AvatarStackEntry[];
    sharedWithCount: number;
    max?: number;
    class?: string;
  }

  const { entries, sharedWithCount, max = 3, class: className }: Props = $props();

  const visible = $derived(entries.slice(0, max));
  const overflow = $derived(Math.max(0, entries.length - max));
</script>

<div
  class={cn("flex items-center -space-x-2", className)}
  role="img"
  aria-label={`Shared with ${sharedWithCount} ${sharedWithCount === 1 ? "participant" : "participants"}`}
>
  {#each visible as entry (entry.kind + entry.id)}
    {#if entry.kind === "member"}
      <RowAvatar
        memberId={entry.id}
        user={entry.user}
        class="ring-background size-5 rounded-full ring-2 [@media(hover:hover)]:group-hover/row:ring-muted"
      />
    {:else}
      <span
        class="bg-muted ring-muted grid size-5 shrink-0 place-items-center rounded-full text-[10px] ring-2 [@media(hover:hover)]:group-hover/row:bg-background [@media(hover:hover)]:group-hover/row:ring-background"
        title={entry.name}
      >
        {entry.emoji ?? "#"}
      </span>
    {/if}
  {/each}

  {#if overflow > 0}
    <span
      class="bg-muted text-muted-foreground ring-background grid size-5 shrink-0 place-items-center rounded-full text-[9px] font-medium tabular-nums ring-2 [@media(hover:hover)]:group-hover/row:bg-background [@media(hover:hover)]:group-hover/row:ring-muted"
    >
      +{overflow}
    </span>
  {/if}
</div>
