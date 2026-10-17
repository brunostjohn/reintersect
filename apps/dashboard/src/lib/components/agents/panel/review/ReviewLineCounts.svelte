<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    additions: number;
    deletions: number;
    class?: string;
  }

  const { additions, deletions, class: className }: Props = $props();
</script>

<span class={cn("flex shrink-0 items-baseline gap-1.5 font-mono tabular-nums", className)}>
  <span class="text-emerald-700 dark:text-emerald-400" aria-hidden="true">+{additions}</span>
  <span class="text-red-700 dark:text-red-400" aria-hidden="true">−{deletions}</span>
  <span class="sr-only">{m.agents_review_line_counts({ additions, deletions })}</span>
</span>
