import type { MessageAttachmentView } from "@/components/chat/model/types";
import type { VideoCue } from "@/components/video/types";
import type { MomentPeriod } from "./momentPanel";
import type { MomentOrigin } from "./TrayMomentBar";
import type { AssetHeaders } from "./trayImageSource";
import type { videoFrame } from "./trayLayout";
import type { MomentReplySource } from "./trayVideoReply";
import type { QuoteMoment, ReplyAtMoment } from "./types";
import type { MomentReactionSource } from "./useTrayMomentReactions";
import { useQuery as useZeroQuery } from "@reintersect/database/zero/react";
import { videoMomentLabel } from "@reintersect/tiptap/isomorphic";
import { queries } from "@reintersect/zero";
import { useRef, useState } from "react";
import { View } from "react-native";
import { momentPeriod } from "./momentPanel";
import { TrayEmojiDrops } from "./TrayEmojiDrops";
import { TrayMomentBar } from "./TrayMomentBar";
import { TrayMomentPanel } from "./TrayMomentPanel";
import { TrayVideoStage } from "./TrayVideoStage";
import { TrayVideoTranscript } from "./TrayVideoTranscript";
import { captureMomentReply } from "./trayVideoReply";
import { useEmojiDrops } from "./useEmojiDrops";
import { useReactionBursts } from "./useReactionBursts";
import { useStoryboard } from "./useStoryboard";
import { useTrayMomentReactions } from "./useTrayMomentReactions";
import { useTrayVideoPlayer } from "./useTrayVideoPlayer";

export interface TrayVideoPlayerProps {
  view: MessageAttachmentView;
  messageId: string;
  assetHeaders: AssetHeaders;
  title: string;
  uri: string;
  storyboardUri: string | null;
  durationMs: number | null;
  frame: ReturnType<typeof videoFrame>;
  onRetry: () => void;
  onReplyAtMoment?: ReplyAtMoment;
  onQuoteMoment?: QuoteMoment;
}

export const TrayVideoPlayer = ({
  view,
  messageId,
  assetHeaders,
  title,
  uri,
  storyboardUri,
  durationMs,
  frame,
  onRetry,
  onReplyAtMoment,
  onQuoteMoment,
}: TrayVideoPlayerProps) => {
  const { fileUploadId } = view;
  const [streamUri] = useState(uri);
  const [storyboardSource] = useState(storyboardUri);
  const playback = useTrayVideoPlayer({ fileUploadId, uri: streamUri, durationMs });
  const moments = useTrayMomentReactions(fileUploadId);
  const storyboard = useStoryboard(storyboardSource);
  const [asset] = useZeroQuery(queries.videoAssets.byFileUploadId({ fileUploadId }));
  const column = useRef<View>(null);
  const track = useRef<View>(null);
  const drops = useEmojiDrops({ columnRef: column, trackRef: track });
  const bursts = useReactionBursts({
    markers: moments.markers,
    currentTimeMs: playback.currentTimeMs,
    playing: playback.playing,
  });
  const [period, setPeriod] = useState<MomentPeriod | null>(null);
  const paused = !(playback.playing || playback.ended) && playback.currentTimeMs > 0;
  const label = videoMomentLabel(title);

  const react = (emoji: string, source: MomentReactionSource, origin?: MomentOrigin) => {
    const action = moments.toggle({ emoji, timeMs: playback.currentTimeMs, source });

    if (action !== "add") return;
    bursts.fire(emoji);
    if (origin === undefined || playback.durationMs <= 0) return;
    drops.drop({ emoji, ...origin, fraction: playback.currentTimeMs / playback.durationMs });
  };

  const replyAt = (timeMs: number, source: MomentReplySource) => {
    if (onReplyAtMoment === undefined) return;
    playback.pause();
    onReplyAtMoment({ assetId: fileUploadId, timeMs: Math.round(timeMs), label });
    captureMomentReply({ fileUploadId, messageId, timeMs: Math.round(timeMs), source });
  };

  const quote = (cue: VideoCue) => {
    if (onQuoteMoment === undefined) return;
    playback.pause();
    onQuoteMoment({ assetId: fileUploadId, timeMs: cue.startMs, label, text: cue.text });
    captureMomentReply({
      fileUploadId,
      messageId,
      timeMs: cue.startMs,
      source: "transcript_quote",
    });
  };

  return (
    <View ref={column} className="w-full gap-2" style={{ maxWidth: frame.maxWidth }}>
      <TrayVideoStage
        poster={{ view, messageId, assetHeaders, title }}
        frame={frame}
        playback={playback}
        markers={moments.markers}
        storyboard={storyboard}
        bursts={bursts.bursts}
        trackRef={track}
        onBurstDone={bursts.remove}
        onMarker={(cluster) => setPeriod(momentPeriod(cluster, playback.durationMs))}
        onRetry={onRetry}
      />
      {paused ? (
        <TrayMomentBar
          timeMs={playback.currentTimeMs}
          activeEmojis={moments.activeEmojis(playback.currentTimeMs)}
          disabled={moments.pending}
          onReact={react}
          onReplyAt={
            onReplyAtMoment === undefined
              ? undefined
              : () => replyAt(playback.currentTimeMs, "overlay")
          }
        />
      ) : null}
      {asset?.transcriptStatus === "Ready" ? (
        <TrayVideoTranscript
          fileUploadId={fileUploadId}
          durationMs={durationMs ?? asset.durationMs ?? null}
          currentTimeMs={playback.currentTimeMs}
          onSeek={(timeMs) => {
            playback.seek(timeMs);
            playback.play();
          }}
          onQuote={onQuoteMoment === undefined ? undefined : quote}
          onReply={
            onReplyAtMoment === undefined
              ? undefined
              : (cue) => replyAt(cue.startMs, "transcript_reply")
          }
        />
      ) : null}
      <TrayMomentPanel
        period={period}
        markers={moments.markers}
        disabled={moments.pending}
        onToggle={(emoji, timeMs) => {
          if (moments.toggle({ emoji, timeMs, source: "marker_panel" }) === "add") {
            bursts.fire(emoji);
          }
        }}
        onClose={() => setPeriod(null)}
      />
      <TrayEmojiDrops drops={drops.drops} onDone={drops.remove} />
    </View>
  );
};
