import type { ActionDef, ChoiceValues } from "./actionTypes";

type SliceProblem<Name extends string, Slice, State> = {
  [K in keyof Slice]-?: K extends keyof State
    ? [State[K]] extends [Slice[K]]
      ? [Slice[K]] extends [State[K]]
        ? never
        : `Action "${Name}" writes state.${K & string} values this block's state does not allow`
      : `Action "${Name}" reads state.${K & string} but this block's state.${K & string} is wider than the action accepts`
    : `Action "${Name}" needs state.${K & string}, which this block's state does not have`;
}[keyof Slice];

type InputsProblem<Name extends string, Needed, Have> = {
  [K in keyof Needed]-?: K extends keyof Have
    ? [ChoiceValues<Needed[K]>] extends [ChoiceValues<Have[K]>]
      ? never
      : `Action "${Name}" tallies inputs.${K & string} values this block's choice does not offer`
    : `Action "${Name}" tallies inputs.${K & string}, which this block does not declare`;
}[keyof Needed];

export type ActionProblem<A, State, I> =
  A extends ActionDef<
    infer N,
    infer _A,
    infer _In,
    infer _D,
    infer Slice,
    infer Inp,
    infer _Sc,
    infer _E,
    infer _C
  >
    ?
        | ([Slice] extends [undefined] ? never : SliceProblem<N, Slice, State>)
        | InputsProblem<N, Inp, I>
    : never;

export interface ActionIncompatible<Message extends string> {
  readonly "~reintersect.incompatibleAction": Message;
}

export type CheckActions<A, State, I> = {
  readonly [K in keyof A as [ActionProblem<A[K], State, I>] extends [never]
    ? never
    : K]: ActionIncompatible<ActionProblem<A[K], State, I>>;
};
