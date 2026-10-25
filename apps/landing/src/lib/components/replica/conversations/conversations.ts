import type { LucideIconId } from "$lib/components/Icon.svelte";
import type { BoardCardDisplay, DisplayOption } from "$lib/components/replica/types";
import type { PersonId, StoryBoardCard } from "$lib/story/types";
import { CHROME, PHASE_LABELS, waitingOnLabel } from "$lib/components/replica/base/chrome";
import { PEOPLE } from "$lib/story/fixtures";

interface DisplayOptionItem {
  readonly option: DisplayOption;
  readonly label: string;
  readonly icon: LucideIconId;
}

interface TableColumn {
  readonly id: string;
  readonly label: string;
  readonly align: "start" | "center" | "end";
}

const NEEDS_ME_COUNT_LIMIT = 10;

const COMPACT_TABLE_ROWS = 6;

export const CONVERSATIONS_CHROME = {
  status: "Status",
  person: "Person",
  search: "Search",
  filters: "Filters",
  you: "You",
} as const;

export const CONVERSATIONS_TABS = [
  { id: "all", label: "All" },
  { id: "needsMe", label: "Needs me" },
  { id: "agentWorking", label: "Agent working" },
  { id: "doneSince", label: "Done this week" },
] as const;

export const DISPLAY_ICONS: Record<DisplayOption, LucideIconId> = {
  list: "rows-3",
  table: "table-2",
  board: "square-kanban",
};

export const DISPLAY_OPTIONS: readonly DisplayOptionItem[] = [
  { option: "list", label: "List", icon: DISPLAY_ICONS.list },
  { option: "table", label: "Table", icon: DISPLAY_ICONS.table },
  { option: "board", label: "Board", icon: DISPLAY_ICONS.board },
];

export const TABLE_COLUMNS: readonly TableColumn[] = [
  { id: "title", label: "Conversation", align: "start" },
  { id: "status", label: "Status", align: "start" },
  { id: "waitingOn", label: "Waiting on", align: "start" },
  { id: "people", label: "People", align: "center" },
  { id: "lastActivity", label: "Last activity", align: "end" },
];

const waitingOnViewer = (card: StoryBoardCard, viewer: PersonId) =>
  card.phase === "waiting" && card.waitingOn === viewer;

export const needsMeLabel = (cards: readonly BoardCardDisplay[], viewer: PersonId) => {
  const count = cards.filter(({ card }) => waitingOnViewer(card, viewer)).length;
  if (count === 0) return null;

  return count >= NEEDS_ME_COUNT_LIMIT ? `${NEEDS_ME_COUNT_LIMIT - 1}+` : String(count);
};

export const tableRows = (cards: readonly BoardCardDisplay[], viewer: PersonId) =>
  cards.toSorted(
    (a, b) =>
      Number(waitingOnViewer(b.card, viewer)) - Number(waitingOnViewer(a.card, viewer)) ||
      a.card.minutesAgo - b.card.minutesAgo,
  );

export const compactTableRows = (cards: readonly BoardCardDisplay[], viewer: PersonId) =>
  tableRows(cards, viewer).slice(0, COMPACT_TABLE_ROWS);

export const statusLabel = (card: StoryBoardCard, viewer: PersonId) => {
  if (card.phase !== "waiting" || card.waitingOn === undefined) return PHASE_LABELS[card.phase];
  if (card.waitingOn === viewer) return CHROME.waitingOnYou;

  return waitingOnLabel(PEOPLE[card.waitingOn].firstName);
};

export const waitingNames = (card: StoryBoardCard, viewer: PersonId) => {
  if (card.phase !== "waiting" || card.waitingOn === undefined) return "";

  return card.waitingOn === viewer ? CONVERSATIONS_CHROME.you : PEOPLE[card.waitingOn].firstName;
};
