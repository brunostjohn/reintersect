import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { cn, RemoteImage } from "@reintersect/ui-react-native";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { PRESENCE_FAST_MS } from "@/components/native/presenceTiming";

const FRAME_CLASS = "relative shrink-0 overflow-hidden rounded-full";

const styles = StyleSheet.create({
  fallback: {
    alignItems: "center",
    flexDirection: "row",
    height: "100%",
    justifyContent: "center",
    width: "100%",
  },
  frame: { borderRadius: 9999, flexShrink: 0, overflow: "hidden" },
});

export interface AvatarImageProps {
  uri: string | undefined;
  label: string;
  fallback: ReactNode;
  className?: string;
  style?: StyleProp<ViewStyle>;
}

export const AvatarImage = ({ uri, label, fallback, className, style }: AvatarImageProps) => {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const [loadedUri, setLoadedUri] = useState<string | null>(null);
  const [revealedUri, setRevealedUri] = useState<string | null>(null);
  const visibleUri = uri !== undefined && uri !== failedUri ? uri : undefined;
  const frame =
    className === undefined
      ? { cssInterop: false, style: [styles.frame, style] }
      : { className: cn(FRAME_CLASS, className), style };

  useEffect(() => {
    if (loadedUri === null) return;

    const timer = setTimeout(() => setRevealedUri(loadedUri), PRESENCE_FAST_MS);

    return () => clearTimeout(timer);
  }, [loadedUri]);

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} {...frame}>
      {visibleUri !== undefined && revealedUri === visibleUri ? null : (
        <View cssInterop={false} style={styles.fallback}>
          {fallback}
        </View>
      )}
      {visibleUri === undefined ? null : (
        <RemoteImage
          source={{ uri: visibleUri }}
          recyclingKey={visibleUri}
          contentFit="cover"
          transition={PRESENCE_FAST_MS}
          onLoad={({ source }) => setLoadedUri(source.url)}
          onError={() => setFailedUri(visibleUri)}
          style={StyleSheet.absoluteFill}
        />
      )}
    </View>
  );
};
