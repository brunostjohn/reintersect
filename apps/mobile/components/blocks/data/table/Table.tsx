import type { TableAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
import type { TableSort } from "@reintersect/tiptap/isomorphic/blockUiView";
import { m } from "@reintersect/copy/messages";
import {
  DEFAULT_PAGE_SIZE,
  isTableStacked,
  nextSort,
  pageCount,
  pageOf,
  sortRows,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { cn, Text } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { useBlockSession } from "@/components/blocks/core/context";
import { ControlFootnote, useDispatchFeedback } from "@/components/blocks/core/feedback";
import { BLOCK_UI_TYPE } from "@/components/blocks/core/type";
import { useMeasuredWidth } from "@/components/blocks/core/width";
import { TableCards } from "./TableCards";
import { TableGrid } from "./TableGrid";
import { TablePager } from "./TablePager";
import { TableSortMenu } from "./TableSortMenu";

const STACKED_PAGE_SIZE = 5;

export interface TableProps {
  readonly attrs: Pick<TableAttrs, "label" | "columns" | "rows" | "pageSize">;
}

export const Table = ({ attrs }: TableProps) => {
  const session = useBlockSession();
  const feedback = useDispatchFeedback();
  const { width, onLayout } = useMeasuredWidth();
  const [sort, setSort] = useState<TableSort>();
  const [page, setPage] = useState(0);
  const stacked = isTableStacked(width);
  const authored = attrs.pageSize ?? DEFAULT_PAGE_SIZE;
  const pageSize = stacked ? Math.min(authored, STACKED_PAGE_SIZE) : authored;
  const pages = pageCount(attrs.rows.length, pageSize);
  const currentPage = Math.min(page, pages - 1);
  const sorted = useMemo(
    () => sortRows({ rows: attrs.rows, columns: attrs.columns, sort }),
    [attrs.rows, attrs.columns, sort],
  );
  const visible = pageOf({ rows: sorted, page: currentPage, pageSize });
  const menus =
    session.mode.kind !== "static" && attrs.rows.some((row) => (row.menu?.length ?? 0) > 0);
  const Layout = stacked ? TableCards : TableGrid;
  const sortable = Array.filter(attrs.columns, (column) => column.sortable === true);

  const sortBy = (key: string) => {
    setSort((current) => nextSort(current, key));
    setPage(0);
  };

  const sortTo = (next: TableSort) => {
    setSort(next);
    setPage(0);
  };

  return (
    <View accessibilityLabel={attrs.label} onLayout={onLayout} className="min-w-0 gap-2">
      {stacked && sortable.length > 0 ? (
        <TableSortMenu columns={sortable} sort={sort} onSort={sortTo} />
      ) : null}
      <Layout
        columns={attrs.columns}
        rows={visible}
        sort={sort}
        onSort={sortBy}
        menus={menus}
        feedback={feedback}
      />
      {visible.length === 0 ? (
        <Text className={cn("py-6 text-center", BLOCK_UI_TYPE.meta)}>
          {m.integration_blocks_data_table_empty()}
        </Text>
      ) : null}
      {pages > 1 ? (
        <TablePager page={currentPage} pages={pages} total={attrs.rows.length} onPage={setPage} />
      ) : null}
      <ControlFootnote feedback={feedback} />
    </View>
  );
};
