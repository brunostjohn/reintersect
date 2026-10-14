export interface AgreedJevAnswers {
  readonly agreed: number;
  readonly proposal: number;
  readonly pushback: number;
}

export interface AgreedJevThresholds {
  readonly agreedMin: number;
  readonly proposalMin: number;
  readonly pushbackMax: number;
}

export type AgreedJevOutcome = "accepted" | "rejected" | "unavailable" | "failed";

export interface AgreedJevCheck {
  readonly outcome: AgreedJevOutcome;
  readonly questionsVersion: string;
  readonly model: string;
  readonly proposalId: string;
  readonly answers: AgreedJevAnswers | null;
  readonly thresholds: AgreedJevThresholds;
  readonly reason: string | null;
  readonly inputTokens: number | null;
  readonly latencyMs: number | null;
}

export interface AgreedJevVerdict {
  readonly answers: AgreedJevAnswers;
  readonly accepted: boolean;
  readonly model: string;
  readonly inputTokens: number;
  readonly latencyMs: number;
}
