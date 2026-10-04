<script lang="ts">
  import { useTimestamp } from "@reintersect/ui/useTimestamp";
  import { cn } from "@reintersect/ui/utils";
  import { useConnectHydration } from "./connectHydration.svelte";
  import { localViewerMoment, stableViewerDate } from "./viewerTime";

  interface Props {
    time: string;
    size?: "sm" | "xs";
    class?: string;
  }

  const { time, size = "sm", class: className }: Props = $props();

  const hydration = useConnectHydration();
  const relative = useTimestamp(() => ({ time: new Date(time), live: hydration.current }));

  const label = $derived(hydration.current ? relative.time : stableViewerDate(time));
  const moment = $derived(hydration.current ? localViewerMoment(time) : undefined);
</script>

<p
  class={cn(
    "leading-none text-muted-foreground",
    size === "xs" ? "text-[0.65rem] sm:text-xs" : "text-xs sm:text-sm",
    className,
  )}
  title={moment}
>
  <time datetime={time}>{label}</time>
</p>
