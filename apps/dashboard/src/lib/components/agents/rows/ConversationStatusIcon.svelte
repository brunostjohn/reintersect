<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import ShieldQuestion from "@lucide/svelte/icons/shield-question";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    isWaiting: boolean;
    isGenerating: boolean;
    hasError: boolean;
    class?: string;
  }

  const { isWaiting, isGenerating, hasError, class: className }: Props = $props();
</script>

{#if isWaiting}
  <ShieldQuestion
    class={cn("size-4 text-brand-600 dark:text-brand-300", className)}
    aria-label={m.common_status_waiting_for_approval()}
  />
{:else if isGenerating}
  <LoaderCircle class={cn("size-4 animate-spin", className)} />
{:else if hasError}
  <TriangleAlert
    class={cn("size-4 text-destructive", className)}
    aria-label={m.agents_status_last_reply_failed()}
  />
{/if}
