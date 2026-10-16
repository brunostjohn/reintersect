<script lang="ts">
  import type { ConversationListCore } from "$lib/components/agents/conversation";
  import type { AgentSegmentEventRow } from "$lib/components/agents/model";
  import type { TurnView } from "$lib/components/agents/turns";
  import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { Button, Collapsible, cn, Shimmer } from "@reintersect/ui";
  import { getAgentChainItemsQuery } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { Array } from "effect";
  import { untrack } from "svelte";
  import { PendingTryApprovals } from "$lib/components/agents/appBuilder";
  import { useDisclosure } from "$lib/components/agents/disclosure";
  import {
    isHarnessConversation,
    projectHarnessDetail,
  } from "$lib/components/agents/harness/harnessItems";
  import { PendingIntegrationRequests } from "$lib/components/agents/integrations";
  import ChainSummary from "$lib/components/agents/messages/ChainSummary.svelte";
  import {
    formatWorkingLabel,
    getChainSummary,
  } from "$lib/components/agents/messages/chainSummary";
  import { StepReveal, useHeightMotion, useSettleSwap } from "$lib/components/agents/motion";
  import { ALERT_ICON } from "$lib/components/agents/parts/activity";
  import ChainStep from "$lib/components/agents/parts/ChainStep.svelte";
  import { createCollapsiblePresence } from "$lib/components/agents/parts/collapsiblePresence.svelte";
  import { provideItemDetailScope } from "$lib/components/agents/parts/itemDetail";
  import PartActivity from "$lib/components/agents/parts/PartActivity.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useRowInteractive } from "$lib/hooks";
  import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import ChainSegmentItems from "./ChainSegmentItems.svelte";
  import { useChainClock } from "./chainClock.svelte";
  import { useChainItems } from "./chainItems.svelte";
  import {
    provideSegmentContexts,
    SEGMENT_ROW_CLASS,
    turnHasRenderedContent,
  } from "./segmentRow.svelte";

  const CHAIN_DISCLOSURE_KEY = "chain";
  const LOADING_SHIMMER_DELAY_MS = 150;
  const COMPLETE_SETTLE_MS = 300;

  interface Props {
    core: ConversationListCore;
    turn: TurnView;
    row: AgentSegmentEventRow;
  }

  const { core, turn, row }: Props = $props();

  const segment = $derived(row.assistantSegment);
  const summary = $derived(segment.summary);
  const patch = $derived(turn.openChainPatch(segment.anchor));
  const liveItems = $derived(turn.liveItems(segment.anchor));
  const itemsQueryRequest = $derived(
    getAgentChainItemsQuery({ conversationId: segment.conversationId, segmentId: segment.id }),
  );
  const harness = $derived(
    isHarnessConversation(core.conversationType)
      ? { live: turn.turnActive, toolTiming: turn.toolTiming }
      : undefined,
  );
  const projectDetail = $derived(harness === undefined ? undefined : projectHarnessDetail(harness));

  provideSegmentContexts(() => ({ conversationId: core.conversationId, turn, segment }));
  provideItemDetailScope(() => ({
    conversationId: segment.conversationId,
    messageId: segment.assistantMessageId,
    livePart: (partIndex) => liveItems.find((item) => item.partIndex === partIndex)?.part,
    project: projectDetail,
  }));

  const complete = $derived(segment.complete || patch?.complete === true);
  const chainActive = $derived(turn.chainsActive && !complete);
  const disclosure = useDisclosure(() => CHAIN_DISCLOSURE_KEY, { active: () => chainActive });
  const wantOpen = $derived(disclosure.intent ?? chainActive);
  const wantPresence = createCollapsiblePresence(() => wantOpen);

  const queried = $derived(row.live !== true && (summary?.itemCount ?? 0) > 0);

  const itemsQuery = useZeroQuery(
    () => (queried && (wantOpen || wantPresence.present) ? itemsQueryRequest : undefined),
    { ttl: "5m" },
  );

  const chain = useChainItems({
    liveItems: () => liveItems,
    persisted: () => itemsQuery.current ?? [],
    bodyShown: () => motion.present,
    bridging: () => queried && !itemsQuery.complete,
  });

  const itemCount = $derived((summary?.itemCount ?? 0) + (patch?.added.itemCount ?? 0));
  const failed = $derived(queried && itemsQuery.error !== undefined);
  let retrying = $state(false);
  let completeSettled = $state(false);

  $effect(() => {
    if (itemsQuery.details?.type !== "unknown") retrying = false;
  });

  $effect(() => {
    if (!itemsQuery.complete) return;

    const timer = setTimeout(() => (completeSettled = true), COMPLETE_SETTLE_MS);

    return () => {
      clearTimeout(timer);
      completeSettled = false;
    };
  });

  const loaded = $derived(!queried || failed || chain.items.length >= itemCount || completeSettled);
  let heldOpen = $state(false);

  $effect.pre(() => {
    if (!wantOpen) heldOpen = false;
    else if (loaded) heldOpen = true;
  });

  const ready = $derived(loaded || heldOpen);
  const open = $derived(wantOpen && ready);
  const loading = $derived(wantOpen && !ready);
  const motion = useHeightMotion(() => open);
  const bodyId = $props.id();

  let slowLoading = $state(false);

  $effect(() => {
    if (!loading) return;

    const timer = setTimeout(() => (slowLoading = true), LOADING_SHIMMER_DELAY_MS);

    return () => {
      clearTimeout(timer);
      slowLoading = false;
    };
  });

  let rowElement = $state<HTMLElement | null>(null);
  const interactive = useRowInteractive(() => rowElement);
  const intent = usePrefetchIntent();

  usePrefetch(() => ({
    queries: queried && interactive.ready && intent.active ? itemsQueryRequest : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));

  const hasContent = $derived(itemCount > 0 || chain.items.length > 0);
  const gainedContent = untrack(() => !hasContent);
  const stepReveal = new StepReveal(gainedContent);
  const swap = useSettleSwap(() => chainActive);
  const toolSlugs = $derived(
    Array.flatMap([...(summary?.toolCalls ?? []), ...(patch?.added.toolCalls ?? [])], (call) =>
      Array.replicate(call.slug, call.count),
    ),
  );
  const connectedSlugs = $derived(
    Array.dedupe([...(summary?.connectedSlugs ?? []), ...(patch?.added.connectedSlugs ?? [])]),
  );
  const needsAppNames = $derived(toolSlugs.length > 0 || connectedSlugs.length > 0);
  const chainOrdinal = $derived(summary?.chainOrdinal ?? 0);
  const line = $derived(turn.line(chainOrdinal));
  const startedAt = $derived(
    summary?.startedAt ?? (chainOrdinal === 0 ? turn.startedAt : undefined),
  );

  const clock = useChainClock(() => ({
    running: chainActive,
    timing: turn.timing,
    startedAt,
    firstStepIndex: segment.firstStepIndex,
    lastStepIndex: patch?.lastStepIndex ?? segment.lastStepIndex,
    recordedMs: patch?.durationMs ?? summary?.durationMs,
  }));

  const facts = $derived({
    durationMs: clock.displayedMs > 0 ? clock.displayedMs : undefined,
    usedApps: [],
    totalCalls: toolSlugs.length,
    webSearchCalls: (summary?.webSearchCount ?? 0) + (patch?.added.webSearchCount ?? 0),
    connectedApps: [],
    questionCount: (summary?.questionCount ?? 0) + (patch?.added.questionCount ?? 0),
    subagentCount: (summary?.subagentCount ?? 0) + (patch?.added.subagentCount ?? 0),
  });
  const workingLabel = $derived(formatWorkingLabel(line, clock.displayedMs));
  const workingName = $derived(formatWorkingLabel(line));
  const headerShimmer = $derived((chainActive && !(hasContent && open)) || slowLoading);
  const revealHeld = $derived(
    turn.revealPending &&
      !hasContent &&
      !turnHasRenderedContent({ turn, tailRows: core.turns.tailRows }),
  );
  const dormant = $derived(!(hasContent || complete || chainActive));
  const statusText = $derived.by(() => {
    if (loading || retrying) return m.agents_activity_chain_steps_loading();
    if (failed && open) return m.agents_activity_chain_steps_load_failed();

    return "";
  });

  const handleOpenChange = (next: boolean) => {
    if (next === open) return;

    disclosure.set(next);
  };

  const retry = () => {
    retrying = true;
    itemsQuery.refetch();
  };
</script>

{#snippet settledLabel()}
  {#if needsAppNames}
    <ChainSummary {facts} {line} {toolSlugs} {connectedSlugs} />
  {:else}
    {getChainSummary(facts, line)}
  {/if}
{/snippet}

{#snippet label()}
  <Shimmer as="span" active={headerShimmer} class="grid min-w-0 text-pretty">
    <!-- biome-ignore format: the working and settled labels must stay adjacent with no whitespace text node between them -->
    {#if chainActive || swap.settling}
      <span
        class={cn(
          "[grid-area:1/1] transition-[opacity,filter] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
          !chainActive && "opacity-0 blur-[2px]",
        )}
        aria-hidden={!chainActive || undefined}
      >
        {#if workingLabel === workingName}
          {workingLabel}
        {:else}
          <span aria-hidden="true">{workingLabel}</span><span class="sr-only">{workingName}</span>
        {/if}
      </span>
    {/if}{#if !chainActive}
      <span class={cn("[grid-area:1/1]", swap.settling && "animate-chain-settle-in")}>
        {@render settledLabel()}
      </span>
    {/if}
  </Shimmer>
{/snippet}

<div
  bind:this={rowElement}
  class={cn(
    "w-full transition-opacity duration-150 ease-out motion-reduce:transition-none",
    dormant && "h-2",
    !dormant && (segment.anchor === 0 ? "pt-0 pb-2" : "pt-4 pb-2"),
  )}
  class:opacity-0={revealHeld}
  {@attach intent.attach}
>
  <span role="status" class="sr-only">{statusText}</span>

  <div class={SEGMENT_ROW_CLASS}>
    {#if hasContent}
      <Collapsible.Root
        bind:open={() => open, handleOpenChange}
        class="group/chain w-full"
        aria-busy={loading || retrying || undefined}
      >
        <Collapsible.Trigger>
          {#snippet child({ props })}
            <button
              type="button"
              {...props}
              aria-controls={bodyId}
              class="text-muted-foreground hover:text-foreground focus-visible:ring-ring flex max-w-full cursor-pointer items-start gap-1.5 text-start text-sm tabular-nums transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:outline-none"
            >
              {@render label()}
              <ChevronDownIcon
                class={cn(
                  "mt-0.5 size-4 shrink-0 transition-transform group-data-[state=open]/chain:rotate-180 motion-reduce:transition-none",
                  gainedContent && "animate-chain-chevron-in",
                )}
              />
            </button>
          {/snippet}
        </Collapsible.Trigger>

        <div
          id={bodyId}
          {@attach motion.attach}
          class="overflow-hidden"
          data-state={open ? "open" : "closed"}
          hidden={!motion.present}
        >
          {#if motion.present}
            <div class="pt-3">
              <ChainSegmentItems
                items={chain.items}
                fullParts={chain.fullParts}
                {chainActive}
                {open}
                nowMs={clock.nowMs}
                conversationId={segment.conversationId}
                reveal={stepReveal}
                {harness}
              />

              {#if failed || retrying}
                <ChainStep isLast>
                  <PartActivity
                    activity={{
                      icon: ALERT_ICON,
                      label: m.agents_activity_chain_steps_load_failed(),
                    }}
                    shimmer={retrying}
                  />

                  {#snippet trailing()}
                    <Button variant="ghost" size="sm" class="-ms-2.5 h-7 px-2.5" onclick={retry}>
                      {m.common_actions_try_again()}
                    </Button>
                  {/snippet}
                </ChainStep>
              {/if}
            </div>
          {/if}
        </div>
      </Collapsible.Root>
      {#if !(wantOpen || motion.present)}
        <PendingIntegrationRequests
          items={chain.items}
          fullParts={chain.fullParts}
          conversationId={segment.conversationId}
        />
        <PendingTryApprovals
          items={chain.items}
          fullParts={chain.fullParts}
          conversationId={segment.conversationId}
        />
      {/if}
    {:else if !dormant}
      <div
        class="text-muted-foreground animate-message-reveal motion-reduce-reveal-fade flex max-w-full items-center text-sm tabular-nums"
      >
        {@render label()}
      </div>
    {/if}
  </div>
</div>
