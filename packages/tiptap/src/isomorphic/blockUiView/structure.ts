import type { BlockUiDocument, BlockUiNode, MenuItemAttrs } from "#isomorphic/blockUi/index.ts";
import type { MenuEntry, TabEntry } from "./types.ts";
import { Array, Option, Predicate, pipe } from "effect";
import {
  BLOCK_UI_UNSUPPORTED,
  MenuItemAttrsSchema,
  SectionAttrsSchema,
  TabAttrsSchema,
} from "#isomorphic/blockUi/index.ts";
import { decodeAttrs } from "./attrs.ts";

export const STATIC_BUTTON_TYPES: ReadonlyArray<string> = ["link", "copy"];

export const ACTION_BUTTON_TYPES: ReadonlyArray<string> = ["action", "submit"];

export const descendantsOf = (nodes: ReadonlyArray<BlockUiNode>): ReadonlyArray<BlockUiNode> =>
  Array.flatMap(nodes, (node) => [node, ...descendantsOf(node.content ?? [])]);

export const hasBlockUiContent = (document: BlockUiDocument) =>
  Array.some(document.content, (node) => node.type !== BLOCK_UI_UNSUPPORTED);

export const sectionStatesOf = (nodes: ReadonlyArray<BlockUiNode>) =>
  new Map(
    pipe(
      descendantsOf(nodes),
      Array.filter((node) => node.type === "uiSection"),
      Array.filterMap((node) => decodeAttrs(SectionAttrsSchema, node.attrs)),
      Array.filterMap(({ handle, collapsed }) =>
        Option.map(Option.fromNullable(handle), (key) => [key, collapsed !== true] as const),
      ),
    ),
  );

export const tabsKeysOf = (root: BlockUiNode, scope: string) =>
  new Map(
    Array.map(
      Array.filter(descendantsOf(root.content ?? []), (node) => node.type === "uiTabs"),
      (node, index) => [node, `tabs:${scope}:${index}`] as const,
    ),
  );

export const isSingleChildRow = (row: BlockUiNode) => row.content?.length === 1;

export const childAttrs = (node: BlockUiNode) =>
  Array.map(node.content ?? [], (child) => child.attrs);

export const hasButtonType = (node: BlockUiNode, types: ReadonlyArray<string>) =>
  Array.some(node.content ?? [], ({ attrs }) => {
    const buttonType = attrs?.buttonType;

    return Predicate.isString(buttonType) && Array.contains(types, buttonType);
  });

const menuItemOf = (child: BlockUiNode): Option.Option<MenuItemAttrs | undefined> =>
  child.type === "uiMenuSeparator"
    ? Option.some(undefined)
    : decodeAttrs(MenuItemAttrsSchema, child.attrs);

export const menuEntries = (menu: BlockUiNode) => {
  const decoded = Array.filterMap(menu.content ?? [], (child, key) =>
    Option.map(menuItemOf(child), (item): MenuEntry => ({ key, item })),
  );

  return Array.filter(
    decoded,
    ({ item }, index) =>
      item !== undefined ||
      (decoded[index - 1]?.item !== undefined &&
        Array.some(Array.drop(decoded, index + 1), (next) => next.item !== undefined)),
  );
};

export const tabEntries = (tabs: BlockUiNode) =>
  Array.filterMap(tabs.content ?? [], (panel, index) =>
    Option.map(
      decodeAttrs(TabAttrsSchema, panel.attrs),
      (tab): TabEntry => ({ key: `${index}`, tab, panel }),
    ),
  );
