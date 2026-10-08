export interface VideoCue {
  seq: number;
  startMs: number;
  endMs: number;
  text: string;
}

export type TranscriptState = "ready" | "preparing" | "empty" | "failed" | "error";

export interface VideoMomentReplyTarget {
  postId: string;
  threadRootId: string | null;
  replyId: string | null;
  parentReplyId: string | null;
}

export interface VideoMomentReplySearchParams {
  momentAssetId?: string;
  momentTimeMs?: string;
  momentLabel?: string;
  momentThreadId?: string;
}

export interface VideoUploader {
  memberId: string;
  createdAt: number;
}
