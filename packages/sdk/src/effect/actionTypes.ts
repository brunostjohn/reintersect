import type { Schema } from "effect";
import type { ActionContext, ActionDef } from "#app/actionTypes";
import type { Scope } from "#app/catalogTypes";
import type { EffectScopedClient } from "./clientTypes";
import type { CheckEffectEnv, EffectPieceMarks, EffectWaitUntil } from "./types";

export interface EffectActionContext<Args, Input, Slice, Inp, Sc extends Scope, Env, Config>
  extends Omit<
    ActionContext<Args, Input, Slice, Inp, Sc, Env, Config>,
    "reintersect" | "waitUntil"
  > {
  readonly reintersect: EffectScopedClient<Sc>;
  readonly waitUntil: EffectWaitUntil;
}

export interface EffectActionDef<
  Name extends string,
  Args,
  Input,
  D extends boolean,
  Slice,
  Inp,
  Sc extends Scope,
  EnvNeed,
  ConfigNeeded,
  E,
  R,
> extends ActionDef<Name, Args, Input, D, Slice, Inp, Sc, EnvNeed, ConfigNeeded>,
    EffectPieceMarks<E, R> {}

export interface DefineEffectActionOptions<
  ArgsA,
  ArgsI,
  InputA,
  InputI,
  SliceA,
  SliceI,
  D,
  Inp,
  Sc,
  E,
  ConfigSchema,
> {
  readonly args?: Schema.Schema<ArgsA, ArgsI, never>;
  readonly input?: Schema.Schema<InputA, InputI, never>;
  readonly state?: Schema.Schema<SliceA, SliceI, never>;
  readonly inputs?: Inp;
  readonly destructive?: D;
  readonly readOnly?: boolean;
  readonly idempotent?: boolean;
  readonly agent?: boolean;
  readonly description?: string;
  readonly scopes?: ReadonlyArray<Sc>;
  readonly env?: E & CheckEffectEnv<E>;
  readonly config?: ConfigSchema;
}
