<script lang="ts">
  import type { ReferenceBlockTitleProps } from "#svelte/nodes/externalReference/providers/types.ts";
  import {
    integrationDetailsOf,
    integrationDisplayTitle,
  } from "@reintersect/tiptap/isomorphic/blockUiView";
  import ReferenceBlockTitle from "#svelte/nodes/referenceBlock/ReferenceBlockTitle.svelte";

  const { details, href, fallback }: ReferenceBlockTitleProps = $props();

  const integration = $derived(integrationDetailsOf(details));
  const title = $derived.by(() => {
    if (!integration) return fallback;
    if (integration.access === "granted") return integrationDisplayTitle(integration);

    return fallback && fallback !== integration.identifier
      ? fallback
      : integrationDisplayTitle(integration);
  });
</script>

<ReferenceBlockTitle {title} {href} inset={false} />
