import type { TableColumn, TableSort } from "@reintersect/tiptap/isomorphic/blockUiView";
import { m } from "@reintersect/copy/messages";
import { columnAlign } from "@reintersect/tiptap/isomorphic/blockUiView";
import { cn, Text } from "@reintersect/ui-react-native";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { BlockLabel } from "@/components/blocks/core/BlockLabel";
import { BLOCK_UI_TYPE } from "@/components/blocks/core/type";
import { Icon } from "@/components/native/Icon";

const HEADER_TEXT_CLASS = cn(BLOCK_UI_TYPE.caption, "text-tone-neutral");

export interface ColumnHeadingProps {
  readonly column: TableColumn;
}

export const ColumnHeading = ({ column }: ColumnHeadingProps) => (
  <BlockLabel labelRole="column" text={column.label} className={HEADER_TEXT_CLASS} />
);

export interface SortHeaderProps {
  readonly column: TableColumn;
  readonly sort: TableSort | undefined;
  readonly onSort: (key: string) => void;
}

export const SortHeader = ({ column, sort, onSort }: SortHeaderProps) => {
  const active = sort?.key === column.key;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={m.integration_blocks_data_table_sort({ column: column.label })}
      accessibilityState={{ selected: active }}
      hitSlop={6}
      onPress={() => onSort(column.key)}
      className={cn(
        "min-w-0 max-w-full items-center gap-1 active:opacity-70",
        columnAlign(column) === "end" ? "flex-row-reverse" : "flex-row",
      )}
    >
      <Text
        numberOfLines={2}
        className={cn(
          "shrink",
          BLOCK_UI_TYPE.caption,
          active ? "text-foreground" : "text-tone-neutral",
        )}
      >
        {column.label}
      </Text>
      {active ? (
        <Icon icon={sort?.direction === "ascending" ? ArrowUp : ArrowDown} size={14} tone="label" />
      ) : (
        <View className="opacity-40">
          <Icon icon={ArrowUpDown} size={14} tone="secondary" />
        </View>
      )}
    </Pressable>
  );
};
