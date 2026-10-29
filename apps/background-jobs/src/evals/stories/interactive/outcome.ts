import type { Effect } from "effect";
import type { buildInteractive } from "#evals/stories/interactive/build";
import type {
  AdherenceAnswer,
  AdherenceVerdict,
  InteractiveFixture,
} from "#evals/stories/interactive/types";
import type { LeakHit } from "#evals/stories/leaks/scan";
import { Option } from "effect";

export type BuiltInteractive = Option.Option.Value<
  Effect.Effect.Success<ReturnType<typeof buildInteractive>>
>;

export type InteractiveMode = "agent" | "cited" | "style";

export const NOT_APPLICABLE = "notApplicable";

export interface InteractiveRequestReport {
  readonly id: string;
  readonly seed: number;
  readonly themeId: string;
  readonly kind: InteractiveFixture["kind"];
  readonly privateRun: boolean;
  readonly mode: InteractiveMode | null;
  readonly outcome: "applied" | "failed";
  readonly reason: string | null;
  readonly model: string | null;
  readonly costUsd: number | null;
  readonly ttftMs: number | null;
  readonly totalMs: number | null;
  readonly promptChars: number | null;
  readonly sentences: number;
  readonly citationCoverage: number | null;
  readonly outsideUnchanged: boolean | null;
  readonly fixedUnchanged: boolean | null;
  readonly leaks: ReadonlyArray<LeakHit>;
  readonly adherence: AdherenceVerdict | null;
  readonly unjudged: boolean;
  readonly judgeCostUsd: number | null;
}

export interface FailedReportOptions {
  readonly fixture: InteractiveFixture;
  readonly reason: string;
}

export const failedReport = ({
  fixture,
  reason,
}: FailedReportOptions): InteractiveRequestReport => ({
  id: fixture.id,
  seed: fixture.seed,
  themeId: fixture.themeId,
  kind: fixture.kind,
  privateRun: fixture.privateRun,
  mode: null,
  outcome: "failed",
  reason,
  model: null,
  costUsd: null,
  ttftMs: null,
  totalMs: null,
  promptChars: null,
  sentences: 0,
  citationCoverage: null,
  outsideUnchanged: null,
  fixedUnchanged: null,
  leaks: [],
  adherence: null,
  unjudged: false,
  judgeCostUsd: null,
});

export interface InteractiveReportOptions {
  readonly fixture: InteractiveFixture;
  readonly mode: InteractiveMode;
  readonly model: string;
  readonly costUsd: number | null;
  readonly ttftMs: number;
  readonly totalMs: number;
  readonly promptChars: number;
  readonly applied: boolean;
  readonly sentences: number;
  readonly citationCoverage: number | null;
  readonly outsideUnchanged: boolean;
  readonly fixedUnchanged: boolean;
  readonly leaks: ReadonlyArray<LeakHit>;
  readonly adherence: AdherenceAnswer;
}

export const interactiveReport = ({
  fixture,
  adherence,
  applied,
  ...measured
}: InteractiveReportOptions): InteractiveRequestReport => ({
  ...failedReport({ fixture, reason: "notApplied" }),
  ...measured,
  outcome: applied ? "applied" : "failed",
  reason: applied ? null : "rejected",
  adherence: Option.getOrNull(adherence.verdict),
  unjudged: adherence.failed || Option.isNone(adherence.verdict),
  judgeCostUsd: adherence.costUsd,
});
