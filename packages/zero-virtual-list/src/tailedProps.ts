import type { ZeroVirtualListProps } from "./props";

export interface ZeroVirtualListTailedProps<TRow, TStartRow>
  extends ZeroVirtualListProps<TRow, TStartRow> {
  tailRows: readonly TRow[];
  isTailRowRetired?: (row: TRow) => boolean;
}

export type ZeroVirtualListInnerProps<TRow, TStartRow> = ZeroVirtualListProps<TRow, TStartRow> &
  Partial<Pick<ZeroVirtualListTailedProps<TRow, TStartRow>, "tailRows" | "isTailRowRetired">>;
