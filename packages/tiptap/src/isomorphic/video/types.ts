export interface VideoOptions {
  contexts?: Map<unknown, unknown>;
}

export interface VideoMomentOptions {
  contexts?: Map<unknown, unknown>;
}

export interface VideoPlaceholderOptions {
  HTMLAttributes: Record<string, unknown>;
}

export interface SetVideoPlaceholderAttrs {
  id: string;
  title: string;
  type: string;
  size: number;
  durationMs: number | null;
  aspectRatio: string | null;
  previewUrl: string;
}
