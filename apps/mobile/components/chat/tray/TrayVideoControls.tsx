import type { LucideIcon } from "lucide-react-native";
import type { RefObject } from "react";
import type { NativeMenuItem } from "@/components/native/types";
import type { StoryboardTile } from "./storyboard";
import type { TrackFrame } from "./TrayVideoMarkers";
import type { MomentReaction } from "./useTrayMomentReactions";
import type { useTrayVideoPlayer } from "./useTrayVideoPlayer";
import type { VideoMarkerCluster } from "./videoMarkers";
import { m } from "@reintersect/copy/messages";
import { Ellipsis, Maximize, Pause, Play, Volume2, VolumeX } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { GlassSurface } from "@/components/GlassButton";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { TrayScrubPreview } from "./TrayScrubPreview";
import { TrayVideoMarkers } from "./TrayVideoMarkers";
import { TrayVideoScrubber } from "./TrayVideoScrubber";

const PLAYBACK_RATES = [1, 1.25, 1.5, 2];
const CONTROL_ICON_SIZE = 24;
const SCRUBBER_RADIUS = 20;
const CONTROLS_RADIUS = 26;
const SCRUBBER_INSET = 6;
const MARKER_LIFT = 26;
const SCRUBBER_HEIGHT = 40;

type TrayVideoPlayback = ReturnType<typeof useTrayVideoPlayer>;

interface ControlButtonProps {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
}

const ControlButton = ({ icon, label, onPress }: ControlButtonProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    onPress={guardMenuPress(onPress)}
    className="size-11 items-center justify-center rounded-full active:bg-muted/60"
  >
    <Icon icon={icon} size={CONTROL_ICON_SIZE} tone="label" />
  </Pressable>
);

const moreItems = (playback: TrayVideoPlayback): ReadonlyArray<NativeMenuItem> => [
  {
    label: m.video_controls_speed(),
    inline: true,
    submenu: PLAYBACK_RATES.map((rate) => ({
      label: m.video_controls_speed_rate({ rate: String(rate) }),
      checked: playback.rate === rate,
      onPress: () => playback.setRate(rate),
    })),
  },
  ...(playback.subtitles.length === 0
    ? []
    : [
        {
          label: m.video_controls_captions(),
          inline: true,
          submenu: [
            {
              label: m.video_controls_captions_off(),
              checked: playback.subtitle === null,
              onPress: () => playback.setSubtitle(null),
            },
            ...playback.subtitles.map((track) => ({
              label: track.label,
              checked: playback.subtitle?.language === track.language,
              onPress: () => playback.setSubtitle(track),
            })),
          ],
        },
      ]),
];

export interface TrayVideoControlsProps {
  playback: TrayVideoPlayback;
  markers: ReadonlyArray<MomentReaction>;
  storyboard: ReadonlyArray<StoryboardTile>;
  trackRef: RefObject<View | null>;
  onInteract: () => void;
  onMarker: (cluster: VideoMarkerCluster<MomentReaction>) => void;
  onFullscreen: () => void;
}

export const TrayVideoControls = ({
  playback,
  markers,
  storyboard,
  trackRef,
  onInteract,
  onMarker,
  onFullscreen,
}: TrayVideoControlsProps) => {
  const [track, setTrack] = useState<TrackFrame | null>(null);
  const [scrubMs, setScrubMs] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const scrubFraction =
    scrubMs === null || playback.durationMs <= 0 ? 0 : scrubMs / playback.durationMs;
  const act = (action: () => void) => () => {
    onInteract();
    action();
  };

  return (
    <View pointerEvents="box-none" className="absolute inset-x-2.5 bottom-2.5 gap-1.5">
      <View
        pointerEvents="box-none"
        onLayout={({ nativeEvent: { layout } }) => setWidth(layout.width)}
      >
        <GlassSurface radius={SCRUBBER_RADIUS} className="px-1.5">
          <TrayVideoScrubber
            currentTimeMs={playback.currentTimeMs}
            durationMs={playback.durationMs}
            scrubMs={scrubMs}
            trackRef={trackRef}
            onScrub={(timeMs) => {
              onInteract();
              setScrubMs(timeMs);
            }}
            onSeek={playback.seek}
            onTrackLayout={setTrack}
          />
        </GlassSurface>
        {track === null ? null : (
          <TrayVideoMarkers
            markers={markers}
            durationMs={playback.durationMs}
            track={{ x: track.x + SCRUBBER_INSET, width: track.width }}
            bottom={MARKER_LIFT}
            onSelect={onMarker}
          />
        )}
        {scrubMs !== null && track !== null ? (
          <TrayScrubPreview
            tiles={storyboard}
            timeMs={scrubMs}
            centreX={track.x + SCRUBBER_INSET + scrubFraction * track.width}
            containerWidth={width}
            bottom={SCRUBBER_HEIGHT}
          />
        ) : null}
      </View>
      <GlassSurface radius={CONTROLS_RADIUS} className="flex-row items-center p-1">
        <ControlButton
          icon={playback.playing ? Pause : Play}
          label={playback.playing ? m.video_controls_pause() : m.video_controls_play()}
          onPress={act(playback.togglePlay)}
        />
        <ControlButton
          icon={playback.muted ? VolumeX : Volume2}
          label={playback.muted ? m.video_controls_unmute() : m.video_controls_mute()}
          onPress={act(playback.toggleMute)}
        />
        <View className="flex-1" />
        <NativeDropdown items={moreItems(playback)}>
          <View
            accessibilityRole="button"
            accessibilityLabel={m.video_controls_more()}
            className="size-11 items-center justify-center rounded-full"
          >
            <Icon icon={Ellipsis} size={CONTROL_ICON_SIZE} tone="label" />
          </View>
        </NativeDropdown>
        <ControlButton
          icon={Maximize}
          label={m.video_controls_fullscreen()}
          onPress={act(onFullscreen)}
        />
      </GlassSurface>
    </View>
  );
};
