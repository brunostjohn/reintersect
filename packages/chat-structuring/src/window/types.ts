import type { Duration } from "effect";

export interface QuietWindowConfig {
  readonly quietPeriod: Duration.Duration;
  readonly maximumDuration: Duration.Duration;
  readonly maximumCount?: number;
}

export interface QuietWindowState {
  readonly throughActivityId: string;
  readonly startedAt: number;
  readonly lastActivityAt: number;
  readonly deadlineAt: number;
  readonly count: number;
}

export interface QuietWindowArrival {
  readonly id: string;
  readonly occurredAt: number;
}
