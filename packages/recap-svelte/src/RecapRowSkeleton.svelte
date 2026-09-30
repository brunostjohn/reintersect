<script lang="ts">
  import Skeleton from "@reintersect/ui/components/Skeleton";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    class?: string;
  }

  const { class: className }: Props = $props();
</script>

<div class={cn("flex gap-2.5 px-2 py-2", className)} aria-hidden="true">
  <Skeleton class="mt-0.5 size-6 shrink-0 rounded-full" />
  <div class="flex min-w-0 flex-1 flex-col gap-2 pt-1">
    <Skeleton class="h-3 w-24" />
    <Skeleton class="h-3.5 w-11/12" />
    <Skeleton class="h-3.5 w-2/3" />
  </div>
</div>
