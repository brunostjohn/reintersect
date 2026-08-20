<script lang="ts">
  import type { AgentMessageTiming } from "@reintersect/background-jobs/ai";
  import type { AssistantChainSegment } from "$lib/components/agents/messageSegments";
  import type { WorkingLine } from "$lib/components/agents/workingLines";
  import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
  import { Collapsible, Shimmer } from "@reintersect/ui";
  import { Array } from "effect";
  import { untrack } from "svelte";
  import ChainSummary from "$lib/components/agents/ChainSummary.svelte";
  import {
    getChainConnectedSlugs,
    getChainQuestionCount,
    getChainToolSlugs,
  } from "$lib/components/agents/chainFacts";
  import {
    formatWorkingLabel,
    getChainDurationMs,
    getChainSummary,
    getChainTickDelayMs,
  } from "$lib/components/agents/chainSummary";
  import ChainPartActivity from "$lib/components/agents/parts/ChainPartActivity.svelte";
  import ChainStep from "$lib/components/agents/parts/ChainStep.svelte";
  import MultiChoicePart from "$lib/components/agents/parts/MultiChoicePart.svelte";
  import Reasoning from "$lib/components/agents/parts/Reasoning.svelte";

  interface Props {
    segment: AssistantChainSegment;
    timing?: AgentMessageTiming;
    isTrailingSegment: boolean;
    turnActive: boolean;
    line: WorkingLine;
    interactive?: boolean;
  }

  const {
    segment,
    timing,
    isTrailingSegment,
    turnActive,
    line,
    interactive = false,
  }: Props = $props();

  const chainActive = $derived(turnActive && isTrailingSegment);
  const hasContent = $derived(segment.parts.length > 0);
  const toolCalls = $derived(getChainToolSlugs(segment.parts));
  const toolSlugs = $derived(Array.dedupe(toolCalls));
  const connectedSlugs = $derived(getChainConnectedSlugs(segment.parts));
  const needsAppNames = $derived(toolSlugs.length > 0 || connectedSlugs.length > 0);

  let userExpanded = $state<boolean | null>(null);
  let nowMs = $state(Date.now());
  let latchedMs = $state(0);

  $effect(() => {
    if (!turnActive) return;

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
      runningAtMs: turnActive ? nowMs : undefined,
    }) ?? 0,
  );

  $effect(() => {
    if (measuredMs > untrack(() => latchedMs)) latchedMs = measuredMs;
  });

  const displayedMs = $derived(Math.max(latchedMs, measuredMs));

  const open = $derived(userExpanded ?? chainActive);
  const headerShimmer = $derived(chainActive && !(hasContent && open));

  const handleOpenChange = (next: boolean) => {
    if (next === open) return;

    userExpanded = next;
  };

  const facts = $derived({
    durationMs: displayedMs > 0 ? displayedMs : undefined,
    usedApps: [],
    totalCalls: toolCalls.length,
    connectedApps: [],
    questionCount: getChainQuestionCount(segment.parts),
  });
</script>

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
  <Collapsible.Root {open} onOpenChange={handleOpenChange} class="group/chain my-2 w-full">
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
      {#if open || interactive}
        <div class="pt-3">
          {#each segment.parts as { part, partIndex }, index (partIndex)}
            {@const isLast = index === segment.parts.length - 1}
            {@const shimmer = chainActive && open && isLast}
            <div class="motion-reduce:animate-none" class:animate-chain-step-reveal={chainActive}>
              {#if part.type === "reasoning"}
                <Reasoning {part} {isLast} {shimmer} {interactive} />
              {:else if part.type === "tool-multiChoice"}
                <MultiChoicePart {part} {isLast} {shimmer} {interactive} />
              {:else}
                <ChainStep {isLast}>
                  <ChainPartActivity {part} {shimmer} />
                </ChainStep>
              {/if}
            </div>
          {/each}
        </div>
      {/if}
    </Collapsible.Content>
  </Collapsible.Root>
{:else}
  <div class="text-muted-foreground my-2 flex max-w-full items-center text-sm tabular-nums">
    {@render label()}
  </div>
{/if}
