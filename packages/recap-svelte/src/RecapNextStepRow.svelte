<script lang="ts">
  import type { RecapActionItem, RecapAnnotationSlot } from "./types";
  import { m } from "@reintersect/copy/messages";
  import ReintersectMarkAvatar from "@reintersect/ui/components/ReintersectMarkAvatar";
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

  const ownerLabel = (name: string) => {
    const label = step.mine ? m.calls_recap_owner_you({ name }) : name;

    return step.probable ? m.calls_recap_voice_probably({ name: label }) : label;
  };

  const parts = $derived([
    step.ownerName === null && !grouped ? { label: m.calls_recap_unassigned() } : null,
    step.due === null
      ? null
      : { label: m.calls_recap_due({ date: formatRecapDue(step.due, local) }) },
  ]);
</script>

{#snippet owner()}
  {#if step.ownerName !== null}
    <span class="inline-flex min-w-0 items-center gap-1.5">
      {#if step.owner}
        <RecapAvatar
          id={step.owner.memberId ?? step.owner.id}
          name={step.owner.name}
          imageUrl={step.owner.image}
          srcset={step.owner.imageSrcset}
          sizes="16px"
          class="size-4"
        />
      {:else}
        <ReintersectMarkAvatar class="size-4 ring-1 ring-black/10 dark:ring-white/15" />
      {/if}
      <span class={cn("truncate", step.probable ? "text-muted-foreground" : "text-foreground/80")}>
        {ownerLabel(step.ownerName)}
      </span>
    </span>
  {/if}
{/snippet}

<li
  {...recapTargetAttributes(step.target)}
  class={cn(RECAP_ROW, "flex flex-col gap-1 text-sm leading-6", step.mine && RECAP_ROW_MINE)}
>
  <p data-recap-text class="[text-wrap:pretty]">{step.text}</p>
  <RecapMeta
    {parts}
    cites={step.cites}
    {times}
    {onCite}
    lead={step.ownerName === null ? undefined : owner}
  />
  {@render annotation?.(step.target, recapCiteContext(times, onCite))}
</li>
