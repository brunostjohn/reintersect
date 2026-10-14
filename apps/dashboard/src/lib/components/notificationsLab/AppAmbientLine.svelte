<script lang="ts">
  import type { LabApp } from "./types";
  import Blocks from "@lucide/svelte/icons/blocks";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { m } from "@reintersect/copy/messages";

  interface Props {
    app: LabApp;
    count: number;
  }

  const { app, count }: Props = $props();
</script>

<button
  type="button"
  class="group grid h-9 w-full min-w-0 grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-x-2 rounded-lg px-2 text-start text-[13px] transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
>
  <span class="flex size-4 items-center justify-center rounded-[4px] bg-muted" aria-hidden="true">
    <Blocks class="size-2.5 text-foreground/80" />
  </span>
  <span class="flex min-w-0 items-center gap-2">
    <span class="shrink-0 font-medium text-foreground/90">{app.name}</span>
    <span class="min-w-0 truncate text-xs text-muted-foreground">
      {app.stream}
      · {m.notifications_lab_reason_app_activity({ count })}
    </span>
  </span>
  <ChevronRight
    class="size-3.5 shrink-0 text-muted-foreground/60 transition-colors group-hover:text-muted-foreground"
    aria-hidden="true"
  />
</button>
