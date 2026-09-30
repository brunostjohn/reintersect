<script lang="ts">
  import type { CallSummaryFigure, CallSummaryItemRef } from "@reintersect/calls";
  import type { RecapAnnotationSlot, RecapExtraRowsSlot } from "./types";
  import { callDebriefRef } from "@reintersect/calls";
  import { cn } from "@reintersect/ui/utils";
  import RecapMeta from "./RecapMeta.svelte";
  import { recapCiteContext, recapCites } from "./recapModel";
  import { RECAP_ROW } from "./recapRow";
  import { recapTargetAttributes } from "./recapTarget";

  interface Props {
    entries: readonly CallSummaryItemRef<CallSummaryFigure>[];
    times: ReadonlyMap<number, number>;
    onCite?: (seq: number) => void;
    topics?: boolean;
    annotation?: RecapAnnotationSlot;
    extraRows?: RecapExtraRowsSlot;
  }

  const { entries, times, onCite, topics = false, annotation, extraRows }: Props = $props();
</script>

<dl class="flex flex-col gap-3">
  {#each entries as { item, target, topic } (callDebriefRef(target))}
    <div
      {...recapTargetAttributes(target)}
      class={cn(RECAP_ROW, "flex flex-col gap-0.5 leading-5")}
    >
      <dt data-recap-text class="text-[13px] leading-5 text-muted-foreground [text-wrap:pretty]">
        {item.label}
      </dt>
      <dd class="flex min-w-0 flex-col gap-1 text-sm leading-6">
        <p data-recap-text class="[text-wrap:pretty]">{item.value}</p>
        <RecapMeta
          parts={[topics ? { label: topic.title } : null]}
          cites={recapCites(item.cites)}
          {times}
          {onCite}
        />
        {@render annotation?.(target, recapCiteContext(times, onCite))}
      </dd>
    </div>
  {/each}
  {@render extraRows?.("offer")}
</dl>
