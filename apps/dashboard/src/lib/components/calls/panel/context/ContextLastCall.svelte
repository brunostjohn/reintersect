<script lang="ts">
  import type { CallContextClickKind, CallContextLastCall } from "./types";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { cn, relativeAge } from "@reintersect/ui";
  import { nextStepDueLabel, nextStepHref } from "./callContextModel";
  import { CONTEXT_GLYPH, CONTEXT_HEADING } from "./contextStyles";

  interface Props {
    lastCall: CallContextLastCall;
    onopen: (kind: CallContextClickKind) => void;
  }

  const { lastCall, onopen }: Props = $props();

  const endedAt = $derived(new Date(lastCall.endedAt));
  const ended = $derived(
    m.calls_panel_context_last_call_ended({ age: relativeAge(lastCall.endedAt, Date.now()) }),
  );
  const items = $derived(
    lastCall.nextSteps.map((step) => ({
      key: `${step.cites.join(",")}:${step.text}`,
      text: step.text,
      due: nextStepDueLabel(step),
      href: nextStepHref({ permalink: lastCall.permalink, step }),
    })),
  );
  const ROW =
    "flex w-full min-w-0 items-start gap-2 rounded-md px-2 py-1.5 text-[13px] leading-snug transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const TEXT = "text-foreground [overflow-wrap:anywhere] [text-wrap:pretty]";
</script>

<div class="-mx-2 flex flex-col">
  <a href={lastCall.permalink} class={ROW} onclick={() => onopen("last_call")}>
    <span class={CONTEXT_GLYPH} aria-hidden="true">
      <Phone class="size-3.5 text-muted-foreground" />
    </span>
    <span class="flex min-w-0 flex-1 flex-col">
      <span class={cn(TEXT, "font-medium")}>{lastCall.headline}</span>
      <span
        class="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 text-[11px] leading-4 text-muted-foreground"
      >
        {#if lastCall.title}
          <span class="min-w-0 [overflow-wrap:anywhere]">{lastCall.title}</span>
          <span aria-hidden="true">·</span>
        {/if}
        <time class="shrink-0" datetime={endedAt.toISOString()} title={endedAt.toLocaleString()}>
          {ended}
        </time>
      </span>
    </span>
  </a>

  {#if items.length > 0}
    <h4 class={cn(CONTEXT_HEADING, "px-2 pb-2.5 pt-4")}>
      {m.calls_panel_context_last_call_yours()}
    </h4>
    <ul class="flex flex-col" aria-label={m.calls_panel_context_last_call_items_label()}>
      {#each items as item (item.key)}
        <li class="min-w-0">
          <a href={item.href} class={ROW} onclick={() => onopen("action_item")}>
            <span class={CONTEXT_GLYPH} aria-hidden="true">
              <span class="size-3.5 rounded-full border-[1.5px] border-foreground/30"></span>
            </span>
            <span class="flex min-w-0 flex-1 flex-col">
              <span class={TEXT}>{item.text}</span>
              {#if item.due}
                <span class="mt-0.5 text-[11px] leading-4 tabular-nums text-muted-foreground">
                  {item.due}
                </span>
              {/if}
            </span>
          </a>
        </li>
      {/each}
    </ul>
  {/if}
</div>
