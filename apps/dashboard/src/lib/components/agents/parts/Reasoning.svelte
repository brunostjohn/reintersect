<script lang="ts">
  import type { GroupedReasoningPart } from "./reasoningGroups";
  import { cn } from "@reintersect/ui/utils";
  import {
    END_FOLLOW_REENGAGE_PX,
    EndFollow,
    ScrollWriteLedger,
  } from "@reintersect/zero-virtual-list";
  import { Array } from "effect";
  import { untrack } from "svelte";
  import { on } from "svelte/events";
  import { useDisclosure } from "$lib/components/agents/disclosure";
  import { AgentMarkdown } from "$lib/components/agents/mdx";
  import { formatDuration } from "$lib/components/agents/messages/chainSummary";
  import ChainStep from "$lib/components/agents/parts/ChainStep.svelte";
  import { createCollapsiblePresence } from "$lib/components/agents/parts/collapsiblePresence.svelte";
  import {
    ChainItemDetailSource,
    useChainItemDetails,
  } from "$lib/components/agents/parts/itemDetail";
  import PartActivity from "$lib/components/agents/parts/PartActivity.svelte";
  import {
    getReasoningFlags,
    getReasoningRunActivity,
  } from "$lib/components/agents/parts/reasoningActivity";
  import {
    reasoningRunDetail,
    resolveReasoningPart,
  } from "$lib/components/agents/parts/reasoningGroups";
  import StepDetailFailure from "$lib/components/agents/parts/StepDetailFailure.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";

  interface Props {
    parts: Array.NonEmptyReadonlyArray<GroupedReasoningPart>;
    isLast: boolean;
    shimmer: boolean;
    nowMs?: number;
    disclosureKey?: string;
  }

  const { parts, isLast, shimmer, nowMs, disclosureKey }: Props = $props();

  const disclosure = useDisclosure(() => disclosureKey, { active: () => live });
  const intent = usePrefetchIntent();
  const details = useChainItemDetails();

  const FADE_CLASS =
    "pointer-events-none absolute inset-x-0 h-10 from-background to-transparent transition-opacity duration-150";

  const first = $derived(Array.headNonEmpty(parts).part);
  const last = $derived(Array.lastNonEmpty(parts).part);
  const streaming = $derived(last.state === "streaming");
  const memberDetail = $derived(parts.map(({ part }) => getReasoningFlags(part).hasDetail));
  const hasDetail = $derived(memberDetail.includes(true));
  const live = $derived(shimmer && hasDetail);
  const wantOpen = $derived(disclosure.intent ?? live);
  const statuses = $derived(parts.map(({ partIndex }) => details.detail(partIndex)?.status));
  const blocked = $derived(statuses.some((status) => status === "loading" || status === "error"));
  const open = $derived(wantOpen && !blocked);
  const failureShown = $derived(wantOpen && statuses.includes("error"));

  const retryFailed = () => {
    for (const { partIndex } of parts) {
      const detail = details.detail(partIndex);

      if (detail?.status === "error") detail.retry();
    }
  };

  const presence = createCollapsiblePresence(() => open);
  const fetching = $derived(wantOpen || presence.present);
  const reasoningText = $derived(
    reasoningRunDetail(
      parts.map(({ part, partIndex }) =>
        resolveReasoningPart(part, details.detail(partIndex)?.part),
      ),
    ),
  );
  const elapsedMs = $derived.by(() => {
    const endMs = streaming ? nowMs : last.finishedAt;

    if (first.startedAt === undefined || endMs === undefined) return;

    return Math.max(0, endMs - first.startedAt);
  });
  const duration = $derived(
    elapsedMs !== undefined && elapsedMs >= 1000 ? formatDuration(elapsedMs) : undefined,
  );
  const activity = $derived(
    getReasoningRunActivity(
      Array.map(parts, ({ part }) => part),
      duration,
    ),
  );
  const animation = untrack(() => ({
    animateOnMount: streaming,
    type: "fade" as const,
    enabled: streaming,
  }));

  let box = $state<HTMLDivElement | null>(null);
  let content = $state<HTMLDivElement | null>(null);
  let hiddenAbove = $state(false);
  let hiddenBelow = $state(false);
  let away = $state(false);

  const ledger = new ScrollWriteLedger();

  $effect.pre(() => {
    const element = box;
    if (element === null) return;

    const measureEdges = (top: number) => {
      hiddenAbove = top > 0;
      hiddenBelow = top + element.clientHeight < element.scrollHeight - 1;
    };
    const observer = new ResizeObserver(() => measureEdges(element.scrollTop));
    observer.observe(element);
    const offScroll = on(
      element,
      "scroll",
      () => {
        const top = element.scrollTop;
        const kind = ledger.classify(top);
        const distance = element.scrollHeight - element.clientHeight - top;

        if (distance <= END_FOLLOW_REENGAGE_PX) away = false;
        else if (kind === "user") away = true;

        measureEdges(top);
      },
      { passive: true },
    );

    return () => {
      observer.disconnect();
      offScroll();
    };
  });

  const bottomFade = $derived(hiddenBelow && (!live || away));

  new EndFollow({
    getScrollElement: () => box,
    getListElement: () => content,
    ledger: () => ledger,
    enabled: () => live,
    motion: () => "damped",
  });
</script>

{#each parts as member, index (member.partIndex)}
  <ChainItemDetailSource
    {details}
    partIndex={member.partIndex}
    enabled={fetching && memberDetail[index]}
    prefetch={intent.active && memberDetail[index]}
  />
{/each}

<ChainStep
  isLast={isLast && !failureShown}
  {open}
  onOpenChange={() => disclosure.set(!wantOpen)}
  busy={wantOpen && statuses.includes("loading")}
  expandable={hasDetail}
  triggerAttachment={intent.attach}
>
  <PartActivity {activity} {shimmer} />

  {#snippet detail()}
    <div
      bind:this={box}
      class="max-h-36 overflow-y-auto overscroll-contain"
      data-peek={live || undefined}
    >
      <div class="pointer-events-none sticky top-0 z-[1] h-0">
        <div
          aria-hidden="true"
          class={cn(FADE_CLASS, "top-0 bg-gradient-to-b", hiddenAbove ? "opacity-100" : "opacity-0")}
        ></div>
      </div>

      <div bind:this={content}>
        <AgentMarkdown
          content={reasoningText}
          class="compactProse text-muted-foreground pt-1 text-[13px] [&_:is(p,ol,ul,li,blockquote)]:text-muted-foreground"
          {animation}
          {streaming}
        />
      </div>

      <div class="pointer-events-none sticky bottom-0 z-[1] h-0">
        <div
          aria-hidden="true"
          class={cn(FADE_CLASS, "bottom-0 bg-gradient-to-t", bottomFade ? "opacity-100" : "opacity-0")}
        ></div>
      </div>
    </div>
  {/snippet}
</ChainStep>
<StepDetailFailure failed={failureShown} {isLast} onRetry={retryFailed} />
