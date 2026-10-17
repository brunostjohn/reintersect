import type { CustomEmojiSectionIcon } from "./types";
import { DEFAULT_COLORS, getColor, stringHash } from "@reintersect/facehash/core";
import { RemoteImage, Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

const LOGO_SIZE = 16;
const LOGO_RADIUS = 4;

const styles = StyleSheet.create({
  logo: {
    alignItems: "center",
    borderCurve: "continuous",
    borderRadius: LOGO_RADIUS,
    height: LOGO_SIZE,
    justifyContent: "center",
    overflow: "hidden",
    width: LOGO_SIZE,
  },
});

interface WorkspaceMarkProps {
  icon: Extract<CustomEmojiSectionIcon, { kind: "logo" }>;
}

const WorkspaceMark = ({ icon }: WorkspaceMarkProps) => {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const showImage = icon.uri !== undefined && failedUri !== icon.uri;
  const backgroundColor = getColor(DEFAULT_COLORS, stringHash(icon.id) % DEFAULT_COLORS.length);

  return (
    <View style={[styles.logo, { backgroundColor }]}>
      <Text className="font-semibold text-[7px] text-white leading-none">
        {icon.name.slice(0, 2).toUpperCase()}
      </Text>
      {showImage ? (
        <RemoteImage
          source={{ uri: icon.uri }}
          recyclingKey={icon.uri}
          contentFit="cover"
          onError={() => setFailedUri(icon.uri ?? null)}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
    </View>
  );
};

export interface EmojiSectionHeaderProps {
  title: string;
  icon?: CustomEmojiSectionIcon;
}

export const EmojiSectionHeader = ({ title, icon }: EmojiSectionHeaderProps) => (
  <View className="h-9 justify-end px-2 pb-1.5">
    <View className="flex-row items-center gap-1.5">
      {icon?.kind === "emoji" ? (
        <Text accessible={false} className="text-[14px] leading-5">
          {icon.glyph}
        </Text>
      ) : null}
      {icon?.kind === "logo" ? <WorkspaceMark icon={icon} /> : null}
      <Text
        accessibilityRole="header"
        numberOfLines={1}
        className="min-w-0 flex-1 font-medium text-[14px] text-muted-foreground leading-5"
      >
        {title}
      </Text>
    </View>
  </View>
);
