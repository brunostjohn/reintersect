<script lang="ts">
  import type { ExternalReferenceProps } from "./types";
  import type { ConnectorReference } from "./useConnectorReference.svelte.ts";
  import { m } from "@reintersect/copy/messages";
  import { withoutTypographicDashes } from "@reintersect/effect/schema";
  import { cn } from "@reintersect/ui";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { hasContext } from "svelte";
  import { referenceProviders } from "#svelte/nodes/externalReference/providers/index.ts";
  import ReferenceGlyph from "./ReferenceGlyph.svelte";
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
  const reintersect = hasContext(ZERO_CONTEXT_KEY)
    ? useReintersectReference(() =>
        reference?.details?.provider === "reintersect" ? reference.details : undefined,
      )
    : undefined;
  const liveTitle = $derived.by(() => {
    if (!(provider === "reintersect" && reintersect && reference?.details)) return undefined;
    if (reintersect.status === "private") {
      return m.editor_references_reintersect_private({ noun: reintersect.noun });
    }

    return reintersect.title;
  });
  const text = $derived(
    withoutTypographicDashes(label ?? liveTitle ?? reference?.recordTitle ?? chip.text),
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
