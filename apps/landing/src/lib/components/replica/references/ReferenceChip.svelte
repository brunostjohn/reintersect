<script module lang="ts">
  const COMPACT_ANCHOR_CLASS = "[[data-replica-layout=compact]_&]:static";

  const COMPACT_CARD_CLASS =
    "[[data-replica-layout=compact]_&]:left-3 [[data-replica-layout=compact]_&]:right-3 [[data-replica-layout=compact]_&]:top-auto [[data-replica-layout=compact]_&]:mt-[calc(1lh+5px)] [[data-replica-layout=compact]_&]:self-start";
</script>

<script lang="ts">
  import type { StoryReference } from "$lib/story/types";
  import Icon from "$lib/components/Icon.svelte";
  import ReferenceHoverCard from "$lib/components/replica/references/ReferenceHoverCard.svelte";
  import { TARGETS } from "$lib/components/replica/targets";

  interface Props {
    reference: StoryReference;
    hover?: number;
  }

  const { reference, hover = 0 }: Props = $props();

  const pullRequest = $derived(reference.id === "pullRequest");
</script>

<span
  class={[
    "relative -top-[0.1em] inline-flex h-[1lh] max-w-full items-center gap-1.5 rounded-md border border-border/80 px-1.5 align-middle font-normal leading-[inherit] text-foreground/85 no-underline decoration-transparent",
    hover > 0 ? "bg-muted" : "bg-muted/80",
    hover > 0 && COMPACT_ANCHOR_CLASS,
  ]}
  data-demo={TARGETS.reference(reference.id)}
>
  <span
    class="flex size-4 shrink-0 items-center justify-center text-muted-foreground [&>svg]:size-3.5"
  >
    <Icon id={pullRequest ? "git-pull-request" : "message-square"} size={14} />
  </span>
  <span class="min-w-0 max-w-[40ch] truncate">{reference.label}</span>

  {#if hover > 0}
    <span
      class={[
        "absolute left-0 top-full z-50 mt-1.5 block text-left leading-normal",
        COMPACT_CARD_CLASS,
      ]}
    >
      <ReferenceHoverCard {reference} progress={hover} />
    </span>
  {/if}
</span>
