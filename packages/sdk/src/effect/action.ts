import type { YieldWrap } from "effect/Utils";
import type { ActionResult, AnyActionDef, ChoiceInput, InputsRecord } from "#app/actionTypes";
import type { Scope } from "#app/catalogTypes";
import type { EnvSpecRecord, NoEnv } from "#app/needsTypes";
import type { ReintersectSchema } from "#app/schemaTypes";
import type { RuntimeActionContext } from "#app/specTypes";
import type {
  DefineEffectActionOptions,
  EffectActionContext,
  EffectActionDef,
} from "./actionTypes";
import type { RuntimeEffectHandler } from "./handler";
import type {
  ConfigSchemaOption,
  EffectConfigNeed,
  EffectConfigOf,
  EffectEnvOf,
  EffectEnvRecord,
  EffectHandlerResult,
  YieldedErrors,
  YieldedServices,
} from "./types";
import { Effect, Predicate, type Schema } from "effect";
import { defineAction as defineStandardAction } from "#app/action";
import { runEffectHandler } from "./handler";
import { effectEnvSpec } from "./needs";
import { optionalDecodingSchema } from "./schema";
import { encode } from "./state";

interface RuntimeEffectActionOptions {
  readonly args?: Schema.Schema.AnyNoContext;
  readonly input?: Schema.Schema.AnyNoContext;
  readonly state?: Schema.Schema.AnyNoContext;
  readonly inputs?: Readonly<Record<string, ChoiceInput<string>>>;
  readonly destructive?: boolean;
  readonly readOnly?: boolean;
  readonly idempotent?: boolean;
  readonly agent?: boolean;
  readonly description?: string;
  readonly scopes?: ReadonlyArray<Scope>;
  readonly env?: EffectEnvRecord;
  readonly config?: Schema.Schema.AnyNoContext;
}

interface StandardActionOptions
  extends Omit<RuntimeEffectActionOptions, "args" | "input" | "state" | "env" | "config"> {
  readonly args?: ReintersectSchema;
  readonly input?: ReintersectSchema;
  readonly state?: ReintersectSchema;
  readonly env?: EnvSpecRecord;
  readonly config?: ReintersectSchema;
}

type StandardDefineAction = (
  name: string,
  options: StandardActionOptions,
  handler: RuntimeEffectHandler,
) => AnyActionDef;

const encodeSliceUpdate =
  (slice: Schema.Schema.AnyNoContext | undefined, current: unknown) => (outcome: unknown) =>
    slice === undefined || !Predicate.isRecord(outcome) || !Predicate.isRecord(outcome.state)
      ? Effect.succeed(outcome)
      : Effect.map(
          encode(slice, { ...(Predicate.isRecord(current) ? current : {}), ...outcome.state }),
          (state) => ({ ...outcome, state }),
        );

export function defineAction<
  const Name extends string,
  ArgsA = undefined,
  ArgsI = undefined,
  InputA = undefined,
  InputI = undefined,
  SliceA = undefined,
  SliceI = undefined,
  const D extends boolean = false,
  const Inp extends InputsRecord = NoEnv,
  const Sc extends Scope = never,
  const Out extends ActionResult<SliceA> = void,
  Err = never,
  Eff extends YieldWrap<Effect.Effect<unknown, unknown, unknown>> = never,
  R = never,
  const E extends EffectEnvRecord = NoEnv,
  ConfigSchema extends ConfigSchemaOption = undefined,
>(
  name: Name,
  options: DefineEffectActionOptions<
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
    ConfigSchema
  >,
  handler: (
    context: EffectActionContext<
      ArgsA,
      InputA,
      SliceA,
      Inp,
      Sc,
      EffectEnvOf<E>,
      EffectConfigOf<ConfigSchema>
    >,
  ) => EffectHandlerResult<Out, Err, R, Eff>,
): EffectActionDef<
  Name,
  ArgsI,
  InputI,
  D,
  SliceA,
  Inp,
  Sc,
  EffectEnvOf<E>,
  EffectConfigNeed<ConfigSchema>,
  Err | YieldedErrors<Eff>,
  R | YieldedServices<Eff>
>;
export function defineAction(
  name: string,
  options: RuntimeEffectActionOptions,
  handler: (context: never) => unknown,
): object {
  if (!Predicate.isFunction(handler)) throw new TypeError(`Action "${name}" needs a handler.`);

  const define = defineStandardAction as StandardDefineAction;

  return define(
    name,
    {
      ...options,
      args: optionalDecodingSchema(options.args),
      input: optionalDecodingSchema(options.input),
      state: optionalDecodingSchema(options.state),
      env: effectEnvSpec(options.env, `Action "${name}"`),
      config: optionalDecodingSchema(options.config),
    },
    (context: RuntimeActionContext) =>
      runEffectHandler(handler, context).pipe(
        Effect.flatMap(encodeSliceUpdate(options.state, context.state)),
      ),
  );
}
