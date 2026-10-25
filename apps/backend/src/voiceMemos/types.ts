export type VoiceMemoHost =
  | { readonly kind: "comment"; readonly id: string; readonly teamId: string }
  | { readonly kind: "message"; readonly id: string };

export interface RecordedVoiceMemo {
  readonly id: string;
  readonly fileUploadId: string;
  readonly durationMs: number;
}
