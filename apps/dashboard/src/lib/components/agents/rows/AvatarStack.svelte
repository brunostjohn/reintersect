<script lang="ts">
  import type { AvatarStackEntry } from "./shareEntries";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";

  interface Props {
    entries: readonly AvatarStackEntry[];
    sharedWithCount: number;
    max?: number;
    surface?: "row" | "pill";
    class?: string;
  }

  const { entries, sharedWithCount, max = 3, surface = "row", class: className }: Props = $props();

  const visible = $derived(entries.slice(0, max));
  const overflow = $derived(Math.max(0, entries.length - max));

  const discClass =
    "ring-background grid size-5 shrink-0 place-items-center rounded-full leading-none ring-2 transition-[background-color,box-shadow] [@media(hover:hover)]:group-hover/row:bg-background [@media(hover:hover)]:group-hover/row:ring-[color:var(--row-surface,hsl(var(--muted)))]";
  const circleClass = $derived(
    surface === "pill"
      ? "mr-2 grid size-5 shrink-0 place-items-center text-sm leading-none last:mr-0"
      : cn(discClass, "bg-muted text-[10px]"),
  );
</script>

<div
  class={cn("flex items-center -space-x-2", className)}
  role="img"
  aria-label={m.agents_row_shared_with_participants({ count: sharedWithCount })}
>
  {#each visible as entry (entry.kind + entry.id)}
    {#if entry.kind === "member"}
      <RowAvatar
        sizes="20px"
        memberId={entry.id}
        user={entry.user}
        class="ring-background size-5 rounded-full ring-2 transition-[box-shadow] [@media(hover:hover)]:group-hover/row:ring-[color:var(--row-surface,hsl(var(--muted)))]"
      />
    {:else}
      <span class={circleClass} title={entry.name}>{entry.emoji ?? "#"}</span>
    {/if}
  {/each}

  {#if overflow > 0}
    <span
      class={cn(discClass, "bg-muted text-muted-foreground text-[10px] font-medium tabular-nums")}
    >
      +{overflow}
    </span>
  {/if}
</div>
