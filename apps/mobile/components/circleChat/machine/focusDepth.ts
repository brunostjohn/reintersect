import type { ChatFocusSide } from "@/components/chat/model/chatFocusDepth";
import { Array } from "effect";
import { FOCUS_DEPTH_MAX, focusDepths } from "@/components/chat/model/chatFocusDepth";

export const FOCUS_MOTION_MS = 200;
export const FOCUS_RETURN_SETTLE_MS = 320;
export const FOCUS_REDUCED_OPACITY = 0.4;
export const FOCUS_ORIGIN = "25% 50%";

export type FocusPhase = "dim" | "return";

export type FocusDrift = -1 | 0 | 1;

export interface FocusCell {
  readonly depth: number;
  readonly drift: FocusDrift;
  readonly phase: FocusPhase;
}

export type FocusCells = Readonly<Record<string, FocusCell>>;

export interface FocusRowItem {
  readonly key: string;
  readonly conversationId: string | null;
}

export interface FocusLook {
  readonly opacity: number;
  readonly scale: number;
  readonly translateY: number;
  readonly delay: number;
}

interface FocusCellsOptions {
  readonly order: ReadonlyArray<FocusRowItem>;
  readonly focused: ReadonlyArray<string>;
}

interface DepthStep {
  readonly opacity: number;
  readonly scale: number;
  readonly shift: number;
  readonly enter: number;
  readonly leave: number;
}

const REST_STEP: DepthStep = { opacity: 1, scale: 1, shift: 0, enter: 0, leave: 0 };

const DEPTH_STEPS: ReadonlyArray<DepthStep> = [
  REST_STEP,
  { opacity: 0.5, scale: 0.988, shift: 0.6, enter: 0, leave: 80 },
  { opacity: 0.42, scale: 0.976, shift: 2.3, enter: 20, leave: 60 },
  { opacity: 0.35, scale: 0.964, shift: 5.2, enter: 40, leave: 40 },
  { opacity: 0.3, scale: 0.952, shift: 9.2, enter: 60, leave: 20 },
  { opacity: 0.25, scale: 0.94, shift: 14.4, enter: 80, leave: 0 },
];

const REST: FocusLook = { opacity: 1, scale: 1, translateY: 0, delay: 0 };

export const NO_FOCUS_CELLS: FocusCells = {};

const driftOf = (side: ChatFocusSide | null): FocusDrift => {
  if (side === "above") return 1;
  if (side === "below") return -1;

  return 0;
};

export const focusCells = ({ order, focused }: FocusCellsOptions): FocusCells => {
  if (focused.length === 0) return NO_FOCUS_CELLS;

  const wanted = new Set(focused);
  const depths = focusDepths(
    Array.map(order, ({ conversationId }) => conversationId !== null && wanted.has(conversationId)),
  );

  return Object.fromEntries(
    Array.zipWith(order, depths, ({ key }, { depth, side }) => [
      key,
      { depth, drift: driftOf(side), phase: "dim" } satisfies FocusCell,
    ]),
  );
};

export const returningCells = (cells: FocusCells): FocusCells =>
  Object.fromEntries(
    Array.map(Object.entries(cells), ([key, cell]) => [
      key,
      { ...cell, phase: "return" } satisfies FocusCell,
    ]),
  );

export const focusLook = (cell: FocusCell | undefined, reduceMotion: boolean): FocusLook => {
  "worklet";
  if (cell === undefined) return REST;

  const step = DEPTH_STEPS[Math.min(Math.max(cell.depth, 0), FOCUS_DEPTH_MAX)] ?? REST_STEP;

  if (cell.phase === "return") return { ...REST, delay: reduceMotion ? 0 : step.leave };
  if (cell.depth === 0) return REST;
  if (reduceMotion) return { ...REST, opacity: FOCUS_REDUCED_OPACITY };

  return {
    opacity: step.opacity,
    scale: step.scale,
    translateY: step.shift * cell.drift,
    delay: step.enter,
  };
};
