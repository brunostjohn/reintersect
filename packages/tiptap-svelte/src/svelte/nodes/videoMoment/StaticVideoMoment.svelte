<script lang="ts">
  import Play from "@lucide/svelte/icons/play";
  import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
  import { cn } from "@reintersect/ui/utils";
  import { mentionChipClass } from "#svelte/nodes/mention/chipClass.ts";

  interface Props {
    assetId: string;
    timeMs: number;
    label: string;
    class?: string;
  }

  const { assetId, timeMs, label, class: className }: Props = $props();

  const timestamp = $derived(formatVideoTimestamp(timeMs));
</script>

<span
  data-type="videoMoment"
  data-asset-id={assetId}
  data-time-ms={timeMs}
  data-label={label}
  class={cn(mentionChipClass(false), "hover:bg-muted/80", className)}
>
  <Play class="size-3 shrink-0 fill-current" aria-hidden="true" />
  <span class="tabular-nums">{timestamp}</span>
  {#if label}
    <span class="max-w-[16ch] truncate">{label}</span>
  {/if}
</span>
