import type { RecapChatMessage, RecapTranscriptSegment } from "./types";

export const RECAP_TRANSCRIPT_ROW_PX = 40;

export const RECAP_CHAT_ROW_PX = 60;

export const recapSegmentKey = (segment: Pick<RecapTranscriptSegment, "seq">) =>
  String(segment.seq);

export const recapMessageKey = (message: Pick<RecapChatMessage, "id">) => message.id;
