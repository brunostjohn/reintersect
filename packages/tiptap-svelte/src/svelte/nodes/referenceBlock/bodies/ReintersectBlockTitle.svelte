<script lang="ts">
  import type { ReferenceBlockTitleProps } from "#svelte/nodes/externalReference/providers/types.ts";
  import { REINTERSECT_REFERENCE_LABELS } from "@reintersect/effect/schema/connectorResources";
  import { useReintersectReference } from "#svelte/nodes/externalReference/useReintersectReference.svelte.ts";
  import ReferenceBlockTitle from "#svelte/nodes/referenceBlock/ReferenceBlockTitle.svelte";

  const { details, href, fallback }: ReferenceBlockTitleProps = $props();

  const reintersect = $derived(details.provider === "reintersect" ? details : undefined);
  const reference = useReintersectReference(() => reintersect);
  const title = $derived(
    reference.title ??
      (reintersect?.kind === "message" ? REINTERSECT_REFERENCE_LABELS.message : fallback),
  );
</script>

{#if reference.status === "private"}
  <ReferenceBlockTitle title={reference.privateLabel} inset={false} />
{:else}
  <ReferenceBlockTitle {title} href={reference.movedHref ?? href} inset={false} />
{/if}
