import type { GalleryImage } from "./types";
import { useEffect, useState } from "react";
import { Modal, StatusBar, StyleSheet, useWindowDimensions } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Gallery } from "react-native-zoom-toolkit";
import { useTheme } from "@/hooks/useTheme";
import { GalleryChrome } from "./GalleryChrome";
import { useGalleryActions } from "./useGalleryActions";
import { ZoomableImage } from "./ZoomableImage";

const DISMISS_DISTANCE = 120;
const DISMISS_VELOCITY = 900;
const MIN_PULL_OPACITY = 0.3;
const IMMERSIVE_BACKDROP = "black";
const BACKDROP_FADE_MS = 200;
const ENTER_MS = 240;
const EXIT_MS = 200;
const CHROME_MS = 220;
const ENTER_SCALE = 0.96;
const EASE_OUT = Easing.out(Easing.cubic);

const styles = StyleSheet.create({ root: { flex: 1 } });

export interface LightboxContentProps {
  images: ReadonlyArray<GalleryImage>;
  initialIndex: number;
  onClose: () => void;
}

export const LightboxContent = ({ images, initialIndex, onClose }: LightboxContentProps) => {
  const { width, height } = useWindowDimensions();
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [closeRequested, setCloseRequested] = useState(false);
  const presence = useSharedValue(0);
  const hidden = useSharedValue(0);
  const pull = useSharedValue(0);
  const pullFade = useSharedValue(1);
  const pullSettling = useSharedValue(false);
  const closing = useSharedValue(false);
  const actions = useGalleryActions(images[activeIndex]);
  const backdropColor = chromeVisible ? theme.background : IMMERSIVE_BACKDROP;
  const concealed = useDerivedValue(() => {
    const absent = 1 - presence.get();

    return Math.max(reduceMotion ? Math.round(absent) : absent, hidden.get(), pull.get());
  });
  const backdropStyle = useAnimatedStyle(() => ({
    backgroundColor: withTiming(backdropColor, { duration: BACKDROP_FADE_MS }),
    opacity: presence.get() * pullFade.get(),
  }));
  const stageStyle = useAnimatedStyle(() => ({
    opacity: presence.get(),
    transform: [{ scale: reduceMotion ? 1 : ENTER_SCALE + (1 - ENTER_SCALE) * presence.get() }],
  }));

  useEffect(() => {
    presence.set(withTiming(1, { duration: ENTER_MS, easing: EASE_OUT }));
  }, [presence]);

  useEffect(() => {
    hidden.set(
      withTiming(chromeVisible ? 0 : 1, {
        duration: reduceMotion ? 0 : CHROME_MS,
        easing: EASE_OUT,
      }),
    );
  }, [chromeVisible, hidden, reduceMotion]);

  const leave = () => {
    if (closing.get()) return;
    closing.set(true);
    presence.set(
      withTiming(0, { duration: EXIT_MS, easing: EASE_OUT }, (finished) => {
        if (finished) scheduleOnRN(onClose);
      }),
    );
  };

  const dismiss = () => {
    if (!actions.busy) {
      leave();
      return;
    }
    actions.abort();
    setCloseRequested(true);
  };

  useEffect(() => {
    if (closeRequested && !actions.busy) leave();
  });

  return (
    <Modal visible transparent statusBarTranslucent animationType="none" onRequestClose={dismiss}>
      <GestureHandlerRootView style={styles.root}>
        <StatusBar hidden={!chromeVisible} animated showHideTransition="fade" />
        <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]} />
        <Animated.View style={[styles.root, stageStyle]}>
          <Gallery
            data={[...images]}
            initialIndex={initialIndex}
            keyExtractor={(image) => image.key}
            tapOnEdgeToItem={false}
            onIndexChange={setActiveIndex}
            onTap={() => setChromeVisible((visible) => !visible)}
            onSwipe={(direction) => {
              if (direction === "up" || direction === "down") dismiss();
            }}
            onVerticalPull={({ translateY, released, velocityY }) => {
              "worklet";
              const distance = Math.abs(translateY);
              const pulledFar =
                distance > DISMISS_DISTANCE || Math.abs(velocityY) > DISMISS_VELOCITY;
              if (released && pulledFar) {
                scheduleOnRN(dismiss);
                return;
              }
              if (released) {
                if (pullSettling.get()) return;
                pullSettling.set(true);
                pull.set(withTiming(0, { duration: CHROME_MS, easing: EASE_OUT }));
                pullFade.set(withTiming(1, { duration: CHROME_MS, easing: EASE_OUT }));
                return;
              }
              pullSettling.set(false);
              pull.set(Math.min(1, distance / DISMISS_DISTANCE));
              pullFade.set(Math.max(MIN_PULL_OPACITY, 1 - distance / (height / 2)));
            }}
            renderItem={(image) => (
              <ZoomableImage
                uri={image.uri}
                headers={image.headers}
                blurhash={image.blurhash}
                alt={image.alt}
                container={{ width, height }}
              />
            )}
          />
        </Animated.View>
        <GalleryChrome
          concealed={concealed}
          interactive={chromeVisible}
          index={activeIndex}
          count={images.length}
          sharing={actions.sharing}
          menu={actions.menu}
          onClose={dismiss}
          onShare={actions.share}
        />
      </GestureHandlerRootView>
    </Modal>
  );
};

export interface MediaGalleryProps {
  images: ReadonlyArray<GalleryImage>;
  openIndex: number | null;
  onClose: () => void;
}

export const MediaGallery = ({ images, openIndex, onClose }: MediaGalleryProps) =>
  openIndex === null ? null : (
    <LightboxContent images={images} initialIndex={openIndex} onClose={onClose} />
  );
