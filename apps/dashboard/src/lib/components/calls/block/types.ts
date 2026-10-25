export interface CallTranscriptSegment {
  id: string;
  seq: number;
  participantId: string;
  startMs: number;
  endMs: number;
  text: string;
}

export interface CallSeams {
  onRetry?: (callId: string) => void;
  onEnd?: (callId: string) => void;
}

export interface CallPerson {
  id: string;
  memberId: string | null;
  name: string;
  image: string | null;
  imageTransformedAt: number | null;
  deviceId?: string | null;
}

export interface CallSummaryLine {
  key: string;
  text: string;
  owner?: string;
  due?: string;
  cites: readonly string[];
}
