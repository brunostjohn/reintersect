<script lang="ts">
  import { cn } from "@reintersect/ui/utils";
  import { PopInLine } from "$lib/components/teams/postView/agentRuns";
  import ReelNumber from "./ReelNumber.svelte";

  interface Props {
    before: string;
    count: number;
    after: string;
    shimmer: boolean;
    class?: string;
  }

  const { before, count, after, shimmer, class: className }: Props = $props();
</script>

<span
  class={cn("inline-flex min-w-0 items-baseline gap-1 text-sm leading-5", className)}
  role="img"
  aria-label={`${before} ${count} ${after}`}
>
  <PopInLine
    text={before}
    changeKey={before}
    {shimmer}
    class="inline-block shrink-0 align-baseline text-sm leading-5"
  />
  <ReelNumber value={count} />
  <PopInLine
    text={after}
    changeKey={after}
    {shimmer}
    class="inline-block min-w-0 align-baseline text-sm leading-5"
  />
</span>
