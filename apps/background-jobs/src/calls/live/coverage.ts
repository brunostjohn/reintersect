import { Array, Number, Order, pipe } from "effect";

export const CALL_DEGRADED_GAP_MS = 30_000;

const MINUTE_MS = 60_000;

interface ListenSpan {
  readonly startMs: number;
  readonly endMs: number;
}

interface CoveredPeriod {
  readonly startedAt: Date;
  readonly endedAt: Date | null;
}

const byStart = Order.mapInput(Order.number, (span: ListenSpan) => span.startMs);

export interface ListenCoverageOptions {
  readonly startedAt: Date | null;
  readonly endedAt: Date | null;
  readonly sessions: ReadonlyArray<CoveredPeriod & { readonly pausedMs: number }>;
  readonly offRecord: ReadonlyArray<CoveredPeriod>;
}

export const listenCoverage = ({
  startedAt,
  endedAt,
  sessions,
  offRecord,
}: ListenCoverageOptions) => {
  const windowStartMs = startedAt?.getTime() ?? endedAt?.getTime() ?? 0;
  const windowEndMs = Math.max(windowStartMs, endedAt?.getTime() ?? windowStartMs);
  const window = { minimum: windowStartMs, maximum: windowEndMs };
  const covered = pipe(
    [...sessions, ...offRecord],
    Array.map((session) => ({
      startMs: Number.clamp(session.startedAt.getTime(), window),
      endMs: Number.clamp(session.endedAt?.getTime() ?? windowEndMs, window),
    })),
    Array.sort(byStart),
    Array.reduce({ coveredMs: 0, reachMs: windowStartMs }, (state, span) => ({
      coveredMs: state.coveredMs + Math.max(0, span.endMs - Math.max(span.startMs, state.reachMs)),
      reachMs: Math.max(state.reachMs, span.endMs),
    })),
  );

  return {
    uncoveredMs: windowEndMs - windowStartMs - covered.coveredMs,
    pausedMs: Number.sumAll(Array.map(sessions, (session) => session.pausedMs)),
    sessionCount: sessions.length,
  };
};

export interface CallDegradationOptions {
  readonly coverage: ReturnType<typeof listenCoverage>;
  readonly listenerExpected: boolean;
}

export const callDegradation = ({ coverage, listenerExpected }: CallDegradationOptions) => {
  const gapMs = coverage.uncoveredMs + coverage.pausedMs;

  if (coverage.sessionCount === 0) return { degraded: listenerExpected, degradedGapMinutes: null };
  if (gapMs <= CALL_DEGRADED_GAP_MS) return { degraded: false, degradedGapMinutes: null };

  return { degraded: true, degradedGapMinutes: Math.max(1, Math.round(gapMs / MINUTE_MS)) };
};
