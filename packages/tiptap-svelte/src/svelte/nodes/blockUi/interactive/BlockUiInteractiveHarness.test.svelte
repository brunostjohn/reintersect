<script lang="ts">
  import type {
    IntegrationBlockActionsAdapter,
    IntegrationBlockAudienceSlot,
    IntegrationBlockDataAdapter,
    IntegrationBlockMode,
  } from "#svelte/nodes/blockUi/context/index.ts";
  import { Render } from "@humanspeak/svelte-render";
  import {
    blockUiSchema,
    getBlockUiExtensions,
    sanitizeBlockUiDocument,
  } from "@reintersect/tiptap/isomorphic/blockUi";
  import { primaryZoneOf } from "@reintersect/tiptap/isomorphic/blockUiView";
  import * as Tooltip from "@reintersect/ui/components/Tooltip";
  import { Node as ProseMirrorNode } from "@tiptap/pm/model";
  import { Array } from "effect";
  import { untrack } from "svelte";
  import {
    IntegrationBlockStore,
    provideIntegrationBlock,
    setIntegrationBlockActionsAdapter,
    setIntegrationBlockDataAdapter,
  } from "#svelte/nodes/blockUi/context/index.ts";
  import { controlVisibleIn } from "#svelte/nodes/blockUi/frame/controlVisibility.ts";
  import {
    provideActionScope,
    provideBlockUiPrimary,
  } from "#svelte/nodes/blockUi/frame/primary.ts";
  import { provideAudienceSlots } from "#svelte/nodes/integrationBlock/audienceSlot/slots.ts";
  import { renderToSvelteComponent } from "#svelte/staticRenderer/svelteStaticRenderer.ts";
  import { blockUiInteractiveRenderers } from "./index";

  interface Props {
    tree: unknown;
    mode?: IntegrationBlockMode;
    final?: boolean;
    data?: IntegrationBlockDataAdapter;
    actions?: IntegrationBlockActionsAdapter;
    slots?: ReadonlyArray<IntegrationBlockAudienceSlot>;
  }

  const {
    tree,
    mode = { kind: "interactive" },
    final = false,
    data,
    actions,
    slots = [],
  }: Props = $props();

  const initialData = untrack(() => data);
  const initialActions = untrack(() => actions);

  const blockDocument = $derived(sanitizeBlockUiDocument(tree));

  if (initialData) setIntegrationBlockDataAdapter(initialData);
  if (initialActions) setIntegrationBlockActionsAdapter(initialActions);
  provideIntegrationBlock({
    blockId: () => "block",
    mode: () => mode,
    block: () => ({ id: "block", revision: 7, final }),
    store: new IntegrationBlockStore("block"),
  });

  const audience = provideAudienceSlots(() => slots);

  provideBlockUiPrimary(() =>
    primaryZoneOf({
      content: blockDocument.content,
      slotTrees: Array.map(slots, (row) => sanitizeBlockUiDocument(row.tree)),
      slotTypeOf: (slot) => audience.typeOf(slot),
      slotNodeOf: (slot) => audience.nodeOf(slot),
      isControlVisible: controlVisibleIn(mode),
    }),
  );
  provideActionScope("root");

  const rendered = $derived(
    renderToSvelteComponent({
      content: ProseMirrorNode.fromJSON(blockUiSchema(), blockDocument),
      extensions: getBlockUiExtensions(),
      nodeRenderers: blockUiInteractiveRenderers,
    }),
  );
</script>

<Tooltip.Provider>
  <Render of={rendered} />
</Tooltip.Provider>
