<script lang="ts">
  import type { CirclesDraft } from "./circlesDraft.svelte";
  import { m } from "@reintersect/copy/messages";
  import FoldedChannelRow from "./FoldedChannelRow.svelte";

  interface Props {
    draft: CirclesDraft;
    editable?: boolean;
  }

  const { draft, editable = true }: Props = $props();

  const total = $derived(draft.folds.length);
</script>

{#if total > 0}
  <section
    class="flex flex-col gap-1.5 rounded-xl border border-border/70 px-3.5 pt-3 pb-1.5 sm:px-4"
    aria-label={m.slack_import_folded_heading()}
  >
    <div class="flex flex-col gap-0.5">
      <h3 class="flex items-baseline gap-2 text-[13px]">
        <span class="font-medium">{m.slack_import_folded_heading()}</span>
        <span class="text-muted-foreground tabular-nums"
          >{m.slack_import_count_channels({ count: total })}</span
        >
      </h3>
      <p class="text-pretty text-[13px] leading-5 text-muted-foreground">
        {m.slack_import_folded_description()}
      </p>
    </div>

    <ul class="flex flex-col">
      {#each draft.folds as fold (fold.channel.id)}
        <FoldedChannelRow {draft} {fold} {editable} />
      {/each}
    </ul>
  </section>
{/if}
