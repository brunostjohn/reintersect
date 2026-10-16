<script lang="ts">
  import type { ComponentRenderConfig } from "@humanspeak/svelte-render";
  import type { BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
  import type { FlowEntry } from "@reintersect/tiptap/isomorphic/blockUiView";
  import type { Node } from "@tiptap/pm/model";
  import { Render } from "@humanspeak/svelte-render";
  import { sanitizeBlockUiDocument } from "@reintersect/tiptap/isomorphic/blockUi";
  import {
    blockAnatomy,
    primaryZoneOf,
    sectionStatesOf,
  } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { Array } from "effect";
  import { useIntegrationBlock } from "#svelte/nodes/blockUi/context/index.ts";
  import { controlVisibleIn } from "#svelte/nodes/blockUi/frame/controlVisibility.ts";
  import { FocusHandoff, provideBlockUiLive } from "#svelte/nodes/blockUi/frame/live.svelte.ts";
  import {
    provideActionScope,
    provideBlockUiPrimary,
  } from "#svelte/nodes/blockUi/frame/primary.ts";
  import {
    BlockUiSections,
    provideBlockUiSections,
  } from "#svelte/nodes/blockUi/frame/sections.svelte.ts";
  import { provideTabsKeys } from "#svelte/nodes/blockUi/interactive/tabs/tabsKeys.ts";
  import { STATIC_MODE } from "#svelte/nodes/blockUi/interactive/visual.ts";
  import BlockUiFlow from "#svelte/nodes/blockUi/primitives/BlockUiFlow.svelte";
  import { useSlotNodeOf, useSlotTypeOf } from "#svelte/nodes/blockUi/primitives/flow.ts";
  import { useAudienceSlots } from "#svelte/nodes/integrationBlock/audienceSlot/slots.ts";
  import BlockFrame from "./BlockFrame.svelte";

  interface Props {
    label?: string;
    content: ReadonlyArray<BlockUiNode>;
    configs: ReadonlyArray<ComponentRenderConfig>;
    tabsKeys: ReadonlyMap<Node, string>;
  }

  const { label, content, configs, tabsKeys }: Props = $props();

  const id = $props.id();
  const slots = useAudienceSlots();
  const slotTypeOf = useSlotTypeOf();
  const slotNodeOf = useSlotNodeOf();
  const session = useIntegrationBlock();
  const live = provideBlockUiLive();
  const focusHandoff = new FocusHandoff(live);

  const slotDocuments = $derived(
    Array.map(slots?.trees() ?? [], (tree) => sanitizeBlockUiDocument(tree)),
  );
  const defaults = $derived(
    sectionStatesOf([...content, ...Array.flatMap(slotDocuments, (document) => document.content)]),
  );

  const isControlVisible = $derived(controlVisibleIn(session?.mode ?? STATIC_MODE));
  const anatomy = $derived(
    blockAnatomy({ children: content, slotTypeOf, slotNodeOf, isControlVisible }),
  );
  const plan = $derived(
    primaryZoneOf({ content, slotTrees: slotDocuments, slotTypeOf, slotNodeOf, isControlVisible }),
  );
  const entries = $derived.by(() => {
    const header: ReadonlyArray<FlowEntry> =
      anatomy.header === undefined
        ? []
        : [{ index: anatomy.header, type: "uiHeader", space: "none" }];
    const zone: ReadonlyArray<FlowEntry> =
      anatomy.zone === undefined
        ? []
        : [{ index: anatomy.zone.index, type: "uiActions", space: anatomy.zone.space }];

    return [...header, ...anatomy.body, ...zone];
  });
  const footer = $derived(anatomy.footer === undefined ? undefined : configs[anatomy.footer]);

  provideBlockUiSections(new BlockUiSections(id, () => defaults));
  provideTabsKeys(() => tabsKeys);
  provideBlockUiPrimary(() => plan);
  provideActionScope("root");
</script>

{#snippet authorFooter()}
  {#if footer}
    <Render of={footer} />
  {/if}
{/snippet}

<BlockFrame
  bind:ref={focusHandoff.root}
  {label}
  footer={footer ? authorFooter : undefined}
  live={live.current}
  onEngage={live.engage}
>
  <BlockUiFlow {entries} children={configs} />
</BlockFrame>
