import type { ActionRef, FormActionRef } from "#components/handles";
import type { Tone } from "#components/vocabulary";
import type { DeliveryActor, Scope } from "./catalogTypes";
import type { ScopedClient } from "./clientTypes";
import type { ActionSpec } from "./specTypes";

export interface ChoiceInput<V extends string> {
  readonly kind: "choice";
  readonly options: ReadonlyArray<V>;
  readonly multiple: boolean;
  readonly anonymous: boolean;
}

export type InputsRecord = Readonly<Record<string, ChoiceInput<string>>>;

export type ChoiceValues<C> = C extends ChoiceInput<infer V> ? V : never;

export type Tallies<I> = {
  readonly [K in keyof I]: { readonly [V in ChoiceValues<I[K]>]: number };
};

export interface InvocationData {
  readonly name: string;
  readonly args?: unknown;
}

export interface ActionInvocation<Name extends string, Stateful extends boolean> {
  readonly "~reintersect/invocation": InvocationData;
  readonly "~requires"?: `action:${Name}`;
  readonly "~stateful"?: Stateful;
}

export interface NoticeSpec {
  readonly tone: Tone;
  readonly text: string;
}

export interface SelectOption {
  readonly value: string;
  readonly label: string;
  readonly description?: string;
}

export interface NotifySpec {
  readonly memberId: string;
  readonly text: string;
}

export interface ActionOutcome {
  readonly notice?: string | NoticeSpec;
  readonly fieldErrors?: { readonly [field: string]: string };
  readonly openUrl?: string;
  readonly final?: true | { readonly summary?: string };
  readonly notify?: ReadonlyArray<NotifySpec>;
  readonly revalidate?: boolean;
  readonly options?: ReadonlyArray<SelectOption>;
}

type StateOutcome<Slice> = [Slice] extends [undefined]
  ? { readonly state?: never }
  : { readonly state?: Partial<Slice> };

// biome-ignore lint/suspicious/noConfusingVoidType: actions may finish without an outcome
export type ActionResult<Slice> = void | (ActionOutcome & StateOutcome<Slice>);

export interface ActionBlockInfo {
  readonly id: string;
  readonly type: string;
  readonly props: Readonly<Record<string, unknown>>;
  readonly state: Readonly<Record<string, unknown>>;
  readonly revision: number;
}

export interface ActionContext<Args, Input, Slice, Inp, Sc extends Scope, Env, Config> {
  readonly args: Args;
  readonly input: Input;
  readonly state: Slice;
  readonly tallies: Tallies<Inp>;
  readonly block: ActionBlockInfo | undefined;
  readonly actor: DeliveryActor | undefined;
  readonly query: string | undefined;
  readonly interactionToken: string | undefined;
  readonly reintersect: ScopedClient<Sc>;
  readonly env: Env;
  readonly config: Config;
  readonly waitUntil: (task: PromiseLike<unknown>) => void;
}

export interface ActionDef<
  Name extends string,
  Args,
  Input,
  D extends boolean,
  Slice,
  Inp,
  Sc extends Scope,
  EnvNeed = never,
  ConfigNeeded = never,
> {
  readonly "~kind": "action";
  readonly name: Name;
  readonly destructive: D;
  readonly "~args": Args;
  readonly "~input": Input;
  readonly "~slice": Slice;
  readonly "~inputs": Inp;
  readonly "~scopes": Sc;
  readonly "~env": EnvNeed;
  readonly "~config": ConfigNeeded;
  readonly "~spec": ActionSpec;
  readonly with: (
    ...args: [Args] extends [undefined] ? [] : [args: Args]
  ) => ActionInvocation<Name, [Slice] extends [undefined] ? false : true>;
}

export interface AnyActionDef {
  readonly "~kind": "action";
  readonly name: string;
  readonly destructive: boolean;
  readonly "~args": unknown;
  readonly "~input": unknown;
  readonly "~slice": unknown;
  readonly "~inputs": unknown;
  readonly "~scopes": Scope;
  readonly "~env": unknown;
  readonly "~config": unknown;
  readonly "~spec": ActionSpec;
}

export interface ArgsAction<Name extends string, Args, Input, D extends boolean> {
  readonly "~reintersect.needsArgs": `Action "${Name}" takes args: pass actions.${Name}.with({ ... })`;
  readonly with: (
    args: Args,
  ) => [Input] extends [undefined] ? ActionRef<D> : FormActionRef<Input, D>;
}

export type BindAction<A> =
  A extends ActionDef<
    infer N,
    infer Args,
    infer In,
    infer D,
    infer _S,
    infer _I,
    infer _Sc,
    infer _E,
    infer _C
  >
    ? [Args] extends [undefined]
      ? [In] extends [undefined]
        ? ActionRef<D>
        : FormActionRef<In, D>
      : ArgsAction<N, Args, In, D>
    : never;
