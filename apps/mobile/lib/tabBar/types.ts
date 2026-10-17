export const TAB_DESTINATION_KEYS = [
  "home",
  "inbox",
  "agents",
  "allCircles",
  "allPeople",
  "drafts",
  "settings",
] as const;

export type TabDestinationKey = (typeof TAB_DESTINATION_KEYS)[number];

export const PINNED_KINDS = ["circle", "person", "agentChat"] as const;

export type PinnedKind = (typeof PINNED_KINDS)[number];

export type PinnedEntryId = `${PinnedKind}:${string}`;

export type TabEntryId = TabDestinationKey | PinnedEntryId;

export type TabBarSection = "bar" | "menu";

export type TabRouteName = "(home)" | "(inbox)" | "(agents)" | "(search)";

export interface TabBarLayout {
  readonly bar: ReadonlyArray<TabEntryId>;
  readonly menu: ReadonlyArray<TabDestinationKey>;
}

export interface ResolvedTabBar {
  readonly bar: ReadonlyArray<TabEntryId>;
  readonly menu: ReadonlyArray<TabEntryId>;
}

export interface TabBarScope {
  readonly userId: string;
  readonly orgId: string;
}
