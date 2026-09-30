<script lang="ts">
  import type { RecapActionItem, RecapAnnotationSlot } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import RecapAvatar from "./RecapAvatar.svelte";
  import RecapMeta from "./RecapMeta.svelte";
  import { recapCiteContext } from "./recapModel";
  import { RECAP_ROW, RECAP_ROW_MINE } from "./recapRow";
  import { recapTargetAttributes } from "./recapTarget";
  import { formatRecapDue } from "./recapTime";

  interface Props {
    step: RecapActionItem;
    grouped: boolean;
    local: boolean;
    times: ReadonlyMap<number, number>;
    onCite?: (seq: number) => void;
    annotation?: RecapAnnotationSlot;
  }

  const { step, grouped, local, times, onCite, annotation }: Props = $props();

  const parts = $derived([
    step.owner === null && !grouped ? { label: m.calls_recap_unassigned() } : null,
    step.due === null
      ? null
      : { label: m.calls_recap_due({ date: formatRecapDue(step.due, local) }) },
  ]);
</script>

{#snippet owner()}
  {#if step.owner}
    <span class="inline-flex min-w-0 items-center gap-1.5">
      <RecapAvatar
        id={step.owner.memberId ?? step.owner.id}
        name={step.owner.name}
        imageUrl={step.owner.image}
        srcset={step.owner.imageSrcset}
        sizes="16px"
        class="size-4"
      />
      <span class="truncate text-foreground/80">
        {step.mine ? m.calls_recap_owner_you({ name: step.owner.name }) : step.owner.name}
      </span>
    </span>
  {/if}
{/snippet}

<li
  {...recapTargetAttributes(step.target)}
  class={cn(RECAP_ROW, "flex flex-col gap-1 text-sm leading-6", step.mine && RECAP_ROW_MINE)}
>
  <p data-recap-text class="[text-wrap:pretty]">{step.text}</p>
  <RecapMeta {parts} cites={step.cites} {times} {onCite} lead={step.owner ? owner : undefined} />
  {@render annotation?.(step.target, recapCiteContext(times, onCite))}
</li>
