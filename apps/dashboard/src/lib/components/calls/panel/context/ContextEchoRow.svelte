<script lang="ts">
  import type {
    CallDoIt,
    CallEcho,
    CallNudgeOutcome,
    DoItStart,
  } from "$lib/components/calls/types";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import { m } from "@reintersect/copy/messages";
  import { mergeProps, useTimestamp } from "@reintersect/ui";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import AskToJoinButton from "$lib/components/calls/echo/AskToJoinButton.svelte";
  import DoItButton from "$lib/components/calls/echo/DoItButton.svelte";
  import { echoGlyph, echoKindLabel } from "$lib/components/calls/echo/echoGlyph";
  import { echoSource } from "$lib/components/calls/echo/echoSource";
  import ContextQuoteCard from "./ContextQuoteCard.svelte";
  import { CONTEXT_GLYPH } from "./contextStyles";

  interface Props {
    echo: CallEcho;
    onopen: () => void;
    onnudge?: (memberId: string) => Promise<CallNudgeOutcome>;
    onnudgerequested?: () => void;
    doIt?: CallDoIt | null;
    ondoit?: (echo: CallEcho) => Promise<DoItStart>;
    doItBlocked?: boolean;
  }

  const {
    echo,
    onopen,
    onnudge,
    onnudgerequested,
    doIt = null,
    ondoit,
    doItBlocked = false,
  }: Props = $props();

  const callNoun = useCallNoun();

  const TITLE = "text-foreground [overflow-wrap:anywhere] [text-wrap:pretty]";
  const META = "mt-0.5 text-[11px] leading-4 text-muted-foreground";

  const Glyph = $derived(echoGlyph(echo.kind));
  const observedAt = $derived(new Date(echo.observedAt));
  const observedLabel = useTimestamp(() => ({ time: observedAt, format: "date" }));
  const acting = $derived(
    (echo.action === "askToJoin" && echo.memberId !== null && onnudge !== undefined) ||
      (echo.action === "doIt" && ondoit !== undefined),
  );
</script>

{#snippet title()}
  <span class="sr-only">{echoKindLabel(echo.kind, callNoun())}:</span>{" "}{echo.text}
{/snippet}

<div
  class="group/echo relative flex min-w-0 gap-2 rounded-md px-2 py-1.5 text-[13px] leading-snug transition-colors duration-150 has-[[data-echo-link]:focus-visible]:ring-2 has-[[data-echo-link]:hover]:bg-muted/50 has-[[data-echo-link]:focus-visible]:ring-ring"
>
  <span class={CONTEXT_GLYPH} aria-hidden="true">
    <Glyph class="size-3.5 text-muted-foreground" />
  </span>

  <div class="flex min-w-0 flex-1 flex-col">
    {#if echo.permalink}
      <ContextQuoteCard
        quote={echo.quote}
        href={echo.permalink}
        label={m.calls_panel_context_echo_quote_label()}
        source={echoSource(echo)}
        side={acting ? "top" : "bottom"}
        {onopen}
      >
        {#snippet trigger(triggerProps)}
          <a
            {...mergeProps(triggerProps, {
              onclick: onopen,
              class: `${TITLE} after:absolute after:inset-0 after:rounded-md focus-visible:outline-none`,
            })}
            href={echo.permalink ?? undefined}
            data-echo-link
          >
            {@render title()}
          </a>
        {/snippet}
      </ContextQuoteCard>
    {:else}
      <p class={TITLE}>{@render title()}</p>
    {/if}

    {#if echo.kind !== "request"}
      <time
        class="{META} tabular-nums"
        datetime={observedAt.toISOString()}
        title={observedAt.toLocaleString()}
      >
        {observedLabel.time}
      </time>
    {:else if echo.sourceLabel}
      <span class={META}>{echo.sourceLabel}</span>
    {/if}

    {#if echo.action === "askToJoin" && echo.memberId !== null && onnudge}
      <div class="relative mt-1.5 flex min-w-0">
        <AskToJoinButton
          memberId={echo.memberId}
          {onnudge}
          onrequested={onnudgerequested}
          variant="inline"
        />
      </div>
    {:else if echo.action === "doIt" && ondoit}
      <div class="relative mt-1.5 flex min-w-0">
        <DoItButton {echo} {doIt} {ondoit} blocked={doItBlocked} variant="inline" />
      </div>
    {/if}
  </div>

  {#if echo.permalink}
    <span class={CONTEXT_GLYPH} aria-hidden="true">
      <ArrowUpRight
        class="size-3.5 text-muted-foreground opacity-0 transition-opacity duration-150 group-has-[[data-echo-link]:focus-visible]/echo:opacity-100 group-has-[[data-echo-link]:hover]/echo:opacity-100"
      />
    </span>
  {/if}
</div>
