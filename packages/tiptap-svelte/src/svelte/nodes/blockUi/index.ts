import type { NodeRendererOptions } from "#svelte/staticRenderer/types.ts";
import { createRender } from "@humanspeak/svelte-render";
import {
  BLOCK_UI_AUDIENCE_SLOT,
  BLOCK_UI_UNSUPPORTED,
  BLOCK_UI_UNSUPPORTED_INLINE,
} from "@reintersect/tiptap/isomorphic/blockUi";
import { blockUiDataRenderers } from "#svelte/nodes/blockUi/data/index.ts";
import { blockUiFrameRenderers } from "#svelte/nodes/blockUi/frame/index.ts";
import { blockUiInteractiveRenderers } from "#svelte/nodes/blockUi/interactive/index.ts";
import { blockUiLayoutRenderers } from "#svelte/nodes/blockUi/layout/index.ts";
import BlockUiNothing from "#svelte/nodes/blockUi/primitives/BlockUiNothing.svelte";
import { blockUiTextRenderers } from "#svelte/nodes/blockUi/text/index.ts";
import AudienceSlot from "#svelte/nodes/integrationBlock/audienceSlot/AudienceSlot.svelte";
import { interactiveNodeRenderers } from "#svelte/staticRenderer/interactiveNodeRenderers.ts";

export const blockUiNodeRenderers = () => ({
  ...interactiveNodeRenderers,
  ...blockUiFrameRenderers,
  ...blockUiLayoutRenderers,
  ...blockUiTextRenderers,
  ...blockUiDataRenderers,
  ...blockUiInteractiveRenderers,
  [BLOCK_UI_UNSUPPORTED]: () => createRender(BlockUiNothing),
  [BLOCK_UI_UNSUPPORTED_INLINE]: () => createRender(BlockUiNothing),
  [BLOCK_UI_AUDIENCE_SLOT]: ({ node }: NodeRendererOptions) =>
    createRender(AudienceSlot, { attrs: node.attrs }),
});
