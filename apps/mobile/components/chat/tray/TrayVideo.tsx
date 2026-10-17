import type { MessageAttachmentView } from "@/components/chat/model/types";
import type { AssetHeaders } from "./trayImageSource";
import type { QuoteMoment, ReplyAtMoment } from "./types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Play, TriangleAlert, VideoOff } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { TrayVideoFrame, TrayVideoPoster } from "./TrayVideoFrame";
import { TrayVideoPlayer } from "./TrayVideoPlayer";
import { videoFrame } from "./trayLayout";
import { isPendingPlayback, useTrayVideoPlayback } from "./trayVideoPlayback";

const ON_MEDIA = "#ffffff";
const PLAY_ICON_SIZE = 22;
const STATUS_ICON_SIZE = 20;

interface VideoStatusProps {
  icon: typeof VideoOff;
  message: string;
  onRetry?: () => void;
}

const VideoStatus = ({ icon: Glyph, message, onRetry }: VideoStatusProps) => (
  <View className="absolute inset-0 items-center justify-center gap-2 bg-black/60 px-6">
    <Glyph size={STATUS_ICON_SIZE} color={ON_MEDIA} />
    <Text accessibilityRole="alert" className="text-center text-sm text-white">
      {message}
    </Text>
    {onRetry === undefined ? null : (
      <Pressable
        accessibilityRole="button"
        onPress={guardMenuPress(onRetry)}
        hitSlop={8}
        className="min-h-11 justify-center active:opacity-60"
      >
        <Text className="font-medium text-sm text-white">{m.common_actions_retry()}</Text>
      </Pressable>
    )}
  </View>
);

type TrayVideoPlaybackState = ReturnType<typeof useTrayVideoPlayback>;

interface TrayVideoOverlayProps {
  armed: boolean;
  playback: TrayVideoPlaybackState;
  title: string;
  downloadable: boolean;
  onArm: () => void;
  onRetry: () => void;
}

const TrayVideoOverlay = ({
  armed,
  playback,
  title,
  downloadable,
  onArm,
  onRetry,
}: TrayVideoOverlayProps) => {
  if (!armed) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={m.mobile_chat_tray_video_play({ fileName: title })}
        disabled={!downloadable}
        onPress={guardMenuPress(onArm)}
        className="absolute inset-0 items-center justify-center active:opacity-80"
      >
        <View className="size-14 items-center justify-center rounded-full bg-black/50">
          <Play size={PLAY_ICON_SIZE} color={ON_MEDIA} fill={ON_MEDIA} />
        </View>
      </Pressable>
    );
  }
  if (playback.unavailable) {
    return <VideoStatus icon={VideoOff} message={m.mobile_video_unavailable()} />;
  }
  if (playback.failed || playback.status === "Errored" || playback.status === "Ready") {
    return (
      <VideoStatus
        icon={TriangleAlert}
        message={
          playback.status === "Errored" && !playback.failed
            ? m.mobile_video_processing_failed()
            : m.mobile_video_load_failed()
        }
        onRetry={onRetry}
      />
    );
  }

  return (
    <View className="absolute inset-0 items-center justify-center gap-2">
      <View className="size-14 items-center justify-center rounded-full bg-black/50">
        <ActivityIndicator color={ON_MEDIA} />
      </View>
      {playback.status !== undefined && isPendingPlayback(playback.status) ? (
        <Text className="text-center text-sm text-white">{m.mobile_video_preparing()}</Text>
      ) : null}
    </View>
  );
};

export interface TrayVideoProps {
  view: MessageAttachmentView;
  messageId: string;
  assetHeaders: AssetHeaders;
  onReplyAtMoment?: ReplyAtMoment;
  onQuoteMoment?: QuoteMoment;
}

export const TrayVideo = ({
  view,
  messageId,
  assetHeaders,
  onReplyAtMoment,
  onQuoteMoment,
}: TrayVideoProps) => {
  const [armed, setArmed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const playback = useTrayVideoPlayback({ fileUploadId: view.fileUploadId, enabled: armed });
  const frame = videoFrame(view);
  const title = view.fileName.trim() || m.video_untitled();
  const retry = () => {
    void playback.refresh().then((refreshed) => {
      if (refreshed) setAttempt((count) => count + 1);
    });
  };

  if (armed && playback.uri !== null) {
    return (
      <TrayVideoPlayer
        key={attempt}
        view={view}
        messageId={messageId}
        assetHeaders={assetHeaders}
        title={title}
        uri={playback.uri}
        storyboardUri={playback.storyboardUri}
        durationMs={playback.durationMs}
        frame={frame}
        onRetry={retry}
        onReplyAtMoment={onReplyAtMoment}
        onQuoteMoment={onQuoteMoment}
      />
    );
  }

  return (
    <TrayVideoFrame frame={frame}>
      <TrayVideoPoster
        view={view}
        messageId={messageId}
        assetHeaders={assetHeaders}
        title={title}
      />
      <TrayVideoOverlay
        armed={armed}
        playback={playback}
        title={title}
        downloadable={view.downloadable}
        onArm={() => setArmed(true)}
        onRetry={retry}
      />
    </TrayVideoFrame>
  );
};
