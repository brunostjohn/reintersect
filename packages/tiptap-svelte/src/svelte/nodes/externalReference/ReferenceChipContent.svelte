<script lang="ts">
  import type { ExternalReferenceProps } from "./types";
  import type { ConnectorReference } from "./useConnectorReference.svelte.ts";
  import { m } from "@reintersect/copy/messages";
  import { REINTERSECT_REFERENCE_LABELS } from "@reintersect/effect/schema/connectorResources";
  import { withoutTypographicDashes } from "@reintersect/effect/schema/singleLineText";
  import { cn } from "@reintersect/ui/utils";
  import { referenceProviders } from "#svelte/nodes/externalReference/providers/index.ts";
  import ReferenceGlyph from "./ReferenceGlyph.svelte";
  import { referenceTargetOfAttrs } from "./targets";
  import { useReintersectReference } from "./useReintersectReference.svelte.ts";
  import { REFERENCE_PILL_CLASS } from "./visual";

  interface Props extends ExternalReferenceProps {
    reference?: ConnectorReference;
    size?: "inline" | "compact";
  }

  const { provider, identifier, url, title, label, reference, size = "inline" }: Props = $props();

  const attrs = $derived({ provider, identifier, url, title: title ?? null });
  const chip = $derived(
    referenceProviders[provider].chip({
      attrs,
      details: reference?.details,
      state: reference?.resourceState,
    }),
  );
  const removed = $derived(reference?.status === "removed");
  const target = $derived(referenceTargetOfAttrs(attrs));
  const message = $derived(target?.provider === "reintersect" && target.kind === "message");
  const reintersect = useReintersectReference(() => {
    if (message && target?.provider === "reintersect") return target;

    return reference?.details?.provider === "reintersect" ? reference.details : undefined;
  });
  const liveTitle = $derived.by(() => {
    if (message) {
      if (reintersect.status === "private")
        return m.editor_references_reintersect_private({ noun: reintersect.noun });

      return reintersect.title ?? REINTERSECT_REFERENCE_LABELS.message;
    }
    if (!(provider === "reintersect" && reference?.details)) return undefined;
    if (reintersect.status === "private") {
      return m.editor_references_reintersect_private({ noun: reintersect.noun });
    }

    return reintersect.title;
  });
  const text = $derived(
    withoutTypographicDashes(
      message
        ? (liveTitle ?? REINTERSECT_REFERENCE_LABELS.message)
        : (label ?? liveTitle ?? reference?.recordTitle ?? chip.text),
    ),
  );
  const compact = $derived(size === "compact");
</script>

<ReferenceGlyph
  {attrs}
  details={reference?.details}
  fetching={reference?.fetching === true}
  class={compact ? "size-3.5" : undefined}
/>
<span
  class={cn("min-w-0 truncate", compact ? "max-w-[14rem]" : "max-w-[40ch]")}
  class:line-through={removed}
  >{text}</span
>
{#if removed}
  <span class={REFERENCE_PILL_CLASS}>{m.editor_references_chip_removed()}</span>
{:else if chip.pill && !compact}
  <span class={REFERENCE_PILL_CLASS}>{chip.pill}</span>
{/if}
