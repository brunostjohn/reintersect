<script lang="ts">
  import type { Snippet } from "svelte";
  import type { PersonCardContext } from "./types";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import PersonCardBody from "./PersonCardBody.svelte";
  import PersonCardPrefetch from "./PersonCardPrefetch.svelte";
  import PersonCardShell from "./PersonCardShell.svelte";
  import { PersonCardHolds } from "./personCardHolds.svelte";

  interface Props {
    personId: string;
    name: string;
    open?: boolean;
    anchor?: HTMLElement | null;
    side?: "top" | "right" | "bottom" | "left";
    align?: "start" | "center" | "end";
    context?: PersonCardContext;
    trigger?: Snippet<[Record<string, unknown>]>;
  }

  let {
    personId,
    name,
    open = $bindable(false),
    anchor = null,
    side,
    align,
    context = {},
    trigger,
  }: Props = $props();

  const holds = new PersonCardHolds();
  const intent = usePrefetchIntent();

  let forgotten = $state(false);
</script>

{#if intent.active}
  <PersonCardPrefetch {personId} />
{/if}

<PersonCardShell
  {name}
  bind:open
  held={holds.held}
  {anchor}
  {side}
  {align}
  {trigger}
  intent={intent.attach}
>
  {#snippet body({ framed })}
    <PersonCardBody {personId} {context} {framed} {holds} bind:forgotten />
  {/snippet}
</PersonCardShell>
