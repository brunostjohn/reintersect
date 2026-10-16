import type { YieldWrap } from "effect/Utils";
import type { BlocksRecord, BlocksRequire } from "#app/blockBase";
import type { Scope } from "#app/catalogTypes";
import type { InvocationResult, ResultRequires } from "#app/invocationTypes";
import type { NoEnv } from "#app/needsTypes";
import type { RuntimeHandler, RuntimePieceOptions, StandardDefinePiece } from "./pieces";
import type {
  DefineEffectCommandOptions,
  EffectCommandContext,
  EffectCommandDef,
} from "./pieceTypes";
import type {
  ConfigSchemaOption,
  EffectCommandOptions,
  EffectCommandOptionsOf,
  EffectConfigNeed,
  EffectConfigOf,
  EffectEnvOf,
  EffectEnvRecord,
  EffectInvocationResult,
  YieldedErrors,
  YieldedServices,
} from "./types";
import { type Effect, Predicate, type Schema } from "effect";
import { defineCommand as defineStandardCommand } from "#app/command";
import { markEffect } from "./handler";
import { effectHandler, standardOptions } from "./pieces";
import { optionalDecodingSchema } from "./schema";

export function defineCommand<
  const Name extends string,
  Out extends InvocationResult,
  O extends EffectCommandOptions = undefined,
  const Sc extends Scope = never,
  const BR extends BlocksRecord = NoEnv,
  Err = never,
  Eff extends YieldWrap<Effect.Effect<unknown, unknown, unknown>> = never,
  R = never,
  const E extends EffectEnvRecord = NoEnv,
  ConfigSchema extends ConfigSchemaOption = undefined,
>(
  name: Name,
  options: DefineEffectCommandOptions<O, Sc, BR, E, ConfigSchema>,
  handler: (
    context: EffectCommandContext<
      EffectCommandOptionsOf<O>,
      Sc,
      BR,
      EffectEnvOf<E>,
      EffectConfigOf<ConfigSchema>
    >,
  ) => EffectInvocationResult<Out, Err, R, Eff>,
): EffectCommandDef<
  Name,
  Sc,
  ResultRequires<Out> | BlocksRequire<BR>,
  EffectEnvOf<E>,
  EffectConfigNeed<ConfigSchema>,
  Err | YieldedErrors<Eff>,
  R | YieldedServices<Eff>
>;
export function defineCommand(
  name: string,
  options: RuntimePieceOptions & {
    readonly description: string;
    readonly options?: Schema.Schema.AnyNoContext;
  },
  handler: RuntimeHandler,
): object {
  const define = defineStandardCommand as StandardDefinePiece;

  if (!Predicate.isFunction(handler)) throw new TypeError(`Command "${name}" needs a handler.`);
  return markEffect(
    define(
      name,
      {
        ...standardOptions(`Command "${name}"`, options),
        options: optionalDecodingSchema(options.options),
      },
      effectHandler(handler),
    ),
  );
}
