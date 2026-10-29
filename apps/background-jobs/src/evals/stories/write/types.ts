import type { CorpusCall, CorpusCallVoice, StoriesCorpus } from "#evals/stories/corpus/types";
import type { WriterFixture } from "#evals/stories/write/fixtures";
import type { StoryEvidenceEntry } from "#stories/write/types";

export interface VoiceWriterCheck {
  readonly id: string;
  readonly passed: boolean;
  readonly detail: string;
}

export interface MeetingTarget {
  readonly call: CorpusCall;
  readonly voice: CorpusCallVoice;
}

export interface MeetingFixture extends MeetingTarget {
  readonly fixture: WriterFixture;
  readonly entry: StoryEvidenceEntry;
}

export interface RelabelCheckOptions {
  readonly corpus: StoriesCorpus;
  readonly found: MeetingFixture;
}
