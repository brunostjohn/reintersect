import type { Node } from "@tiptap/pm/model";
import type { NodeRenderers } from "#svelte/staticRenderer/types.ts";
import { createRender } from "@humanspeak/svelte-render";
import { formFields } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array } from "effect";
import BlockUiButton from "#svelte/nodes/blockUi/interactive/button/BlockUiButton.svelte";
import BlockUiChoiceGroup from "#svelte/nodes/blockUi/interactive/choiceGroup/BlockUiChoiceGroup.svelte";
import BlockUiDateTimePicker from "#svelte/nodes/blockUi/interactive/dateTimePicker/BlockUiDateTimePicker.svelte";
import BlockUiForm from "#svelte/nodes/blockUi/interactive/form/BlockUiForm.svelte";
import BlockUiMenu from "#svelte/nodes/blockUi/interactive/menu/BlockUiMenu.svelte";
import BlockUiSelect from "#svelte/nodes/blockUi/interactive/select/BlockUiSelect.svelte";
import BlockUiTabPanel from "#svelte/nodes/blockUi/interactive/tabs/BlockUiTabPanel.svelte";
import BlockUiTabs from "#svelte/nodes/blockUi/interactive/tabs/BlockUiTabs.svelte";
import BlockUiTextInput from "#svelte/nodes/blockUi/interactive/textInput/BlockUiTextInput.svelte";
import BlockUiToggle from "#svelte/nodes/blockUi/interactive/toggle/BlockUiToggle.svelte";
import BlockUiActionZone from "#svelte/nodes/blockUi/primitives/BlockUiActionZone.svelte";
import BlockUiNothing from "#svelte/nodes/blockUi/primitives/BlockUiNothing.svelte";
import { flowChildrenOf, flowConfigsOf } from "#svelte/nodes/blockUi/primitives/flow.ts";

const childAttrs = (node: Node) => Array.map(node.content.content, (child) => child.attrs);

export const blockUiInteractiveRenderers: NodeRenderers = {
  uiButton: ({ node }) => createRender(BlockUiButton, { attrs: node.attrs }),
  uiActions: ({ node }) => createRender(BlockUiActionZone, { node }),
  uiMenu: ({ node }) => createRender(BlockUiMenu, { node: node.toJSON() }),
  uiMenuItem: () => createRender(BlockUiNothing),
  uiMenuSeparator: () => createRender(BlockUiNothing),
  uiChoiceGroup: ({ node }) =>
    createRender(BlockUiChoiceGroup, { attrs: node.attrs, choices: childAttrs(node) }),
  uiChoice: () => createRender(BlockUiNothing),
  uiToggle: ({ node }) => createRender(BlockUiToggle, { attrs: node.attrs }),
  uiSelect: ({ node }) => createRender(BlockUiSelect, { attrs: node.attrs }),
  uiTextInput: ({ node }) => createRender(BlockUiTextInput, { attrs: node.attrs }),
  uiDateTimePicker: ({ node }) => createRender(BlockUiDateTimePicker, { attrs: node.attrs }),
  uiForm: (options) =>
    createRender(BlockUiForm, {
      attrs: options.node.attrs,
      fields: formFields(options.node.toJSON()),
      flow: flowChildrenOf(options),
    }),
  uiTabs: ({ node, children }) =>
    createRender(BlockUiTabs, {
      node,
      attrs: node.attrs,
      tabs: childAttrs(node),
      panels: flowConfigsOf(children),
    }),
  uiTab: (options) => createRender(BlockUiTabPanel, { flow: flowChildrenOf(options) }),
};
