export type VideoPhase =
  | "pending"
  | "uploading"
  | "preparing"
  | "ready"
  | "errored"
  | "unavailable";

export type VideoReactionSource = "overlay_quick" | "overlay_picker" | "marker_panel";

export type VideoReactionEmoji =
  | { kind: "unicode"; value: string }
  | { kind: "image"; name: string; src?: string; srcset?: string; muted: boolean };

export type VideoReactionEmojiResolver = (reactionKey: string) => VideoReactionEmoji;

export interface VideoReactionPickerArgs {
  onSelect: (reactionKey: string) => void;
  close: () => void;
  fullWidth: boolean;
}

export interface VideoTokens {
  playback: string;
  thumbnail: string;
  storyboard: string;
}

export interface MuxVideoSource {
  kind: "mux";
  playbackId: string;
  tokens: VideoTokens;
}

export interface FileVideoSource {
  kind: "file";
  src: string;
}

export type VideoSource = MuxVideoSource | FileVideoSource;

export interface VideoMarker {
  id: string;
  emoji: string;
  timeMs: number;
  actorName: string | undefined;
  actorImage: string | null;
  own: boolean;
}

export interface VideoReactionToggle {
  emoji: string;
  timeMs: number;
  ownReactionId: string | null;
}

export interface VideoCue {
  seq: number;
  startMs: number;
  endMs: number;
  text: string;
}

export interface VideoSeekOptions {
  play?: boolean;
}

export interface VideoProbe {
  durationMs: number | null;
  aspectRatio: string | null;
  posterBlob: Blob | null;
}
