<script lang="ts">
  import { cn } from "@reintersect/ui";
  import { activityFactTime, activityFullTime, activityRowTime } from "./activityTime";

  interface Props {
    at: number;
    format: "fact" | "list";
    class?: string;
  }

  const { at, format, class: className }: Props = $props();

  const text = $derived(format === "fact" ? activityFactTime(at) : activityRowTime(at, Date.now()));
</script>

<time
  datetime={new Date(at).toISOString()}
  title={activityFullTime(at)}
  class={cn("whitespace-nowrap tabular-nums", className)}
  data-activity-time={format}
>
  {text}
</time>
