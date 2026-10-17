import type { ViewToken } from "@legendapp/list/react-native";
import type { LayoutChangeEvent } from "react-native";
import type { KlipyGif } from "@/lib/gifs/types";
import type { GifChunk, GifColumn, GifPlacement } from "./gifTiles";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { cn, NATIVE_FIELD_TEXT, RemoteImage, Skeleton, Text } from "@reintersect/ui-react-native";
import { Search } from "lucide-react-native";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, TextInput, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { EmptyState } from "@/components/EmptyState";
import { GlassSurface } from "@/components/GlassButton";
import { GlassSheet } from "@/components/native/GlassSheet";
import { Icon } from "@/components/native/Icon";
import { PRESENCE_EASE, PRESENCE_FAST_MS } from "@/components/native/presenceMotion";
import { useKeyboardVisible } from "@/hooks/useKeyboardVisible";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { haptics } from "@/lib/haptics";
import { GIF_LIST_GUTTER, GIF_TILE_GAP, gifChunks } from "./gifTiles";
import { useGifSearch } from "./useGifSearch";

const GIF_SHEET_DETENTS = ["medium", "large"] as const;
const SEARCH_STYLE = { marginBottom: 8, marginHorizontal: 16 };
const LIST_PADDING_BOTTOM = 16;
const END_REACHED_THRESHOLD = 0.75;
const SKELETON_TILE_STYLE = { aspectRatio: 4 / 3, borderCurve: "continuous" } as const;
const SKELETON_ROWS = [0, 1, 2];
const TILE_FRAME_STYLE = { padding: GIF_TILE_GAP / 2 };
const IMAGE_STYLE = { height: "100%", width: "100%" } as const;
const NO_CHUNKS: ReadonlyArray<GifChunk> = [];
const NO_KEYS: ReadonlySet<string> = new Set();
const CHUNK_VIEWABILITY = { itemVisiblePercentThreshold: 1 };
const STALE_OPACITY = 0.6;
const DIM_TIMING = { duration: PRESENCE_FAST_MS, easing: PRESENCE_EASE };

const chunkKey = (chunk: GifChunk) => chunk.key;

const chunkSize = (chunk: GifChunk) => chunk.height;

const sameChunk = (previous: GifChunk, next: GifChunk) => previous.key === next.key;

interface GifTileProps {
  readonly tile: GifPlacement;
  readonly playing: boolean;
  readonly onPick: (gif: KlipyGif) => void;
}

const GifTile = ({ tile: { gif, height }, playing, onPick }: GifTileProps) => (
  <View style={TILE_FRAME_STYLE}>
    <Pressable
      testID={`gifTile-${gif.id}`}
      accessibilityRole="button"
      accessibilityLabel={m.editor_gifs_insert({ title: gif.title })}
      onPress={() => {
        haptics.select();
        onPick(gif);
      }}
      className="w-full overflow-hidden rounded-lg bg-muted active:opacity-80"
      style={{ borderCurve: "continuous", height }}
    >
      <RemoteImage
        source={{ uri: gif.file.sm.gif.url }}
        recyclingKey={String(gif.id)}
        autoplay={playing}
        contentFit="cover"
        style={IMAGE_STYLE}
      />
    </Pressable>
  </View>
);

interface GifColumnViewProps {
  readonly tiles: GifColumn;
  readonly playing: boolean;
  readonly onPick: (gif: KlipyGif) => void;
}

const GifColumnView = ({ tiles, playing, onPick }: GifColumnViewProps) => (
  <View className="flex-1">
    {tiles.map((tile) => (
      <GifTile key={tile.gif.id} tile={tile} playing={playing} onPick={onPick} />
    ))}
  </View>
);

interface GifChunkRowProps {
  readonly chunk: GifChunk;
  readonly playing: boolean;
  readonly onPick: (gif: KlipyGif) => void;
}

const GifChunkRowView = ({ chunk, playing, onPick }: GifChunkRowProps) => (
  <View className="flex-row" style={{ height: chunk.height }}>
    <GifColumnView tiles={chunk.columns[0]} playing={playing} onPick={onPick} />
    <GifColumnView tiles={chunk.columns[1]} playing={playing} onPick={onPick} />
  </View>
);

const GifChunkRow = memo(GifChunkRowView);

const GifSkeleton = () => (
  <View
    accessibilityRole="progressbar"
    accessibilityLabel={m.editor_gifs_loading()}
    style={{ paddingHorizontal: GIF_TILE_GAP / 2 }}
  >
    {SKELETON_ROWS.map((row) => (
      <View key={row} className="flex-row gap-1.5 pb-1.5">
        <Skeleton className="flex-1 rounded-lg" style={SKELETON_TILE_STYLE} />
        <Skeleton className="flex-1 rounded-lg" style={SKELETON_TILE_STYLE} />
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
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [listWidth, setListWidth] = useState(windowWidth);
  const [playingKeys, setPlayingKeys] = useState(NO_KEYS);
  const gifs = useGifSearch(onPick);
  const dimmed = gifs.stale && gifs.items.length > 0;
  const freshness = useSharedValue(dimmed ? STALE_OPACITY : 1);
  const listStyle = useAnimatedStyle(() => ({ opacity: freshness.get() }));
  const latestPick = useRef(gifs.pick);
  const pick = useCallback((gif: KlipyGif) => latestPick.current(gif), []);
  const retry = { label: m.common_actions_try_again(), onPress: gifs.retry };
  const showItems = !(gifs.unavailable || gifs.loading);
  const { items, complete } = gifs;
  const chunkHeight = Math.round(windowHeight / 2);
  const chunks = useMemo(
    () => (showItems ? gifChunks({ gifs: items, listWidth, chunkHeight, complete }) : NO_CHUNKS),
    [showItems, items, listWidth, chunkHeight, complete],
  );
  const showPlaying = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken<GifChunk>[] }) =>
      setPlayingKeys(new Set(viewableItems.map(({ key }) => key))),
    [],
  );

  useLayoutEffect(() => {
    latestPick.current = gifs.pick;
  });

  useEffect(() => {
    freshness.set(withTiming(dimmed ? STALE_OPACITY : 1, DIM_TIMING));
  }, [freshness, dimmed]);

  const measureList = (event: LayoutChangeEvent) => {
    const { width } = event.nativeEvent.layout;
    if (width > 0 && width !== listWidth) setListWidth(width);
  };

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
    if (!showItems || gifs.items.length === 0) return null;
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
    <View className="flex-1" onLayout={measureList}>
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
      <Animated.View className="flex-1" style={listStyle}>
        <LegendList
          data={chunks}
          keyExtractor={chunkKey}
          itemsAreEqual={sameChunk}
          getFixedItemSize={chunkSize}
          recycleItems
          extraData={playingKeys}
          viewabilityConfig={CHUNK_VIEWABILITY}
          onViewableItemsChanged={showPlaying}
          renderItem={({ item }) => (
            <GifChunkRow chunk={item} playing={playingKeys.has(item.key)} onPick={pick} />
          )}
          ListEmptyComponent={emptyState()}
          ListFooterComponent={footer()}
          onEndReached={gifs.loadMore}
          onEndReachedThreshold={END_REACHED_THRESHOLD}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{
            paddingBottom: LIST_PADDING_BOTTOM + (keyboardVisible ? 0 : bottom),
            paddingHorizontal: GIF_LIST_GUTTER,
          }}
        />
      </Animated.View>
    </View>
  );
};

export interface GifPickerSheetProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onPick: (gif: KlipyGif) => void;
}

export const GifPickerSheet = ({ open, onClose, onPick }: GifPickerSheetProps) => (
  <GlassSheet
    open={open}
    onClose={onClose}
    detents={GIF_SHEET_DETENTS}
    fullBleed
    testID="gifPickerSheet"
  >
    <GifPicker
      onPick={(gif) => {
        onPick(gif);
        onClose();
      }}
    />
  </GlassSheet>
);
