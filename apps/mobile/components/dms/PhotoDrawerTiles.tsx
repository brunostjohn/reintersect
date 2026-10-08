import type * as MediaLibrary from "expo-media-library/legacy";
import type { LucideIcon } from "lucide-react-native";
import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { Image } from "expo-image";
import { Check } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon } from "@/components/native/Icon";

const styles = StyleSheet.create({
  badgeBorder: { borderWidth: 1.5 },
  fill: { height: "100%", width: "100%" },
});

export interface ActionTileProps {
  icon: LucideIcon;
  label: string;
  testID: string;
  onPress: () => void;
}

export const ActionTile = ({ icon, label, testID, onPress }: ActionTileProps) => (
  <View className="w-1/4 p-0.5">
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityLabel={label}
      accessibilityRole="button"
      className="aspect-square items-center justify-center gap-1.5 rounded-xl bg-muted active:opacity-60"
    >
      <Icon icon={icon} size={24} tone="label" />
      <Text className="text-caption1 text-muted-foreground">{label}</Text>
    </Pressable>
  </View>
);

export interface AssetTileProps {
  asset: MediaLibrary.Asset;
  selected: boolean;
  onPress: () => void;
}

export const AssetTile = ({ asset, selected, onPress }: AssetTileProps) => (
  <View className="w-1/4 p-0.5">
    <Pressable
      testID={`photoDrawerAsset-${asset.id}`}
      onPress={onPress}
      accessibilityLabel={m.mobile_dms_photodrawer_recent_photo()}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      className="aspect-square overflow-hidden rounded-xl bg-muted active:opacity-60"
    >
      <Image
        source={{ uri: asset.uri }}
        recyclingKey={asset.id}
        contentFit="cover"
        style={styles.fill}
      />
      {selected ? (
        <>
          <View className="absolute inset-0 rounded-xl bg-white/20" />
          <View
            className="absolute right-1.5 bottom-1.5 size-6 items-center justify-center rounded-full border-white bg-brand-600"
            style={styles.badgeBorder}
          >
            <Icon icon={Check} size={14} color="#ffffff" strokeWidth={3} />
          </View>
        </>
      ) : null}
    </Pressable>
  </View>
);

export interface PhotoDeniedStateProps {
  onOpenSettings: () => void;
}

export const PhotoDeniedState = ({ onOpenSettings }: PhotoDeniedStateProps) => (
  <View className="items-center gap-3 px-8 py-8">
    <Text className="text-center text-muted-foreground text-subhead">
      {m.mobile_dms_photodrawer_reintersect_can_t_see_your()}
    </Text>
    <Button testID="photoDrawerOpenSettings" variant="secondary" size="sm" onPress={onOpenSettings}>
      <Text>{m.mobile_dms_photodrawer_open_settings()}</Text>
    </Button>
  </View>
);
