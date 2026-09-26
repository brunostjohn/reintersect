<script lang="ts">
  import type { ExternalReferenceProps } from "./types";
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import { useExternalReferenceAdapter } from "./adapter";
  import ReferenceChip from "./ReferenceChip.svelte";
  import StaticExternalReference from "./StaticExternalReference.svelte";

  const props: ExternalReferenceProps = $props();

  const interactive = useRichContentInteractive();
  const adapter = useExternalReferenceAdapter();
  const attrs = $derived({
    provider: props.provider,
    identifier: props.identifier,
    url: props.url,
    title: props.title,
  });

  const reportOpen = () =>
    adapter?.onReferencePreviewOpened?.({ provider: props.provider, surface: "chip" });
</script>

{#if interactive.current}
  <ReferenceChip
    {attrs}
    label={props.label}
    editable={props.editable}
    class={props.class}
    onAction={props.onAction}
    onOpen={reportOpen}
  />
{:else}
  <StaticExternalReference {...props} />
{/if}
