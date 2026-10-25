import type { FocusDisplay } from "$lib/components/replica/types";
import { lerp } from "$lib/components/replica/base/motion";

interface DimStep {
  readonly opacity: number;
  readonly blur: number;
  readonly scale: number;
  readonly shift: number;
}

interface RowFocus {
  readonly depth: number;
  readonly side: "above" | "below" | null;
}

const FOCUS_DEPTH_MAX = 5;

const DEPTH_STEPS: readonly DimStep[] = [
  { opacity: 0.5, blur: 0.6, scale: 0.988, shift: 0.6 },
  { opacity: 0.42, blur: 0.8, scale: 0.976, shift: 2.3 },
  { opacity: 0.35, blur: 1, scale: 0.964, shift: 5.2 },
  { opacity: 0.3, blur: 1.25, scale: 0.952, shift: 9.2 },
  { opacity: 0.25, blur: 1.5, scale: 0.94, shift: 14.4 },
];

const PREVIEW_STEP: DimStep = { opacity: 0.5, blur: 0.5, scale: 1, shift: 0 };

interface DimStyleOptions {
  readonly step: DimStep;
  readonly row: RowFocus;
  readonly progress: number;
}

const stepsSinceLit = (lit: readonly boolean[]) =>
  lit.map((_, index) => {
    const nearest = lit.slice(0, index + 1).lastIndexOf(true);

    return nearest === -1 ? null : index - nearest;
  });

const sideOf = (up: number, down: number) => {
  if (up < down) return "below";
  if (down < up) return "above";

  return null;
};

const focusDepths = (lit: readonly boolean[]) => {
  const fromAbove = stepsSinceLit(lit);
  const fromBelow = [...stepsSinceLit([...lit].reverse())].reverse();

  return lit.map((focused, index): RowFocus => {
    if (focused) return { depth: 0, side: null };

    const up = fromAbove[index] ?? Number.POSITIVE_INFINITY;
    const down = fromBelow[index] ?? Number.POSITIVE_INFINITY;

    return { depth: Math.min(up, down, FOCUS_DEPTH_MAX), side: sideOf(up, down) };
  });
};

const dimStyle = ({ step, row, progress }: DimStyleOptions) => {
  const direction = row.side === "below" ? -1 : 1;
  const shift = row.side === null ? 0 : step.shift * direction * progress;

  return [
    "transform-origin: 25% 50%",
    `opacity: ${lerp([1, step.opacity], progress)}`,
    `filter: blur(${step.blur * progress}px)`,
    `transform: translateY(${shift}px) scale(${lerp([1, step.scale], progress)})`,
  ].join("; ");
};

export const focusStyles = (rowIds: readonly string[], focus: FocusDisplay | null) => {
  if (focus === null || focus.progress <= 0) return new Map<string, string>();

  const lit = rowIds.map((id) => focus.messageIds.includes(id));
  const depths = focusDepths(lit);

  return new Map(
    rowIds.flatMap((id, index) => {
      const row = depths[index];

      if (row === undefined || row.depth === 0) return [];

      const step =
        focus.mode === "preview" ? PREVIEW_STEP : (DEPTH_STEPS[row.depth - 1] ?? PREVIEW_STEP);

      return [[id, dimStyle({ step, row, progress: focus.progress })] as const];
    }),
  );
};
