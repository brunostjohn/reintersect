<script lang="ts">
  import type { AgentMemorySummaryKind } from "$lib/analytics";
  import { m } from "@reintersect/copy/messages";
  import { Array } from "effect";
  import { useAgentNoun } from "$lib/preferences";

  interface SummaryList {
    readonly kind: "list";
    readonly items: ReadonlyArray<string>;
  }

  interface SummaryParagraph {
    readonly kind: "paragraph";
    readonly text: string;
  }

  type SummaryBlock = SummaryList | SummaryParagraph;

  interface Props {
    summary: string;
    summaryKind?: AgentMemorySummaryKind;
  }

  const { summary, summaryKind }: Props = $props();

  const agentNoun = useAgentNoun();

  const isBullet = (line: string) => line.startsWith("- ");

  const summaryBlocks = (text: string): ReadonlyArray<SummaryBlock> => {
    const lines = Array.filter(text.split("\n"), (line) => line.trim().length > 0).map((line) =>
      line.trim(),
    );

    if (!Array.isNonEmptyReadonlyArray(lines)) return [];

    return Array.flatMap(
      Array.groupWith(lines, (left, right) => isBullet(left) === isBullet(right)),
      (run): ReadonlyArray<SummaryBlock> =>
        isBullet(Array.headNonEmpty(run))
          ? [{ kind: "list", items: run.map((line) => line.slice(2).trim()) }]
          : run.map((line) => ({ kind: "paragraph", text: line })),
    );
  };

  const blocks = $derived(summaryBlocks(summary));
</script>

<div class="text-pretty break-words text-[13px] leading-relaxed">
  <div class="space-y-3">
    {#each blocks as block, index (index)}
      {#if block.kind === "list"}
        <ul class="list-disc space-y-2 pl-5">
          {#each block.items as item, itemIndex (itemIndex)}
            <li>{item}</li>
          {/each}
        </ul>
      {:else}
        <p>{block.text}</p>
      {/if}
    {/each}
  </div>

  {#if summaryKind === "fallback"}
    <p class="text-muted-foreground mt-4 text-xs">
      {m.settings_agents_memory_fallback_notice({ nounPlural: agentNoun.lowerPlural })}
    </p>
  {/if}
</div>
