import type { LegendListState } from "@legendapp/list/react-native";
import type { ChatRowEntry } from "@/hooks/chat/types";
import { useCallback, useMemo, useRef, useState } from "react";
import { useWindowDimensions } from "react-native";
import { useEstimateAudit } from "@/lib/lists/estimateAudit";
import { recordRowHeight, rememberedRowHeight } from "@/lib/lists/rowHeights";

export interface ChatRowSizeInput<TRow> {
  readonly row: TRow;
  readonly previous: TRow | undefined;
  readonly next: TRow | undefined;
  readonly isFirstUnread: boolean;
  readonly width: number;
}

export type ChatRowEstimator<TRow> = (input: ChatRowSizeInput<TRow>) => number | undefined;

interface ChatRowEstimatesOptions<TRow> {
  readonly scope: string;
  readonly estimateOf: ChatRowEstimator<TRow> | undefined;
  readonly typeOf: (entry: ChatRowEntry<TRow>) => string;
}

interface RowEstimate {
  readonly width: number;
  readonly size: number | undefined;
}

interface MeasuredItem {
  readonly itemKey: string;
  readonly size: number;
}

export const useChatRowEstimates = <TRow>({
  scope,
  estimateOf,
  typeOf,
}: ChatRowEstimatesOptions<TRow>) => {
  const screen = useWindowDimensions();
  const width = useRef(screen.width);
  const [estimates] = useState(() => new WeakMap<ChatRowEntry<TRow>, RowEstimate>());

  const formula = useCallback(
    (entry: ChatRowEntry<TRow>) =>
      estimateOf?.({
        row: entry.row,
        previous: entry.previous,
        next: entry.next,
        isFirstUnread: entry.isFirstUnread,
        width: width.current,
      }),
    [estimateOf],
  );

  const audit = useEstimateAudit({ scope, typeOf, estimate: formula });
  const listSize = useMemo(
    () => ({ width: screen.width, height: screen.height }),
    [screen.width, screen.height],
  );

  const estimateItem = useCallback(
    (entry: ChatRowEntry<TRow>) => {
      const cached = estimates.get(entry);
      if (cached !== undefined && cached.width === width.current) return cached.size;

      const size =
        rememberedRowHeight({ scope, width: width.current, key: entry.key }) ?? formula(entry);
      estimates.set(entry, { width: width.current, size });

      return size;
    },
    [estimates, formula, scope],
  );

  const recordItem = useCallback(
    ({ itemKey, size }: MeasuredItem) => {
      recordRowHeight({ scope, width: width.current, key: itemKey, size });
    },
    [scope],
  );

  return {
    listSize,
    estimateItem,
    recordItem,
    measureWidth: (next: number) => {
      width.current = next;
    },
    auditList: (state: LegendListState | undefined) => {
      if (state !== undefined) audit?.(state);
    },
  };
};
