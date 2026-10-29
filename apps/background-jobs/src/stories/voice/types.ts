import type { DateTime, Option } from "effect";
import type {
  SpeakersRelabeledCauseSchema,
  StorySpeakerChangeSchema,
  StorySpeakerCreditSchema,
} from "#stories/jobs/contract";

export type StorySpeakerCredit = "named" | "probable" | "unknown";

export interface StoryEvidenceSpeaker {
  readonly name: string;
  readonly personId: string | null;
  readonly credit: StorySpeakerCredit;
  readonly labeledAt: Option.Option<DateTime.Utc>;
}

export interface SpeakerCreditIssue {
  readonly key: string;
  readonly speaker: StoryEvidenceSpeaker;
}

export interface SpeakerEvidence {
  readonly speakers?: ReadonlyArray<StoryEvidenceSpeaker>;
}

export interface DatedSpeakerEvidence extends SpeakerEvidence {
  readonly at: DateTime.Utc;
}

export interface SpeakerCreditCheck {
  readonly text: string;
  readonly cites: ReadonlyArray<string>;
  readonly evidence: ReadonlyMap<string, SpeakerEvidence>;
}

export type StorySpeakerCreditFact = typeof StorySpeakerCreditSchema.Type;

export type StorySpeakerChange = typeof StorySpeakerChangeSchema.Type;

export type SpeakersRelabeledCause = typeof SpeakersRelabeledCauseSchema.Type;

export type StoryRelabelSourceRef = SpeakersRelabeledCause["sourceRef"];

export interface SessionSpeakerSnapshot {
  readonly key: string;
  readonly credit: StorySpeakerCreditFact;
}

export type VoiceSessionKind = "call" | "memo";

export interface NotifySpeakersRelabeledOptions {
  readonly organizationId: string;
  readonly sourceRef: StoryRelabelSourceRef;
  readonly changes: ReadonlyArray<StorySpeakerChange>;
}
