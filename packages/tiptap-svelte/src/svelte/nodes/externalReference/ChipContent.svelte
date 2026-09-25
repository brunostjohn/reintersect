<script lang="ts">
  import type { ExternalReferenceProps } from "./types";
  import type { ConnectorReference } from "./useConnectorReference.svelte.ts";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { withoutTypographicDashes } from "@reintersect/effect/schema";
  import { referenceProviders } from "#svelte/nodes/externalReference/providers/index.ts";
  import { EXTERNAL_REFERENCE_CHIP_PILL_CLASS } from "./visual";

  interface Props extends ExternalReferenceProps {
    reference?: ConnectorReference;
  }

  const { provider, identifier, url, title, label, reference }: Props = $props();

  const attrs = $derived({ provider, identifier, url, title: title ?? null });
  const registered = $derived(referenceProviders[provider]);
  const ChipIcon = $derived(registered.ChipIcon);
  const Icon = $derived(registered.Icon);
  const chip = $derived(
    registered.chip({
      attrs,
      details: reference?.details,
      state: reference?.resourceState,
    }),
  );
  const removed = $derived(reference?.status === "removed");
  const fetching = $derived(reference?.fetching === true);
  const text = $derived(withoutTypographicDashes(label ?? reference?.recordTitle ?? chip.text));
</script>

<span
  class="flex size-4 shrink-0 items-center justify-center text-muted-foreground [&>svg]:size-3.5"
>
  {#if fetching}
    <LoaderCircle class="motion-safe:animate-spin" aria-hidden="true" />
  {:else if ChipIcon}
    <ChipIcon {attrs} details={reference?.details} />
  {:else}
    <Icon />
  {/if}
</span>
<span class="min-w-0 max-w-[40ch] truncate" class:line-through={removed}>{text}</span>
{#if removed}
  <span class={EXTERNAL_REFERENCE_CHIP_PILL_CLASS}>{m.editor_references_chip_removed()}</span>
{:else if chip.pill}
  <span class={EXTERNAL_REFERENCE_CHIP_PILL_CLASS}>{chip.pill}</span>
{/if}
