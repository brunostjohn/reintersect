import type { JSONContent } from "@tiptap/core";

export type CommandCaret = "start" | "end";

export type VoiceRecorderPhase =
  | "requesting"
  | "recording"
  | "paused"
  | "capped"
  | "finishing"
  | "denied"
  | "missing"
  | "failed";

export interface VoiceRecording {
  readonly file: File;
  readonly durationMs: number;
  readonly peaks: ReadonlyArray<number>;
  readonly mimeType: string;
}

export const CONFIRM_DISCARD_MS = 10_000;

export type VoiceDiscardTrigger = "esc" | "button";

export interface VoiceDiscardConfirm {
  readonly keep: () => void;
  readonly discard: () => void;
}

export interface VoiceRecorderControls {
  readonly phase: VoiceRecorderPhase;
  readonly elapsedMs: number;
  readonly level: () => number;
  readonly pause: () => void;
  readonly resume: () => void;
  readonly retry: () => void;
}

export type ChatAttachmentKind = "image" | "video" | "file" | "longText" | "voice";

export type ChatAttachmentStatus = "queued" | "uploading" | "uploaded" | "failed";

export interface ChatUploadSource {
  readonly localId: string;
  readonly kind: ChatAttachmentKind;
  readonly file: File;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSize: number;
  readonly previewUrl?: string;
  readonly excerpt?: string;
  readonly lineCount?: number;
  readonly voice?: Omit<VoiceRecording, "file">;
}

export interface ChatComposerAttachment extends ChatUploadSource {
  readonly posterUrl?: string;
  readonly durationMs?: number;
  readonly status: ChatAttachmentStatus;
  readonly progress: number | null;
  readonly node?: JSONContent;
}

export interface ChatFileUploadRequest {
  readonly file: File;
  readonly abortSignal: AbortSignal;
  readonly onProgress: (progress: number) => void;
}

export type ChatFileUpload = (request: ChatFileUploadRequest) => Promise<{ readonly id: string }>;
