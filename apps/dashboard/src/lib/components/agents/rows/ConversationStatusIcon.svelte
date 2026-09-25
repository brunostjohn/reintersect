<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";

  interface Props {
    isGenerating: boolean;
    hasError: boolean;
    class?: string;
  }

  const { isGenerating, hasError, class: className }: Props = $props();
</script>

{#if isGenerating}
  <LoaderCircle class={cn("size-4 animate-spin", className)} />
{:else if hasError}
  <TriangleAlert
    class={cn("size-4 text-destructive", className)}
    aria-label={m.agents_status_last_reply_failed()}
  />
{/if}
