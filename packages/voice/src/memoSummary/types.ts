import type { VoiceTranscriptLine } from "#types";

export interface MemoSummarySpeaker {
  readonly index: number;
  readonly name: string;
  readonly external: boolean;
  readonly isSender: boolean;
}

export interface MemoSummaryLine extends VoiceTranscriptLine {
  readonly seq: number;
}

export type MemoSummaryOpenKind = "ask" | "promise";

export interface MemoSummaryOpenItem {
  readonly handle: string;
  readonly speakerIndex: number;
  readonly kind: MemoSummaryOpenKind;
  readonly text: string;
}

export interface MemoSummaryPromptOptions {
  readonly speakers: ReadonlyArray<MemoSummarySpeaker>;
  readonly lines: ReadonlyArray<MemoSummaryLine>;
  readonly circleName: string | null;
  readonly audience?: ReadonlyArray<string>;
  readonly open?: ReadonlyArray<MemoSummaryOpenItem>;
}
