import { HashSet } from "effect";

export interface CircleNavExpansion {
  readonly current: string | undefined;
  readonly closed: string | undefined;
  readonly held: HashSet.HashSet<string>;
}

export interface CircleNavPlace {
  readonly teamId: string;
  readonly headedTo: boolean;
}

export interface CircleNavToggle {
  readonly teamId: string;
  readonly open: boolean;
}

export const CIRCLE_NAV_EXPANSION_START: CircleNavExpansion = {
  current: undefined,
  closed: undefined,
  held: HashSet.empty(),
};

const enter = (state: CircleNavExpansion, current: string | undefined): CircleNavExpansion => ({
  current,
  closed: undefined,
  held: state.current === undefined ? state.held : HashSet.remove(state.held, state.current),
});

export const followCircleNav = (
  state: CircleNavExpansion,
  { teamId, headedTo }: CircleNavPlace,
) => {
  if (headedTo) return state.current === teamId ? state : enter(state, teamId);

  return state.current === teamId ? enter(state, undefined) : state;
};

export const toggleCircleNav = (state: CircleNavExpansion, { teamId, open }: CircleNavToggle) => {
  if (teamId === state.current) {
    return {
      ...state,
      closed: open ? undefined : teamId,
      held: HashSet.remove(state.held, teamId),
    };
  }

  return {
    ...state,
    held: open ? HashSet.add(state.held, teamId) : HashSet.remove(state.held, teamId),
  };
};

export const isCircleNavOpen = (state: CircleNavExpansion, { teamId, headedTo }: CircleNavPlace) =>
  headedTo ? state.closed !== teamId : state.current !== teamId && HashSet.has(state.held, teamId);
