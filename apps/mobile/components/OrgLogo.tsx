import { m } from "@reintersect/copy/messages";
import { DEFAULT_COLORS, getColor, stringHash } from "@reintersect/facehash/core";
import { cn, RemoteImage, Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

const VARIANTS = {
  lg: { container: "size-20 rounded-[18px]", letter: "text-title1" },
  md: { container: "size-10 rounded-[10px]", letter: "text-callout" },
  sm: { container: "size-7 rounded-[7px]", letter: "text-caption1" },
} as const;

export interface OrgLogoProps {
  id?: string;
  name: string | undefined;
  uri: string | undefined;
  size?: keyof typeof VARIANTS;
}

export const OrgLogo = ({ id, name, uri, size = "sm" }: OrgLogoProps) => {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const showImage = uri !== undefined && failedUri !== uri;
  const variant = VARIANTS[size];
  const backgroundColor = getColor(
    DEFAULT_COLORS,
    stringHash(id ?? name ?? "") % DEFAULT_COLORS.length,
  );
  const label = m.mobile_components_orglogo_workspace_logo();

  return (
    <View
      className={cn("items-center justify-center overflow-hidden", variant.container)}
      style={{ backgroundColor, borderCurve: "continuous" }}
      accessibilityLabel={name ? `${name} ${label}` : label}
    >
      <Text
        allowFontScaling={false}
        numberOfLines={1}
        className={cn("font-semibold text-white", variant.letter)}
      >
        {name?.slice(0, 2).toUpperCase() ?? ""}
      </Text>
      {showImage ? (
        <RemoteImage
          source={{ uri }}
          recyclingKey={uri}
          contentFit="cover"
          onError={() => setFailedUri(uri)}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
    </View>
  );
};
