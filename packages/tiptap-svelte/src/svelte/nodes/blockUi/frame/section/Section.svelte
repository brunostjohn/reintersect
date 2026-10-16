<script lang="ts">
  import type { ComponentRenderConfig } from "@humanspeak/svelte-render";
  import type { BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { flowEntries, headingLevels } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { useBlockUiFrame } from "#svelte/nodes/blockUi/frame/host.ts";
  import { useBlockUiSections } from "#svelte/nodes/blockUi/frame/sections.svelte.ts";
  import BlockUiFlow from "#svelte/nodes/blockUi/primitives/BlockUiFlow.svelte";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import { useSlotTypeOf } from "#svelte/nodes/blockUi/primitives/flow.ts";
  import LabelControlScope from "#svelte/nodes/blockUi/primitives/LabelControlScope.svelte";
  import {
    BLOCK_UI_FLOW_CLASS,
    BLOCK_UI_FOCUS_RING_CLASS,
    BLOCK_UI_TYPE,
  } from "#svelte/nodes/blockUi/primitives/visual.ts";

  interface Props {
    handle?: string;
    title?: string;
    collapsed?: boolean;
    nodes: ReadonlyArray<BlockUiNode>;
    configs: ReadonlyArray<ComponentRenderConfig>;
  }

  const { handle, title, collapsed, nodes, configs }: Props = $props();

  const sections = useBlockUiSections();
  const frame = useBlockUiFrame();
  const slotTypeOf = useSlotTypeOf();
  const id = $props.id();

  let localOpen = $state<boolean>();
  const collapsible = $derived(collapsed !== undefined || handle !== undefined);
  const shared = $derived(handle === undefined ? undefined : sections?.isOpen(handle));
  const open = $derived(shared ?? localOpen ?? collapsed !== true);
  const regionId = $derived(
    handle !== undefined && sections ? sections.regionId(handle) : `${id}-section`,
  );
  const setOpen = (next: boolean) => {
    localOpen = next;
    if (handle !== undefined) sections?.setOpen(handle, next);
  };

  const level = $derived(headingLevels(frame.headingBase).section);
  const entries = $derived(flowEntries({ children: nodes, slotTypeOf }));
</script>

{#snippet heading(text: string)}
  <svelte:element
    this={`h${level}`}
    class={["m-0 min-w-0", BLOCK_UI_TYPE.sectionTitle]}
    data-section-title
  >
    <BlockUiLabel labelRole="title" {text} />
  </svelte:element>
{/snippet}

{#snippet body()}
  <div class={BLOCK_UI_FLOW_CLASS}><BlockUiFlow {entries} children={configs} /></div>
{/snippet}

<section data-type="uiSection" data-section-handle={handle} class={BLOCK_UI_FLOW_CLASS}>
  {#if collapsible && title}
    <details
      id={regionId}
      class="block-ui-section group/section min-w-0"
      {open}
      ontoggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary
        class={[
          "-mx-1 flex w-fit max-w-full cursor-pointer list-none items-center gap-1.5 rounded-md px-1 text-foreground transition-colors hover:text-foreground/80 [&::-webkit-details-marker]:hidden",
          BLOCK_UI_FOCUS_RING_CLASS,
        ]}
      >
        <LabelControlScope>{@render heading(title)}</LabelControlScope>
        <ChevronDown
          class="size-3.5 shrink-0 text-tone-neutral transition-transform duration-200 ease-out group-open/section:rotate-180 motion-reduce:transition-none"
          aria-hidden="true"
        />
      </summary>
      <div class="block-ui-section-content pt-2">{@render body()}</div>
    </details>
  {:else if collapsible}
    <div id={regionId} class="min-w-0" hidden={!open}>{@render body()}</div>
  {:else}
    {#if title}
      <div class="mb-2 flex min-w-0 text-foreground">{@render heading(title)}</div>
    {/if}
    {@render body()}
  {/if}
</section>

<style>
  .block-ui-section {
    interpolate-size: allow-keywords;
  }

  .block-ui-section::details-content {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: 0fr;
    transition:
      grid-template-rows 220ms cubic-bezier(0.23, 1, 0.32, 1),
      content-visibility 220ms allow-discrete;
  }

  .block-ui-section[open]::details-content {
    grid-template-rows: 1fr;
  }

  .block-ui-section-content {
    min-width: 0;
    min-height: 0;
    overflow: clip;
    overflow-clip-margin: 6px;
    opacity: 0;
    transition: opacity 180ms ease-out;
  }

  .block-ui-section[open] .block-ui-section-content {
    opacity: 1;
  }

  @media (prefers-reduced-motion: reduce) {
    .block-ui-section::details-content,
    .block-ui-section-content {
      transition: none;
    }
  }
</style>
