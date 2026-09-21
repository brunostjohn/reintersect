<script lang="ts">
  import type { ExternalReferenceProps } from "./types";
  import { cn } from "@reintersect/ui";
  import ChipContent from "./ChipContent.svelte";
  import { EXTERNAL_REFERENCE_CHIP_CLASS } from "./visual";

  const {
    provider,
    identifier,
    url,
    title,
    label,
    class: className,
  }: ExternalReferenceProps = $props();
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
  aria-label={`Linear issue: ${[identifier, label ?? title].filter(Boolean).join(", ")}`}
>
  <ChipContent {identifier} {title} {label} />
</a>
