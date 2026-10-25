export interface VoiceMemoSummaryTopicPayload {
  readonly title: string;
  readonly summary: string;
  readonly segmentSeqs: ReadonlyArray<number>;
}

export interface VoiceMemoSummaryItemPayload {
  readonly kind: "note" | "action" | "ask" | "agreement";
  readonly text: string;
  readonly speaker: number | null;
  readonly owner: number | null;
  readonly addressee: number | null;
  readonly segmentSeq: number;
}

export interface VoiceMemoSummaryPayload {
  readonly version: 1;
  readonly headline: string;
  readonly gist: string;
  readonly topics: ReadonlyArray<VoiceMemoSummaryTopicPayload>;
  readonly items: ReadonlyArray<VoiceMemoSummaryItemPayload>;
}
