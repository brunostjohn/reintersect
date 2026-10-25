<script lang="ts">
  import type { PersonId, StoryDecision } from "$lib/story/types";
  import Icon from "$lib/components/Icon.svelte";
  import { easeOut, revealStyle } from "$lib/components/replica/machine/motion";
  import DecisionDocument from "$lib/components/replica/pane/DecisionDocument.svelte";
  import { TARGETS } from "$lib/components/replica/targets";

  interface Props {
    decision: StoryDecision;
    expanded: number;
    provenance: number;
    highlight?: number;
    compact?: boolean;
    viewer?: PersonId;
    conversationTitle?: string;
    class?: string;
  }

  const {
    decision,
    expanded,
    provenance,
    highlight = 0,
    compact = false,
    viewer,
    conversationTitle,
    class: className,
  }: Props = $props();

  const open = $derived(expanded > 0);
</script>

<article
  class={[
    "relative isolate rounded-lg border border-border/70 bg-card px-3 py-2.5 text-[13px] leading-5",
    className,
  ]}
  data-demo={TARGETS.decisionCard}
>
  {#if highlight > 0}
    <span
      aria-hidden="true"
      class="pointer-events-none absolute -inset-px -z-10 rounded-[inherit] border border-[#773aed]/40 bg-[#773aed]/[0.09] dark:border-[#a48bfa]/40 dark:bg-[#a48bfa]/[0.12]"
      style:opacity={highlight}
      data-decision-highlight=""
    ></span>
  {/if}

  <p class="font-medium text-foreground [text-wrap:pretty]">{decision.title}</p>

  {#if open}
    <div
      class="mt-1 text-foreground/90"
      style={revealStyle({ progress: expanded, rise: -2, blur: 2 })}
    >
      <DecisionDocument {decision} {provenance} popover={!compact} {viewer} {conversationTitle} />
    </div>
  {:else}
    <p class="mt-0.5 line-clamp-3 text-muted-foreground [text-wrap:pretty]">{decision.summary}</p>
  {/if}

  <span
    class="-ms-1 mt-1 inline-flex h-6 items-center gap-1 rounded-md px-1 text-xs text-muted-foreground"
    data-demo={TARGETS.decisionToggle}
  >
    {open ? "Show less" : "Show the full decision"}
    <Icon
      id="chevron-down"
      size={12}
      class="size-3 shrink-0"
      style={`transform: rotate(${easeOut(expanded) * 180}deg)`}
    />
  </span>
</article>
