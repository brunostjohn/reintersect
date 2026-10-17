/** @jsxImportSource react */
import type { StyleProp, ViewStyle } from "react-native";
import type { ThemeScheme } from "@/lib/theme";
import { m } from "@reintersect/copy/messages";
import { Globe } from "lucide-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { Icon } from "@/components/native/Icon";
import { useResolvedScheme } from "@/hooks/useTheme";
import { haptics } from "@/lib/haptics";
import { byScheme, ROW_FONT } from "./rowStyles";

const GLYPH_SIZE = 12;

const SCHEMED = byScheme((theme) =>
  StyleSheet.create({
    chip: {
      alignItems: "center",
      borderColor: theme.border,
      borderRadius: 9999,
      borderWidth: 1,
      columnGap: 4,
      flexDirection: "row",
      flexShrink: 0,
      height: 16,
      paddingLeft: 6,
      paddingRight: 6,
      rowGap: 4,
    },
    label: {
      ...ROW_FONT,
      color: theme.mutedForeground,
      fontSize: 11,
      fontWeight: "500",
      lineHeight: 13,
    },
    pressed: { backgroundColor: theme.muted },
  }),
);

interface ChipContentProps {
  scheme: ThemeScheme;
}

const ChipContent = ({ scheme }: ChipContentProps) => (
  <>
    <Icon icon={Globe} raster="globe" size={GLYPH_SIZE} tone="secondary" />
    <Text lineBreakStrategyIOS="push-out" style={SCHEMED[scheme].label}>
      {m.public_links_chip()}
    </Text>
  </>
);

export interface ChatPublicLinkMarkerProps {
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

export const ChatPublicLinkMarker = ({ onPress, style }: ChatPublicLinkMarkerProps) => {
  const scheme = useResolvedScheme();
  const schemed = SCHEMED[scheme];

  if (onPress === undefined) {
    return (
      <View
        testID="chatPublicLink"
        accessible
        accessibilityHint={m.public_links_chip_hint_message()}
        style={[schemed.chip, style]}
      >
        <ChipContent scheme={scheme} />
      </View>
    );
  }

  return (
    <Pressable
      testID="chatPublicLink"
      accessibilityRole="button"
      accessibilityLabel={m.public_links_chip_manage()}
      hitSlop={8}
      onPress={guardMenuPress(() => {
        haptics.select();
        onPress();
      })}
      style={({ pressed }) => [schemed.chip, pressed ? schemed.pressed : null, style]}
    >
      <ChipContent scheme={scheme} />
    </Pressable>
  );
};
