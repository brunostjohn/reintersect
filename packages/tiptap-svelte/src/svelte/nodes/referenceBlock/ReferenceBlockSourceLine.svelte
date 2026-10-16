<script lang="ts">
  import type { ConnectorReference } from "#svelte/nodes/externalReference/useConnectorReference.svelte.ts";
  import { referenceProviders } from "#svelte/nodes/externalReference/providers/index.ts";
  import { useIntegrationApp } from "#svelte/nodes/externalReference/providers/integration/appAdapter.ts";
  import ReferenceGlyph from "#svelte/nodes/externalReference/ReferenceGlyph.svelte";
  import { REFERENCE_PILL_CLASS } from "#svelte/nodes/externalReference/visual.ts";
  import { isRedundantPill, sentenceCase } from "./labels";

  interface Props {
    reference: ConnectorReference;
    stateText?: string;
  }

  const { reference, stateText }: Props = $props();

  const attrs = $derived(reference.attrs);
  const registered = $derived(referenceProviders[attrs.provider]);
  const details = $derived(reference.details);
  const integrationApp = useIntegrationApp(() =>
    details?.provider === "integration" ? details.appId : undefined,
  );
  const source = $derived(
    details?.provider === "web"
      ? (details.siteName ?? details.host)
      : (integrationApp.current?.name ?? registered.label),
  );
  const kind = $derived(sentenceCase(registered.typeLabel(attrs)));
  const pill = $derived.by(() => {
    const label = reference.resourceState?.label.trim();

    return label && !isRedundantPill({ label, kind, source, stateText }) ? label : undefined;
  });
</script>

<div
  class="mt-1 flex min-w-0 items-center gap-1.5 text-[12.5px] leading-[1.4] text-muted-foreground"
  data-reference-source
>
  <ReferenceGlyph {attrs} {details} fetching={reference.fetching} />
  <span class="min-w-0 truncate">{source}</span>
  <span aria-hidden="true">·</span>
  <span class="flex shrink-0 items-baseline gap-1.5">
    <span>{kind}</span>
    {#if pill}
      <span class={REFERENCE_PILL_CLASS} data-reference-pill>{pill}</span>
    {/if}
  </span>
</div>
