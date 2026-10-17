import type { SearchGlassStage, SearchMorphPhase } from "@/components/tabBar/types";

export interface SearchMorphState {
  readonly phase: SearchMorphPhase;
  readonly stage: SearchGlassStage;
  readonly motion: number;
  readonly overlay: boolean;
  readonly glass: boolean;
  readonly parked: boolean;
  readonly settled: boolean;
  readonly switched: boolean;
  readonly landing: boolean;
  readonly revealing: boolean;
  readonly handing: boolean;
  readonly stowed: boolean;
  readonly session: number;
}

export type SearchMorphAction =
  | { readonly type: "open"; readonly morphing: boolean }
  | { readonly type: "switch" }
  | { readonly type: "settle" }
  | { readonly type: "arrive" }
  | { readonly type: "adopt" }
  | { readonly type: "exit" }
  | { readonly type: "retract"; readonly morphing: boolean }
  | { readonly type: "shown" }
  | { readonly type: "reveal" }
  | { readonly type: "hand" }
  | { readonly type: "land" }
  | { readonly type: "reset" };

export const SEARCH_MORPH_IDLE: SearchMorphState = {
  phase: "idle",
  stage: "bar",
  motion: 0,
  overlay: false,
  glass: true,
  parked: false,
  settled: false,
  switched: false,
  landing: false,
  revealing: false,
  handing: false,
  stowed: false,
  session: 0,
};

const SEARCHING = { phase: "searching", stage: "unfocused", overlay: false, parked: true } as const;

const transition = (state: SearchMorphState, action: SearchMorphAction): SearchMorphState => {
  switch (action.type) {
    case "open":
      return action.morphing
        ? {
            ...state,
            phase: "opening",
            stage: "focused",
            motion: state.motion + 1,
            overlay: true,
            glass: false,
          }
        : { ...state, phase: "opening", glass: false, switched: true };
    case "switch":
      return { ...state, switched: true, parked: true };
    case "settle":
      return { ...state, settled: true };
    case "arrive":
      return { ...state, ...SEARCHING, settled: false, switched: false };
    case "adopt":
      return { ...state, ...SEARCHING, glass: false };
    case "exit":
      return { ...state, phase: "closing", revealing: false, handing: false };
    case "retract":
      return action.morphing
        ? {
            ...state,
            stage: "bar",
            motion: state.motion + 1,
            overlay: true,
            glass: true,
            parked: false,
            stowed: true,
          }
        : { ...state, phase: "idle", stage: "bar", glass: true, parked: false };
    case "shown":
      return { ...state, landing: true, revealing: true };
    case "reveal":
      return { ...state, revealing: true };
    case "hand":
      return { ...state, handing: true };
    case "land":
      return {
        ...state,
        phase: "idle",
        overlay: false,
        glass: true,
        parked: false,
        landing: false,
        revealing: false,
        handing: false,
        stowed: false,
      };
    case "reset":
      return { ...SEARCH_MORPH_IDLE, motion: state.motion, session: state.session + 1 };
  }
};

const ALLOWED: Record<SearchMorphAction["type"], ReadonlyArray<SearchMorphPhase>> = {
  open: ["idle"],
  switch: ["opening"],
  settle: ["opening"],
  arrive: ["opening"],
  adopt: ["idle"],
  exit: ["searching"],
  retract: ["closing"],
  shown: ["closing"],
  reveal: ["closing"],
  hand: ["closing"],
  land: ["closing"],
  reset: ["idle", "opening", "searching", "closing"],
};

export const searchMorphReducer = (state: SearchMorphState, action: SearchMorphAction) =>
  ALLOWED[action.type].includes(state.phase) ? transition(state, action) : state;
