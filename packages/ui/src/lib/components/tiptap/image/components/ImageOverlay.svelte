<script>
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { cn } from "$lib/utils";
</script>

<div
  class={cn(
    "flex flex-row items-center justify-center",
    "absolute inset-0 rounded bg-[var(--mt-overlay)] opacity-100 transition-opacity"
  )}
>
  <LoaderCircle className="size-7" />
</div>
