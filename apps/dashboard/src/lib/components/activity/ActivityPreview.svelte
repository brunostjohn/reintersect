<script lang="ts">
  import type { ActivityEntry, HeaderSlots } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn, Timestamp } from "@reintersect/ui";
  import { untitledLabel } from "./activityReasons";

  interface Props {
    entry: ActivityEntry;
    slots: HeaderSlots;
  }

  const { entry, slots }: Props = $props();
</script>

<header
  class="flex min-w-0 shrink-0 items-center gap-1 border-b border-border/70 py-2 pe-2 ps-3 [@container_activity_(min-width:48rem)]:ps-4"
  data-activity-preview-header=""
>
  {@render slots.leading()}
  <div class="flex min-w-0 flex-1 flex-col gap-0.5">
    <h2
      class={cn(
        "truncate text-sm font-semibold leading-5",
        entry.titleByMachine ? "text-muted-foreground" : "text-foreground",
      )}
    >
      {entry.title ?? untitledLabel(entry.subjectKind)}
    </h2>
    {@render slots.reason()}
  </div>
  {@render slots.actions()}
</header>

<article class="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-activity-preview={entry.id}>
  <div
    class="mx-auto flex w-full max-w-2xl flex-col gap-1 px-4 py-5 text-[13px] text-muted-foreground [@container_activity_(min-width:48rem)]:px-6"
  >
    <p class="tabular-nums">
      <Timestamp size="xs" time={entry.lastEventAt} live={false} />
    </p>
    {#if entry.summary}
      <p class="text-pretty text-foreground/85" data-activity-preview-summary="">{entry.summary}</p>
    {/if}
    {#if entry.unavailable}
      <p role="status" data-activity-unavailable="">{m.activity_unavailable()}</p>
    {:else}
      <p>{m.activity_preview_hint()}</p>
    {/if}
  </div>
</article>
