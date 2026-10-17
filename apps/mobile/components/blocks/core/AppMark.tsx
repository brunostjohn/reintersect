import { Image } from "expo-image";
import { Blocks } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { avatarRung, entityImageUri } from "@/lib/apolloCdn";

export type AppMarkSize = "inline" | "chip" | "label" | "row";

const APP_MARK_SIZES = {
  inline: { size: 15, radius: 3 },
  chip: { size: 14, radius: 3 },
  label: { size: 16, radius: 4 },
  row: { size: 24, radius: 6 },
} as const satisfies { readonly [Size in AppMarkSize]: { size: number; radius: number } };

const GLYPH_SCALE = 0.7;

export interface AppMarkProps {
  readonly src: string | null | undefined;
  readonly imageTransformedAt?: number | null;
  readonly size: AppMarkSize;
  readonly label?: string;
}

export const AppMark = ({ src, imageTransformedAt, size, label }: AppMarkProps) => {
  const [failedSrc, setFailedSrc] = useState<string>();
  const { size: side, radius } = APP_MARK_SIZES[size];
  const uri = src
    ? entityImageUri({ image: src, imageTransformedAt, context: "avatar", width: avatarRung(side) })
    : undefined;
  const shown = uri && failedSrc !== uri ? uri : undefined;
  const frame = { width: side, height: side, borderRadius: radius };

  if (shown) {
    return (
      <Image
        source={{ uri: shown }}
        contentFit="cover"
        accessibilityLabel={label}
        accessible={label !== undefined}
        onError={() => setFailedSrc(shown)}
        style={frame}
      />
    );
  }

  return (
    <View
      className="items-center justify-center bg-muted"
      style={frame}
      accessible={label !== undefined}
      accessibilityLabel={label}
      accessibilityRole={label === undefined ? undefined : "image"}
    >
      <Icon icon={Blocks} size={Math.round(side * GLYPH_SCALE)} tone="secondary" />
    </View>
  );
};
