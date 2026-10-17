<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { Array, Option } from "effect";
  import { circleDisplayName } from "./circleDraftGroup";
  import { useWorkbench } from "./workbench.svelte";

  const workbench = useWorkbench();
  const { draft, ui } = workbench;

  const COUNT_CLASS =
    "rounded-sm font-medium underline decoration-foreground/25 decoration-1 underline-offset-4 transition-colors hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  const SENTENCE_END = "after:inline-block after:font-normal after:content-['.']";

  const summary = $derived(draft.overview.summary);
  const folding = $derived(summary.conversations > 0);
  const general = $derived(
    Option.getOrUndefined(
      Option.filter(draft.overview.general, ({ channels }) => channels.length > 0),
    ),
  );

  const openCircles = () =>
    Option.map(
      Array.findFirst(draft.overview.circles, ({ isGeneral, included }) => included && !isGeneral),
      ({ key }) => ui.open({ kind: "circle", key }, true),
    );

  const openGeneral = () =>
    Option.map(draft.overview.general, ({ key }) => ui.open({ kind: "circle", key }, true));
</script>

{#snippet staying(label: string)}
  <button
    type="button"
    class={cn(COUNT_CLASS, SENTENCE_END)}
    onclick={() => ui.open({ kind: "staying" }, true)}
  >
    {label}
  </button>
{/snippet}

{#snippet conversations(label: string)}
  {m.chat_import_summary_and()}
  <button
    type="button"
    class={cn(COUNT_CLASS, SENTENCE_END)}
    onclick={() => ui.open({ kind: "conversations" }, true)}
  >
    {label}
  </button>
{/snippet}

<p class="min-w-0 text-pretty text-sm leading-6 tabular-nums">
  {#if summary.circles > 0}
    {m.chat_import_count_channels({ count: summary.channels })}
    {m.chat_import_summary_become({ count: summary.channels })}
    <button type="button" class={cn(COUNT_CLASS, !folding && SENTENCE_END)} onclick={openCircles}>
      {m.chat_import_count_circles({ count: summary.circles })}
    </button>
    {#if folding}
      {@render conversations(m.chat_import_summary_general_conversations({ count: summary.conversations }))}
    {/if}
    {#if summary.staying > 0}
      {@render staying(workbench.copy.staying({ count: summary.staying }))}
    {/if}
  {:else if general}
    <button type="button" class={cn(COUNT_CLASS, !folding && SENTENCE_END)} onclick={openGeneral}>
      {m.chat_import_summary_general({
        count: general.channels.length,
        circle: circleDisplayName(general),
      })}
    </button>
    {#if folding}
      {@render conversations(
        m.chat_import_summary_general_conversations({ count: summary.conversations }),
      )}
    {/if}
    {#if summary.staying > 0}
      {@render staying(workbench.copy.staying({ count: summary.staying }))}
    {/if}
  {:else if summary.staying > 0}
    {@render staying(workbench.copy.allStaying({ count: summary.staying }))}
  {/if}
</p>
