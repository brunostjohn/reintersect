<script lang="ts">
  import type { BriefSentence as Sentence } from "$lib/components/notificationsLab/labScenarioFixtures";
  import Check from "@lucide/svelte/icons/check";
  import { m } from "@reintersect/copy/messages";
  import { settle } from "$lib/components/notificationsLab/labMotion";
  import BriefLine from "./BriefLine.svelte";

  interface Props {
    lines: ReadonlyArray<Sentence>;
    lastLooked: string;
  }

  const { lines, lastLooked }: Props = $props();
</script>

{#if lines.length === 0}
  <p class="flex h-9 items-center gap-2 px-2 text-[13px] text-muted-foreground" in:settle>
    <Check class="size-3.5 shrink-0" aria-hidden="true" />
    {m.notifications_lab_v2_nothing_new({ time: lastLooked })}
  </p>
{:else}
  <section class="flex flex-col gap-1" aria-label={m.notifications_lab_v2_since_title()} in:settle>
    <header class="flex h-7 items-baseline gap-2 px-1 pt-1">
      <h2 class="text-[13px] font-medium text-foreground">
        {m.notifications_lab_v2_since_title()}
      </h2>
      <span class="text-xs tabular-nums text-muted-foreground">
        {m.notifications_lab_v2_since_time({ time: lastLooked })}
      </span>
    </header>
    <div class="flex flex-col divide-y divide-border/50 px-1">
      {#each lines as sentence (sentence.id)}
        <BriefLine {sentence} />
      {/each}
    </div>
  </section>
{/if}
