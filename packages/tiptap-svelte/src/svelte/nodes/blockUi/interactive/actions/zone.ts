import type { BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
import { ButtonAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import {
  ACTION_BUTTON_TYPES,
  decodeAttrs,
  menuEntries,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array, Option } from "effect";

const actsOnTheApp = (node: BlockUiNode) =>
  node.type === "uiMenu"
    ? Array.some(menuEntries(node), ({ item }) => item?.itemType === "action")
    : Option.exists(decodeAttrs(ButtonAttrsSchema, node.attrs), ({ buttonType }) =>
        Array.contains(ACTION_BUTTON_TYPES, buttonType),
      );

export const zoneActs = (nodes: ReadonlyArray<BlockUiNode>) => Array.some(nodes, actsOnTheApp);
