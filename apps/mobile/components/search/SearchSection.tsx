import type { SearchRowContext, SearchSectionHeaderItem } from "@/components/search/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Pressable, View } from "react-native";
import { haptics } from "@/lib/haptics";

export interface SearchSectionHeaderProps {
  item: SearchSectionHeaderItem;
  context: SearchRowContext;
}

export const SearchSectionHeader = ({
  item: { title, showAllPeople },
  context,
}: SearchSectionHeaderProps) => (
  <View className="pt-5">
    <View className="min-h-7 flex-row items-end gap-2 px-4 pb-1.5">
      <Text
        accessibilityRole="header"
        className="flex-1 font-semibold text-footnote text-muted-foreground uppercase"
      >
        {title}
      </Text>
      {showAllPeople === undefined ? null : (
        <Pressable
          testID="searchPeopleShowAll"
          accessibilityRole="button"
          hitSlop={12}
          onPress={() => {
            haptics.tap();
            context.onShowAllPeople(showAllPeople.signature);
          }}
          className="active:opacity-50"
        >
          <Text className="text-foreground text-subhead">
            {m.mobile_search_show_all({ count: showAllPeople.count })}
          </Text>
        </Pressable>
      )}
    </View>
  </View>
);
