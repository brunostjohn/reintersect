import type { ReintersectChild, ReintersectElement } from "@reintersect/jsx";
import type { Effect, Schema } from "effect";
import type { YieldWrap } from "effect/Utils";
import type { CheckActions } from "#app/actionChecks";
import type { BlockDef, BlockPresentation, RenderContext } from "#app/blockTypes";
import type { Scope } from "#app/catalogTypes";
import type { CheckEffectEnv, EffectFamily, YieldedServices } from "./types";

export type EffectBlockView<PropsOut, Context, Eff, R> = (
  props: PropsOut,
  context: Context,
) =>
  | ReintersectChild
  | PromiseLike<ReintersectChild>
  | Effect.Effect<ReintersectChild, unknown, R>
  | Generator<Eff, ReintersectChild, never>;

export interface EffectBlockDef<
  Type extends string,
  PropsIn,
  PropsOut,
  State,
  I,
  A,
  Sec extends string,
  Sc extends Scope,
  Rendered extends boolean,
  Services,
  Env,
  Config,
  EnvNeed,
  ConfigNeeded,
> extends Omit<
      BlockDef<
        Type,
        PropsIn,
        PropsOut,
        State,
        I,
        A,
        Sec,
        Sc,
        Rendered,
        Services,
        Env,
        Config,
        EnvNeed,
        ConfigNeeded
      >,
      "render"
    >,
    EffectFamily {
  (props: PropsIn): ReintersectElement;
  readonly render: <
    Eff extends YieldWrap<Effect.Effect<unknown, unknown, unknown>> = never,
    R = never,
  >(
    view: EffectBlockView<PropsOut, RenderContext<State, I, A, Sec, Env, Config>, Eff, R>,
  ) => EffectBlockDef<
    Type,
    PropsIn,
    PropsOut,
    State,
    I,
    A,
    Sec,
    Sc,
    true,
    Services | R | YieldedServices<Eff>,
    Env,
    Config,
    EnvNeed,
    ConfigNeeded
  >;
}

export interface DefineEffectBlockOptions<
  Type,
  PropsA,
  PropsI,
  StateA,
  StateI,
  I,
  A,
  Sec,
  Sc,
  E,
  ConfigSchema,
> extends BlockPresentation {
  readonly type: Type;
  readonly props: Schema.Schema<PropsA, PropsI, never>;
  readonly state: Schema.Schema<StateA, StateI, never>;
  readonly initialState: NoInfer<StateA>;
  readonly inputs?: I;
  readonly actions?: A & CheckActions<A, StateA, I>;
  readonly sections?: ReadonlyArray<Sec>;
  readonly scopes?: ReadonlyArray<Sc>;
  readonly env?: E & CheckEffectEnv<E>;
  readonly config?: ConfigSchema;
}
