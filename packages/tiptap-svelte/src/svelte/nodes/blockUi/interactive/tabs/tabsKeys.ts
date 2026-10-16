import type { Node } from "@tiptap/pm/model";
import { Array } from "effect";
import { getContext, setContext } from "svelte";

const TABS_KEYS_KEY: unique symbol = Symbol.for("@reintersect/tiptap/block-ui-tabs-keys");

type TabsKeys = () => ReadonlyMap<Node, string>;

const descendantsOf = (node: Node): ReadonlyArray<Node> =>
  Array.flatMap(node.children, (child) => [child, ...descendantsOf(child)]);

export const tabsKeysOf = (root: Node, scope: string) =>
  new Map(
    Array.map(
      Array.filter(descendantsOf(root), (node) => node.type.name === "uiTabs"),
      (node, index) => [node, `tabs:${scope}:${index}`] as const,
    ),
  );

export const provideTabsKeys = (keys: TabsKeys) => setContext(TABS_KEYS_KEY, keys);

export const useTabsKeys = () => getContext<TabsKeys | undefined>(TABS_KEYS_KEY);
