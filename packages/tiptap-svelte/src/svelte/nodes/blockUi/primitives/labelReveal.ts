import type { LabelRole } from "@reintersect/tiptap/isomorphic/blockUiView";
import { graphemeLength } from "@reintersect/tiptap/isomorphic/blockUi";
import { Array, Match } from "effect";

export type RevealState = "none" | "reserve" | "show";

export const REVEAL_OVER = 1.2;

export const REVEAL_UNDER = 0.8;

export const FRAME_INSET_PX = 32;

export const AVERAGE_GLYPH_PX = {
  title: 7.7,
  chip: 5.8,
  action: 6.7,
  tab: 6.7,
  option: 6.7,
  field: 6.7,
  column: 5.8,
  meta: 6.2,
  description: 6.2,
  cell: 6.2,
  quote: 6.7,
  prose: 6.7,
  body: 6.7,
} as const satisfies { readonly [Role in LabelRole]: number };

export const REVEAL_BUCKETS = [
  {
    minPx: 280,
    maxPx: 360,
    // i18n-ignore: Tailwind class names
    classes: { none: "hidden", reserve: "flex invisible", show: "flex visible" },
  },
  {
    minPx: 360,
    maxPx: 480,
    classes: {
      none: "@[360px]:hidden",
      reserve: "@[360px]:flex @[360px]:invisible",
      show: "@[360px]:flex @[360px]:visible",
    },
  },
  {
    minPx: 480,
    maxPx: 600,
    classes: {
      none: "@[480px]:hidden",
      reserve: "@[480px]:flex @[480px]:invisible",
      show: "@[480px]:flex @[480px]:visible",
    },
  },
  {
    minPx: 600,
    maxPx: 760,
    classes: {
      none: "@[600px]:hidden",
      reserve: "@[600px]:flex @[600px]:invisible",
      show: "@[600px]:flex @[600px]:visible",
    },
  },
  {
    minPx: 760,
    maxPx: 960,
    classes: {
      none: "@[760px]:hidden",
      reserve: "@[760px]:flex @[760px]:invisible",
      show: "@[760px]:flex @[760px]:visible",
    },
  },
] as const;

export const SETTLED_REVEAL_CLASS = {
  none: "hidden",
  reserve: "flex invisible", // i18n-ignore: Tailwind class names
  show: "flex visible", // i18n-ignore: Tailwind class names
} as const satisfies { readonly [State in RevealState]: string };

interface EstimateOptions {
  readonly text: string;
  readonly role: LabelRole;
  readonly widthPx: number;
}

interface RevealOptions extends EstimateOptions {
  readonly lines: number;
}

export interface RevealPlan {
  readonly states: ReadonlyArray<RevealState>;
  readonly classes: string;
  readonly rendered: boolean;
}

interface LengthEstimateOptions {
  readonly lengths: ReadonlyArray<number>;
  readonly role: LabelRole;
  readonly widthPx: number;
}

const paragraphLengths = (text: string) => Array.map(text.split("\n"), graphemeLength);

const linesOf = ({ lengths, role, widthPx }: LengthEstimateOptions) => {
  const perLine = Math.max(1, widthPx) / AVERAGE_GLYPH_PX[role];

  return Array.reduce(lengths, 0, (total, length, index) => {
    const lines = Math.max(1, length / perLine);

    return total + (index === lengths.length - 1 ? lines : Math.ceil(lines));
  });
};

const stateFor = (estimated: number, lines: number) =>
  Match.value(estimated).pipe(
    Match.when(
      (count) => count > lines * REVEAL_OVER,
      (): RevealState => "show",
    ),
    Match.when(
      (count) => count < lines * REVEAL_UNDER,
      (): RevealState => "none",
    ),
    Match.orElse((): RevealState => "reserve"),
  );

export const estimatedLines = ({ text, ...estimate }: EstimateOptions) =>
  linesOf({ lengths: paragraphLengths(text), ...estimate });

export const revealAt = ({ lines, ...estimate }: RevealOptions): RevealState =>
  stateFor(estimatedLines(estimate), lines);

interface RevealPlanOptions {
  readonly text: string | undefined;
  readonly role: LabelRole;
  readonly lines: number;
}

const NOTHING_TO_REVEAL: RevealPlan = { states: [], classes: "hidden", rendered: false };

const plannedFrom = (states: ReadonlyArray<RevealState>): RevealPlan => ({
  states,
  classes: Array.join(
    Array.zipWith(REVEAL_BUCKETS, states, ({ classes }, state) => classes[state]),
    " ",
  ),
  rendered: Array.some(states, (state) => state !== "none"),
});

export const revealPlan = ({ text, role, lines }: RevealPlanOptions): RevealPlan => {
  if (!Number.isFinite(lines)) return NOTHING_TO_REVEAL;
  if (text === undefined)
    return plannedFrom(Array.map(REVEAL_BUCKETS, (): RevealState => "reserve"));

  const lengths = paragraphLengths(text);
  const states = Array.map(REVEAL_BUCKETS, ({ minPx, maxPx }): RevealState => {
    const narrowest = stateFor(linesOf({ lengths, role, widthPx: minPx - FRAME_INSET_PX }), lines);
    const widest = stateFor(linesOf({ lengths, role, widthPx: maxPx - FRAME_INSET_PX }), lines);

    return narrowest === widest ? widest : "reserve";
  });

  return plannedFrom(states);
};

interface MeasuredRevealOptions {
  readonly clamped: boolean;
  readonly plan: RevealPlan;
  readonly toggle: HTMLElement | undefined;
}

export const paintedReveal = (toggle: HTMLElement | undefined): RevealState => {
  if (toggle === undefined) return "none";

  const style = getComputedStyle(toggle);

  if (style.display === "none") return "none";

  return style.visibility === "hidden" ? "reserve" : "show";
};

export const revealToggleOf = (label: HTMLElement) => {
  const next = label.nextElementSibling;

  return next instanceof HTMLElement && next.hasAttribute("data-block-show-more")
    ? next
    : undefined;
};

export const measuredReveal = ({ clamped, plan, toggle }: MeasuredRevealOptions): RevealState => {
  if (clamped) return "show";
  if (!Array.contains(plan.states, "reserve")) return "none";

  return paintedReveal(toggle) === "reserve" ? "reserve" : "none";
};
