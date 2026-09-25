<script lang="ts">
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";

  interface Props {
    hasData: boolean;
  }

  const { hasData }: Props = $props();
</script>

<div
  class={cn(
    "flex items-center gap-3 rounded-lg border border-destructive/25 bg-destructive/5 px-4 py-3",
    { "min-h-40 flex-col justify-center px-6 text-center": !hasData },
  )}
  role="alert"
>
  <span class="rounded-full bg-destructive/10 p-2 text-destructive">
    <TriangleAlert class="size-4" />
  </span>
  <div class={cn("min-w-0 flex-1", { "flex-none": !hasData })}>
    <p class="text-sm font-medium">{m.circles_members_load_failed()}</p>
    <p class="mt-0.5 text-xs text-muted-foreground">
      {m.circles_members_load_failed_description()}
    </p>
  </div>
</div>
