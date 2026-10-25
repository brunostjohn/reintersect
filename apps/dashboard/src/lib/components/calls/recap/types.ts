import type { VoiceResolution } from "@reintersect/database/zero";
import type { VoiceTarget } from "@reintersect/zero/mutations";
import type { VoiceDisplayState, WhosThisScope } from "$lib/components/persons/types";

export interface SegmentStartRow {
  readonly id: string;
  readonly startMs: number;
  readonly seq: number;
}

export interface MessageStartRow {
  readonly id: string;
  readonly createdAt: number;
}

export type RecapDecisionMode = "make" | "update";

export interface RecapDoItStep {
  readonly index: number;
  readonly text: string;
  readonly atMs: number;
}

export interface RecapDecisionLink {
  readonly title: string;
  readonly href: string;
}

export type RecapDecisionRowModel =
  | ({ readonly state: "open" } & RecapDecisionLink)
  | ({ readonly state: "update"; readonly pending: boolean } & RecapDecisionLink)
  | { readonly state: "make"; readonly pending: boolean };

export interface RecapDecisionRecord {
  readonly id: string;
  readonly titleText: string;
  readonly createdAt: number;
}

export interface RecapVoiceParticipantSource {
  readonly id: string;
  readonly kind: string;
  readonly deviceParticipantId: string | null;
  readonly voiceIndex: number | null;
  readonly voiceResolution: VoiceResolution | null;
  readonly personId: string | null;
  readonly memberId: string | null;
  readonly emailVerifiedAt: number | null;
  readonly enrollsVoice: boolean;
  readonly voiceLabeledAt: number | null;
  readonly person?: { readonly name: string } | null;
}

export interface RecapVoice {
  readonly participantId: string;
  readonly number: number;
  readonly personId: string | null;
  readonly memberId: string | null;
  readonly name: string | null;
  readonly state: VoiceDisplayState;
  readonly clipKey: string | null;
}

export interface RecapSpeakerName {
  readonly target: VoiceTarget;
  readonly number: number | null;
  readonly personId: string | null;
  readonly name: string | null;
  readonly state: VoiceDisplayState;
}

export interface RecapVoiceNames {
  readonly voices: ReadonlyMap<string, RecapSpeakerName>;
  readonly audience: WhosThisScope;
}

export interface RecapVoiceQuote {
  readonly seq: number;
  readonly startMs: number;
  readonly text: string;
}

export type RecapVoiceQuotes =
  | { readonly kind: "ready"; readonly byVoice: ReadonlyMap<string, readonly RecapVoiceQuote[]> }
  | { readonly kind: "error" };

export interface RecapVoicesSection {
  readonly voices: readonly RecapVoice[];
  readonly quotes: RecapVoiceQuotes;
  readonly clips: ReadonlyMap<string, VoiceClipResult | null>;
  readonly audience: WhosThisScope;
}

export type VoiceClipSource =
  | { readonly kind: "audio"; readonly url: string }
  | {
      readonly kind: "range";
      readonly url: string;
      readonly startMs: number;
      readonly endMs: number;
    };

export type VoiceClipResult = VoiceClipSource | { readonly kind: "none" };

export type VoiceClipLoader = (clipKey: string) => Promise<VoiceClipResult>;
