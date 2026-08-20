import type { ZeroVirtualListProps } from "./props";

export interface ZeroVirtualListTailedProps<TRow, TStartRow>
  extends ZeroVirtualListProps<TRow, TStartRow> {
  tailRows: readonly TRow[];
  endInset?: number;
}

export type ZeroVirtualListInnerProps<TRow, TStartRow> = ZeroVirtualListProps<TRow, TStartRow> &
  Partial<Pick<ZeroVirtualListTailedProps<TRow, TStartRow>, "endInset" | "tailRows">>;
