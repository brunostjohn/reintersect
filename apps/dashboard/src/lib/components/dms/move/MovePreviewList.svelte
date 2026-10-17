<script lang="ts">
  import type { MovePreviewLine } from "./moveRequests";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { ActorAvatar } from "$lib/components/identity";
  import { formatMoveTime } from "./moveRequests";

  interface Props {
    lines: ReadonlyArray<MovePreviewLine>;
    now: number;
    variant?: "compact" | "full";
    limit?: number;
    total?: number;
    class?: string;
  }

  const { lines, now, variant = "full", limit, total, class: className }: Props = $props();

  const shown = $derived(limit === undefined ? lines : lines.slice(0, limit));
  const hidden = $derived(Math.max(total ?? lines.length, lines.length) - shown.length);
</script>

{#snippet body(line: MovePreviewLine)}
  {#if line.text}
    {line.text}
  {:else}
    <span class="text-muted-foreground">{m.dm_extras_move_preview_attachment()}</span>
  {/if}
{/snippet}

{#if variant === "compact"}
  <ul class={cn("flex min-w-0 flex-col gap-0.5", className)} data-move-preview="compact">
    {#each shown as line (line.messageId)}
      <li class="flex min-w-0 items-center gap-1.5 text-[13px] leading-5">
        {#if line.author}
          <span class="shrink-0 font-medium text-foreground/90">{line.author.shortName}</span>
        {/if}
        <span class="min-w-0 flex-1 truncate text-foreground/75">{@render body(line)}</span>
        <time
          class="shrink-0 text-[11px] tabular-nums text-muted-foreground"
          datetime={new Date(line.at).toISOString()}
        >
          {formatMoveTime({ at: line.at, now })}
        </time>
      </li>
    {/each}
    {#if hidden > 0}
      <li class="text-xs leading-5 text-muted-foreground">
        {m.dm_extras_move_preview_more({ count: hidden })}
      </li>
    {/if}
  </ul>
{:else}
  <ul class={cn("flex min-w-0 flex-col gap-3", className)} data-move-preview="full">
    {#each shown as line (line.messageId)}
      <li class="flex min-w-0 gap-2.5">
        <div class="w-6 shrink-0">
          {#if line.author}
            <ActorAvatar identity={line.author.identity} sizes="24px" class="size-6" />
          {/if}
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex min-w-0 items-center gap-2">
            {#if line.author}
              <p class="truncate text-[13px] font-semibold leading-5">{line.author.name}</p>
            {/if}
            <time
              class="shrink-0 text-[11px] tabular-nums text-muted-foreground"
              datetime={new Date(line.at).toISOString()}
            >
              {formatMoveTime({ at: line.at, now })}
            </time>
          </div>
          <p class="line-clamp-4 break-words text-[13px] leading-5">
            {@render body(line)}
          </p>
        </div>
      </li>
    {/each}
  </ul>
{/if}
