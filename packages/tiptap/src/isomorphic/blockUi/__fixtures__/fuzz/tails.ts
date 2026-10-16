import type { FuzzRun } from "./run.ts";
import type { Placement } from "./types.ts";
import { Array, HashSet, Number, Option, Record } from "effect";
import { BLOCK_UI_ROOT } from "#isomorphic/blockUi/names.ts";

export const ZONE = "uiActions";

const FOOTER = "uiFooter";
const MENU = "uiMenu";

export interface TailPlan {
  readonly type: string;
  readonly slotted: boolean;
}

interface Plan {
  readonly reserve: number;
  readonly tails: ReadonlyArray<TailPlan>;
}

interface ByMode {
  readonly realistic: number;
  readonly chaos: number;
}

type Planner = (run: FuzzRun, placement: Placement) => ReadonlyArray<TailPlan>;

const TAIL_TYPES: { readonly [parent: string]: HashSet.HashSet<string> } = {
  [BLOCK_UI_ROOT]: HashSet.make(ZONE, FOOTER),
  uiForm: HashSet.make(ZONE),
  [ZONE]: HashSet.make(MENU),
};

const RESERVE: { readonly [type: string]: ByMode } = {
  [ZONE]: { realistic: 6, chaos: 16 },
  [FOOTER]: { realistic: 3, chaos: 8 },
  [MENU]: { realistic: 5, chaos: 16 },
};

const byMode = (run: FuzzRun, { realistic, chaos }: ByMode) => (run.chaos ? chaos : realistic);

const happens = (run: FuzzRun, chance: ByMode) => run.rng.chance(byMode(run, chance));

const canSlot = (placement: Placement) => !(placement.form || placement.audience);

const tail = (type: string, slotted: boolean): ReadonlyArray<TailPlan> => [{ type, slotted }];

const rootTails: Planner = (run, placement) => {
  const poll = run.theme === "poll";

  return [
    ...(happens(run, { realistic: 0.7, chaos: 0.65 })
      ? tail(
          ZONE,
          canSlot(placement) && happens(run, { realistic: poll ? 0.35 : 0.05, chaos: 0.3 }),
        )
      : []),
    ...(happens(run, { realistic: poll ? 0.5 : 0.2, chaos: 0.4 }) ? tail(FOOTER, false) : []),
  ];
};

const zoneTails: Planner = (run, placement) =>
  happens(run, { realistic: 0.25, chaos: 0.5 })
    ? tail(MENU, canSlot(placement) && happens(run, { realistic: 0.05, chaos: 0.3 }))
    : [];

const PLANNERS: { readonly [parent: string]: Planner } = {
  [BLOCK_UI_ROOT]: rootTails,
  [ZONE]: zoneTails,
};

export const tailTypes = (parent: string) =>
  Option.getOrElse(Record.get(TAIL_TYPES, parent), () => HashSet.empty<string>());

export interface TailPlanOptions {
  readonly run: FuzzRun;
  readonly parent: string;
  readonly placement: Placement;
}

export const tailPlan = ({ run, parent, placement }: TailPlanOptions): Plan => {
  const tails = Option.match(Record.get(PLANNERS, parent), {
    onNone: () => [],
    onSome: (plan) => plan(run, placement),
  });
  const wanted = Number.sumAll(
    Array.map(tails, ({ type, slotted }) => byMode(run, RESERVE[type]) + (slotted ? 1 : 0)),
  );

  return { tails, reserve: Math.min(wanted, Math.floor(placement.allowance / 2)) };
};
