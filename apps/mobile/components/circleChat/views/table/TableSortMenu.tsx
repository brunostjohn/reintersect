import type { TableColumnId, TableSort } from "./tableSort";
import { m } from "@reintersect/copy/messages";
import { ArrowDownUp } from "lucide-react-native";
import { View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { nextTableSort, TABLE_COLUMN_IDS } from "./tableSort";

const SORT_ICON_SIZE = 14;

export interface TableSortMenuProps {
  sort: TableSort;
  onSort: (sort: TableSort) => void;
}

const columnLabel = (column: TableColumnId) => m.circle_chat_views_table_column({ column });

export const TableSortMenu = ({ sort, onSort }: TableSortMenuProps) => (
  <NativeDropdown
    items={TABLE_COLUMN_IDS.map((id) => ({
      label: columnLabel(id),
      ...(sort.id === id
        ? { icon: sort.desc ? ("arrow-down" as const) : ("arrow-up" as const) }
        : {}),
      onPress: () => onSort(nextTableSort(sort, id)),
    }))}
  >
    <View
      testID="tableSortMenu"
      accessible
      accessibilityRole="button"
      accessibilityLabel={m.circle_chat_views_table_sort_by({ column: columnLabel(sort.id) })}
      className="size-9 shrink-0 items-center justify-center rounded-md"
    >
      <Icon icon={ArrowDownUp} size={SORT_ICON_SIZE} tone="secondary" />
    </View>
  </NativeDropdown>
);
