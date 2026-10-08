import type { ReactNode } from "react";
import { cn, RemoteImage } from "@reintersect/ui-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

export interface AvatarImageProps {
  uri: string | undefined;
  label: string;
  fallback: ReactNode;
  className?: string;
}

export const AvatarImage = ({ uri, label, fallback, className }: AvatarImageProps) => {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const visibleUri = uri !== undefined && uri !== failedUri ? uri : undefined;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      className={cn("relative shrink-0 overflow-hidden rounded-full", className)}
    >
      <View className="size-full flex-row items-center justify-center">{fallback}</View>
      {visibleUri === undefined ? null : (
        <RemoteImage
          source={{ uri: visibleUri }}
          recyclingKey={visibleUri}
          contentFit="cover"
          onError={() => setFailedUri(visibleUri)}
          style={StyleSheet.absoluteFill}
        />
      )}
    </View>
  );
};
