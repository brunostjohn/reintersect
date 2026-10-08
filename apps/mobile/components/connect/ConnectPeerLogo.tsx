import { DEFAULT_COLORS, getColor, stringHash } from "@reintersect/facehash/core";
import { RemoteImage, Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

const TILE_RADIUS = 0.2;
const INITIALS_SCALE = 0.4;
const INITIALS_LEADING = 1.2;

export interface ConnectPeerLogoProps {
  id: string;
  organizationId?: string | null;
  name: string;
  avatarUrl: string | null;
  size: number;
}

export const ConnectPeerLogo = ({
  id,
  organizationId,
  name,
  avatarUrl,
  size,
}: ConnectPeerLogoProps) => {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const visibleUrl = avatarUrl !== null && avatarUrl !== failedUrl ? avatarUrl : undefined;
  const fontSize = Math.round(size * INITIALS_SCALE);

  return (
    <View
      accessibilityLabel={name}
      className="items-center justify-center overflow-hidden"
      style={{
        backgroundColor: getColor(DEFAULT_COLORS, stringHash(organizationId ?? id)),
        borderCurve: "continuous",
        borderRadius: size * TILE_RADIUS,
        height: size,
        width: size,
      }}
    >
      <Text
        allowFontScaling={false}
        className="font-medium text-white"
        style={{ fontSize, lineHeight: Math.round(fontSize * INITIALS_LEADING) }}
      >
        {name.slice(0, 2).toUpperCase()}
      </Text>
      {visibleUrl === undefined ? null : (
        <RemoteImage
          source={{ uri: visibleUrl }}
          recyclingKey={visibleUrl}
          contentFit="cover"
          onError={() => setFailedUrl(visibleUrl)}
          style={StyleSheet.absoluteFill}
        />
      )}
    </View>
  );
};
