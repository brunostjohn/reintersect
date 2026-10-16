<script lang="ts">
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import type { ReferencePasteItem } from "./referencePasteItems";
  import { m } from "@reintersect/copy/messages";
  import { integrationAppIdOf } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { cn } from "@reintersect/ui";
  import { useIntegrationApp } from "#svelte/nodes/externalReference/providers/integration/appAdapter.ts";
  import ReferencePasteChipPreview from "./ReferencePasteChipPreview.svelte";

  interface Props {
    item: ReferencePasteItem;
    attrs: ExternalReferenceAttrs | undefined;
    class?: string;
  }

  const { item, attrs, class: className }: Props = $props();

  const app = useIntegrationApp(() =>
    attrs?.provider === "integration" ? integrationAppIdOf(attrs.identifier) : undefined,
  );

  const description = $derived(
    item.display === "block" && app.current
      ? m.integration_references_paste_block_description({ app: app.current.name })
      : item.description,
  );
</script>

{#if item.display === "chip" && attrs}
  <ReferencePasteChipPreview {attrs} app={app.current} {description} class={className} />
{:else}
  <span class={cn("block truncate text-muted-foreground", className)}>{description}</span>
{/if}
