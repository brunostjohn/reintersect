<script lang="ts">
  import type {
    CallDoIt,
    CallEcho,
    CallEchoKind,
    CallNudgeOutcome,
    DoItStart,
  } from "$lib/components/calls/types";
  import { m } from "@reintersect/copy/messages";
  import { cn, mergeProps, useTimestamp } from "@reintersect/ui";
  import { cubicOut } from "svelte/easing";
  import { fade, fly } from "svelte/transition";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import AskToJoinButton from "$lib/components/calls/echo/AskToJoinButton.svelte";
  import DoItButton from "$lib/components/calls/echo/DoItButton.svelte";
  import { echoGlyph, echoKindLabel } from "$lib/components/calls/echo/echoGlyph";
  import { echoSource } from "$lib/components/calls/echo/echoSource";
  import ContextQuoteCard from "$lib/components/calls/panel/context/ContextQuoteCard.svelte";
  import { doItFor } from "$lib/components/calls/room/liveDoIts";
  import { ECHO_FADE_MS } from "./echoPresenter.svelte";

  type HoldReason = "pointer" | "focus" | "card";

  interface HoldState {
    readonly echoId: string | null;
    readonly reasons: ReadonlySet<HoldReason>;
  }

  interface Props {
    echo: CallEcho | null;
    onopen: (kind: CallEchoKind) => void;
    onhold: () => void;
    onrelease: () => void;
    onnudge?: (memberId: string) => Promise<CallNudgeOutcome>;
    onnudgerequested?: () => void;
    doIts?: readonly CallDoIt[];
    ondoit?: (echo: CallEcho) => Promise<DoItStart>;
    doItBlocked?: boolean;
  }

  const {
    echo,
    onopen,
    onhold,
    onrelease,
    onnudge,
    onnudgerequested,
    doIts = [],
    ondoit,
    doItBlocked = false,
  }: Props = $props();

  const callNoun = useCallNoun();

  const ENTER_MS = 180;
  const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
  const SURFACE =
    "pointer-events-auto flex min-w-0 max-w-xl flex-col rounded-[14px] border border-card-foreground/15 bg-primary-foreground/85 text-[13px] leading-snug text-primary shadow-sm backdrop-blur-lg @xl:flex-row";
  const ACTION =
    "h-auto min-h-8 w-full shrink-0 justify-center rounded-none rounded-b-[13px] border-0 bg-transparent px-3 shadow-none backdrop-blur-none focus-visible:ring-inset disabled:opacity-50 @xl:min-h-7 @xl:w-auto @xl:rounded-none @xl:rounded-r-[13px]";

  let hold = $state.raw<HoldState>({ echoId: null, reasons: new Set() });
  let openedId = $state<string | null>(null);

  const observedAt = $derived(new Date(echo?.observedAt ?? 0));
  const observedLabel = useTimestamp(() => ({ time: observedAt, format: "date" }));

  const nudgeMemberId = $derived(echo?.action === "askToJoin" && onnudge ? echo.memberId : null);
  const doable = $derived(echo?.action === "doIt" && ondoit !== undefined);
  const segment = $derived(
    cn(
      "flex min-h-7 min-w-0 items-start gap-1.5 px-2.5 py-1 text-left",
      nudgeMemberId !== null || doable
        ? "rounded-t-[13px] @xl:rounded-none @xl:rounded-l-[13px]"
        : "rounded-[13px]",
    ),
  );

  const setHold = (reason: HoldReason, on: boolean) => {
    if (echo === null) return;

    const before = hold.echoId === echo.id ? hold.reasons : new Set<HoldReason>();
    const others = [...before].filter((held) => held !== reason);
    const reasons = new Set(on ? [...others, reason] : others);

    hold = { echoId: echo.id, reasons };
    if (before.size === 0 && reasons.size > 0) onhold();
    if (before.size > 0 && reasons.size === 0) onrelease();
  };

  const openOnce = () => {
    if (echo === null || openedId === echo.id) return;

    openedId = echo.id;
    onopen(echo.kind);
  };

  const reducedMotion = () => globalThis.matchMedia?.(REDUCED_MOTION).matches === true;

  const enter = (node: Element) =>
    reducedMotion()
      ? fade(node, { duration: ECHO_FADE_MS })
      : fly(node, { y: 6, duration: ENTER_MS, easing: cubicOut });

  const leave = (node: Element) => fade(node, { duration: ECHO_FADE_MS });
</script>

{#snippet meta(item: CallEcho)}
  {#if item.kind !== "request"}
    <time
      class="whitespace-nowrap text-muted-foreground tabular-nums"
      datetime={observedAt.toISOString()}
      title={observedAt.toLocaleString()}
    >
      {observedLabel.time}
    </time>
  {:else if item.sourceLabel}
    <span class="whitespace-nowrap text-muted-foreground">{item.sourceLabel}</span>
  {/if}
{/snippet}

{#snippet line(item: CallEcho)}
  {@const Glyph = echoGlyph(item.kind)}
  <span class="flex h-[1lh] shrink-0 items-center">
    <Glyph class="size-3.5 text-muted-foreground" aria-hidden="true" />
  </span>
  <span class="min-w-0 text-pretty">
    <span class="sr-only">{echoKindLabel(item.kind, callNoun())}: </span>
    {item.text}&ensp;{@render meta(item)}
  </span>
{/snippet}

{#snippet chip(item: CallEcho)}
  <ContextQuoteCard
    quote={item.quote}
    href={item.permalink}
    side="top"
    label={m.calls_stage_echo_quote_label()}
    source={echoSource(item)}
    onopen={openOnce}
    onopenchange={(open) => setHold("card", open)}
  >
    {#snippet trigger(triggerProps)}
      {#if item.permalink}
        <a
          {...mergeProps(triggerProps, { onclick: openOnce })}
          href={item.permalink}
          class={cn(
            segment,
            "transition-colors duration-150 hover:bg-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          )}
        >
          {@render line(item)}
        </a>
      {:else}
        <div {...triggerProps} class={segment}>{@render line(item)}</div>
      {/if}
    {/snippet}
  </ContextQuoteCard>
{/snippet}

<div role="status" aria-live="polite" class="flex w-full min-w-0 justify-center @container">
  {#if echo}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class={SURFACE}
      in:enter
      out:leave
      onpointerenter={() => setHold("pointer", true)}
      onpointerleave={() => setHold("pointer", false)}
      onfocusin={() => setHold("focus", true)}
      onfocusout={() => setHold("focus", false)}
    >
      {@render chip(echo)}

      {#if nudgeMemberId !== null || doable}
        <div class="flex shrink-0 border-t border-card-foreground/10 @xl:border-l @xl:border-t-0">
          {#key echo.id}
            {#if nudgeMemberId !== null && onnudge}
              <AskToJoinButton
                memberId={nudgeMemberId}
                {onnudge}
                onrequested={onnudgerequested}
                class={ACTION}
              />
            {:else if ondoit}
              <DoItButton
                {echo}
                doIt={doItFor(doIts, echo.id)}
                {ondoit}
                blocked={doItBlocked}
                class={ACTION}
              />
            {/if}
          {/key}
        </div>
      {/if}
    </div>
  {/if}
</div>
