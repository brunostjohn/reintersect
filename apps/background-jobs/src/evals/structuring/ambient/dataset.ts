import type { AmbientBalance, AmbientLabel, AmbientWindow } from "#evals/structuring/ambient/types";
import { Array, Either } from "effect";
import { buildAmbientWindow } from "#evals/structuring/ambient/build";
import { AMBIENT_LABELS } from "#evals/structuring/ambient/types";
import { check, duplicateIds } from "#evals/structuring/lanes/shared";

export const AMBIENT_MIN_WINDOWS = 120;

export const AMBIENT_MIN_PER_LABEL = 10;

export const AMBIENT_MIN_INSTRUCTED = 8;

export const AMBIENT_LOOK_SHARE_MIN = 0.4;

export const AMBIENT_LOOK_SHARE_MAX = 0.6;

const SIGNALS: ReadonlyArray<AmbientLabel> = ["ask", "revisit", "incident", "to_agent"];

export const ruleLook = (labels: ReadonlyArray<AmbientLabel>) =>
  Array.some(SIGNALS, (signal) => Array.contains(labels, signal)) &&
  !Array.contains(labels, "handled") &&
  !Array.contains(labels, "social");

export const ambientBalance = (windows: ReadonlyArray<AmbientWindow>): AmbientBalance => ({
  windows: windows.length,
  looks: Array.filter(windows, ({ look }) => look).length,
  instructed: Array.filter(windows, ({ instructions }) => instructions.length > 0).length,
  labels: Array.map(AMBIENT_LABELS, (label) => ({
    label,
    windows: Array.filter(windows, ({ labels }) => Array.contains(labels, label)).length,
  })),
});

const windowIssues = (window: AmbientWindow) => [
  ...check(
    Array.dedupe(window.labels).length === window.labels.length,
    `${window.id}: a label is listed twice`,
  ),
  ...check(window.note.trim() !== "", `${window.id}: no note`),
  ...check(
    window.look === ruleLook(window.labels),
    `${window.id}: look is ${window.look}, but its labels say ${ruleLook(window.labels)}`,
  ),
  ...Either.match(buildAmbientWindow(window), { onLeft: (issues) => issues, onRight: () => [] }),
];

const balanceIssues = ({ windows, looks, instructed, labels }: AmbientBalance) => {
  const share = windows === 0 ? 0 : looks / windows;

  return [
    ...check(
      windows >= AMBIENT_MIN_WINDOWS,
      `${windows} windows, the grid needs at least ${AMBIENT_MIN_WINDOWS}`,
    ),
    ...check(
      share >= AMBIENT_LOOK_SHARE_MIN && share <= AMBIENT_LOOK_SHARE_MAX,
      `${looks} of ${windows} windows look, outside ${AMBIENT_LOOK_SHARE_MIN} to ${AMBIENT_LOOK_SHARE_MAX}`,
    ),
    ...check(
      instructed >= AMBIENT_MIN_INSTRUCTED,
      `${instructed} windows carry instructions, at least ${AMBIENT_MIN_INSTRUCTED} are needed`,
    ),
    ...Array.flatMap(labels, ({ label, windows: count }) =>
      check(
        count >= AMBIENT_MIN_PER_LABEL,
        `${count} windows label ${label}, at least ${AMBIENT_MIN_PER_LABEL} are needed`,
      ),
    ),
  ];
};

export const ambientDatasetIssues = (windows: ReadonlyArray<AmbientWindow>) => [
  ...duplicateIds(Array.map(windows, ({ id }) => id)),
  ...Array.flatMap(windows, windowIssues),
  ...balanceIssues(ambientBalance(windows)),
];
