<script lang="ts">
  import type { ChainPartProps } from "./types";
  import { cn } from "@reintersect/ui";
  import {
    END_FOLLOW_REENGAGE_PX,
    EndFollow,
    ScrollWriteLedger,
  } from "@reintersect/zero-virtual-list";
  import { untrack } from "svelte";
  import { on } from "svelte/events";
  import { AgentMarkdown } from "$lib/components/agents/mdx";
  import { formatDuration } from "$lib/components/agents/messages/chainSummary";
  import { getReasoningActivity, getReasoningDetail } from "$lib/components/agents/parts/activity";
  import ChainStep from "$lib/components/agents/parts/ChainStep.svelte";
  import PartActivity from "$lib/components/agents/parts/PartActivity.svelte";

  interface Props extends ChainPartProps<"reasoning"> {
    nowMs?: number;
  }

  const { part, isLast, shimmer, nowMs }: Props = $props();

  const FADE_CLASS =
    "pointer-events-none absolute inset-x-0 h-10 from-background to-transparent transition-opacity duration-150";

  const reasoningText = $derived(getReasoningDetail(part));
  const hasDetail = $derived(reasoningText.length > 0);
  const live = $derived(shimmer && hasDetail);
  const elapsedMs = $derived.by(() => {
    const endMs = part.state === "streaming" ? nowMs : part.finishedAt;

    if (part.startedAt === undefined || endMs === undefined) return;

    return Math.max(0, endMs - part.startedAt);
  });
  const duration = $derived(
    elapsedMs !== undefined && elapsedMs >= 1000 ? formatDuration(elapsedMs) : undefined,
  );
  const activity = $derived(getReasoningActivity(part, duration));
  const animation = untrack(() => ({
    animateOnMount: part.state === "streaming",
    type: "fade" as const,
    enabled: part.state === "streaming",
  }));

  let expanded = $state(false);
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

<ChainStep
  {isLast}
  open={live || expanded}
  onOpenChange={(next) => (expanded = next)}
  expandable={hasDetail}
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
