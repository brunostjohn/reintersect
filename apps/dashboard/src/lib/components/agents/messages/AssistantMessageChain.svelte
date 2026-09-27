<script lang="ts">
  import type { AgentMessageTiming } from "@reintersect/background-jobs/ai";
  import type { ChainPartItem } from "$lib/components/agents/parts/chainGroups";
  import type { WorkingLine } from "$lib/components/agents/workingLines";
  import type { AssistantChainSegment } from "./messageSegments";
  import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
  import { Collapsible, Shimmer } from "@reintersect/ui";
  import { untrack } from "svelte";
  import AssetReadGroupActivity from "$lib/components/agents/parts/AssetReadGroupActivity.svelte";
  import { groupAssetReads } from "$lib/components/agents/parts/assetReadGroups";
  import BrowserGroupActivity from "$lib/components/agents/parts/BrowserGroupActivity.svelte";
  import ChainPartActivity from "$lib/components/agents/parts/ChainPartActivity.svelte";
  import ChainStep from "$lib/components/agents/parts/ChainStep.svelte";
  import CodingToolActivity from "$lib/components/agents/parts/CodingToolActivity.svelte";
  import CommandGroupActivity from "$lib/components/agents/parts/CommandGroupActivity.svelte";
  import { groupCodingChainParts } from "$lib/components/agents/parts/chainGroups";
  import { getCodingToolPart } from "$lib/components/agents/parts/codingActivity";
  import { createCollapsiblePresence } from "$lib/components/agents/parts/collapsiblePresence.svelte";
  import ExplorationGroupActivity from "$lib/components/agents/parts/ExplorationGroupActivity.svelte";
  import FileChangeGroupActivity from "$lib/components/agents/parts/FileChangeGroupActivity.svelte";
  import MultiChoicePart from "$lib/components/agents/parts/MultiChoicePart.svelte";
  import MultiExecutePart from "$lib/components/agents/parts/MultiExecutePart.svelte";
  import ReadGroupActivity from "$lib/components/agents/parts/ReadGroupActivity.svelte";
  import Reasoning from "$lib/components/agents/parts/Reasoning.svelte";
  import ReasoningGroupActivity from "$lib/components/agents/parts/ReasoningGroupActivity.svelte";
  import { groupHeadedReasoning } from "$lib/components/agents/parts/reasoningGroups";
  import ChainSummary from "./ChainSummary.svelte";
  import { getChainConnectedSlugs, getChainQuestionCount, getChainToolSlugs } from "./chainFacts";
  import {
    formatWorkingLabel,
    getChainDurationMs,
    getChainSummary,
    getChainTickDelayMs,
  } from "./chainSummary";

  interface Props {
    segment: AssistantChainSegment;
    timing?: AgentMessageTiming;
    turnActive: boolean;
    line: WorkingLine;
    conversationId?: string;
  }

  const { segment, timing, turnActive, line, conversationId }: Props = $props();

  const chainActive = $derived(turnActive && !segment.complete);
  const hasContent = $derived(segment.parts.length > 0);
  const toolSlugs = $derived(getChainToolSlugs(segment.parts));
  const connectedSlugs = $derived(getChainConnectedSlugs(segment.parts));
  const needsAppNames = $derived(toolSlugs.length > 0 || connectedSlugs.length > 0);

  let nowMs = $state(Date.now());
  let latchedMs = $state(0);

  $effect(() => {
    if (!chainActive) return;

    const scheduledFromMs = nowMs;
    const delayMs = untrack(() =>
      getChainTickDelayMs({
        timing,
        startedAt: segment.startedAt,
        firstStepIndex: segment.firstStepIndex,
        nowMs: scheduledFromMs,
      }),
    );

    const timer = setTimeout(() => (nowMs = Date.now()), delayMs);

    return () => clearTimeout(timer);
  });

  const measuredMs = $derived(
    getChainDurationMs({
      timing,
      startedAt: segment.startedAt,
      firstStepIndex: segment.firstStepIndex,
      lastStepIndex: segment.lastStepIndex,
      runningAtMs: chainActive ? nowMs : undefined,
    }) ?? 0,
  );

  $effect(() => {
    if (measuredMs > untrack(() => latchedMs)) latchedMs = measuredMs;
  });

  const displayedMs = $derived(Math.max(latchedMs, measuredMs));

  let open = $derived(chainActive);
  const headerShimmer = $derived(chainActive && !(hasContent && open));
  const items = $derived(
    groupAssetReads(groupHeadedReasoning(groupCodingChainParts(segment.parts))),
  );

  const contentPresence = createCollapsiblePresence(() => open);

  const handleOpenChange = (next: boolean) => {
    if (next === open) return;

    open = next;
  };

  const facts = $derived({
    durationMs: displayedMs > 0 ? displayedMs : undefined,
    usedApps: [],
    totalCalls: toolSlugs.length,
    webSearchCalls: 0,
    connectedApps: [],
    questionCount: getChainQuestionCount(segment.parts),
  });
</script>

{#snippet chainPartStep(row: ChainPartItem, isLast: boolean, shimmer: boolean)}
  {@const part = row.part}
  {@const codingPart = getCodingToolPart(part)}
  {#if part.type === "reasoning"}
    <Reasoning {part} {isLast} {shimmer} {nowMs} />
  {:else if part.type === "tool-multiChoice"}
    <MultiChoicePart {part} {isLast} {shimmer} />
  {:else if part.type === "tool-ExecuteConnectorTools"}
    <MultiExecutePart {part} {isLast} {shimmer} />
  {:else if codingPart}
    <CodingToolActivity part={codingPart} {isLast} {shimmer} {conversationId} />
  {:else}
    <ChainStep {isLast}>
      <ChainPartActivity {part} {shimmer} />
    </ChainStep>
  {/if}
{/snippet}

{#snippet label()}
  <Shimmer as="span" active={headerShimmer} class="min-w-0 truncate">
    {#if chainActive}
      {formatWorkingLabel(line, displayedMs)}
    {:else if needsAppNames}
      <ChainSummary {facts} {line} {toolSlugs} {connectedSlugs} />
    {:else}
      {getChainSummary(facts, line)}
    {/if}
  </Shimmer>
{/snippet}

{#if hasContent}
  <Collapsible.Root
    {open}
    onOpenChange={handleOpenChange}
    class="group/chain mt-4 mb-2 w-full first:mt-2"
  >
    <Collapsible.Trigger
      class="text-muted-foreground hover:text-foreground flex max-w-full cursor-pointer items-center gap-1.5 text-left text-sm tabular-nums transition-colors"
    >
      {@render label()}
      <ChevronDownIcon
        class="size-4 shrink-0 transition-transform group-data-[state=open]/chain:rotate-180"
      />
    </Collapsible.Trigger>

    <Collapsible.Content
      class="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden transition-opacity duration-150 data-[state=closed]:opacity-0"
    >
      {#if contentPresence.present}
        <div class="pt-3">
          {#each items as item, index (item.kind === "part" ? item.partIndex : `${item.kind}-${item.partIndex}`)}
            {@const isLast = index === items.length - 1}
            {@const shimmer = chainActive && open && isLast}
            <div class="motion-reduce:animate-none" class:animate-chain-step-reveal={chainActive}>
              {#if item.kind === "reads"}
                <ReadGroupActivity parts={item.parts} {isLast} {shimmer} />
              {:else if item.kind === "mutations"}
                <FileChangeGroupActivity parts={item.parts} {isLast} {shimmer} />
              {:else if item.kind === "exploration"}
                <ExplorationGroupActivity parts={item.parts} {isLast} {shimmer} />
              {:else if item.kind === "browser"}
                <BrowserGroupActivity parts={item.parts} {isLast} {shimmer} />
              {:else if item.kind === "commands"}
                <CommandGroupActivity parts={item.parts} {isLast} {shimmer} {conversationId} />
              {:else if item.kind === "assetReads"}
                <AssetReadGroupActivity parts={item.parts} {isLast} {shimmer} live={chainActive} />
              {:else if item.kind === "reasoning"}
                <ReasoningGroupActivity parts={item.parts} {isLast} {shimmer} />
              {:else}
                {@render chainPartStep(item, isLast, shimmer)}
              {/if}
            </div>
          {/each}
        </div>
      {/if}
    </Collapsible.Content>
  </Collapsible.Root>
{:else}
  <div
    class="text-muted-foreground animate-message-reveal motion-reduce:animate-none mt-4 mb-2 flex max-w-full items-center text-sm tabular-nums first:mt-2"
  >
    {@render label()}
  </div>
{/if}
