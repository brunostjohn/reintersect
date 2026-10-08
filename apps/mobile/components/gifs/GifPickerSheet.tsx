import type { KlipyGif } from "@/lib/gifs/types";
import { m } from "@reintersect/copy/messages";
import { cn, NATIVE_FIELD_TEXT, Skeleton, Text } from "@reintersect/ui-react-native";
import { Image } from "expo-image";
import { Search } from "lucide-react-native";
import { FlatList, Pressable, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { EmptyState } from "@/components/EmptyState";
import { GlassSurface } from "@/components/GlassButton";
import { GlassSheet } from "@/components/native/GlassSheet";
import { Icon } from "@/components/native/Icon";
import { useKeyboardVisible } from "@/hooks/useKeyboardVisible";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { haptics } from "@/lib/haptics";
import { useGifSearch } from "./useGifSearch";

const GIF_SHEET_DETENTS = ["medium", "large"] as const;
const SEARCH_STYLE = { marginBottom: 8, marginHorizontal: 16 };
const TILE_STYLE = { aspectRatio: 4 / 3, borderCurve: "continuous" } as const;
const SKELETON_ROWS = [0, 1, 2];
const LIST_PADDING_BOTTOM = 16;

const rowKey = (row: readonly KlipyGif[], index: number) => `${row[0]?.id ?? "empty"}-${index}`;

interface GifTileProps {
  readonly gif: KlipyGif;
  readonly onPick: (gif: KlipyGif) => void;
}

const GifTile = ({ gif, onPick }: GifTileProps) => (
  <Pressable
    testID={`gifTile-${gif.id}`}
    accessibilityRole="button"
    accessibilityLabel={m.editor_gifs_insert({ title: gif.title })}
    onPress={() => {
      haptics.select();
      onPick(gif);
    }}
    className="flex-1 overflow-hidden rounded-lg bg-muted active:opacity-80"
    style={TILE_STYLE}
  >
    <Image
      source={{ uri: gif.file.sm.gif.url }}
      recyclingKey={String(gif.id)}
      contentFit="cover"
      style={{ height: "100%", width: "100%" }}
    />
  </Pressable>
);

const GifSkeleton = () => (
  <View accessibilityRole="progressbar" accessibilityLabel={m.editor_gifs_loading()}>
    {SKELETON_ROWS.map((row) => (
      <View key={row} className="flex-row gap-1.5 pb-1.5">
        <Skeleton className="flex-1 rounded-lg" style={TILE_STYLE} />
        <Skeleton className="flex-1 rounded-lg" style={TILE_STYLE} />
      </View>
    ))}
  </View>
);

interface GifPickerProps {
  readonly onPick: (gif: KlipyGif) => void;
}

const GifPicker = ({ onPick }: GifPickerProps) => {
  const theme = useTheme();
  const scheme = useResolvedScheme();
  const { bottom } = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  const gifs = useGifSearch(onPick);
  const retry = { label: m.common_actions_try_again(), onPress: gifs.retry };
  const showRows = !(gifs.unavailable || gifs.loading);

  const emptyState = () => {
    if (gifs.unavailable)
      return <EmptyState size="compact" message={m.editor_gifs_unavailable()} />;
    if (gifs.loading) return <GifSkeleton />;
    if (gifs.failed) {
      return <EmptyState size="compact" message={m.editor_gifs_error()} action={retry} />;
    }
    return <EmptyState size="compact" message={m.editor_gifs_empty()} />;
  };

  const footer = () => {
    if (!showRows || gifs.rows.length === 0) return null;
    if (gifs.failed) {
      return <EmptyState size="compact" message={m.editor_gifs_error()} action={retry} />;
    }
    if (!gifs.loadingMore) return null;
    return (
      <Text className="py-3 text-center text-[13px] text-muted-foreground">
        {m.editor_gifs_loading()}
      </Text>
    );
  };

  return (
    <View className="flex-1">
      <GlassSurface
        radius={22}
        className="h-11 flex-row items-center gap-2 px-3.5"
        style={SEARCH_STYLE}
      >
        <Icon icon={Search} size={17} tone="secondary" />
        <TextInput
          testID="gifSearchInput"
          value={gifs.search}
          onChangeText={gifs.setSearch}
          placeholder={m.editor_gifs_search()}
          accessibilityLabel={m.editor_gifs_search()}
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
        data={showRows ? gifs.rows : []}
        keyExtractor={rowKey}
        renderItem={({ item }) => (
          <View className="flex-row gap-1.5 pb-1.5">
            {item.map((gif) => (
              <GifTile key={gif.id} gif={gif} onPick={gifs.pick} />
            ))}
            {item.length === 1 ? <View className="flex-1" /> : null}
          </View>
        )}
        ListEmptyComponent={emptyState()}
        ListFooterComponent={footer()}
        onEndReached={gifs.loadMore}
        onEndReachedThreshold={1}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{
          paddingBottom: LIST_PADDING_BOTTOM + (keyboardVisible ? 0 : bottom),
          paddingHorizontal: 16,
        }}
      />
    </View>
  );
};

export interface GifPickerSheetProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onPick: (gif: KlipyGif) => void;
}

export const GifPickerSheet = ({ open, onClose, onPick }: GifPickerSheetProps) => (
  <GlassSheet open={open} onClose={onClose} detents={GIF_SHEET_DETENTS} fullBleed>
    <GifPicker
      onPick={(gif) => {
        onPick(gif);
        onClose();
      }}
    />
  </GlassSheet>
);
