<script lang="ts">
  import type { AppRuntimeLogEntry } from "./types";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import CircleX from "@lucide/svelte/icons/circle-x";
  import Terminal from "@lucide/svelte/icons/terminal";
  import { m } from "@reintersect/copy/messages";
  import { formatAppDateTime, formatAppTime } from "./appLabels";

  const OK_OUTCOME = "ok";

  interface Props {
    entry: AppRuntimeLogEntry;
    versionNumber?: number;
  }

  const { entry, versionNumber }: Props = $props();

  const failed = $derived(entry.outcome !== OK_OUTCOME || entry.exceptions.length > 0);
  const startedAt = $derived(entry.eventTimestamp ?? entry.receivedAt);
</script>

<li>
  <details class="group">
    <summary
      class="flex cursor-pointer list-none items-start gap-3 px-4 py-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5 [@media(hover:hover)]:hover:bg-muted/40 [&::-webkit-details-marker]:hidden"
    >
      <span class="flex h-[1lh] shrink-0 items-center text-[13px]">
        <ChevronRight
          class="size-3.5 text-muted-foreground transition-transform group-open:rotate-90"
          aria-hidden="true"
        />
      </span>
      <div class="min-w-0 flex-1">
        <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <time
            class="text-[13px] font-medium tabular-nums"
            datetime={new Date(startedAt).toISOString()}
          >
            {formatAppDateTime(startedAt)}
          </time>
          <code class="font-mono text-xs {failed ? 'text-destructive' : 'text-muted-foreground'}">
            {entry.outcome}
          </code>
          {#if versionNumber !== undefined}
            <span class="font-mono text-xs text-muted-foreground">
              {m.apps_versions_number({ number: versionNumber })}
            </span>
          {/if}
        </div>
        <p class="mt-0.5 text-xs text-muted-foreground">
          {m.apps_logs_timing({ wall: entry.wallTime, cpu: entry.cpuTime })}
          <span aria-hidden="true">·</span>
          {m.apps_logs_line_count({ count: entry.logs.length })}
        </p>
      </div>
      {#if entry.exceptions.length > 0}
        <CircleX class="size-4 shrink-0 self-center text-destructive" aria-hidden="true" />
      {/if}
    </summary>

    <div class="space-y-3 border-t border-muted-foreground/15 bg-muted/30 px-4 py-3 sm:px-5">
      {#if entry.logs.length === 0 && entry.exceptions.length === 0}
        <p class="flex items-center gap-2 text-[13px] text-muted-foreground">
          <Terminal class="size-3.5" aria-hidden="true" />
          {m.apps_logs_no_output()}
        </p>
      {/if}
      {#if entry.logs.length > 0}
        <ol class="space-y-1 overflow-x-auto font-mono text-xs leading-relaxed">
          {#each entry.logs as line, index (index)}
            <li class="flex min-w-0 gap-3">
              <span class="shrink-0 tabular-nums text-muted-foreground">
                {formatAppTime(line.timestamp)}
              </span>
              <span
                class="w-11 shrink-0 uppercase {line.level === 'error'
                  ? 'text-destructive'
                  : 'text-muted-foreground'}"
                >{line.level}</span
              >
              <span class="min-w-0 whitespace-pre-wrap break-words">{line.message}</span>
            </li>
          {/each}
        </ol>
      {/if}
      {#each entry.exceptions as exception, index (index)}
        <div class="rounded-lg border border-destructive/30 px-3 py-2">
          <p class="font-mono text-xs font-medium text-destructive">{exception.name}</p>
          <p class="mt-1 whitespace-pre-wrap break-words font-mono text-xs">{exception.message}</p>
        </div>
      {/each}
      {#if entry.droppedLogs > 0}
        <p class="text-xs text-muted-foreground">
          {m.apps_logs_truncated({ count: entry.droppedLogs })}
        </p>
      {:else if entry.truncated}
        <p class="text-xs text-muted-foreground">{m.apps_logs_truncated_generic()}</p>
      {/if}
      {#if entry.deliveryId}
        <p class="text-xs text-muted-foreground">
          {m.apps_logs_delivery()}
          <code class="font-mono">{entry.deliveryId}</code>
        </p>
      {/if}
    </div>
  </details>
</li>
