<script lang="ts">
  import { externalReferenceLabel } from "@reintersect/tiptap/isomorphic";
  import { useExternalReferenceAdapter } from "#svelte/nodes/externalReference/adapter.ts";
  import Preview from "#svelte/nodes/externalReference/Preview.svelte";
  import ReferenceHoverCard from "#svelte/nodes/externalReference/ReferenceHoverCard.svelte";
  import ReintersectReferencePrefetch from "#svelte/nodes/externalReference/ReintersectReferencePrefetch.svelte";
  import { useLinkPreview } from "./useLinkPreview.svelte.ts";

  interface Props {
    root: HTMLElement | null;
    appOrigins?: ReadonlyArray<string>;
    canOpen?: (anchor: HTMLAnchorElement) => boolean;
  }

  const { root, appOrigins, canOpen }: Props = $props();

  const adapter = useExternalReferenceAdapter();
  export const controller = useLinkPreview({
    appOrigins: () => appOrigins ?? adapter?.appOrigins ?? [],
    canOpen: (anchor) => canOpen?.(anchor) ?? true,
  });
  const label = $derived(controller.attrs ? externalReferenceLabel(controller.attrs) : "");

  $effect(() => {
    if (root) return controller.attach(root);
  });
</script>

{#if controller.intentActive && controller.reference?.target?.provider === "reintersect"}
  <ReintersectReferencePrefetch details={controller.reference.target} />
{/if}

{#if controller.reference}
  <ReferenceHoverCard
    hover={controller.hover}
    {label}
    anchor={controller.anchor}
    phoneDrawer={false}
  >
    <Preview reference={controller.reference} {adapter} fallbackTitle={label} />
  </ReferenceHoverCard>
{/if}
