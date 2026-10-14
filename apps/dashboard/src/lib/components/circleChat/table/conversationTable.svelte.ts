import type { CircleChatConversationRow } from "@reintersect/zero";
import type { ColumnDef, SortingState } from "@tanstack/table-core";
import type { ConversationsFilters } from "$lib/components/circleChat/conversations/conversationsFilters";
import type { TableItem } from "./tableRows";
import { createSvelteTable } from "@reintersect/ui";
import {
  CONVERSATIONS_PAGE_SIZE,
  getCircleChatConversationsPageQuery,
  queries,
} from "@reintersect/zero";
import { functionalUpdate, getCoreRowModel, getSortedRowModel } from "@tanstack/table-core";
import { Array, Option } from "effect";
import { goto } from "$app/navigation";
import { page } from "$app/state";
import { useAuthContext } from "$lib/components/authGuard/context";
import { circleStatusOption } from "$lib/components/circleChat/cardRows";
import {
  conversationsFiltersFrom,
  conversationsFiltersUrl,
  conversationsQueryArgs,
  isConversationsFiltered,
} from "$lib/components/circleChat/conversations/conversationsFilters";
import { useZeroQuery } from "$lib/components/zero";
import { tableColumns } from "./tableLayout";
import { tableItem } from "./tableRows";
import {
  DEFAULT_TABLE_SORT,
  sortsDescendingFirst,
  TABLE_COLUMN_IDS,
  TABLE_ORDERS,
  tableServerOrder,
} from "./tableSort";

export const CONVERSATION_TABLE_LIMIT_MAX = 500;

interface ConversationTableOptions {
  readonly teamId: string;
  readonly teamSlug: string;
}

export interface TableStartRow {
  readonly id: string;
  readonly lastMessageAt?: number;
  readonly titleText?: string;
}

const COLUMNS = Array.map(
  TABLE_COLUMN_IDS,
  (id): ColumnDef<TableItem> => ({
    id,
    accessorFn: ({ card }: TableItem) => card.postId,
    sortingFn: (a, b) => TABLE_ORDERS[id](a.original, b.original),
    sortDescFirst: sortsDescendingFirst(id),
  }),
);

export const useConversationTable = (options: () => ConversationTableOptions) => {
  const auth = useAuthContext();

  const filters = $derived<ConversationsFilters>({
    ...conversationsFiltersFrom(page.url.searchParams),
    tab: "all",
  });
  const queryArgs = $derived(
    conversationsQueryArgs({ teamId: options().teamId, filters, since: 0 }),
  );

  let sorting = $state.raw<SortingState>(DEFAULT_TABLE_SORT);
  let retryEpoch = $state(0);

  const serverOrder = $derived(Option.getOrUndefined(tableServerOrder(sorting)));
  const pageArgs = $derived({ ...queryArgs, ...serverOrder?.sortArgs });
  const listDir = $derived(serverOrder?.listDir ?? "backward");
  const paged = $derived(serverOrder !== undefined);

  const query = useZeroQuery(() =>
    getCircleChatConversationsPageQuery(
      paged
        ? { ...pageArgs, dir: listDir, limit: CONVERSATIONS_PAGE_SIZE, start: null }
        : { ...queryArgs, dir: "backward", limit: CONVERSATION_TABLE_LIMIT_MAX, start: null },
    ),
  );
  const statusesQuery = useZeroQuery(() =>
    queries.circleChat.statuses({ teamId: options().teamId }),
  );
  const rows = $derived(query.stale ? [] : (query.current ?? []));
  const statuses = $derived(Array.map(statusesQuery.current ?? [], circleStatusOption));
  const statusesKnown = $derived(
    !statusesQuery.stale &&
      (statusesQuery.complete ||
        statusesQuery.incompleteWithData ||
        statusesQuery.error !== undefined),
  );
  const columns = $derived(tableColumns(statuses));
  const columnVisibility = $derived({ phase: columns.includes("phase") });
  const context = $derived({ viewerId: auth.memberId, teamSlug: options().teamSlug });
  const itemCache = new WeakMap<
    CircleChatConversationRow,
    { readonly context: typeof context; readonly item: TableItem }
  >();
  const itemFor = (row: CircleChatConversationRow) => {
    const current = context;
    const cached = itemCache.get(row);

    if (cached?.context === current) return cached.item;

    const item = tableItem(row, current);

    itemCache.set(row, { context: current, item });

    return item;
  };
  const unsortedItems = $derived(paged ? [] : Array.map(rows, (row) => tableItem(row, context)));
  const settled = $derived(query.complete && !query.stale);
  const total = $derived(
    !paged && settled && rows.length < CONVERSATION_TABLE_LIMIT_MAX ? rows.length : null,
  );
  const filtered = $derived(isConversationsFiltered(filters));
  const loadState = $derived.by(() => {
    if (rows.length > 0) return statusesKnown || !settled ? "ready" : "loading";
    if (query.error) return "error";
    if (!settled) return "loading";

    return filtered ? "noMatch" : "empty";
  });

  const table = createSvelteTable({
    get data() {
      return unsortedItems;
    },
    columns: COLUMNS,
    state: {
      get sorting() {
        return sorting;
      },
      get columnVisibility() {
        return columnVisibility;
      },
    },
    onSortingChange: (updater) => {
      sorting = functionalUpdate(updater, sorting);
    },
    enableMultiSort: false,
    enableSortingRemoval: false,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const fallbackItems = $derived(Array.map(table.getRowModel().rows, ({ original }) => original));

  const setFilters = (next: ConversationsFilters) => {
    const url = conversationsFiltersUrl(page.url, { ...next, tab: "all" });

    void goto(`${url.pathname}${url.search}${url.hash}`, {
      replaceState: true,
      keepFocus: true,
      noScroll: true,
    });
  };

  return {
    table,
    get teamId() {
      return options().teamId;
    },
    get circleSlug() {
      return options().teamSlug;
    },
    get filters() {
      return filters;
    },
    get filtered() {
      return filtered;
    },
    get statuses() {
      return statuses;
    },
    get columns() {
      return columns;
    },
    get loadState() {
      return loadState;
    },
    get paged() {
      return paged;
    },
    get pageArgs() {
      return pageArgs;
    },
    get listDir() {
      return listDir;
    },
    get listContextParams() {
      return { ...pageArgs, listDir, retryEpoch };
    },
    get fallbackItems() {
      return fallbackItems;
    },
    get total() {
      return total;
    },
    get capped() {
      return !paged && rows.length >= CONVERSATION_TABLE_LIMIT_MAX;
    },
    itemFor,
    toStartRow: ({ id, lastMessageAt, titleText }: CircleChatConversationRow): TableStartRow =>
      serverOrder?.sortArgs.sort === "titleText" ? { id, titleText } : { id, lastMessageAt },
    setFilters,
    retry: () => {
      retryEpoch += 1;
      query.refetch();
    },
  };
};

export type ConversationTable = ReturnType<typeof useConversationTable>;
