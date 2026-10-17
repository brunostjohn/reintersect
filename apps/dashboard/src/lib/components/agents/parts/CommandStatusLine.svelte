<script lang="ts">
  import type { CommandStatusPresentation } from "./codingActivity";
  import CheckIcon from "@lucide/svelte/icons/check";
  import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
  import XIcon from "@lucide/svelte/icons/x";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    presentation: CommandStatusPresentation;
  }

  const { presentation }: Props = $props();
</script>

<span
  data-command-status-line
  class={cn(
    "flex shrink-0 items-center gap-1 text-[11px]",
    presentation.tone === "destructive" && "text-red-300",
    presentation.tone === "amber" && "text-amber-300",
    (presentation.tone === "muted" || presentation.tone === "success") && "text-zinc-400",
  )}
>
  {#if presentation.tone === "destructive"}
    <XIcon class="size-3 shrink-0" />
  {:else if presentation.tone === "amber"}
    <TriangleAlertIcon class="size-3 shrink-0" />
  {:else if presentation.tone === "success"}
    <CheckIcon class="size-3 shrink-0" />
  {/if}
  {presentation.label}
</span>
