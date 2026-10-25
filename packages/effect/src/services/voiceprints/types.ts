import type { Embedding, VoiceChannel, VoiceprintSourceKind } from "@reintersect/voice";

export type SpeakerClipOwner =
  | { readonly callParticipantId: string }
  | { readonly memoSpeakerId: string };

export interface VoiceModelVersion {
  readonly model: string;
  readonly modelVersion: string;
}

export interface InsertVoiceprintOptions extends VoiceModelVersion {
  readonly organizationId: string;
  readonly personId: string;
  readonly embedding: Embedding;
  readonly speechMs: number;
  readonly channel: VoiceChannel;
  readonly source: VoiceprintSourceKind;
  readonly callId?: string | null;
  readonly voiceMemoId?: string | null;
  readonly clipKey: string;
  readonly clipStartMs: number;
  readonly clipEndMs: number;
  readonly quality: number;
}

export interface LoadCandidatesOptions extends VoiceModelVersion {
  readonly organizationId: string;
  readonly personIds?: ReadonlyArray<string>;
}

export interface SearchWorkspaceOptions extends VoiceModelVersion {
  readonly organizationId: string;
  readonly embedding: Embedding;
  readonly limit: number;
}

export interface VoiceprintMatch {
  readonly personId: string;
  readonly similarity: number;
}

export interface EnforceCapsOptions extends VoiceModelVersion {
  readonly personId: string;
}

export interface CountForPersonOptions extends VoiceModelVersion {
  readonly personId: string;
}

export interface PutClipOptions {
  readonly organizationId: string;
  readonly pcm: Int16Array;
}

export interface InsertSpeakerClipOptions extends VoiceModelVersion {
  readonly organizationId: string;
  readonly owner: SpeakerClipOwner;
  readonly clipKey: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly speechMs: number;
  readonly embedding: Embedding | null;
}

export interface SpeakerClip extends VoiceModelVersion {
  readonly id: string;
  readonly organizationId: string;
  readonly clipKey: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly speechMs: number;
  readonly embedding: Embedding | null;
  readonly createdAtMs: number;
}

export interface PromoteSpeakerClipsOptions {
  readonly organizationId: string;
  readonly owner: SpeakerClipOwner;
  readonly personId: string;
  readonly source: Extract<VoiceprintSourceKind, "label">;
}

export interface StoredClip {
  readonly organizationId: string;
  readonly clipKey: string;
}
