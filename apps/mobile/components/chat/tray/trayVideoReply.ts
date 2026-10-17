import { captureMobileEvent } from "@/lib/analytics";

export type MomentReplySource = "overlay" | "transcript_quote" | "transcript_reply";

interface MomentReplyCapture {
  readonly fileUploadId: string;
  readonly messageId: string;
  readonly timeMs: number;
  readonly source: MomentReplySource;
}

export const captureMomentReply = ({
  fileUploadId,
  messageId,
  timeMs,
  source,
}: MomentReplyCapture) =>
  captureMobileEvent("video_moment_reply_started", {
    file_upload_id: fileUploadId,
    message_id: messageId,
    target: "chat_composer",
    time_ms: timeMs,
    source,
  });
