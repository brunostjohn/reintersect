import type { createVirtualizer, createWindowVirtualizer } from "@tanstack/svelte-virtual";
import type { Anchor, GetPageQuery, GetSingleQuery } from "$lib/hooks/useZeroVirtualizer/rows";

/**
 * State object that captures the virtualizer's scroll position and pagination state.
 * Used for persisting and restoring the virtualizer state across navigation or page reloads.
 *
 * @typeParam TStartRow - The type of the start row data used for pagination anchoring
 */
export type PermalinkHistoryState<TStartRow> = Readonly<{
  /** The anchor point for pagination (includes position, direction, and start row data) */
  anchor: Anchor<TStartRow>;
  /** The scroll position in pixels from the top of the scrollable container */
  scrollTop: number;
  /** The estimated total number of rows in the list */
  estimatedTotal: number;
  /** Whether the virtualizer has reached the start of the list */
  hasReachedStart: boolean;
  /** Whether the virtualizer has reached the end of the list */
  hasReachedEnd: boolean;
}>;

type TanstackUseVirtualizerOptions<
  TScrollElement extends Element,
  TItemElement extends Element,
> = Parameters<typeof createVirtualizer<TScrollElement, TItemElement>>[0];

type TanstackUseWindowVirtualizerOptions<TItemElement extends Element> = Parameters<
  typeof createWindowVirtualizer<TItemElement>
>[0];

/**
 * Options for configuring the Zero virtualizer.
 * Extends Tanstack Virtual's options with Zero-specific pagination and state management.
 *
 * @typeParam TScrollElement - The type of the scrollable container element
 * @typeParam TItemElement - The type of the individual item elements
 * @typeParam TListContextParams - The type of parameters that define the list's query context
 * @typeParam TRow - The type of row data returned from queries
 * @typeParam TStartRow - The type of data needed to anchor pagination (typically a subset of TRow)
 */
export type UseZeroVirtualizerOptions<
  TScrollElement extends Element,
  TItemElement extends Element,
  TRow,
  TStartRow,
  TListContextParams = undefined,
> = Omit<
  TanstackUseVirtualizerOptions<TScrollElement, TItemElement>,
  // count is managed by useZeroVirtualizer
  | "count"
  // initialOffset is managed by useZeroVirtualizer
  | "initialOffset"
  // Only support vertical lists for now
  | "horizontal"
> & {
  /** Function to extract the start row data from a full row (for pagination anchoring) */
  toStartRow: (row: TRow) => TStartRow;

  /** Parameters that define the list's query context (filters, sort order, etc.) */
  listContextParams: TListContextParams;

  /** Optional ID to highlight/scroll to a specific row (permalink functionality) */
  permalinkID?: string | null | undefined;

  /** Function that returns a query for fetching a page of rows */
  getPageQuery: GetPageQuery<TRow, TStartRow>;
  /** Function that returns a query for fetching a single row by ID */
  getSingleQuery: GetSingleQuery<TRow>;
  /** Optional query options */
  //   options?: UseQueryOptions | undefined;

  /**
   * Function to extract a unique key from a row, used for stable item identification.
   * If provided, this will override {@linkcode TanstackUseVirtualizerOptions.getItemKey}
   */
  getRowKey?: ((row: TRow) => string) | undefined;

  /**
   * Optional current permalink state for restoring virtualizer position.
   * If provided along with `onPermalinkStateChange`, enables state persistence.
   * If not provided, virtualizer operates in uncontrolled mode.
   */
  permalinkState?: PermalinkHistoryState<TStartRow> | null | undefined;
  /**
   * Optional callback invoked when the virtualizer state changes.
   * Use this to persist state (e.g., to browser history, local storage, etc.).
   * Called with the new state approximately 100ms after scroll/pagination changes.
   */
  onPermalinkStateChange?: (state: PermalinkHistoryState<TStartRow>) => void;
};

/**
 * Options for configuring the Zero virtualizer.
 * Extends Tanstack Virtual's options with Zero-specific pagination and state management.
 *
 * @typeParam TScrollElement - The type of the scrollable container element
 * @typeParam TItemElement - The type of the individual item elements
 * @typeParam TListContextParams - The type of parameters that define the list's query context
 * @typeParam TRow - The type of row data returned from queries
 * @typeParam TStartRow - The type of data needed to anchor pagination (typically a subset of TRow)
 */
export type UseZeroWindowVirtualizerOptions<
  TItemElement extends Element,
  TRow,
  TStartRow,
  TListContextParams = undefined,
> = Omit<
  TanstackUseWindowVirtualizerOptions<TItemElement>,
  // count is managed by useZeroVirtualizer
  | "count"
  // initialOffset is managed by useZeroVirtualizer
  | "initialOffset"
  // Only support vertical lists for now
  | "horizontal"
> & {
  /** Parameters that define the list's query context (filters, sort order, etc.) */
  listContextParams: TListContextParams;

  /** Optional ID to highlight/scroll to a specific row (permalink functionality) */
  permalinkID?: string | null | undefined;

  /** Function that returns a query for fetching a page of rows */
  getPageQuery: GetPageQuery<TRow, TStartRow>;
  /** Function that returns a query for fetching a single row by ID */
  getSingleQuery: GetSingleQuery<TRow>;
  /** Optional query options */
  //   options?: UseQueryOptions | undefined;
  /** Function to extract the start row data from a full row (for pagination anchoring) */
  toStartRow: (row: TRow) => TStartRow;

  /**
   * Function to extract a unique key from a row, used for stable item identification.
   * If provided, this will override {@linkcode TanstackUseVirtualizerOptions.getItemKey}
   */
  getRowKey?: ((row: TRow) => string) | undefined;

  /**
   * Optional current permalink state for restoring virtualizer position.
   * If provided along with `onPermalinkStateChange`, enables state persistence.
   * If not provided, virtualizer operates in uncontrolled mode.
   */
  permalinkState?: PermalinkHistoryState<TStartRow> | null | undefined;
  /**
   * Optional callback invoked when the virtualizer state changes.
   * Use this to persist state (e.g., to browser history, local storage, etc.).
   * Called with the new state approximately 100ms after scroll/pagination changes.
   */
  onPermalinkStateChange?: (state: PermalinkHistoryState<TStartRow>) => void;
};
