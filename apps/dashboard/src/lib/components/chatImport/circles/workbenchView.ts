import type { DraftCircle } from "./types";
import { Array, Option, pipe } from "effect";

export type WorkbenchView =
  | { readonly kind: "circle"; readonly key: string }
  | { readonly kind: "review" }
  | { readonly kind: "conversations" }
  | { readonly kind: "staying" }
  | { readonly kind: "threads" };

export type NavEntry =
  | { readonly kind: "circle"; readonly circle: DraftCircle }
  | { readonly kind: "review"; readonly count: number }
  | { readonly kind: "conversations"; readonly count: number }
  | { readonly kind: "staying"; readonly count: number }
  | { readonly kind: "threads"; readonly count: number };

export type NavSlot = NavEntry | { readonly kind: "create" };

export interface NavSections {
  readonly top: readonly NavEntry[];
  readonly circles: readonly NavEntry[];
  readonly bottom: readonly NavEntry[];
}

export interface NavSectionsOptions {
  readonly circles: readonly DraftCircle[];
  readonly flagged: number;
  readonly conversations: number;
  readonly staying: number;
  readonly threads: number;
  readonly pinnedFirst: boolean;
}

export const CHANNEL_ROW_PX = 32;

export const GROUP_HEADING_PX = 40;

export const NAV_ROW_PX = 46;

export const clampIndex = (index: number, length: number) =>
  Math.max(0, Math.min(length - 1, index));

export const viewKey = (view: WorkbenchView) =>
  view.kind === "circle" ? `circle:${view.key}` : view.kind;

export const entryView = (entry: NavEntry): WorkbenchView =>
  entry.kind === "circle" ? { kind: "circle", key: entry.circle.key } : { kind: entry.kind };

export const entryKey = (entry: NavEntry) => viewKey(entryView(entry));

export const navSections = ({
  circles,
  flagged,
  conversations,
  staying,
  threads,
  pinnedFirst,
}: NavSectionsOptions): NavSections => {
  const [others, general] = Array.partition(circles, ({ isGeneral }) => isGeneral);
  const optional = (entry: NavEntry, count: number) => (count > 0 ? [entry] : []);
  const pinned = [
    ...Array.map(general, (circle): NavEntry => ({ kind: "circle", circle })),
    ...optional({ kind: "review", count: flagged }, flagged),
  ];
  const destinations = [
    ...optional({ kind: "conversations", count: conversations }, conversations),
    ...optional({ kind: "staying", count: staying }, staying),
    ...optional({ kind: "threads", count: threads }, threads),
  ];

  return {
    top: pinnedFirst ? [...pinned, ...destinations] : pinned,
    circles: Array.map(others, (circle): NavEntry => ({ kind: "circle", circle })),
    bottom: pinnedFirst ? [] : destinations,
  };
};

export const navEntries = ({ top, circles, bottom }: NavSections) => [
  ...top,
  ...circles,
  ...bottom,
];

export const navSlots = ({ top, circles, bottom }: NavSections, creatable: boolean) => [
  ...top,
  ...circles,
  ...(creatable ? [{ kind: "create" } as const] : []),
  ...bottom,
];

const openingEntry = (entries: readonly NavEntry[]) =>
  Option.orElse(
    Array.findFirst(entries, ({ kind }) => kind === "review"),
    () => Array.head(entries),
  );

export const resolveView = (view: WorkbenchView | null, entries: readonly NavEntry[]) =>
  pipe(
    Option.fromNullable(view),
    Option.filter((wanted) => Array.some(entries, (entry) => entryKey(entry) === viewKey(wanted))),
    Option.orElse(() => Option.map(openingEntry(entries), entryView)),
  );
