import type { BlockUiColumnCount } from "#svelte/nodes/blockUi/layout/visual.ts";
import type { NodeRenderers } from "#svelte/staticRenderer/types.ts";
import { createRender } from "@humanspeak/svelte-render";
import { isSingleChildRow } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array, HashSet, Option } from "effect";
import { slotChildren } from "#svelte/nodes/blockUi/frame/render.ts";
import Column from "#svelte/nodes/blockUi/layout/columns/Column.svelte";
import Columns from "#svelte/nodes/blockUi/layout/columns/Columns.svelte";
import Row from "#svelte/nodes/blockUi/layout/row/Row.svelte";
import Stack from "#svelte/nodes/blockUi/layout/stack/Stack.svelte";
import BlockUiNothing from "#svelte/nodes/blockUi/primitives/BlockUiNothing.svelte";
import { flowChildrenOf } from "#svelte/nodes/blockUi/primitives/flow.ts";

const ROW_ACCESSORIES = HashSet.make("uiButton", "uiMenu");

const COLUMN_COUNTS: ReadonlyArray<BlockUiColumnCount> = [2, 3];

export const blockUiLayoutRenderers: NodeRenderers = {
  uiStack: (options) => createRender(Stack, flowChildrenOf(options)),
  uiRow: (options) => {
    const { nodes, configs } = flowChildrenOf(options);

    if (isSingleChildRow(options.node.toJSON())) {
      return Option.getOrElse(Array.head(configs), () => createRender(BlockUiNothing));
    }

    const split = Option.getOrElse(
      Array.findFirstIndex(nodes, ({ type }) => HashSet.has(ROW_ACCESSORIES, type)),
      () => nodes.length,
    );

    return createRender(Row, {
      leading: Array.take(configs, split),
      trailing: Array.drop(configs, split),
    });
  },
  uiColumns: ({ node, children }) =>
    createRender(Columns, {
      count: Option.getOrUndefined(
        Array.findLast(COLUMN_COUNTS, (count) => node.childCount >= count),
      ),
    }).slot(...slotChildren(children)),
  uiColumn: (options) => createRender(Column, flowChildrenOf(options)),
};
