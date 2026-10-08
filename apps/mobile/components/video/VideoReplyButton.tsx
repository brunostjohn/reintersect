import type { VideoPlayer } from "expo-video";
import type { VideoMomentReplyTarget } from "./types";
import { m } from "@reintersect/copy/messages";
import { formatVideoTimestamp } from "@reintersect/effect/schema";
import { Button, Text } from "@reintersect/ui-react-native";
import { useRouter } from "expo-router";
import { Reply } from "lucide-react-native";
import { useIsPreviousRoute } from "@/components/media/previousRoute";
import { Icon } from "@/components/native/Icon";
import { captureMobileEvent } from "@/lib/analytics";
import { haptics } from "@/lib/haptics";
import { videoMomentReplyHref } from "./videoMomentReply";

const MS_PER_SECOND = 1000;
const CONVERSATION_ROUTE = "conversation/[id]";

export interface VideoReplyButtonProps {
  player: VideoPlayer;
  fileUploadId: string;
  label: string;
  target: VideoMomentReplyTarget;
  currentTimeMs: number;
}

export const VideoReplyButton = ({
  player,
  fileUploadId,
  label,
  target,
  currentTimeMs,
}: VideoReplyButtonProps) => {
  const router = useRouter();
  const isPreviousRoute = useIsPreviousRoute();
  const time = formatVideoTimestamp(currentTimeMs);

  const reply = () => {
    const playheadMs = Math.round(player.currentTime * MS_PER_SECOND);
    const timeMs = Number.isFinite(playheadMs) ? Math.max(playheadMs, 0) : currentTimeMs;
    const href = videoMomentReplyHref({ target, moment: { assetId: fileUploadId, timeMs, label } });

    player.pause();
    haptics.tap();
    captureMobileEvent("video_moment_reply_started", {
      file_upload_id: fileUploadId,
      post_id: target.postId,
      target: target.threadRootId === null ? "post_composer" : "thread_composer",
      time_ms: timeMs,
      source: "overlay",
    });

    if (isPreviousRoute({ name: CONVERSATION_ROUTE, id: target.postId })) {
      router.dismissTo(href);
      return;
    }
    router.push(href);
  };

  return (
    <Button variant="secondary" size="sm" onPress={reply} className="self-start">
      <Icon icon={Reply} size={16} tone="label" />
      <Text>{m.video_transcript_row_reply_at({ time })}</Text>
    </Button>
  );
};
