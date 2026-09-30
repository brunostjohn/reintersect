export interface TranscriptSegment {
  readonly seq: number;
  readonly participantId: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
}

export interface TranscriptTurn<Segment extends TranscriptSegment> {
  readonly participantId: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly segments: readonly Segment[];
}

export interface TranscriptLine {
  readonly name: string;
  readonly startMs: number;
  readonly seq: number;
  readonly text: string;
}
