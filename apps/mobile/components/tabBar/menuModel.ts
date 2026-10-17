import type { TabBarItem, TabMenuRowModel } from "@/components/tabBar/types";
import type { TabEntryId } from "@/lib/tabBar/types";
import { Array, Option } from "effect";
import { pathMatches } from "@/lib/tabBar/destinations";
import { isTabDestinationKey } from "@/lib/tabBar/layout";

const EDIT_ROW: TabMenuRowModel = { type: "edit" };

const entryGroup = (id: TabEntryId) =>
  isTabDestinationKey(id) ? "destination" : id.slice(0, id.indexOf(":"));

export const lookupItems = (
  entries: ReadonlyArray<TabEntryId>,
  itemsById: ReadonlyMap<TabEntryId, TabBarItem>,
) => Array.filterMap(entries, (id) => Option.fromNullable(itemsById.get(id)));

export const menuRows = (items: ReadonlyArray<TabBarItem>) => [
  ...items.map(
    (item, index): TabMenuRowModel => ({
      type: "item",
      item,
      groupStart: index > 0 && entryGroup(item.id) !== entryGroup(items[index - 1]?.id ?? item.id),
    }),
  ),
  EDIT_ROW,
];

export interface CurrentEntryOptions {
  readonly items: ReadonlyArray<TabBarItem>;
  readonly pathname: string;
  readonly focusedRoute: string | undefined;
}

export const currentEntryId = ({ items, pathname, focusedRoute }: CurrentEntryOptions) => {
  const link = items.find(
    ({ target }) => target.type === "link" && pathMatches(pathname, target.path),
  );
  if (link) return link.id;

  return items.find(({ target }) => target.type === "tab" && target.route === focusedRoute)?.id;
};

export const menuHasBadge = (items: ReadonlyArray<TabBarItem>) =>
  items.some(({ badge }) => badge !== undefined);
