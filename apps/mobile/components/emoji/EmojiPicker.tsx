import type { LegendListRef, ViewToken } from "@legendapp/list/react-native";
import type { LayoutChangeEvent } from "react-native";
import type {
  CustomEmojiPickSurface,
  CustomEmojiSource,
  EmojiPick,
  EmojiRow,
  PickerCategoryId,
  PickerCell,
} from "./types";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { cn, NATIVE_FIELD_TEXT, Text } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { Search } from "lucide-react-native";
import { useMemo, useRef, useState } from "react";
import { TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassSurface } from "@/components/GlassButton";
import { Icon } from "@/components/native/Icon";
import { useKeyboardVisible } from "@/hooks/useKeyboardVisible";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { emojiData } from "@/lib/emoji/data";
import { getRecentEmoji, pushRecentEmoji } from "@/lib/emoji/recents";
import { haptics } from "@/lib/haptics";
import { EmojiCategoryBar } from "./EmojiCategoryBar";
import { EmojiCell } from "./EmojiCell";
import { EmojiSectionHeader } from "./EmojiSectionHeader";
import { recentKeyOf } from "./emojiPick";
import { EMOJI_COLUMNS, toEmojiRows } from "./emojiRows";
import { searchCustomEmoji, searchEmoji } from "./emojiSearch";
import { browseSections, categoryEntries, searchSections } from "./pickerSections";
import { useCustomEmojiSections } from "./useCustomEmojiSections";

export interface EmojiPickerProps {
  quote?: string;
  surface?: CustomEmojiPickSurface;
  teamId?: string | null;
  addable?: boolean;
  onSelect: (pick: EmojiPick) => void;
  onAdd?: (source: CustomEmojiSource) => void;
}

const LIST_PADDING_X = 8;
const LIST_PADDING_BOTTOM = 16;
const CATEGORY_BAR_CLEARANCE = 76;
const SECTION_HEADER_HEIGHT = 36;
const EMPTY_ROW_ESTIMATE = 44;
const SEARCH_STYLE = { marginBottom: 8, marginHorizontal: 16 };
const VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 60 };

const cellSizeFor = (width: number) => (width - LIST_PADDING_X * 2) / EMOJI_COLUMNS;

export const EmojiPicker = ({
  quote,
  surface,
  teamId = null,
  addable = false,
  onSelect,
  onAdd,
}: EmojiPickerProps) => {
  const theme = useTheme();
  const scheme = useResolvedScheme();
  const [search, setSearch] = useState("");
  const [recents] = useState(getRecentEmoji);
  const [activeCategory, setActiveCategory] = useState<PickerCategoryId | null>(null);
  const { width: windowWidth } = useWindowDimensions();
  const [cellSize, setCellSize] = useState(() => cellSizeFor(windowWidth));
  const listRef = useRef<LegendListRef>(null);
  const { bottom: bottomInset } = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  const homeIndicatorClearance = keyboardVisible ? 0 : bottomInset;
  const custom = useCustomEmojiSections({ enabled: surface !== undefined, currentTeamId: teamId });
  const customItems = Array.flatMap(custom, (section) => section.items);
  const query = search.trim();
  const isSearching = query.length > 0;
  const sections = isSearching
    ? searchSections({
        custom: searchCustomEmoji(customItems, query),
        standard: searchEmoji(query),
      })
    : browseSections({
        data: emojiData,
        recents,
        custom,
        addable: addable && onAdd !== undefined,
      });
  const rows = toEmojiRows(sections);
  const entries = categoryEntries(sections);
  const rowInputs = useMemo(() => ({ cellSize, onSelect, onAdd }), [cellSize, onSelect, onAdd]);

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken<EmojiRow>[] }) => {
      const categoryId = viewableItems.find((token) => token.isViewable)?.item.categoryId;
      if (categoryId) setActiveCategory(categoryId);
    },
  ).current;

  const select = (pick: EmojiPick) => {
    pushRecentEmoji(recentKeyOf(pick));
    onSelect(pick);
  };

  const handlePress = (cell: PickerCell) => {
    haptics.select();
    if (cell.kind === "add") {
      onAdd?.(cell.source);
      return;
    }
    if (cell.kind === "custom") {
      select({ kind: "custom", item: cell.item });
      return;
    }

    const native = cell.emoji.skins[0]?.native;
    if (native) select({ kind: "standard", native });
  };

  const handleSearchChange = (value: string) => {
    setSearch(value);
    void listRef.current?.scrollToOffset({ offset: 0, animated: false });
  };

  const handleLayout = (event: LayoutChangeEvent) => {
    const next = cellSizeFor(event.nativeEvent.layout.width);
    if (next > 0 && Math.abs(next - cellSize) > 0.5) setCellSize(next);
  };

  const scrollToCategory = (categoryId: PickerCategoryId) => {
    const index = rows.findIndex((row) => row.type === "header" && row.categoryId === categoryId);
    if (index < 0) return;
    setActiveCategory(categoryId);
    void listRef.current?.scrollToIndex({ index, animated: true });
  };

  const rowKey = (row: EmojiRow) => (row.type === "cells" ? `${row.key}@${cellSize}` : row.key);

  const rowSize = (row: EmojiRow) => {
    if (row.type === "header") return SECTION_HEADER_HEIGHT;
    if (row.type === "cells") return cellSize;

    return undefined;
  };

  const renderRow = ({ item }: { item: EmojiRow }) => {
    if (item.type === "header") return <EmojiSectionHeader title={item.title} icon={item.icon} />;

    if (item.type === "empty") {
      return (
        <Text className="px-2 py-3 font-medium text-[14px] text-muted-foreground">
          {item.label}
        </Text>
      );
    }

    return (
      <View className="flex-row">
        {item.slots.map(({ slot, cell }) => (
          <EmojiCell key={slot} cell={cell} size={cellSize} onPress={handlePress} />
        ))}
      </View>
    );
  };

  return (
    <View className="flex-1">
      {quote === undefined ? null : (
        <Text numberOfLines={1} className="mx-5 mb-2 text-[13px] text-muted-foreground">
          {m.mobile_text_reaction_quote({ text: quote })}
        </Text>
      )}
      <GlassSurface
        radius={22}
        className="h-11 flex-row items-center gap-2 px-3.5"
        style={SEARCH_STYLE}
      >
        <Icon icon={Search} size={17} tone="secondary" />
        <TextInput
          testID="emojiSearchInput"
          value={search}
          onChangeText={handleSearchChange}
          placeholder={m.mobile_emoji_emojipicker_search_emoji()}
          placeholderTextColor={theme.mutedForeground}
          selectionColor={theme.foreground}
          keyboardAppearance={scheme}
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
          returnKeyType="search"
          accessibilityRole="search"
          className={cn(NATIVE_FIELD_TEXT, "h-11 min-w-0 flex-1 py-0")}
        />
      </GlassSurface>
      <View className="flex-1" onLayout={handleLayout}>
        <LegendList
          ref={listRef}
          data={rows}
          extraData={rowInputs}
          renderItem={renderRow}
          keyExtractor={rowKey}
          getItemType={(row) => row.type}
          getFixedItemSize={rowSize}
          estimatedItemSize={EMPTY_ROW_ESTIMATE}
          recycleItems
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={VIEWABILITY_CONFIG}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{
            paddingBottom:
              (isSearching ? LIST_PADDING_BOTTOM : CATEGORY_BAR_CLEARANCE) + homeIndicatorClearance,
            paddingHorizontal: LIST_PADDING_X,
          }}
        />
      </View>
      {isSearching ? null : (
        <EmojiCategoryBar
          entries={entries}
          activeCategory={activeCategory ?? entries[0]?.categoryId ?? null}
          bottomInset={homeIndicatorClearance}
          onSelect={scrollToCategory}
        />
      )}
    </View>
  );
};
