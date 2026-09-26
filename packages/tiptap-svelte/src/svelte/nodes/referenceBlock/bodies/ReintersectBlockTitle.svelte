<script lang="ts">
  import type { ReferenceBlockTitleProps } from "#svelte/nodes/externalReference/providers/types.ts";
  import { m } from "@reintersect/copy/messages";
  import { useReintersectReference } from "#svelte/nodes/externalReference/useReintersectReference.svelte.ts";
  import ReferenceBlockTitle from "#svelte/nodes/referenceBlock/ReferenceBlockTitle.svelte";

  const { details, href, fallback }: ReferenceBlockTitleProps = $props();

  const reintersect = $derived(details.provider === "reintersect" ? details : undefined);
  const reference = useReintersectReference(() => reintersect);
</script>

{#if reference.status === "private"}
  <ReferenceBlockTitle
    title={m.editor_references_reintersect_private({ noun: reference.noun })}
    inset={false}
  />
{:else}
  <ReferenceBlockTitle title={reference.title ?? fallback} {href} inset={false} />
{/if}
