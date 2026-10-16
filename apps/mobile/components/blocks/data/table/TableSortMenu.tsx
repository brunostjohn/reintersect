import type {
  SortDirection,
  TableColumn,
  TableSort,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Array, Option } from "effect";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown } from "lucide-react-native";
import { Pressable } from "react-native";
import { BlockDropdown } from "@/components/blocks/core/BlockDropdown";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";

const SORTED_LABEL = {
  ascending: m.integration_blocks_data_table_sorted_ascending,
  descending: m.integration_blocks_data_table_sorted_descending,
} as const satisfies {
  readonly [Direction in SortDirection]: (inputs: { column: string }) => string;
};

const DIRECTION_GLYPH = { ascending: ArrowUp, descending: ArrowDown } as const;

const DIRECTION_ICON = { ascending: "arrow-up", descending: "arrow-down" } as const;

const flipped = (direction: SortDirection): SortDirection =>
  direction === "ascending" ? "descending" : "ascending";

export interface TableSortMenuProps {
  readonly columns: ReadonlyArray<TableColumn>;
  readonly sort: TableSort | undefined;
  readonly onSort: (next: TableSort) => void;
}

export const TableSortMenu = ({ columns, sort, onSort }: TableSortMenuProps) => {
  const theme = useTheme();
  const active = Option.getOrUndefined(
    Array.findFirst(columns, (column) => column.key === sort?.key),
  );
  const items = Array.map(
    columns,
    (column): NativeMenuItem => ({
      label: column.label,
      checked: column.key === active?.key,
      icon: column.key === active?.key && sort ? DIRECTION_ICON[sort.direction] : undefined,
      onPress: () =>
        onSort({
          key: column.key,
          direction: sort?.key === column.key ? flipped(sort.direction) : "ascending",
        }),
    }),
  );

  return (
    <BlockDropdown items={items}>
      <Pressable
        testID="tableSortMenu"
        accessibilityRole="button"
        accessibilityLabel={
          active && sort
            ? SORTED_LABEL[sort.direction]({ column: active.label })
            : m.integration_blocks_data_table_sort_menu()
        }
        className="-ml-2 min-h-9 max-w-full flex-row items-center gap-1 self-start rounded-md px-2 active:bg-foreground/[0.06]"
      >
        <Icon
          icon={active && sort ? DIRECTION_GLYPH[sort.direction] : ArrowUpDown}
          size={14}
          color={theme.foreground}
        />
        <Text className="shrink font-medium text-[13px] text-foreground/80 leading-[18px]">
          {active?.label ?? m.integration_blocks_data_table_sort_menu()}
        </Text>
        <Icon icon={ChevronDown} size={14} color={theme.toneNeutralInk} />
      </Pressable>
    </BlockDropdown>
  );
};
