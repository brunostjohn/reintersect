<script lang="ts">
  import type { StoryPhase } from "@reintersect/effect/schema";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    phase: StoryPhase;
    first: boolean;
  }

  const { phase, first }: Props = $props();
</script>

<p
  class={cn(
    "flex items-end px-3 pb-1.5 text-xs font-medium text-muted-foreground",
    first ? "h-8" : "h-11",
  )}
  data-story-group={phase}
>
  {m.circle_chat_status_phase({ phase })}
</p>
