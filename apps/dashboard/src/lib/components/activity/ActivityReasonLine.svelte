<script lang="ts">
  import type { ActivityEntry } from "./types";
  import { cn } from "@reintersect/ui/utils";
  import ActivityReasonMark from "./ActivityReasonMark.svelte";
  import { settle } from "./activityMotion";
  import { reasonText } from "./activityReasons";

  interface Props {
    entry: ActivityEntry;
    column?: boolean;
    class?: string;
  }

  const { entry, column = false, class: className }: Props = $props();

  const NARROW_HIDDEN = "[@container_activity_(max-width:47.99rem)]:hidden";
</script>

{#key entry.reason}
  <p
    class={cn(
      "flex h-6 min-w-0 items-center text-[13px] leading-5",
      column ? "gap-2" : "gap-1.5",
      className,
    )}
    data-activity-reason=""
    in:settle
  >
    <span class={cn("flex shrink-0 items-center justify-center", column ? "w-6" : NARROW_HIDDEN)}>
      <ActivityReasonMark {entry} class={cn("size-4", column && NARROW_HIDDEN)} />
    </span>
    <span class="min-w-0 truncate text-foreground/85">{reasonText(entry)}</span>
  </p>
{/key}
