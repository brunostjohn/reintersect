import type { AmbientRunRow } from "#evals/structuring/ambient/artifact";
import type { AmbientScoredWindow, AmbientWindow } from "#evals/structuring/ambient/types";
import { Array, Option } from "effect";
import { ambientProposal, ambientQuestionScores } from "#evals/structuring/ambient/grid";

export interface AmbientReportOptions {
  readonly windows: ReadonlyArray<AmbientWindow>;
  readonly rows: ReadonlyArray<AmbientRunRow>;
}

const scoredRow =
  (windows: ReadonlyArray<AmbientWindow>) =>
  ({ windowId, answers }: AmbientRunRow) =>
    Option.flatMap(Option.fromNullable(answers), (answered) =>
      Option.map(
        Array.findFirst(windows, ({ id }) => id === windowId),
        (window): AmbientScoredWindow => ({
          windowId,
          look: window.look,
          labels: window.labels,
          answers: answered,
        }),
      ),
    );

export const ambientReportOf = ({ windows, rows }: AmbientReportOptions) => {
  const scored = Array.filterMap(rows, scoredRow(windows));
  const answered = Array.filter(rows, ({ outcome }) => outcome === "answered");

  return {
    integrity: {
      windows: windows.length,
      rows: rows.length,
      answered: answered.length,
      failed: rows.length - answered.length,
      scored: scored.length,
      unknownWindows: answered.length - scored.length,
      inputTokens: Array.reduce(rows, 0, (sum, { inputTokens }) => sum + (inputTokens ?? 0)),
      firstFailure: Option.getOrNull(
        Array.findFirst(rows, ({ reason }) => Option.fromNullable(reason)),
      ),
    },
    proposal: ambientProposal(scored),
    questions: ambientQuestionScores(scored),
  };
};

export type AmbientReport = ReturnType<typeof ambientReportOf>;
