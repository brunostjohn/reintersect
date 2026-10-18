<script lang="ts">
  import type { ExternalReferenceProps } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { referencePresentation } from "./presentation";
  import ReferenceChipContent from "./ReferenceChipContent.svelte";
  import { useConnectorReference } from "./useConnectorReference.svelte.ts";
  import { REFERENCE_CHIP_CLASS } from "./visual";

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
    provider === "reintersect" && identifier.startsWith("message:")
      ? presentation.typeLabel
      : [identifier, label ?? reference.recordTitle ?? title].filter(Boolean).join(", "),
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
  class={cn(REFERENCE_CHIP_CLASS, className)}
  aria-label={m.editor_references_chip_label({
    provider: presentation.providerName,
    typeLabel: presentation.typeLabel,
    label: accessibleLabel,
  })}
>
  <ReferenceChipContent {provider} {identifier} {url} {title} {label} {reference} />
</a>
