import type { LayoutChangeEvent } from "react-native";
import type { PickedImageAsset } from "@/hooks/useImageAttachments";
import type { TileRow } from "./photoDrawerRows";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import { useMutation } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import * as MediaLibrary from "expo-media-library/legacy";
import { Camera, Images } from "lucide-react-native";
import { useCallback, useMemo, useState } from "react";
import { Alert, Linking, useWindowDimensions, View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { ActionTile, AssetTile, PhotoDeniedState } from "@/components/dms/PhotoDrawerTiles";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import {
  FIT_MAX_SHARE,
  GLASS_SHEET_GRABBER_CLEARANCE,
  GlassSheet,
} from "@/components/native/GlassSheet";
import { presenceRiseIn, presenceSinkOut } from "@/components/native/presenceMotion";
import { MAX_IMAGE_ATTACHMENTS } from "@/hooks/useImageAttachments";
import { haptics } from "@/lib/haptics";
import { tileRows } from "./photoDrawerRows";
import { usePhotoDrawerRecents } from "./usePhotoDrawerRecents";

const GRID_COLUMNS = 4;
const GRID_GUTTER = 14;
const FOOTER_ROOM = 72;
const GRID_END = 12;

type DrawerTile =
  | { key: "camera"; kind: "camera" }
  | { key: "library"; kind: "library" }
  | { key: string; kind: "asset"; asset: MediaLibrary.Asset };

export interface PhotoDrawerAttachments {
  readonly attachments: ReadonlyArray<unknown>;
  readonly limit?: number;
  readonly addAssets: (assets: PickedImageAsset[]) => Promise<void>;
  readonly pickImages: () => Promise<void>;
}

export interface PhotoDrawerProps {
  open: boolean;
  attachments: PhotoDrawerAttachments;
  onClose: () => void;
}

interface PhotoDrawerBodyProps extends PhotoDrawerProps {
  readonly contentHeight: number | null;
  readonly onContentHeight: (height: number) => void;
}

const PhotoDrawerBody = ({
  open,
  attachments,
  onClose,
  contentHeight,
  onContentHeight,
}: PhotoDrawerBodyProps) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const reduceMotion = useReducedMotion();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const [listWidth, setListWidth] = useState(windowWidth);
  const recents = usePhotoDrawerRecents(open);
  const { assets, denied } = recents;

  const limit = attachments.limit ?? MAX_IMAGE_ATTACHMENTS;
  const remaining = Math.max(0, limit - attachments.attachments.length);
  const maxListHeight = windowHeight * FIT_MAX_SHARE - GLASS_SHEET_GRABBER_CLEARANCE;
  const rowSize = (listWidth - GRID_GUTTER * 2) / GRID_COLUMNS;
  const fixedRowSize = useCallback(() => rowSize, [rowSize]);
  const tileInputs = useMemo(
    () => ({ selectedIds, remaining, attachments, onClose }),
    [selectedIds, remaining, attachments, onClose],
  );

  const takePhotoMutation = useMutation({
    mutationFn: async () => {
      const cameraPermission = await ImagePicker.requestCameraPermissionsAsync();
      if (!cameraPermission.granted) {
        Alert.alert(
          m.mobile_dms_photodrawer_camera_access_needed(),
          m.mobile_dms_photodrawer_enable_camera_access_in_settings(),
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        exif: false,
        mediaTypes: ["images"],
        quality: 1,
      });
      if (result.canceled) return;
      onClose();
      await attachments.addAssets(result.assets);
    },
    onError: () =>
      Alert.alert(
        m.mobile_dms_photodrawer_camera_unavailable(),
        m.mobile_dms_photodrawer_this_device_doesn_t_have(),
      ),
  });

  const pickFromLibrary = () => {
    onClose();
    attachments.pickImages().catch(captureException);
  };

  const toggleAsset = (asset: MediaLibrary.Asset) => {
    haptics.select();
    setSelectedIds((current) => {
      if (current.includes(asset.id)) return current.filter((id) => id !== asset.id);
      if (current.length >= remaining) return current;
      return [...current, asset.id];
    });
  };

  const addSelectedMutation = useMutation({
    mutationFn: async () => {
      const selected = new Set(selectedIds);
      const chosen = assets.filter((asset) => selected.has(asset.id));
      const resolved = await Promise.all(
        chosen.map(async (asset) => {
          const info = await MediaLibrary.getAssetInfoAsync(asset);
          return {
            fileName: info.filename,
            height: info.height,
            uri: info.localUri ?? info.uri,
            width: info.width,
          };
        }),
      );
      onClose();
      setSelectedIds([]);
      await attachments.addAssets(resolved);
    },
    onError: (error) => {
      captureException(error);
      Alert.alert(
        m.mobile_dms_photodrawer_couldn_t_add_photos(),
        m.common_feedback_please_try_again(),
      );
    },
  });

  const rows = tileRows<DrawerTile>(
    [
      { key: "camera", kind: "camera" },
      { key: "library", kind: "library" },
      ...assets.map((asset) => ({ asset, key: asset.id, kind: "asset" as const })),
    ],
    GRID_COLUMNS,
  );

  const rowKey = (row: TileRow<DrawerTile>) => `${row.key}@${rowSize}`;

  const measureList = (event: LayoutChangeEvent) => {
    const { width } = event.nativeEvent.layout;
    if (width > 0 && width !== listWidth) setListWidth(width);
  };

  const countLabel = m.mobile_photos_add_count({ count: selectedIds.length });
  const bottomRoom = selectedIds.length > 0 ? FOOTER_ROOM : GRID_END;

  const renderTile = (tile: DrawerTile) => {
    if (tile.kind === "camera") {
      return (
        <ActionTile
          key={tile.key}
          icon={Camera}
          label={m.mobile_dms_photodrawer_camera()}
          testID="photoDrawerCameraTile"
          onPress={() => takePhotoMutation.mutate()}
        />
      );
    }
    if (tile.kind === "library") {
      return (
        <ActionTile
          key={tile.key}
          icon={Images}
          label={m.mobile_dms_photodrawer_library()}
          testID="photoDrawerLibraryTile"
          onPress={pickFromLibrary}
        />
      );
    }

    return (
      <AssetTile
        key={tile.key}
        asset={tile.asset}
        selected={selectedIds.includes(tile.asset.id)}
        onPress={() => toggleAsset(tile.asset)}
      />
    );
  };

  const footer = () => {
    if (denied) {
      return (
        <PhotoDeniedState
          onOpenSettings={() => {
            Linking.openSettings().catch(captureException);
          }}
        />
      );
    }

    return recents.loadingMore ? <ListFooterSpinner /> : null;
  };

  return (
    <>
      <View
        onLayout={measureList}
        style={{ height: Math.min(contentHeight ?? maxListHeight, maxListHeight) }}
      >
        <LegendList
          testID="photoDrawerGrid"
          data={rows}
          extraData={tileInputs}
          keyExtractor={rowKey}
          getFixedItemSize={fixedRowSize}
          recycleItems
          onContentSizeChange={(_width, height) => onContentHeight(height)}
          onEndReached={recents.loadMore}
          contentContainerStyle={{
            paddingBottom: bottomRoom,
            paddingHorizontal: GRID_GUTTER,
          }}
          ListHeaderComponent={
            <Text
              accessibilityRole="header"
              className="pb-3 text-center font-semibold text-headline"
            >
              {m.mobile_dms_photodrawer_add_photos()}
            </Text>
          }
          ListFooterComponent={footer()}
          renderItem={({ item }) => <View className="flex-row">{item.tiles.map(renderTile)}</View>}
        />
      </View>
      {selectedIds.length > 0 ? (
        <Animated.View
          className="absolute inset-x-0 bottom-3 px-4"
          entering={presenceRiseIn(reduceMotion)}
          exiting={presenceSinkOut(reduceMotion)}
        >
          <Button
            testID="photoDrawerAddButton"
            disabled={addSelectedMutation.isPending}
            onPress={() => addSelectedMutation.mutate()}
            accessibilityLabel={countLabel}
          >
            <Text>{countLabel}</Text>
          </Button>
        </Animated.View>
      ) : null}
    </>
  );
};

export const PhotoDrawer = ({ open, attachments, onClose }: PhotoDrawerProps) => {
  const [contentHeight, setContentHeight] = useState<number | null>(null);

  return (
    <GlassSheet open={open} onClose={onClose} testID="photoDrawer">
      <PhotoDrawerBody
        open={open}
        attachments={attachments}
        onClose={onClose}
        contentHeight={contentHeight}
        onContentHeight={setContentHeight}
      />
    </GlassSheet>
  );
};
