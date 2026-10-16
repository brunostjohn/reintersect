import type { Node } from "@tiptap/pm/model";
import type { NodeRenderers } from "#svelte/staticRenderer/types.ts";
import { createRender } from "@humanspeak/svelte-render";
import {
  BlockRootAttrsSchema,
  HeaderAttrsSchema,
  SectionAttrsSchema,
} from "@reintersect/tiptap/isomorphic/blockUi";
import { decodeAttrs, lenientAttrs } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array, Option, pipe, String } from "effect";
import BlockUiRoot from "#svelte/nodes/blockUi/frame/block/BlockUiRoot.svelte";
import Divider from "#svelte/nodes/blockUi/frame/divider/Divider.svelte";
import Footer from "#svelte/nodes/blockUi/frame/footer/Footer.svelte";
import Header from "#svelte/nodes/blockUi/frame/header/Header.svelte";
import HeaderPart from "#svelte/nodes/blockUi/frame/header/HeaderPart.svelte";
import Section from "#svelte/nodes/blockUi/frame/section/Section.svelte";
import { tabsKeysOf } from "#svelte/nodes/blockUi/interactive/tabs/tabsKeys.ts";
import { flowChildrenOf } from "#svelte/nodes/blockUi/primitives/flow.ts";
import { slotChildren } from "./render.ts";

export type * from "./types.ts";

const childNamed = (node: Node, name: string) =>
  Array.findFirst(node.children, (child) => child.type.name === name);

const headerTitleOf = (header: Node) =>
  pipe(
    childNamed(header, "uiHeaderTitle"),
    Option.map((title) => title.textContent.trim()),
    Option.filter(String.isNonEmpty),
  );

const blockLabelOf = (root: Node) =>
  pipe(
    decodeAttrs(BlockRootAttrsSchema, root.attrs),
    Option.map(({ summary }) => summary),
    Option.orElse(() => Option.flatMap(childNamed(root, "uiHeader"), headerTitleOf)),
    Option.getOrUndefined,
  );

export const blockUiFrameRenderers: NodeRenderers = {
  uiBlock: (options) => {
    const { nodes, configs } = flowChildrenOf(options);

    return createRender(BlockUiRoot, {
      label: blockLabelOf(options.node),
      content: nodes,
      configs,
      tabsKeys: tabsKeysOf(options.node, "block"),
    });
  },
  uiHeader: ({ node, children }) =>
    createRender(Header, {
      href: lenientAttrs(HeaderAttrsSchema, node.attrs).href,
      title: Option.getOrUndefined(headerTitleOf(node)),
    }).slot(...slotChildren(children)),
  uiHeaderLeading: ({ children }) =>
    createRender(HeaderPart, { part: "leading" }).slot(...slotChildren(children)),
  uiHeaderTitle: ({ node, children }) =>
    createRender(HeaderPart, { part: "title", text: node.textContent.trim() }).slot(
      ...slotChildren(children),
    ),
  uiHeaderTrailing: ({ children }) =>
    createRender(HeaderPart, { part: "trailing" }).slot(...slotChildren(children)),
  uiSection: (options) => {
    const { handle, title, collapsed } = lenientAttrs(SectionAttrsSchema, options.node.attrs);

    return createRender(Section, { handle, title, collapsed, ...flowChildrenOf(options) });
  },
  uiFooter: ({ children }) => createRender(Footer).slot(...slotChildren(children)),
  uiDivider: () => createRender(Divider),
};
