import type { RefObject } from "react";
import type { View as ViewType } from "react-native";
import type { StoryboardTile } from "./storyboard";
import type { TrayVideoPosterProps } from "./TrayVideoFrame";
import type { videoFrame } from "./trayLayout";
import type { Burst } from "./useReactionBursts";
import type { MomentReaction } from "./useTrayMomentReactions";
import type { useTrayVideoPlayer } from "./useTrayVideoPlayer";
import type { VideoMarkerCluster } from "./videoMarkers";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { VideoView } from "expo-video";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { TrayReactionBursts } from "./TrayReactionBursts";
import { TrayVideoControls } from "./TrayVideoControls";
import { TrayVideoFrame, TrayVideoPoster } from "./TrayVideoFrame";

const CHROME_HIDE_MS = 2000;

export interface TrayVideoStageProps {
  poster: TrayVideoPosterProps;
  frame: ReturnType<typeof videoFrame>;
  playback: ReturnType<typeof useTrayVideoPlayer>;
  markers: ReadonlyArray<MomentReaction>;
  storyboard: ReadonlyArray<StoryboardTile>;
  bursts: ReadonlyArray<Burst>;
  trackRef: RefObject<ViewType | null>;
  onBurstDone: (key: string) => void;
  onMarker: (cluster: VideoMarkerCluster<MomentReaction>) => void;
  onRetry: () => void;
}

export const TrayVideoStage = ({
  poster,
  frame,
  playback,
  markers,
  storyboard,
  bursts,
  trackRef,
  onBurstDone,
  onMarker,
  onRetry,
}: TrayVideoStageProps) => {
  const videoView = useRef<VideoView>(null);
  const [chromeShownAt, setChromeShownAt] = useState<number | null>(() => Date.now());
  const [firstFrame, setFirstFrame] = useState(false);
  const chromeVisible = (chromeShownAt !== null || !playback.playing) && !playback.failed;

  useEffect(() => {
    if (!playback.playing || chromeShownAt === null) return;

    const timer = setTimeout(() => setChromeShownAt(null), CHROME_HIDE_MS);

    return () => clearTimeout(timer);
  }, [playback.playing, chromeShownAt]);

  const interact = () => setChromeShownAt(Date.now());

  return (
    <TrayVideoFrame frame={frame}>
      <VideoView
        ref={videoView}
        player={playback.player}
        nativeControls={false}
        allowsPictureInPicture
        contentFit="contain"
        onFirstFrameRender={() => setFirstFrame(true)}
        style={StyleSheet.absoluteFill}
      />
      {firstFrame ? null : <TrayVideoPoster {...poster} />}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={poster.title}
        onPress={guardMenuPress(() => {
          if (playback.playing && chromeShownAt !== null) {
            setChromeShownAt(null);
            return;
          }
          interact();
          if (!playback.playing) playback.togglePlay();
        })}
        style={StyleSheet.absoluteFill}
      />
      <TrayReactionBursts bursts={bursts} onDone={onBurstDone} />
      {playback.failed ? (
        <View className="absolute inset-0 items-center justify-center gap-2 bg-black/60 px-6">
          <Text accessibilityRole="alert" className="text-center text-sm text-white">
            {m.mobile_video_load_failed()}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={guardMenuPress(onRetry)}
            hitSlop={8}
            className="min-h-11 justify-center active:opacity-60"
          >
            <Text className="font-medium text-sm text-white">{m.common_actions_retry()}</Text>
          </Pressable>
        </View>
      ) : null}
      {chromeVisible ? (
        <TrayVideoControls
          playback={playback}
          markers={markers}
          storyboard={storyboard}
          trackRef={trackRef}
          onInteract={interact}
          onMarker={(cluster) => {
            interact();
            onMarker(cluster);
          }}
          onFullscreen={() => {
            void videoView.current?.enterFullscreen().catch(() => undefined);
          }}
        />
      ) : null}
    </TrayVideoFrame>
  );
};
