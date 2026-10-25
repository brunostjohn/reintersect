<script module lang="ts">
  const HEADING_CLASS = "mb-0 text-[12.5px] font-semibold leading-none text-foreground/90";
  const BODY_CLASS = "text-[13px] text-muted-foreground";
  const POPOVER_CLASS =
    "absolute -right-[21px] bottom-full z-50 mb-2 w-[min(calc(100vw-2rem),470px)] overflow-hidden rounded-xl border border-card-foreground/15 bg-primary-foreground p-0 text-left text-primary shadow-lg backdrop-blur-lg backdrop-brightness-75 backdrop-saturate-150";
</script>

<script lang="ts">
  import type { PersonId, StoryDecision } from "$lib/story/types";
  import { revealStyle } from "$lib/components/replica/machine/motion";
  import PersonChip from "$lib/components/replica/pane/PersonChip.svelte";
  import ProvenanceSources from "$lib/components/replica/pane/ProvenanceSources.svelte";
  import { TARGETS } from "$lib/components/replica/targets";
  import { PEOPLE } from "$lib/story/fixtures";

  interface Props {
    decision: StoryDecision;
    provenance: number;
    popover: boolean;
    viewer?: PersonId;
    conversationTitle?: string;
  }

  const { decision, provenance, popover, viewer, conversationTitle }: Props = $props();

  const context = $derived(decision.context);
  const spanStart = $derived(Math.max(0, context.text.indexOf(context.citedSpan)));
  const segments = $derived(
    [
      { key: "before", cited: false, text: context.text.slice(0, spanStart) },
      { key: "cited", cited: true, text: context.citedSpan },
      {
        key: "after",
        cited: false,
        text: context.text.slice(spanStart + context.citedSpan.length),
      },
    ].filter((segment) => segment.text !== ""),
  );
</script>

<div class="text-[13px] [text-wrap:pretty]">
  <p class="leading-5 text-muted-foreground">{decision.summary}</p>

  <div
    class="mb-0 mt-4 font-sans text-[11px] font-medium uppercase leading-none tracking-[0.06em] text-muted-foreground"
  >
    Action items
  </div>
  {#each decision.actionItems as item, index (item.person)}
    <p class={[BODY_CLASS, "leading-5", index === 0 ? "mt-2.5" : "mt-2"]}>
      <PersonChip person={PEOPLE[item.person]} highlighted={item.person === viewer} />
      will {item.statement}
    </p>
  {/each}

  <div class="mt-4">
    <div
      class="flex w-fit list-none items-center gap-1.5 py-1 text-left font-sans text-xs font-medium normal-case leading-4 tracking-normal text-muted-foreground"
    >
      Context
      <span
        class="h-[0.4rem] w-[0.4rem] flex-none translate-y-[0.1rem] rotate-[225deg] border-b border-r border-current"
      ></span>
    </div>

    <div class="mt-3">
      <div class={HEADING_CLASS}>{context.heading}</div>
      <div class="relative mt-1">
        <p class={[BODY_CLASS, "leading-5"]}>
          {#each segments as segment (segment.key)}
            <span
              class={[
                segment.cited && "cursor-pointer underline-offset-[3px]",
                segment.cited && provenance > 0 && "underline decoration-muted-foreground/70",
              ]}
              data-demo={segment.cited ? TARGETS.provenance : undefined}
              >{segment.text}</span
            >
          {/each}
        </p>
        {#if popover && provenance > 0}
          <div
            class={POPOVER_CLASS}
            style={revealStyle({ progress: provenance, rise: 8, scale: 0.95 })}
          >
            <ProvenanceSources messageId={context.citedMessageId} {conversationTitle} />
          </div>
        {/if}
      </div>

      <div class={[HEADING_CLASS, "mt-4"]}>Alternatives considered</div>
      <ul class={[BODY_CLASS, "mb-0 mt-2 list-none pl-0 leading-5"]}>
        {#each decision.alternatives as alternative, index (index)}
          <li class={index > 0 ? "mt-1" : undefined}>
            <strong
              class="inline-flex rounded-md border border-border/70 bg-muted/70 px-1.5 py-0.5 align-middle text-xs font-medium leading-none text-muted-foreground"
              >{alternative.disposition}</strong
            >
            {alternative.statement}
            <em>{alternative.reason}</em>
          </li>
        {/each}
      </ul>
    </div>
  </div>
</div>
