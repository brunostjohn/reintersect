import type { NativeMenuItem } from "@/components/native/types";
import { Text } from "@reintersect/ui-react-native";
import { Ellipsis } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";

const LEADING_WIDTH = 28;

export interface HomeSeeMoreRowProps {
  label: string;
  onPress: () => void;
  onPressIn?: () => void;
  testID: string;
  newsLabel?: string;
  menu?: HomeSeeMoreMenu;
}

export interface HomeSeeMoreMenu {
  readonly title: string;
  readonly items: ReadonlyArray<NativeMenuItem>;
}

const NO_ITEMS: ReadonlyArray<NativeMenuItem> = [];

export const HomeSeeMoreRow = ({
  label,
  onPress,
  onPressIn,
  testID,
  newsLabel,
  menu,
}: HomeSeeMoreRowProps) => (
  <NativeContextMenu items={menu?.items ?? NO_ITEMS} title={menu?.title ?? label}>
    <Pressable
      testID={testID}
      onPress={onPress}
      onPressIn={onPressIn}
      accessibilityRole="link"
      accessibilityLabel={newsLabel === undefined ? label : `${label}, ${newsLabel}`}
      className="min-h-11 flex-row items-center gap-3 px-4 active:bg-accent"
    >
      <View className="items-center justify-center" style={{ width: LEADING_WIDTH }}>
        <Icon icon={Ellipsis} size={18} tone="secondary" />
      </View>
      <Text className="min-w-0 flex-1 py-[11px] text-body text-muted-foreground">{label}</Text>
      {newsLabel === undefined ? null : <View className="size-2 rounded-full bg-brand-500" />}
    </Pressable>
  </NativeContextMenu>
);
