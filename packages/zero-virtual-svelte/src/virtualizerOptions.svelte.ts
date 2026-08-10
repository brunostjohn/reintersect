import type { ScrollHistoryState } from "@reintersect/zero-virtual/core";
import type { ListDir, ZeroVirtualizerProps } from "./props";
import { untrack } from "svelte";
import type { ZeroVirtualizerOptions } from "./useZeroVirtualizer.svelte";
import { ContentStable } from "./contentStable.svelte";
import { HistoryScrollState } from "./useHistoryScrollState.svelte";

export const DEFAULT_ROW_ESTIMATE_PX = 40;

export const queryDir = (coreDir: ListDir, listDir: ListDir): ListDir => {
  if (coreDir === "forward") return listDir;
  return listDir === "forward" ? "backward" : "forward";
};

export function createVirtualizerOptions<TRow, TStartRow>(
  props: () => ZeroVirtualizerProps<TRow, TStartRow>,
  containerElement: () => HTMLElement | null,
) {
  const history = new HistoryScrollState<TStartRow>(() => props().historyKey ?? "");
  const listContext = new ContentStable(() => props().listContextParams ?? null);

  const estimateSize = $derived.by(() => {
    const { estimateSize: estimate, itemSize } = props();
    if (estimate) return estimate;
    const size = itemSize ?? DEFAULT_ROW_ESTIMATE_PX;
    return () => size;
  });
  const getRowKey = $derived(props().getRowKey);
  const toStartRow = $derived(props().toStartRow);
  const getScrollElement = () =>
    props().getScrollElement?.() ?? props().scrollElement ?? containerElement();

  const getPageQuery: ZeroVirtualizerProps<TRow, TStartRow>["getPageQuery"] = ({
    limit,
    start,
    dir,
    settled,
  }) =>
    props().getPageQuery({
      limit,
      start,
      dir: queryDir(dir, props().listDir ?? "backward"),
      settled,
    });
  const getCursorPageQuery: NonNullable<
    ZeroVirtualizerProps<TRow, TStartRow>["getCursorPageQuery"]
  > = ({
    limit,
    start,
    dir,
    settled,
  }) => {
    const build = props().getCursorPageQuery;
    if (build === undefined) throw new Error("getCursorPageQuery is not set");
    return build({
      limit,
      start,
      dir: queryDir(dir, props().listDir ?? "backward"),
      settled,
    });
  };
  const getSingleQuery: ZeroVirtualizerProps<TRow, TStartRow>["getSingleQuery"] = (options) =>
    props().getSingleQuery(options);

  const estimateStartRowAtUntracked = (index: number) => {
    const estimate = props().estimateStartRowAt;
    if (estimate === undefined) return null;
    return untrack(() => estimate(index));
  };

  const estimateRowIndexUntracked = (row: TRow) => {
    const estimate = props().estimateRowIndex;
    if (estimate === undefined) return null;
    return untrack(() => estimate(row));
  };

  const notifySettled = () => props().onSettled?.();
  const persistScrollState = (state: ScrollHistoryState<TStartRow>) => {
    const { onScrollStateChange, historyKey } = props();
    if (onScrollStateChange) {
      onScrollStateChange(state);
      return;
    }
    if (historyKey !== undefined) history.current = state;
  };

  const hasSettledHandler = $derived(props().onSettled !== undefined);
  const persistsScrollState = $derived(
    props().onScrollStateChange !== undefined || props().historyKey !== undefined,
  );
  const scrollState = $derived.by(() => {
    const { scrollState: explicit, historyKey } = props();
    if (explicit !== undefined) return explicit;
    return historyKey === undefined ? null : history.current;
  });

  const options = (): ZeroVirtualizerOptions<unknown, TRow, TStartRow> => ({
    listContextParams: listContext.current,
    getScrollElement,
    estimateSize,
    getRowKey,
    toStartRow,
    getPageQuery,
    getCursorPageQuery: props().getCursorPageQuery === undefined ? undefined : getCursorPageQuery,
    getSingleQuery,
    observeElementRect: props().observeElementRect,
    observeElementOffset: props().observeElementOffset,
    anchoring: props().anchoring,
    initialAnchor: props().initialAnchor,
    nearEdgeFraction: props().nearEdgeFraction,
    overscan: props().overscan,
    minPageSize: props().minPageSize,
    estimateStartRowAt:
      props().estimateStartRowAt === undefined ? undefined : estimateStartRowAtUntracked,
    estimateRowIndex:
      props().estimateRowIndex === undefined ? undefined : estimateRowIndexUntracked,
    count: props().count,
    permalinkID: props().permalinkID,
    settleTime: props().settleTime,
    onSettled: hasSettledHandler ? notifySettled : undefined,
    scrollState,
    onScrollStateChange: persistsScrollState ? persistScrollState : undefined,
  });

  return {
    options,
    get estimateSize() {
      return estimateSize;
    },
  };
}
