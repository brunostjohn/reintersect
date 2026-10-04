<script lang="ts">
  import type { WebReferenceDetails } from "@reintersect/effect/schema";
  import type { ReferenceBlockAction } from "#svelte/nodes/referenceBlock/types.ts";
  import { untrack } from "svelte";
  import { setExternalReferenceAdapter } from "#svelte/nodes/externalReference/adapter.ts";
  import { referenceFixtureData } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
  import { setReferenceDataAdapter } from "#svelte/nodes/externalReference/dataAdapter.ts";
  import {
    createReferenceStoryAdapter,
    referenceStoryZero,
  } from "#svelte/nodes/externalReference/referenceStoryFixtures.ts";
  import ReferenceBlock from "#svelte/nodes/referenceBlock/ReferenceBlock.svelte";
  import { setReferenceHost } from "#svelte/nodes/referenceBlock/referenceHost.ts";
  import StaticReferenceBlock from "#svelte/nodes/referenceBlock/StaticReferenceBlock.svelte";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";

  interface Props {
    details: WebReferenceDetails;
    crawled?: boolean;
    variant?: "interactive" | "static";
    editable?: boolean;
    selected?: boolean;
    onAction?: (action: ReferenceBlockAction) => void;
  }

  const {
    details,
    crawled = true,
    variant = "interactive",
    editable = false,
    selected = false,
    onAction,
  }: Props = $props();

  const mode = untrack(() => (crawled ? "ready" : "fetching"));
  const attrs = $derived({
    provider: "web" as const,
    identifier: details.url,
    url: details.url,
    title: null,
  });

  setRichContentInteractive(() => true);
  setExternalReferenceAdapter(
    createReferenceStoryAdapter(
      mode,
      untrack(() => details),
    ),
  );
  setReferenceDataAdapter(referenceFixtureData(() => referenceStoryZero(mode, details)));
  setReferenceHost(() => ({ postId: "post_1", hostKey: "post", contexts: () => new Map() }));
</script>

{#snippet block()}
  {#if variant === "static"}
    <StaticReferenceBlock {attrs} />
  {:else}
    <ReferenceBlock {attrs} {editable} {selected} {onAction} />
  {/if}
{/snippet}

<div class="flex flex-col gap-8 bg-background p-4 text-foreground">
  <div class="w-[640px] max-w-full">
    {@render block()}
  </div>
  <div class="w-[360px] max-w-full">
    {@render block()}
  </div>
</div>
