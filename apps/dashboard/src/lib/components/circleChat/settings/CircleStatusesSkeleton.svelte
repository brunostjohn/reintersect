<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";

  const ROWS = [
    { key: "discussing", title: "w-24", line: "w-44" },
    { key: "waiting", title: "w-16", line: "w-64" },
    { key: "agreed", title: "w-16", line: "w-52" },
    { key: "decided", title: "w-16", line: "w-40" },
    { key: "doing", title: "w-14", line: "w-60" },
    { key: "done", title: "w-12", line: "w-56" },
    { key: "quiet", title: "w-14", line: "w-36" },
  ];
</script>

<div role="status" aria-label={m.circle_chat_settings_statuses_loading()} aria-busy="true">
  <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
    {#each ROWS as row, index (row.key)}
      {#if index > 0}
        <div class="border-t border-border/70"></div>
      {/if}
      <div class="flex items-center gap-3 px-4 py-3.5 sm:px-5">
        <span class="flex size-9 shrink-0 items-center justify-center">
          <Skeleton class="size-5 rounded-full" />
        </span>
        <div class="min-w-0 flex-1">
          <span class="block text-sm">
            <Skeleton class="inline-block h-3.5 align-middle {row.title}" />
          </span>
          <span class="mt-px block text-[13px]">
            <Skeleton class="inline-block h-3 max-w-[55vw] align-middle {row.line}" />
          </span>
        </div>
      </div>
    {/each}
  </div>
</div>
