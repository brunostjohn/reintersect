import type { ReintersectChild, ReintersectElement } from "@reintersect/jsx";
import type { InputHandle, SectionHandle } from "#components/handles";
import type { IconName } from "#components/vocabulary";
import type { BindAction, ChoiceValues } from "./actionTypes";
import type { BlockInsert } from "./blockBase";
import type { Scope } from "./catalogTypes";
import type { BlockSpec } from "./specTypes";

export interface RenderContext<State, I, A, Sec extends string, Env, Config> {
  readonly state: State;
  readonly inputs: { readonly [K in keyof I]: InputHandle<ChoiceValues<I[K]>> };
  readonly actions: { readonly [K in keyof A]: BindAction<A[K]> };
  readonly sections: { readonly [K in Sec]: SectionHandle };
  readonly env: Env;
  readonly config: Config;
}

export type BlockView<PropsOut, Context> = (
  props: PropsOut,
  context: Context,
) => ReintersectChild | PromiseLike<ReintersectChild>;

export interface BlockPresentation {
  readonly title?: string;
  readonly description?: string;
  readonly icon?: IconName;
  readonly insertable?: boolean;
  readonly reopenable?: boolean;
  readonly staleAfter?: number;
}

type ActionNames<A> = A[keyof A] extends infer D
  ? D extends { readonly name: infer N extends string }
    ? N
    : never
  : never;

export type ActionField<
  A,
  F extends "~scopes" | "~env" | "~config" | "~services",
> = A[keyof A] extends infer D ? (D extends { readonly [K in F]: infer V } ? V : never) : never;

export interface BlockDef<
  Type extends string,
  PropsIn,
  PropsOut,
  State,
  I,
  A,
  Sec extends string,
  Sc extends Scope,
  Rendered extends boolean,
  Services = never,
  Env = Record<never, never>,
  Config = never,
  EnvNeed = never,
  ConfigNeeded = never,
> {
  (props: PropsIn): ReintersectElement;
  readonly "~kind": "block";
  readonly type: Type;
  readonly "~id": `block:${Type}`;
  readonly "~provides": `action:${ActionNames<A>}`;
  readonly "~requires": never;
  readonly "~scopes": Sc;
  readonly "~state": State;
  readonly "~props": PropsIn;
  readonly "~rendered": Rendered;
  readonly "~services": Services;
  readonly "~env": EnvNeed;
  readonly "~config": ConfigNeeded;
  readonly "~spec": BlockSpec;
  readonly render: (
    view: BlockView<PropsOut, RenderContext<State, I, A, Sec, Env, Config>>,
  ) => BlockDef<
    Type,
    PropsIn,
    PropsOut,
    State,
    I,
    A,
    Sec,
    Sc,
    true,
    Services,
    Env,
    Config,
    EnvNeed,
    ConfigNeeded
  >;
  readonly insert: (props: PropsIn, options?: { readonly state?: State }) => BlockInsert<Type>;
}
