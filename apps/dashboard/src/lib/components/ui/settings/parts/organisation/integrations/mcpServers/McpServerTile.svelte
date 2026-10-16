<script lang="ts">
  import Server from "@lucide/svelte/icons/server";
  import { cn } from "@reintersect/ui";

  interface Props {
    size?: "row" | "header";
    class?: string;
  }

  const { size = "row", class: className }: Props = $props();
</script>

<span
  class={cn(
    "flex shrink-0 items-center justify-center rounded-[20%] border bg-muted/40 text-muted-foreground",
    size === "header" ? "size-10" : "size-6",
    className,
  )}
  aria-hidden="true"
>
  <Server class={size === "header" ? "size-5" : "size-3.5"} strokeWidth={1.75} />
</span>
