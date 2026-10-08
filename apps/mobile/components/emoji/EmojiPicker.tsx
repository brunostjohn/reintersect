import type { LayoutChangeEvent, ViewToken } from "react-native";
import type { EmojiRow } from "@/components/emoji/emojiRows";
import type { HeaderItem } from "@/hooks/useEmojiSections";
import type { Emoji } from "@/lib/emoji/types";
import { m } from "@reintersect/copy/messages";
import { cn, NATIVE_FIELD_TEXT, Text } from "@reintersect/ui-react-native";
import { Search } from "lucide-react-native";
import { useRef, useState } from "react";
import { FlatList, Pressable, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { EmojiCategoryBar } from "@/components/emoji/EmojiCategoryBar";
import { EMOJI_COLUMNS, rowHeight, rowOffsets, toEmojiRows } from "@/components/emoji/emojiRows";
import { GlassSurface } from "@/components/GlassButton";
import { Icon } from "@/components/native/Icon";
import { useEmojiSections } from "@/hooks/useEmojiSections";
import { useKeyboardVisible } from "@/hooks/useKeyboardVisible";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { pushRecentEmoji } from "@/lib/emoji/recents";
import { haptics } from "@/lib/haptics";

export interface EmojiPickerProps {
  quote?: string;
  onSelect: (emoji: Emoji) => void;
}

const LIST_PADDING_X = 8;
const LIST_PADDING_BOTTOM = 16;
const CATEGORY_BAR_CLEARANCE = 76;
const FALLBACK_CELL_SIZE = 46;
const SEARCH_STYLE = { marginBottom: 8, marginHorizontal: 16 };
const VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 60 };

const keyExtractor = (row: EmojiRow) => row.key;

export const EmojiPicker = ({ quote, onSelect }: EmojiPickerProps) => {
  const theme = useTheme();
  const scheme = useResolvedScheme();
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [cellSize, setCellSize] = useState(FALLBACK_CELL_SIZE);
  const listRef = useRef<FlatList<EmojiRow>>(null);
  const { bottom: bottomInset } = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  const homeIndicatorClearance = keyboardVisible ? 0 : bottomInset;
  const { items, isSearching } = useEmojiSections(search);
  const rows = toEmojiRows(items);
  const offsets = rowOffsets(rows, cellSize);
  const sections = rows.filter((row): row is HeaderItem => row.type === "header");

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken<EmojiRow>[] }) => {
      const categoryId = viewableItems.find((token) => token.isViewable)?.item.categoryId;
      if (categoryId) setActiveCategory(categoryId);
    },
  ).current;

  const handleSelect = (emoji: Emoji) => {
    haptics.select();
    const native = emoji.skins[0]?.native;
    if (native) pushRecentEmoji(native);
    onSelect(emoji);
  };

  const handleSearchChange = (value: string) => {
    setSearch(value);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  };

  const handleLayout = (event: LayoutChangeEvent) => {
    const next = (event.nativeEvent.layout.width - LIST_PADDING_X * 2) / EMOJI_COLUMNS;
    if (next > 0 && Math.abs(next - cellSize) > 0.5) setCellSize(next);
  };

  const scrollToCategory = (categoryId: string) => {
    const index = rows.findIndex((row) => row.type === "header" && row.categoryId === categoryId);
    if (index < 0) return;
    setActiveCategory(categoryId);
    listRef.current?.scrollToOffset({ offset: offsets[index] ?? 0, animated: true });
  };

  const renderRow = ({ item }: { item: EmojiRow }) => {
    if (item.type === "header") {
      return (
        <View className="justify-end px-2 pb-1" style={{ height: rowHeight(item, cellSize) }}>
          <Text className="font-semibold text-caption1 text-muted-foreground uppercase">
            {item.title}
          </Text>
        </View>
      );
    }

    return (
      <View className="flex-row">
        {item.emoji.map((emoji) => (
          <Pressable
            key={emoji.id}
            testID={`emojiCell-${emoji.id}`}
            accessibilityRole="button"
            accessibilityLabel={emoji.name}
            onPress={() => handleSelect(emoji)}
            className="items-center justify-center rounded-full active:bg-foreground/10"
            style={{ height: cellSize, width: cellSize }}
          >
            <Text className="text-center text-[30px] leading-[40px]">{emoji.skins[0]?.native}</Text>
          </Pressable>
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
      <FlatList
        ref={listRef}
        data={rows}
        extraData={cellSize}
        renderItem={renderRow}
        keyExtractor={keyExtractor}
        getItemLayout={(_, index) => ({
          index,
          length: (offsets[index + 1] ?? 0) - (offsets[index] ?? 0),
          offset: offsets[index] ?? 0,
        })}
        onLayout={handleLayout}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={VIEWABILITY_CONFIG}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{
          paddingBottom:
            (isSearching ? LIST_PADDING_BOTTOM : CATEGORY_BAR_CLEARANCE) + homeIndicatorClearance,
          paddingHorizontal: LIST_PADDING_X,
        }}
      />
      {isSearching ? null : (
        <EmojiCategoryBar
          sections={sections}
          activeCategory={activeCategory ?? sections[0]?.categoryId ?? null}
          bottomInset={homeIndicatorClearance}
          onSelect={scrollToCategory}
        />
      )}
    </View>
  );
};
