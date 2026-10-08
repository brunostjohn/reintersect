import type { LightboxImage } from "@/components/ImageLightbox";
import { m } from "@reintersect/copy/messages";
import { useMutation } from "@tanstack/react-query";
import { Effect } from "effect";
import { Share, X } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { Gallery } from "react-native-zoom-toolkit";
import { useTheme } from "@/hooks/useTheme";
import { showToast } from "@/lib/toast";
import { GlassIconButton } from "./GlassIconButton";
import { shareRemoteFile } from "./shareRemoteFile";
import { ZoomableImage } from "./ZoomableImage";

const DISMISS_DISTANCE = 120;
const DISMISS_VELOCITY = 900;
const MIN_PULL_OPACITY = 0.3;
const CHROME_INSET = 8;

const IMMERSIVE_BACKDROP = "black";
const BACKDROP_FADE_MS = 200;

const styles = StyleSheet.create({
  root: { flex: 1 },
  chrome: {
    flexDirection: "row",
    justifyContent: "space-between",
    left: 16,
    position: "absolute",
    right: 16,
  },
});

export interface LightboxContentProps {
  image: LightboxImage;
  onClose: () => void;
}

export const LightboxContent = ({ image, onClose }: LightboxContentProps) => {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const backdropOpacity = useSharedValue(1);
  const [chromeVisible, setChromeVisible] = useState(true);
  const theme = useTheme();
  const backdropColor = chromeVisible ? theme.background : IMMERSIVE_BACKDROP;
  const backdropStyle = useAnimatedStyle(() => ({
    backgroundColor: withTiming(backdropColor, { duration: BACKDROP_FADE_MS }),
    opacity: backdropOpacity.value,
  }));
  const [shareAbort] = useState(() => new AbortController());
  const share = useMutation({
    mutationKey: ["shareLightboxImage", image.uri],
    mutationFn: () =>
      Effect.runPromise(
        shareRemoteFile({
          url: image.uri,
          headers: image.headers,
          displayName: image.alt ?? undefined,
        }),
        {
          signal: shareAbort.signal,
        },
      ),
    onError: () => {
      if (!shareAbort.signal.aborted)
        showToast({ kind: "error", title: m.mobile_file_share_failed() });
    },
  });
  const [closeRequested, setCloseRequested] = useState(false);
  const dismiss = () => {
    if (!share.isPending) {
      onClose();
      return;
    }
    shareAbort.abort();
    setCloseRequested(true);
  };

  useEffect(() => () => shareAbort.abort(), [shareAbort]);

  useEffect(() => {
    if (closeRequested && !share.isPending) onClose();
  }, [closeRequested, share.isPending, onClose]);

  return (
    <GestureHandlerRootView style={styles.root}>
      <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]} />
      <Gallery
        data={[image]}
        keyExtractor={(item) => item.uri}
        tapOnEdgeToItem={false}
        onTap={() => setChromeVisible((visible) => !visible)}
        onSwipe={(direction) => {
          if (direction === "up" || direction === "down") dismiss();
        }}
        onVerticalPull={({ translateY, released, velocityY }) => {
          "worklet";
          const pulledFar =
            Math.abs(translateY) > DISMISS_DISTANCE || Math.abs(velocityY) > DISMISS_VELOCITY;
          if (released && pulledFar) {
            scheduleOnRN(dismiss);
            return;
          }
          backdropOpacity.value = released
            ? 1
            : Math.max(MIN_PULL_OPACITY, 1 - Math.abs(translateY) / (height / 2));
        }}
        renderItem={(item) => (
          <ZoomableImage
            uri={item.uri}
            headers={item.headers}
            blurhash={item.blurhash}
            alt={item.alt}
            container={{ width, height }}
          />
        )}
      />
      {chromeVisible ? (
        <View pointerEvents="box-none" style={[styles.chrome, { top: insets.top + CHROME_INSET }]}>
          <GlassIconButton
            icon={X}
            accessibilityLabel={m.mobile_components_imagelightbox_close_image()}
            onPress={dismiss}
          />
          {Platform.OS === "ios" ? (
            <GlassIconButton
              icon={Share}
              disabled={share.isPending}
              accessibilityLabel={m.common_actions_share()}
              onPress={() => share.mutate()}
            />
          ) : null}
        </View>
      ) : null}
    </GestureHandlerRootView>
  );
};
