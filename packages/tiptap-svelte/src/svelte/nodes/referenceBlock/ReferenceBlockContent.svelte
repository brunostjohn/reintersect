<script lang="ts">
  import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
  import type { ReferenceExcerpt } from "#svelte/nodes/externalReference/providers/types.ts";
  import type { ConnectorReference } from "#svelte/nodes/externalReference/useConnectorReference.svelte.ts";
  import type { EmbedMenu } from "#svelte/nodes/referenceBlock/embed/types.ts";
  import { referenceProviders } from "#svelte/nodes/externalReference/providers/index.ts";
  import ReferenceBlockSourceLine from "./ReferenceBlockSourceLine.svelte";
  import ReferenceBlockTitle from "./ReferenceBlockTitle.svelte";

  interface Props {
    reference: ConnectorReference;
    details: ExternalReferenceDetails;
    excerpt: ReferenceExcerpt | undefined;
    now: number;
    stateText?: string;
    menu?: EmbedMenu;
  }

  const { reference, details, excerpt, now, stateText, menu }: Props = $props();

  const registered = $derived(referenceProviders[details.provider]);
  const Block = $derived(registered.Block ?? undefined);
  const Title = $derived(registered.BlockTitle ?? undefined);
  const Card = $derived(registered.Card);
  const title = $derived(
    reference.recordTitle || reference.attrs.title || reference.attrs.identifier,
  );
</script>

<div class="flex items-start gap-2">
  <div class="min-w-0 flex-1">
    {#if Title}
      <Title {details} href={details.url ?? reference.attrs.url} fallback={title} />
    {:else}
      <ReferenceBlockTitle {title} href={details.url ?? reference.attrs.url} inset={false} />
    {/if}
    <ReferenceBlockSourceLine {reference} {stateText} />
  </div>
  {@render menu?.(undefined)}
</div>

<div class="mt-2.5 min-w-0 empty:hidden" data-reference-block-body>
  {#if Block}
    <Block {details} {excerpt} {now} />
  {:else}
    <Card {details} />
  {/if}
</div>
