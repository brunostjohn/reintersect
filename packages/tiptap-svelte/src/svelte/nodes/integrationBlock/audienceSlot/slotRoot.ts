import type { NodeRenderers } from "#svelte/staticRenderer/types.ts";
import { createRender } from "@humanspeak/svelte-render";
import { BLOCK_UI_ROOT } from "@reintersect/tiptap/isomorphic/blockUi";
import { tabsKeysOf } from "#svelte/nodes/blockUi/interactive/tabs/tabsKeys.ts";
import { flowChildrenOf } from "#svelte/nodes/blockUi/primitives/flow.ts";
import AudienceSlotContents from "./AudienceSlotContents.svelte";

export const audienceSlotRenderers = (slot: string): NodeRenderers => ({
  [BLOCK_UI_ROOT]: (options) =>
    createRender(AudienceSlotContents, {
      tabsKeys: tabsKeysOf(options.node, slot),
      ...flowChildrenOf(options),
    }),
});
