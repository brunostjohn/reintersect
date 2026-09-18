<script lang="ts">
  import type { AvatarStackEntry } from "./shareEntries";
  import { cn } from "@reintersect/ui";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";

  interface Props {
    entries: readonly AvatarStackEntry[];
    sharedWithCount: number;
    max?: number;
    size?: "sm" | "md";
    class?: string;
  }

  const { entries, sharedWithCount, max = 3, size = "sm", class: className }: Props = $props();

  const visible = $derived(entries.slice(0, max));
  const overflow = $derived(Math.max(0, entries.length - max));
</script>

<div
  class={cn("flex items-center", size === "md" ? "-space-x-1" : "-space-x-2", className)}
  role="img"
  aria-label={`Shared with ${sharedWithCount} ${sharedWithCount === 1 ? "participant" : "participants"}`}
>
  {#each visible as entry (entry.kind + entry.id)}
    {#if entry.kind === "member"}
      <RowAvatar
        memberId={entry.id}
        user={entry.user}
        class={cn("ring-background rounded-full ring-2 [@media(hover:hover)]:group-hover/row:ring-muted", size === "md" ? "size-[22px] ring-primary-foreground group-hover/share:ring-accent" : "size-5")}
      />
    {:else}
      <span
        class={cn("bg-muted ring-background grid shrink-0 place-items-center rounded-full leading-none ring-2 [@media(hover:hover)]:group-hover/row:bg-background [@media(hover:hover)]:group-hover/row:ring-muted", size === "md" ? "size-[22px] bg-zinc-700 text-xs ring-primary-foreground group-hover/share:ring-accent" : "size-5 text-[10px]")}
        title={entry.name}
      >
        {entry.emoji ?? "#"}
      </span>
    {/if}
  {/each}

  {#if overflow > 0}
    <span
      class={cn("bg-muted text-muted-foreground ring-background grid shrink-0 place-items-center rounded-full font-medium tabular-nums ring-2 [@media(hover:hover)]:group-hover/row:bg-background [@media(hover:hover)]:group-hover/row:ring-muted", size === "md" ? "size-[22px] bg-zinc-700 text-[9px] font-semibold text-zinc-50 ring-primary-foreground group-hover/share:ring-accent" : "size-5 text-[9px]")}
    >
      +{overflow}
    </span>
  {/if}
</div>
