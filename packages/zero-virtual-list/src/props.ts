import type {
  DefaultContext,
  DefaultSchema,
  QueryErrorDetails,
  QueryOrQueryRequest,
  TTL,
} from "@reintersect/database/zero";
import type {} from "@reintersect/zero";
import type { Snippet } from "svelte";
import type { ListViewport, ReaderScrollPosition, RowKey, RowSpan } from "./types";

export type ListDir = "forward" | "backward";

export type PageDir = "forward" | "backward";

export type InitialAnchor = "start" | "end";

export type FollowMotion = "instant" | "damped";

export interface QueryOptions {
  enabled?: boolean | undefined;
  ttl?: TTL | undefined;
}

export type GetQueryReturnType<TReturn> = QueryOrQueryRequest<
  keyof DefaultSchema["tables"] & string,
  // biome-ignore lint/suspicious/noExplicitAny: opaque query input generic
  any,
  // biome-ignore lint/suspicious/noExplicitAny: opaque query output generic
  any,
  DefaultSchema,
  TReturn,
  DefaultContext
>;

export interface QueryResult<TReturn> {
  query: GetQueryReturnType<TReturn>;
  options?: QueryOptions;
}

export interface PageQueryOptions<TStartRow> {
  limit: number;
  start: TStartRow | null;
  dir: PageDir;
  inclusive?: boolean;
}

export type GetPageQuery<TRow, TStartRow> = (
  options: PageQueryOptions<TStartRow>,
) => QueryResult<TRow>;

export interface SingleQueryOptions {
  id: string;
}

export type GetSingleQuery<TRow> = (options: SingleQueryOptions) => QueryResult<TRow | undefined>;

export type ScrollAlign = "start" | "center" | "end" | "auto";

export interface ScrollToIndexOptions {
  align?: ScrollAlign;
}

export interface RowRefreshOptions {
  allowInsert?: boolean;
}

export interface ZeroVirtualListController<TRow, TStartRow = unknown> {
  applyPendingStructuralChanges(): void;
  scrollToIndex(index: number, options?: ScrollToIndexOptions): void;
  scrollToEnd(): void;
  scrollToStart(): void;
  navigateToKey(key: RowKey, start?: TStartRow): void;
  ensureVisible(key: RowKey, start?: TStartRow): void;
  followKey(key: RowKey, start?: TStartRow): void;
  stopFollowing(): void;
  readonly followingKey: RowKey | null;
  navigateToEnd(): void;
  readonly navigationPending: boolean;
  readonly openingPending: boolean;
  readonly navigationFailed: boolean;
  readonly navigationInteraction: number;
  readonly navigationKey: RowKey | null;
  readonly viewportPosition: "before" | "inside" | "after" | null;
  readonly viewportInsets: { top: number; bottom: number };
  readonly viewport: ListViewport | null;
  readonly readerScroll: ReaderScrollPosition | null;
  remove(keys: readonly RowKey[]): void;
  refresh(key: RowKey, options?: RowRefreshOptions): void;
  spanOf(key: RowKey): RowSpan | undefined;
  readonly loadedRows: readonly TRow[];
  readonly complete: boolean;
  readonly error: QueryErrorDetails | undefined;
  readonly hasPendingStructuralChanges: boolean;
  readonly pendingStructuralKeys: readonly RowKey[];
  readonly total: number;
  readonly provenStart: boolean;
  readonly provenEnd: boolean;
  readonly viewportRows: { first: TRow; last: TRow; center: TRow } | null;
}

export interface ZeroVirtualListProps<TRow, TStartRow> {
  getScrollElement: () => HTMLElement | null;
  getPageQuery: GetPageQuery<TRow, TStartRow>;
  getSingleQuery: GetSingleQuery<TRow>;
  toStartRow: (row: TRow) => TStartRow;
  getRowKey: (row: TRow) => RowKey;
  groupEndKey?: (row: TRow) => RowKey | undefined;
  hiddenRowKeys?: ReadonlySet<RowKey>;
  compareRows?: (a: TRow, b: TRow) => number;
  shouldHoldLiveRow?: (current: TRow | undefined, incoming: TRow) => boolean;
  mergeHeldLiveRow?: (current: TRow, incoming: TRow) => TRow;
  listContextParams: unknown;
  listDir?: ListDir;

  pageSize?: number;
  lookaheadViewports?: number;
  itemSize: number;
  estimateRowSize?: (row: TRow) => number;
  overscan?: number;
  pinnedRowKeys?: ReadonlyArray<RowKey>;
  viewportInsetTop?: number;
  viewportInsetBottom?: number;
  endInset?: number;

  permalinkID?: string | null;
  historyKey?: string;
  initialAnchor?: InitialAnchor;
  followMotion?: FollowMotion;
  stationaryReader?: boolean;

  controller?: ZeroVirtualListController<TRow, NoInfer<TStartRow>>;
  class?: string;

  children: Snippet<
    [
      item: TRow,
      index: number,
      previousItem: TRow | null | undefined,
      nextItem: TRow | null | undefined,
    ]
  >;
  listSkeleton?: Snippet;
  edgeIndicator?: Snippet<[edge: "start" | "end"]>;
  empty?: Snippet;
  permalinkNotFound?: Snippet;
  error?: Snippet<[error: QueryErrorDetails]>;
}
