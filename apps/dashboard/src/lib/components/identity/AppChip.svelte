<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";

  interface Props {
    class?: string;
  }

  const { class: className }: Props = $props();
</script>

<span
  class={cn(
    "inline-flex h-4 items-center rounded-full border border-border px-1.5 pb-px text-[11px] font-medium leading-none text-muted-foreground",
    className,
  )}
>
  {m.circles_apps_app_chip()}
</span>
