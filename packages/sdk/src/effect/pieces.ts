import type { YieldWrap } from "effect/Utils";
import type { BlocksRecord, BlocksRequire } from "#app/blockBase";
import type { EventName, EventScope, Scope } from "#app/catalogTypes";
import type {
  InvocationResult,
  MessageActionContextLevel,
  ResultRequires,
} from "#app/invocationTypes";
import type { NoEnv } from "#app/needsTypes";
import type { HandlerServices } from "#app/specTypes";
import type {
  DefineEffectEventOptions,
  DefineEffectMessageActionOptions,
  EffectEventContext,
  EffectEventDef,
  EffectMessageActionContext,
  EffectMessageActionDef,
} from "./pieceTypes";
import type {
  ConfigSchemaOption,
  EffectConfigNeed,
  EffectConfigOf,
  EffectEnvOf,
  EffectEnvRecord,
  EffectHandlerResult,
  EffectInvocationResult,
  YieldedErrors,
  YieldedServices,
} from "./types";
import { type Effect, Predicate, type Schema } from "effect";
import {
  defineEvent as defineStandardEvent,
  defineMessageAction as defineStandardMessageAction,
} from "#app/pieces";
import { markEffect, runEffectHandler } from "./handler";
import { effectEnvSpec } from "./needs";
import { optionalDecodingSchema } from "./schema";

export interface RuntimePieceOptions {
  readonly scopes?: ReadonlyArray<Scope>;
  readonly env?: EffectEnvRecord;
  readonly config?: Schema.Schema.AnyNoContext;
}

export type RuntimeHandler = (context: never) => unknown;

export type StandardDefinePiece = (id: string, options: object, handler: RuntimeHandler) => object;

export const standardOptions = (label: string, options: RuntimePieceOptions) => ({
  ...options,
  env: effectEnvSpec(options.env, label),
  config: optionalDecodingSchema(options.config),
});

export const effectHandler = (handler: RuntimeHandler) => (context: HandlerServices) =>
  runEffectHandler(handler, context);

export function defineEvent<
  const N extends EventName,
  Err = never,
  Eff extends YieldWrap<Effect.Effect<unknown, unknown, unknown>> = never,
  R = never,
>(
  name: N,
  handler: (
    context: EffectEventContext<N, never, NoEnv, NoEnv, EffectConfigOf<undefined>>,
  ) => EffectHandlerResult<void, Err, R, Eff>,
): EffectEventDef<
  N,
  EventScope<N>,
  never,
  never,
  never,
  Err | YieldedErrors<Eff>,
  R | YieldedServices<Eff>
>;
export function defineEvent<
  const N extends EventName,
  const Sc extends Scope = never,
  const BR extends BlocksRecord = NoEnv,
  Err = never,
  Eff extends YieldWrap<Effect.Effect<unknown, unknown, unknown>> = never,
  R = never,
  const E extends EffectEnvRecord = NoEnv,
  ConfigSchema extends ConfigSchemaOption = undefined,
>(
  name: N,
  options: DefineEffectEventOptions<Sc, BR, E, ConfigSchema>,
  handler: (
    context: EffectEventContext<N, Sc, BR, EffectEnvOf<E>, EffectConfigOf<ConfigSchema>>,
  ) => EffectHandlerResult<void, Err, R, Eff>,
): EffectEventDef<
  N,
  Sc | EventScope<N>,
  BlocksRequire<BR>,
  EffectEnvOf<E>,
  EffectConfigNeed<ConfigSchema>,
  Err | YieldedErrors<Eff>,
  R | YieldedServices<Eff>
>;
export function defineEvent(
  name: string,
  optionsOrHandler: RuntimePieceOptions | RuntimeHandler,
  handler?: RuntimeHandler,
): object {
  const options = Predicate.isFunction(optionsOrHandler) ? {} : optionsOrHandler;
  const handle = Predicate.isFunction(optionsOrHandler) ? optionsOrHandler : handler;
  const define = defineStandardEvent as StandardDefinePiece;

  if (handle === undefined) throw new TypeError(`Event "${name}" needs a handler.`);
  return markEffect(
    define(name, standardOptions(`Event "${name}"`, options), effectHandler(handle)),
  );
}

export function defineMessageAction<
  const Id extends string,
  Out extends InvocationResult,
  const L extends MessageActionContextLevel = "message",
  const Sc extends Scope = never,
  const BR extends BlocksRecord = NoEnv,
  Err = never,
  Eff extends YieldWrap<Effect.Effect<unknown, unknown, unknown>> = never,
  R = never,
  const E extends EffectEnvRecord = NoEnv,
  ConfigSchema extends ConfigSchemaOption = undefined,
>(
  id: Id,
  options: DefineEffectMessageActionOptions<L, Sc, BR, E, ConfigSchema>,
  handler: (
    context: EffectMessageActionContext<L, Sc, BR, EffectEnvOf<E>, EffectConfigOf<ConfigSchema>>,
  ) => EffectInvocationResult<Out, Err, R, Eff>,
): EffectMessageActionDef<
  Id,
  Sc | "conversations:read",
  never,
  ResultRequires<Out> | BlocksRequire<BR>,
  EffectEnvOf<E>,
  EffectConfigNeed<ConfigSchema>,
  Err | YieldedErrors<Eff>,
  R | YieldedServices<Eff>
>;
export function defineMessageAction(
  id: string,
  options: RuntimePieceOptions & { readonly label: string },
  handler: RuntimeHandler,
): object {
  const define = defineStandardMessageAction as StandardDefinePiece;

  if (!Predicate.isFunction(handler))
    throw new TypeError(`Message action "${id}" needs a handler.`);
  return markEffect(
    define(id, standardOptions(`Message action "${id}"`, options), effectHandler(handler)),
  );
}
