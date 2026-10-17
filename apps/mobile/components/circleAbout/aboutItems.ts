import { Array } from "effect";

export type AboutSpacing = "none" | "inner" | "section";

interface Keyed {
  readonly id: string;
}

export type CircleAboutItem<B extends Keyed, M extends Keyed> =
  | { readonly kind: "banner"; readonly key: string; readonly spacing: AboutSpacing }
  | { readonly kind: "identity"; readonly key: string; readonly spacing: AboutSpacing }
  | {
      readonly kind: "header";
      readonly key: string;
      readonly section: "bookmarks" | "members";
      readonly spacing: AboutSpacing;
    }
  | { readonly kind: "bookmarksEmpty"; readonly key: string; readonly spacing: AboutSpacing }
  | {
      readonly kind: "bookmark";
      readonly key: string;
      readonly row: B;
      readonly depth: number;
      readonly spacing: AboutSpacing;
    }
  | { readonly kind: "bookmarkAdd"; readonly key: string; readonly spacing: AboutSpacing }
  | {
      readonly kind: "member";
      readonly key: string;
      readonly member: M;
      readonly spacing: AboutSpacing;
    }
  | { readonly kind: "membersSeeAll"; readonly key: string; readonly spacing: AboutSpacing }
  | { readonly kind: "membersAdd"; readonly key: string; readonly spacing: AboutSpacing }
  | { readonly kind: "connection"; readonly key: string; readonly spacing: AboutSpacing }
  | { readonly kind: "settings"; readonly key: string; readonly spacing: AboutSpacing };

export interface CircleAboutItemsInput<B extends Keyed, M extends Keyed> {
  readonly bookmarks: {
    readonly settled: boolean;
    readonly tree: ReadonlyArray<{ readonly row: B; readonly depth: number }>;
    readonly canAdd: boolean;
  };
  readonly members: {
    readonly rows: ReadonlyArray<M>;
    readonly seeAll: boolean;
    readonly canAdd: boolean;
  };
  readonly connection: boolean;
  readonly settings: boolean;
}

const firstInner = (index: number): AboutSpacing => (index === 0 ? "inner" : "none");

export const circleAboutItems = <B extends Keyed, M extends Keyed>({
  bookmarks,
  members,
  connection,
  settings,
}: CircleAboutItemsInput<B, M>): ReadonlyArray<CircleAboutItem<B, M>> => [
  { kind: "banner", key: "banner", spacing: "none" },
  { kind: "identity", key: "identity", spacing: "none" },
  { kind: "header", key: "bookmarks", section: "bookmarks", spacing: "section" },
  ...(bookmarks.settled && bookmarks.tree.length === 0
    ? [{ kind: "bookmarksEmpty" as const, key: "bookmarksEmpty", spacing: "inner" as const }]
    : []),
  ...Array.map(bookmarks.tree, ({ row, depth }, index) => ({
    kind: "bookmark" as const,
    key: `bookmark:${row.id}`,
    row,
    depth,
    spacing: firstInner(index),
  })),
  ...(bookmarks.settled && bookmarks.canAdd
    ? [{ kind: "bookmarkAdd" as const, key: "bookmarkAdd", spacing: "inner" as const }]
    : []),
  { kind: "header", key: "members", section: "members", spacing: "section" },
  ...Array.map(members.rows, (member, index) => ({
    kind: "member" as const,
    key: `member:${member.id}`,
    member,
    spacing: firstInner(index),
  })),
  ...(members.seeAll
    ? [{ kind: "membersSeeAll" as const, key: "membersSeeAll", spacing: "inner" as const }]
    : []),
  ...(members.canAdd
    ? [{ kind: "membersAdd" as const, key: "membersAdd", spacing: "inner" as const }]
    : []),
  ...(connection
    ? [{ kind: "connection" as const, key: "connection", spacing: "section" as const }]
    : []),
  ...(settings
    ? [{ kind: "settings" as const, key: "settings", spacing: "section" as const }]
    : []),
];

const SPACING_HEIGHT: Record<AboutSpacing, number> = { none: 0, inner: 4, section: 24 };

const ITEM_HEIGHT: Record<CircleAboutItem<Keyed, Keyed>["kind"], number> = {
  banner: 76,
  identity: 80,
  header: 24,
  bookmarksEmpty: 20,
  bookmark: 36,
  bookmarkAdd: 36,
  member: 36,
  membersSeeAll: 32,
  membersAdd: 36,
  connection: 60,
  settings: 36,
};

export const ABOUT_LIST_BOTTOM_PADDING = 32;

export const aboutListEstimate = (items: ReadonlyArray<CircleAboutItem<Keyed, Keyed>>) =>
  items.reduce(
    (total, item) => total + ITEM_HEIGHT[item.kind] + SPACING_HEIGHT[item.spacing],
    ABOUT_LIST_BOTTOM_PADDING,
  );
