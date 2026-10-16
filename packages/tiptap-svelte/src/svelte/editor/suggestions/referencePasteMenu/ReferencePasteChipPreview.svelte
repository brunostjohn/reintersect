<script lang="ts">
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import type { BlockUiAttribution } from "#svelte/nodes/blockUi/frame/types.ts";
  import { cn } from "@reintersect/ui";
  import IntegrationAppMark from "#svelte/nodes/externalReference/providers/integration/IntegrationAppMark.svelte";
  import ReferenceGlyph from "#svelte/nodes/externalReference/ReferenceGlyph.svelte";
  import { useConnectorReference } from "#svelte/nodes/externalReference/useConnectorReference.svelte.ts";

  interface Props {
    attrs: ExternalReferenceAttrs;
    app?: BlockUiAttribution;
    description: string;
    class?: string;
  }

  const { attrs, app, description, class: className }: Props = $props();

  const reference = useConnectorReference(() => attrs);

  const title = $derived(reference.status === "ready" ? reference.recordTitle : undefined);
</script>

{#if title}
  <span
    class={cn("flex min-w-0 items-center gap-1 text-muted-foreground", className)}
    data-testid="reference-paste-chip-title"
  >
    {#if app}
      <IntegrationAppMark {app} />
    {:else}
      <ReferenceGlyph {attrs} details={reference.details} class="size-3.5" />
    {/if}
    <span class="min-w-0 truncate">{title}</span>
  </span>
{:else}
  <span class={cn("block truncate text-muted-foreground", className)}>{description}</span>
{/if}
