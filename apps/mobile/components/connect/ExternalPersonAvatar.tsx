import { m } from "@reintersect/copy/messages";
import { DEFAULT_COLORS, getColor, stringHash } from "@reintersect/facehash/core";
import { RemoteImage, Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { externalInitials } from "@/components/connect/externalAuthor";

const INITIALS_SCALE = 0.4;
const INITIALS_LEADING = 1.2;

export interface ExternalPersonAvatarProps {
  id: string;
  name: string;
  imageUrl?: string | null;
  size: number;
  square?: boolean;
}

export const ExternalPersonAvatar = ({
  id,
  name,
  imageUrl,
  size,
  square = false,
}: ExternalPersonAvatarProps) => {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const visibleUrl = imageUrl != null && imageUrl !== failedUrl ? imageUrl : undefined;

  return (
    <View
      accessibilityLabel={m.mobile_avatar_named({ name })}
      className="items-center justify-center overflow-hidden"
      style={{
        backgroundColor: getColor(DEFAULT_COLORS, stringHash(id)),
        borderRadius: square ? 0 : size / 2,
        height: size,
        width: size,
      }}
    >
      <Text
        allowFontScaling={false}
        className="font-semibold text-black"
        style={{
          fontSize: Math.round(size * INITIALS_SCALE),
          lineHeight: Math.round(size * INITIALS_SCALE * INITIALS_LEADING),
        }}
      >
        {externalInitials(name)}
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
