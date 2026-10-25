import type { PersonKind, VoiceMemoStatus, VoiceResolution } from "@reintersect/database/zero";
import type {
  ExternalPromiseSource,
  PersonPromiseView,
  VoiceDisplayState,
} from "$lib/components/persons/types";

export interface VoiceMemoUserSource {
  readonly name?: string | null;
  readonly firstName?: string | null;
  readonly lastName?: string | null;
  readonly image?: string | null;
  readonly imageTransformedAt?: number | null;
}

export interface VoiceMemoPersonSource {
  readonly id: string;
  readonly mergedIntoId?: string | null;
  readonly name: string;
  readonly kind: PersonKind;
  readonly memberId: string | null;
  readonly member?: { readonly user?: VoiceMemoUserSource | null } | null;
}

export interface VoiceMemoSpeakerSource {
  readonly id: string;
  readonly index: number;
  readonly personId: string | null;
  readonly resolution: VoiceResolution;
  readonly person?: VoiceMemoPersonSource | null;
}

export interface VoiceMemoSegmentSource {
  readonly id: string;
  readonly seq: number;
  readonly speakerId: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
}

export interface VoiceMemoPromiseSource extends ExternalPromiseSource {
  readonly sourceKey: string;
}

export interface VoiceMemoSource {
  readonly id: string;
  readonly fileUploadId: string;
  readonly senderMemberId: string;
  readonly durationMs: number;
  readonly status: VoiceMemoStatus;
  readonly summary: unknown;
  readonly speakers: ReadonlyArray<VoiceMemoSpeakerSource>;
  readonly segments: ReadonlyArray<VoiceMemoSegmentSource>;
  readonly topicEvents?: unknown;
  readonly promises?: ReadonlyArray<VoiceMemoPromiseSource> | undefined;
}

export type VoiceMemoPhase = "pending" | "ready" | "failed";

export interface VoiceSpeakerView {
  readonly id: string;
  readonly number: number;
  readonly state: VoiceDisplayState;
  readonly personId: string | null;
  readonly memberId: string | null;
  readonly name: string | null;
  readonly external: boolean;
  readonly isSender: boolean;
  readonly user: VoiceMemoUserSource | null;
}

export interface VoiceLineView {
  readonly seq: number;
  readonly startMs: number;
  readonly text: string;
  readonly speaker: VoiceSpeakerView | undefined;
}

export interface VoiceWindow {
  readonly fromMs: number;
  readonly toMs: number;
}

export interface VoiceItemView {
  readonly key: string;
  readonly kind: "action" | "ask";
  readonly text: string;
  readonly person: VoiceSpeakerView | undefined;
  readonly atMs: number | null;
  readonly window: VoiceWindow | null;
  readonly promise: PersonPromiseView | null;
}

export interface VoiceTopicLinkView {
  readonly postId: string;
  readonly title: string;
}

export interface VoiceMemoView {
  readonly memoId: string | null;
  readonly senderMemberId: string | null;
  readonly phase: VoiceMemoPhase;
  readonly headline: string | null;
  readonly gist: string | null;
  readonly speakers: ReadonlyArray<VoiceSpeakerView>;
  readonly showSpeakers: boolean;
  readonly lines: ReadonlyArray<VoiceLineView>;
  readonly items: ReadonlyArray<VoiceItemView>;
  readonly topics: ReadonlyArray<VoiceTopicLinkView>;
}
