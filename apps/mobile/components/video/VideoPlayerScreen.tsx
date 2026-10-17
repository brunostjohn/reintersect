import type { TranscriptState, VideoCue } from "./types";
import type { VideoTranscriptItem } from "./videoTranscriptItems";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { parseAspectRatio, videoMomentLabel } from "@reintersect/tiptap/isomorphic";
import { Text } from "@reintersect/ui-react-native";
import { Match } from "effect";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ListSectionHeader } from "@/components/native/ListSection";
import { useSettledHeaderHeight } from "@/hooks/useSettledHeaderHeight";
import { captureMobileEvent } from "@/lib/analytics";
import { haptics } from "@/lib/haptics";
import { useVideoOrigin } from "./useVideoOrigin";
import { VideoDetails } from "./VideoDetails";
import { VideoMomentReactions } from "./VideoMomentReactions";
import { VideoReplyButton } from "./VideoReplyButton";
import { TranscriptRow, TranscriptStateMessage } from "./VideoTranscript";
import { isVideoMomentLabel } from "./videoMomentReply";
import { activeCueSeq, videoTranscriptItems } from "./videoTranscriptItems";

const MS_PER_SECOND = 1000;
const TIME_UPDATE_INTERVAL_SECONDS = 0.5;
const MAX_PLAYER_HEIGHT_RATIO = 0.6;
const BOTTOM_PADDING = 24;
const FILL = { flex: 1 };
const CUE_ESTIMATE = 44;
const SECTION_HEADER_ESTIMATE = 64;

const itemKind = (item: VideoTranscriptItem) => item.kind;

const itemEstimate = (item: VideoTranscriptItem) =>
  item.kind === "header" ? SECTION_HEADER_ESTIMATE : undefined;

export interface VideoPlayerScreenProps {
  fileUploadId: string;
  uri: string;
  startMs: number;
  durationMs: number | null;
  aspectRatio: string | null;
  cues: readonly VideoCue[];
  transcriptState: TranscriptState;
  onTranscriptRetry: () => void;
  onPlaybackRetry: () => void;
}

export const VideoPlayerScreen = ({
  fileUploadId,
  uri,
  startMs,
  durationMs,
  aspectRatio,
  cues,
  transcriptState,
  onTranscriptRetry,
  onPlaybackRetry,
}: VideoPlayerScreenProps) => {
  const headerHeight = useSettledHeaderHeight();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { upload, target } = useVideoOrigin(fileUploadId);
  const played = useRef(false);
  const transcriptOpened = useRef(false);
  const [playerError, setPlayerError] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(startMs);
  const [transcriptOpen, setTranscriptOpen] = useState(true);
  const label = upload ? videoMomentLabel(upload.fileName) : null;
  const activeSeq = activeCueSeq(cues, currentTimeMs);
  const items = useMemo(
    () => videoTranscriptItems({ state: transcriptState, cues, open: transcriptOpen }),
    [transcriptState, cues, transcriptOpen],
  );
  const rowContext = useMemo(() => ({ activeSeq, transcriptOpen }), [activeSeq, transcriptOpen]);

  useEffect(() => {
    if (transcriptState !== "ready" || transcriptOpened.current) return;
    transcriptOpened.current = true;
    captureMobileEvent("video_transcript_opened", {
      file_upload_id: fileUploadId,
      video_surface: "other",
      cue_count: cues.length,
    });
  }, [transcriptState, fileUploadId, cues.length]);

  const player = useVideoPlayer({ uri, contentType: "hls" }, (video) => {
    video.timeUpdateEventInterval = TIME_UPDATE_INTERVAL_SECONDS;
    video.addListener("timeUpdate", ({ currentTime }) =>
      setCurrentTimeMs(Math.floor(currentTime * MS_PER_SECOND)),
    );
    video.addListener("sourceLoad", () => {
      video.currentTime = startMs / MS_PER_SECOND;
      video.play();
    });
    video.addListener("playingChange", ({ isPlaying }) => {
      if (!isPlaying || played.current) return;
      played.current = true;
      captureMobileEvent("video_played", {
        file_upload_id: fileUploadId,
        video_surface: "other",
        start_source: startMs > 0 ? "permalink" : "controls",
        duration_ms: durationMs,
      });
    });
    video.addListener("statusChange", ({ status }) => {
      if (status === "error") setPlayerError(true);
    });
  });

  const seek = (timeMs: number) => {
    haptics.select();
    player.currentTime = timeMs / MS_PER_SECOND;
    setCurrentTimeMs(timeMs);
    player.play();
  };

  return (
    <View className="flex-1">
      <View style={{ paddingTop: headerHeight }}>
        <VideoView
          player={player}
          nativeControls
          allowsPictureInPicture
          contentFit="contain"
          style={{
            aspectRatio: parseAspectRatio(aspectRatio),
            backgroundColor: "black",
            maxHeight: height * MAX_PLAYER_HEIGHT_RATIO,
            width: "100%",
          }}
        />
      </View>
      <LegendList
        style={FILL}
        data={items}
        extraData={rowContext}
        keyExtractor={(item) => item.key}
        getItemType={itemKind}
        getEstimatedItemSize={itemEstimate}
        estimatedItemSize={CUE_ESTIMATE}
        recycleItems
        contentContainerStyle={{ paddingBottom: insets.bottom + BOTTOM_PADDING }}
        ListHeaderComponent={
          <>
            {playerError ? (
              <View className="flex-row items-center gap-3 px-4 pt-3">
                <Text accessibilityRole="alert" className="flex-1 text-destructive text-subhead">
                  {m.mobile_video_load_failed()}
                </Text>
                <Pressable
                  onPress={onPlaybackRetry}
                  accessibilityRole="button"
                  hitSlop={8}
                  className="min-h-11 justify-center active:opacity-50"
                >
                  <Text className="font-medium text-body text-foreground">
                    {m.common_actions_retry()}
                  </Text>
                </Pressable>
              </View>
            ) : null}
            <VideoDetails
              title={label || m.video_untitled()}
              uploader={upload ? { memberId: upload.memberId, createdAt: upload.createdAt } : null}
            />
            {target && label !== null && isVideoMomentLabel(label) ? (
              <View className="px-4 pt-4">
                <VideoReplyButton
                  player={player}
                  fileUploadId={fileUploadId}
                  label={label}
                  target={target}
                  currentTimeMs={currentTimeMs}
                />
              </View>
            ) : null}
            <VideoMomentReactions fileUploadId={fileUploadId} timeMs={currentTimeMs} />
          </>
        }
        renderItem={({ item }) =>
          Match.value(item).pipe(
            Match.discriminatorsExhaustive("kind")({
              header: () => (
                <ListSectionHeader
                  title={m.mobile_video_transcript()}
                  open={transcriptOpen}
                  onToggle={() => setTranscriptOpen((current) => !current)}
                />
              ),
              state: ({ state }) => (
                <TranscriptStateMessage state={state} onRetry={onTranscriptRetry} />
              ),
              cue: ({ cue }) => (
                <TranscriptRow cue={cue} active={cue.seq === activeSeq} onSeek={seek} />
              ),
            }),
          )
        }
      />
    </View>
  );
};
