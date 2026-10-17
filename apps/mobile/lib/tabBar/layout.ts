import type {
  PinnedEntryId,
  PinnedKind,
  ResolvedTabBar,
  TabBarLayout,
  TabDestinationKey,
  TabEntryId,
} from "@/lib/tabBar/types";
import { Array, Option, Schema } from "effect";
import { PINNED_KINDS, TAB_DESTINATION_KEYS } from "@/lib/tabBar/types";

export const TAB_BAR_MIN_ENTRIES = 2;
export const TAB_BAR_MAX_ENTRIES = 4;
export const EDITOR_SEPARATOR = "separator" as const;

export type EditorRowId = TabEntryId | typeof EDITOR_SEPARATOR;

const HOME: TabDestinationKey = "home";

export const DEFAULT_TAB_BAR_LAYOUT: TabBarLayout = {
  bar: ["home", "inbox", "agents"],
  menu: ["allCircles", "allPeople", "drafts", "settings"],
};

const TabDestinationKeySchema = Schema.Literal(...TAB_DESTINATION_KEYS);

const TabEntryIdSchema = Schema.Union(
  TabDestinationKeySchema,
  Schema.TemplateLiteral(Schema.Literal(...PINNED_KINDS), ":", Schema.String),
);

export const TabBarLayoutSchema = Schema.Struct({
  bar: Schema.Array(TabEntryIdSchema),
  menu: Schema.Array(TabDestinationKeySchema),
});

export const decodeStoredTabBarLayout = Schema.decodeUnknownOption(
  Schema.parseJson(TabBarLayoutSchema),
);

export const isTabDestinationKey = Schema.is(TabDestinationKeySchema);

const isTabEntryId = Schema.is(TabEntryIdSchema);

export const isEditorRowId = (value: string): value is EditorRowId =>
  value === EDITOR_SEPARATOR || isTabEntryId(value);

export const pinnedEntryId = (kind: PinnedKind, id: string): PinnedEntryId => `${kind}:${id}`;

const isEntry = (row: EditorRowId): row is TabEntryId => row !== EDITOR_SEPARATOR;

const capBar = (bar: ReadonlyArray<TabEntryId>) => {
  const others = bar.filter((id) => id !== HOME).slice(0, TAB_BAR_MAX_ENTRIES - 1);

  return bar.filter((id) => id === HOME || others.includes(id));
};

interface FillBarOptions {
  readonly bar: ReadonlyArray<TabEntryId>;
  readonly candidates: ReadonlyArray<TabEntryId>;
}

const fillBar = ({ bar, candidates }: FillBarOptions) => {
  const missing = TAB_BAR_MIN_ENTRIES - bar.length;
  const extra = candidates.filter((id) => !bar.includes(id)).slice(0, Math.max(missing, 0));

  return [...bar, ...extra];
};

export interface ResolveTabBarOptions {
  readonly stored: TabBarLayout;
  readonly available: (key: TabDestinationKey) => boolean;
  readonly pinned: ReadonlyArray<TabEntryId>;
  readonly pinsReady: boolean;
}

export const resolveTabBar = ({ stored, available, pinned, pinsReady }: ResolveTabBarOptions) => {
  const live = (id: TabEntryId) =>
    isTabDestinationKey(id) ? available(id) : !pinsReady || pinned.includes(id);
  const kept = Array.dedupe(stored.bar).filter(live);
  const withHome = kept.includes(HOME) ? kept : Array.prepend(kept, HOME);
  const bar = fillBar({
    bar: capBar(withHome),
    candidates: TAB_DESTINATION_KEYS.filter((key) => available(key)),
  });
  const statics = Array.dedupe([...stored.menu, ...TAB_DESTINATION_KEYS]).filter(
    (key) => available(key) && !bar.includes(key),
  );

  return { bar, menu: [...statics, ...pinned.filter((id) => !bar.includes(id))] };
};

export const editorOrder = (resolved: ResolvedTabBar) => [
  ...resolved.bar,
  EDITOR_SEPARATOR,
  ...resolved.menu,
];

export const layoutFromEditorOrder = (order: ReadonlyArray<EditorRowId>) => {
  const split = order.indexOf(EDITOR_SEPARATOR);
  const bar = order.slice(0, Math.max(split, 0)).filter(isEntry);
  const menu = order
    .slice(split + 1)
    .filter(isEntry)
    .filter(isTabDestinationKey);
  const valid =
    split >= 0 &&
    bar.includes(HOME) &&
    bar.length >= TAB_BAR_MIN_ENTRIES &&
    bar.length <= TAB_BAR_MAX_ENTRIES;

  return valid ? Option.some<TabBarLayout>({ bar, menu }) : Option.none<TabBarLayout>();
};

export const moveEditorRow = (order: ReadonlyArray<EditorRowId>, id: EditorRowId, to: number) => {
  "worklet";
  const without = order.filter((row) => row !== id);
  const index = Math.min(Math.max(to, 0), without.length);

  return [...without.slice(0, index), id, ...without.slice(index)];
};

export const stepEditorRow = (
  order: ReadonlyArray<EditorRowId>,
  id: EditorRowId,
  direction: "up" | "down",
) => {
  const from = order.indexOf(id);

  return from < 0 ? order : moveEditorRow(order, id, from + (direction === "up" ? -1 : 1));
};

export const editorSlot = (order: ReadonlyArray<EditorRowId>, id: EditorRowId) => {
  const index = order.indexOf(id);
  const split = order.indexOf(EDITOR_SEPARATOR);

  return index < split
    ? { section: "bar" as const, position: index }
    : { section: "menu" as const, position: index - split - 1 };
};

export const entryKind = (id: TabEntryId) =>
  isTabDestinationKey(id) ? id : PINNED_KINDS.find((kind) => id.startsWith(`${kind}:`));

export const sameLayout = (a: TabBarLayout, b: TabBarLayout) =>
  a.bar.join("|") === b.bar.join("|") && a.menu.join("|") === b.menu.join("|");
