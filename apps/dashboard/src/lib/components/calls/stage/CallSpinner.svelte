<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    class?: string;
  }

  const { class: className }: Props = $props();
</script>

<span
  class={cn("inline-flex size-3.5 shrink-0 animate-spin motion-reduce:animate-none", className)}
  aria-hidden="true"
>
  <LoaderCircle class="!size-3.5" />
</span>
