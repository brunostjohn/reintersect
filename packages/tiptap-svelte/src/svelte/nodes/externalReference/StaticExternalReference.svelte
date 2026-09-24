<script lang="ts">
  import type { ExternalReferenceProps } from "./types";
  import { cn } from "@reintersect/ui";
  import ChipContent from "./ChipContent.svelte";
  import { referencePresentation } from "./presentation";
  import { useConnectorReference } from "./useConnectorReference.svelte.ts";
  import { EXTERNAL_REFERENCE_CHIP_CLASS } from "./visual";

  const {
    provider,
    identifier,
    url,
    title,
    label,
    class: className,
  }: ExternalReferenceProps = $props();

  const presentation = $derived(referencePresentation({ provider, identifier, url, title }));
  const reference = useConnectorReference(() => ({ provider, identifier, url, title }), {
    interactive: () => false,
  });
  const accessibleLabel = $derived(
    [identifier, label ?? reference.recordTitle ?? title].filter(Boolean).join(", "),
  );
</script>

<a
  data-type="externalReference"
  data-provider={provider}
  data-identifier={identifier}
  data-url={url}
  data-title={title ?? undefined}
  href={url}
  target="_blank"
  rel="noopener noreferrer"
  draggable="false"
  class={cn(EXTERNAL_REFERENCE_CHIP_CLASS, className)}
  aria-label={`${presentation.providerName} ${presentation.typeLabel}: ${accessibleLabel}`}
>
  <ChipContent {provider} {identifier} {url} {title} {label} {reference} />
</a>
