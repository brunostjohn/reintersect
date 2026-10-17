<script lang="ts">
  import type { LabAmbient } from "./types";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    ambient: LabAmbient;
    stacked?: boolean;
    class?: string;
  }

  const { ambient, stacked = false, class: className }: Props = $props();

  const detail = $derived(
    m.notifications_lab_ambient_line({
      messages: m.notifications_lab_count_messages({ count: ambient.messages }),
      conversations: m.notifications_lab_count_conversations({ count: ambient.conversations }),
    }),
  );
</script>

<button
  type="button"
  class={cn(
    "group grid w-full min-w-0 grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-x-2 rounded-lg px-2 text-start text-[13px] transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    stacked ? "py-1.5" : "h-9",
    className,
  )}
>
  <span class="text-center text-[15px] leading-none" aria-hidden="true"
    >{ambient.circle.emoji}</span
  >
  <span class={cn("flex min-w-0 gap-x-2", stacked ? "flex-col" : "items-center")}>
    <span class="shrink-0 font-medium leading-5 text-foreground/90">{ambient.circle.name}</span>
    <span class="min-w-0 truncate text-xs leading-4 tabular-nums text-muted-foreground">
      {detail}
    </span>
  </span>
  <ChevronRight
    class="size-3.5 shrink-0 text-muted-foreground/60 transition-colors group-hover:text-muted-foreground"
    aria-hidden="true"
  />
</button>
