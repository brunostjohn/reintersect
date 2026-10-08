import type { ImageAttachmentsController } from "@/hooks/useImageAttachments";
import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import { useMutation, useQuery } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import * as MediaLibrary from "expo-media-library/legacy";
import { Camera, Images } from "lucide-react-native";
import { useState } from "react";
import { Alert, FlatList, Linking, View } from "react-native";
import { ActionTile, AssetTile, PhotoDeniedState } from "@/components/dms/PhotoDrawerTiles";
import { GlassSheet } from "@/components/native/GlassSheet";
import { MAX_IMAGE_ATTACHMENTS } from "@/hooks/useImageAttachments";
import { haptics } from "@/lib/haptics";

const RECENT_PHOTOS_PAGE_SIZE = 60;
const GRID_COLUMNS = 4;
const SORT_NEWEST_FIRST: MediaLibrary.SortByValue[] = [["creationTime", false]];
const GRID_GUTTER = 14;
const FOOTER_ROOM = 72;
const GRID_END = 12;

type DrawerTile =
  | { key: "camera"; kind: "camera" }
  | { key: "library"; kind: "library" }
  | { key: string; kind: "asset"; asset: MediaLibrary.Asset };

export interface PhotoDrawerProps {
  open: boolean;
  attachments: ImageAttachmentsController;
  onClose: () => void;
}

export const PhotoDrawer = ({ open, attachments, onClose }: PhotoDrawerProps) => {
  const [permission, requestPermission] = MediaLibrary.usePermissions();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const remaining = Math.max(0, MAX_IMAGE_ATTACHMENTS - attachments.attachments.length);
  const denied = permission !== null && !permission.granted;

  const recents = useQuery({
    enabled: open,
    queryKey: ["photoDrawerRecents"],
    queryFn: async () => {
      const response = permission?.granted ? permission : await requestPermission();
      if (!response.granted) return [];

      const page = await MediaLibrary.getAssetsAsync({
        first: RECENT_PHOTOS_PAGE_SIZE,
        mediaType: "photo",
        sortBy: SORT_NEWEST_FIRST,
      });
      return page.assets;
    },
  });
  const assets = recents.data ?? [];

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

  const tiles: DrawerTile[] = [
    { key: "camera", kind: "camera" },
    { key: "library", kind: "library" },
    ...assets.map((asset) => ({ asset, key: asset.id, kind: "asset" as const })),
  ];

  const countLabel = m.mobile_photos_add_count({ count: selectedIds.length });
  const bottomRoom = selectedIds.length > 0 ? FOOTER_ROOM : GRID_END;

  return (
    <GlassSheet open={open} onClose={onClose} onDismiss={() => setSelectedIds([])}>
      <FlatList
        testID="photoDrawerGrid"
        data={tiles}
        numColumns={GRID_COLUMNS}
        keyExtractor={(tile: DrawerTile) => tile.key}
        contentContainerStyle={{
          paddingBottom: bottomRoom,
          paddingHorizontal: GRID_GUTTER,
        }}
        ListHeaderComponent={
          <Text accessibilityRole="header" className="pb-3 text-center font-semibold text-headline">
            {m.mobile_dms_photodrawer_add_photos()}
          </Text>
        }
        ListFooterComponent={
          denied ? (
            <PhotoDeniedState
              onOpenSettings={() => {
                Linking.openSettings().catch(captureException);
              }}
            />
          ) : null
        }
        renderItem={({ item }: { item: DrawerTile }) => {
          if (item.kind === "camera") {
            return (
              <ActionTile
                icon={Camera}
                label={m.mobile_dms_photodrawer_camera()}
                testID="photoDrawerCameraTile"
                onPress={() => takePhotoMutation.mutate()}
              />
            );
          }
          if (item.kind === "library") {
            return (
              <ActionTile
                icon={Images}
                label={m.mobile_dms_photodrawer_library()}
                testID="photoDrawerLibraryTile"
                onPress={pickFromLibrary}
              />
            );
          }
          return (
            <AssetTile
              asset={item.asset}
              selected={selectedIds.includes(item.asset.id)}
              onPress={() => toggleAsset(item.asset)}
            />
          );
        }}
      />
      {selectedIds.length > 0 ? (
        <View className="absolute inset-x-0 bottom-3 px-4">
          <Button
            testID="photoDrawerAddButton"
            disabled={addSelectedMutation.isPending}
            onPress={() => addSelectedMutation.mutate()}
            accessibilityLabel={countLabel}
          >
            <Text>{countLabel}</Text>
          </Button>
        </View>
      ) : null}
    </GlassSheet>
  );
};
