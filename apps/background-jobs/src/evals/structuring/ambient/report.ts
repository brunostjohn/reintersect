import type { JevThresholds } from "#circleChat/proactive/types";
import type { AmbientRunIdentity } from "#evals/structuring/ambient/artifact";
import type { AmbientReport } from "#evals/structuring/ambient/score";
import type { AmbientBalance, AmbientLevelProposal } from "#evals/structuring/ambient/types";
import { Array, Option } from "effect";
import { AMBIENT_JEV_QUESTIONS_VERSION } from "#circleChat/ambient/questions";
import { AMBIENT_MIN_LOOKS, AMBIENT_QUESTION_CUT } from "#evals/structuring/ambient/grid";
import { AMBIENT_WINDOWS_VERSION } from "#evals/structuring/ambient/windows/index";
import { confusionLine } from "#evals/structuring/lanes/shared";

const thresholdsText = ({ look, handledMax, socialMax }: JevThresholds) =>
  `{ look: ${look}, handledMax: ${handledMax}, socialMax: ${socialMax} }`;

export const renderAmbientBalance = ({ windows, looks, instructed, labels }: AmbientBalance) => [
  `windows: ${windows}, ${looks} should look and ${windows - looks} should not, ${instructed} carry instructions`,
  `true labels: ${Array.join(
    Array.map(labels, ({ label, windows: count }) => `${label} ${count}`),
    ", ",
  )}`,
];

const proposalLines = ({ level, target, current, proposed }: AmbientLevelProposal) => [
  `  ${level} (look precision target ${target}):`,
  `    current ${thresholdsText(current.thresholds)}: ${confusionLine(current.confusion)}`,
  Option.match(proposed, {
    onNone: () =>
      `    proposed: no grid point reaches precision ${target} with at least ${AMBIENT_MIN_LOOKS} looks, keep the current thresholds and grow the set`,
    onSome: (point) =>
      `    proposed ${thresholdsText(point.thresholds)}: ${confusionLine(point.confusion)}`,
  }),
];

const proposedTable = (proposal: ReadonlyArray<AmbientLevelProposal>) => [
  "proposed PROACTIVE_LEVEL_POLICY jevThresholds (apply in circleChat/proactive/levels.ts):",
  ...Array.map(
    proposal,
    ({ level, current, proposed }) =>
      `  ${level}: { jevThresholds: ${thresholdsText(
        Option.getOrElse(
          Option.map(proposed, ({ thresholds }) => thresholds),
          () => current.thresholds,
        ),
      )} }${Option.isNone(proposed) ? " (unchanged, nothing met the target)" : ""}`,
  ),
];

export const renderAmbientReport = ({ integrity, proposal, questions }: AmbientReport) => [
  `integrity: ${integrity.rows}/${integrity.windows} windows asked, ${integrity.answered} answered, ${integrity.failed} failed${
    integrity.firstFailure === null ? "" : ` (first: ${integrity.firstFailure})`
  }, ${integrity.scored} scored, ${integrity.unknownWindows} answers for windows the set no longer has, ${integrity.inputTokens} Jev input tokens`,
  `per question at ${AMBIENT_QUESTION_CUT} against the labels:`,
  ...Array.map(questions, ({ label, confusion }) => `  ${label}: ${confusionLine(confusion)}`),
  "operating points (best recall at the level's precision target, ties go to the stricter thresholds):",
  ...Array.flatMap(proposal, proposalLines),
  ...proposedTable(proposal),
];

export const ambientIdentityLine = ({
  windowsVersion,
  corpusVersion,
  questionsVersion,
  model,
}: AmbientRunIdentity) =>
  `windows ${windowsVersion} on corpus ${corpusVersion}, questions ${questionsVersion}, ${model}`;

export const ambientVersionWarnings = ({
  windowsVersion,
  questionsVersion,
}: AmbientRunIdentity) => [
  ...(windowsVersion === AMBIENT_WINDOWS_VERSION
    ? []
    : [
        `warning: the run used windows ${windowsVersion}, the code now has ${AMBIENT_WINDOWS_VERSION}; answers are matched to today's labels by window id`,
      ]),
  ...(questionsVersion === AMBIENT_JEV_QUESTIONS_VERSION
    ? []
    : [
        `warning: the run used questions ${questionsVersion}, the code now has ${AMBIENT_JEV_QUESTIONS_VERSION}; these numbers describe the old questions`,
      ]),
];
