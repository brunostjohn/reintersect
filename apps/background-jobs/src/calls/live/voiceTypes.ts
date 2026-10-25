import type { CallVoiceTrackWire } from "@reintersect/effect/schema/callLive";
import type { SpeakerDiarization, VoiceModelVersion } from "@reintersect/effect/services";
import type { Embedding, TranscriptWord, VoiceCandidate } from "@reintersect/voice";
import type { Deferred, Effect, HashMap, Option, Stream } from "effect";
import type { LiveSegmentDraft } from "./types";
import type { makeVoiceGenerations } from "./voiceGenerations";

export interface TimedFrame {
  readonly atMs: number;
  readonly wallMs: number;
  readonly pcm: Int16Array;
}

export interface PcmSpool {
  readonly write: (frame: TimedFrame) => Effect.Effect<void>;
  readonly cut: Effect.Effect<void>;
}

export interface SpeakerPerson {
  readonly personId: string;
  readonly name: string;
  readonly memberId: string | null;
}

export interface CandidatePool {
  readonly persons: HashMap.HashMap<string, SpeakerPerson>;
  readonly candidates: ReadonlyArray<VoiceCandidate>;
}

export interface WidenCandidatesOptions {
  readonly model: VoiceModelVersion;
  readonly embedding: Embedding;
}

export interface SpeakerCandidates {
  readonly forModel: (model: VoiceModelVersion) => Effect.Effect<CandidatePool>;
  readonly widen: (options: WidenCandidatesOptions) => Effect.Effect<CandidatePool>;
  readonly refresh: Effect.Effect<void>;
}

export interface RegisterDeviceOptions {
  readonly deviceIdentity: string;
  readonly roomDevice: boolean;
}

export interface TrackModes {
  readonly register: (options: RegisterDeviceOptions) => Effect.Effect<void>;
  readonly secondVoice: (deviceIdentity: string) => Effect.Effect<void>;
  readonly leave: (deviceIdentity: string) => Effect.Effect<void>;
  readonly isMulti: (deviceIdentity: string) => Effect.Effect<boolean>;
  readonly becameMulti: (deviceIdentity: string) => Effect.Effect<void>;
  readonly snapshot: Effect.Effect<ReadonlyArray<CallVoiceTrackWire>>;
  readonly changes: Stream.Stream<ReadonlyArray<CallVoiceTrackWire>>;
}

export type VoiceOwner =
  | { readonly kind: "member"; readonly memberId: string }
  | { readonly kind: "guest"; readonly personId: string };

export interface PersonalWordsRecord {
  readonly trackSid: string;
  readonly personId: string | null;
  readonly words: ReadonlyArray<TranscriptWord>;
}

export interface SpokenRun {
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
}

export interface PersonalWords {
  readonly record: (options: PersonalWordsRecord) => Effect.Effect<void>;
  readonly forget: (trackSid: string) => Effect.Effect<void>;
  readonly echoes: (run: SpokenRun) => Effect.Effect<boolean>;
  readonly speakingNow: (atMs: number) => Effect.Effect<ReadonlySet<string>>;
}

export interface VoiceDevice {
  readonly participantId: string;
  readonly identity: string;
}

export interface VoiceSlot {
  readonly device: VoiceDevice;
  readonly voiceIndex: number;
}

export interface VoiceSpeaker {
  readonly participantId: string;
  readonly participantIdentity: string;
  readonly name: string;
  readonly memberId: string | null;
}

export interface ObserveVoiceOptions extends VoiceSlot {
  readonly embedding: Embedding;
  readonly cleanSpeechMs: number;
  readonly atMs: number;
  readonly model: VoiceModelVersion;
}

export interface MeetingSpeakers {
  readonly voiceFor: (slot: VoiceSlot) => Effect.Effect<Option.Option<VoiceSpeaker>>;
  readonly known: (slot: VoiceSlot) => Effect.Effect<Option.Option<VoiceSpeaker>>;
  readonly observe: (options: ObserveVoiceOptions) => Effect.Effect<void>;
}

export type VoiceGenerations = Effect.Effect.Success<ReturnType<typeof makeVoiceGenerations>>;

export interface MeetingVoices {
  readonly enabled: boolean;
  readonly evalCapture: boolean;
  readonly organizationId: string;
  readonly callId: string;
  readonly timelineOriginMs: number;
  readonly modes: TrackModes;
  readonly words: PersonalWords;
  readonly speakers: MeetingSpeakers;
  readonly candidates: SpeakerCandidates;
  readonly generations: VoiceGenerations;
}

export interface TrackVoice {
  readonly audio: (audio: Stream.Stream<TimedFrame>) => Stream.Stream<TimedFrame>;
  readonly onResult: (draft: LiveSegmentDraft) => Effect.Effect<void>;
  readonly during: (
    ended: Deferred.Deferred<void>,
  ) => Effect.Effect<void, never, SpeakerDiarization>;
  readonly cut: Effect.Effect<void>;
}
