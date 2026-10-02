<script lang="ts">
  import type { GroupedSubagent } from "./subagentGroups";
  import BotIcon from "@lucide/svelte/icons/bot";
  import { m } from "@reintersect/copy/messages";
  import { useConversationActivity } from "$lib/components/agents/activity/conversationActivity.svelte";
  import { taskPhase } from "$lib/components/agents/activity/conversationTasks";
  import {
    nestedDisclosureKey,
    partDisclosureKey,
    useDisclosure,
  } from "$lib/components/agents/disclosure";
  import ChainStep from "$lib/components/agents/parts/ChainStep.svelte";
  import CountedLine from "$lib/components/agents/parts/CountedLine.svelte";
  import SubagentStep from "./SubagentStep.svelte";
  import { subagentGroupSummary, subagentPartPhase } from "./subagentGroups";

  interface Props {
    parts: ReadonlyArray<GroupedSubagent>;
    isLast: boolean;
    shimmer: boolean;
    disclosureKey?: string;
  }

  const { parts, isLast, shimmer, disclosureKey }: Props = $props();

  const conversationActivity = useConversationActivity();
  const disclosure = useDisclosure(() => disclosureKey);

  const phases = $derived(
    parts.map((entry) => {
      const task = conversationActivity?.stepTask({
        toolCallId: entry.part.toolCallId,
        kind: "Subagent",
      });

      return task === undefined
        ? subagentPartPhase(entry)
        : taskPhase({ task, turnLive: conversationActivity?.turnLive ?? false });
    }),
  );
  const summary = $derived(subagentGroupSummary(phases));

  const open = $derived(disclosure.intent ?? false);
</script>

{#snippet detail()}
  <div class="pt-1" data-subagent-group-detail>
    {#each parts as entry, index (entry.partIndex)}
      <SubagentStep
        part={entry.part}
        step={entry.step}
        partIndex={entry.partIndex}
        isLast={index === parts.length - 1}
        shimmer={false}
        disclosureKey={nestedDisclosureKey(disclosureKey, partDisclosureKey(entry))}
      />
    {/each}
  </div>
{/snippet}

<ChainStep {isLast} expandable {detail} {open} onOpenChange={disclosure.set}>
  <span
    data-activity-icon
    class="inline-flex h-5 w-4 shrink-0 items-center justify-center [&>*]:shrink-0"
  >
    <BotIcon class="size-4 shrink-0" />
  </span>

  <span class="flex min-w-0 items-baseline gap-1.5 leading-5">
    <CountedLine {...summary.label} shimmer={shimmer || summary.ongoing} />
    {#if summary.unfinished > 0}
      <span data-subagent-group-unfinished class="text-muted-foreground/70 shrink-0 text-xs">
        {m.agents_activity_subagent_group_unfinished({ count: summary.unfinished })}
      </span>
    {/if}
  </span>
</ChainStep>
