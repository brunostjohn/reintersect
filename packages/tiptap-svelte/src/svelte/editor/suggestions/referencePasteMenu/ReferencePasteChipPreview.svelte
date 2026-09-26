<script lang="ts">
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import { cn } from "@reintersect/ui";
  import ReferenceGlyph from "#svelte/nodes/externalReference/ReferenceGlyph.svelte";
  import { useConnectorReference } from "#svelte/nodes/externalReference/useConnectorReference.svelte.ts";

  interface Props {
    attrs: ExternalReferenceAttrs;
    description: string;
    class?: string;
  }

  const { attrs, description, class: className }: Props = $props();

  const reference = useConnectorReference(() => attrs);

  const title = $derived(reference.status === "ready" ? reference.recordTitle : undefined);
</script>

{#if title}
  <span
    class={cn("flex min-w-0 items-center gap-1 text-muted-foreground", className)}
    data-testid="reference-paste-chip-title"
  >
    <ReferenceGlyph {attrs} details={reference.details} class="size-3.5" />
    <span class="min-w-0 truncate">{title}</span>
  </span>
{:else}
  <span class={cn("block truncate text-muted-foreground", className)}>{description}</span>
{/if}
