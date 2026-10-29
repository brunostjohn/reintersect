<script lang="ts">
  import type { ReintersectCallData } from "#svelte/nodes/externalReference/types.ts";
  import { m } from "@reintersect/copy/messages";
  import {
    callAnchorOfLink,
    callReferenceHeadline,
    callReferenceWhen,
  } from "#svelte/nodes/externalReference/callReference.ts";
  import { useCallReferenceAnchor } from "#svelte/nodes/externalReference/useCallReferenceAnchor.svelte.ts";
  import {
    REFERENCE_BODY_LINE_CLASS,
    REFERENCE_BODY_META_CLASS,
    REFERENCE_PILL_CLASS,
  } from "#svelte/nodes/externalReference/visual.ts";

  interface Props {
    call: ReintersectCallData;
    url: string | undefined;
  }

  const { call, url }: Props = $props();

  const when = $derived(callReferenceWhen(call));
  const headline = $derived(callReferenceHeadline(call));
  const anchorLine = useCallReferenceAnchor(() => ({ call, anchor: callAnchorOfLink(url) }));
</script>

<div class="flex min-w-0 flex-col gap-2">
  {#if headline}
    <p class="truncate text-[13px] leading-[1.4] text-foreground/85">{headline}</p>
  {/if}
  <p class={REFERENCE_BODY_META_CLASS}>
    {#if when.live}
      <span class={REFERENCE_PILL_CLASS}>{m.editor_references_call_live()}</span>
    {:else}
      {#if when.date}
        <span class="shrink-0 tabular-nums">{when.date}</span>
      {/if}
      {#if when.duration}
        <span class="shrink-0 tabular-nums">{when.duration}</span>
      {/if}
    {/if}
  </p>
  {#if anchorLine.line}
    <p class="{REFERENCE_BODY_LINE_CLASS} tabular-nums" data-reintersect-call-anchor>
      {anchorLine.line}
    </p>
  {/if}
</div>
