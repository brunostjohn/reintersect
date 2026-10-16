import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { BLOCK_UI_TYPE } from "@/components/blocks/core/type";
import { Icon } from "@/components/native/Icon";

const BUTTON_CLASS = "size-9 items-center justify-center rounded-md active:bg-foreground/[0.06]";

export interface TablePagerProps {
  readonly page: number;
  readonly pages: number;
  readonly total: number;
  readonly onPage: (page: number) => void;
}

export const TablePager = ({ page, pages, total, onPage }: TablePagerProps) => {
  const first = page === 0;
  const last = page >= pages - 1;

  return (
    <View
      accessibilityLabel={m.integration_blocks_data_table_pages_label()}
      className="min-w-0 flex-row items-center justify-between gap-3"
    >
      <Text numberOfLines={1} className={cn("shrink tabular-nums", BLOCK_UI_TYPE.meta)}>
        {m.integration_blocks_data_table_rows({ count: total })}
      </Text>
      <View className="shrink-0 flex-row items-center gap-1">
        <Text
          accessibilityLiveRegion="polite"
          className={cn("mr-1 tabular-nums", BLOCK_UI_TYPE.meta)}
        >
          {m.integration_blocks_data_table_page({ page: page + 1, pages })}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={m.integration_blocks_data_table_previous_page()}
          accessibilityState={{ disabled: first }}
          disabled={first}
          onPress={() => onPage(page - 1)}
          className={cn(BUTTON_CLASS, first && "opacity-40")}
        >
          <Icon icon={ChevronLeft} size={16} tone="secondary" />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={m.integration_blocks_data_table_next_page()}
          accessibilityState={{ disabled: last }}
          disabled={last}
          onPress={() => onPage(page + 1)}
          className={cn(BUTTON_CLASS, last && "opacity-40")}
        >
          <Icon icon={ChevronRight} size={16} tone="secondary" />
        </Pressable>
      </View>
    </View>
  );
};
