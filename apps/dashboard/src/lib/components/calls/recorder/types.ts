import type { CallLiveItem } from "$lib/components/calls/types";

export type RecorderNoteKind = "decided" | "open" | "lastTime";

export interface RecorderNote {
  readonly id: string;
  readonly kind: RecorderNoteKind;
  readonly title: string;
  readonly atMs: number | null;
}

export interface RecorderSectionStart {
  readonly id: string;
  readonly heading: string | null;
  readonly startMs: number;
}

export interface RecorderSection extends RecorderSectionStart {
  readonly current: boolean;
  readonly items: readonly CallLiveItem[];
  readonly notes: readonly RecorderNote[];
}

export type RecorderVoicesState = "available" | "unavailable";

export type RecorderHearingState = "starting" | "listening" | "notListening" | "paused";
