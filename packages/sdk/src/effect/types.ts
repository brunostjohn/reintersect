import type { Effect, Redacted, Schema, Stream } from "effect";
import type { YieldWrap } from "effect/Utils";
import type { NoCommandOptions } from "#app/commandTypes";
import type { ConfigNotDeclared, EnvSchemaError, SecretSpec } from "#app/needsTypes";

export type EffectEnvRecord = Readonly<Record<string, unknown>>;

type EnvValue<S> = S extends SecretSpec
  ? Redacted.Redacted<string>
  : S extends Schema.Schema.AnyNoContext
    ? Schema.Schema.Type<S>
    : never;

export type EffectEnvOf<E> = { readonly [K in keyof E]: EnvValue<E[K]> };

type EnvEntryProblem<K extends string, S> = S extends SecretSpec
  ? never
  : S extends Schema.Schema.AnyNoContext
    ? Schema.Schema.Encoded<S> extends string | undefined
      ? never
      : `env.${K} arrives as a string: use a schema that decodes from a string, such as Schema.NumberFromString`
    : `env.${K} must be secret() or an Effect Schema without requirements`;

export type CheckEffectEnv<E> = {
  readonly [K in keyof E as [EnvEntryProblem<K & string, E[K]>] extends [never]
    ? never
    : K]: EnvSchemaError<EnvEntryProblem<K & string, E[K]>>;
};

export type ConfigSchemaOption = Schema.Schema.AnyNoContext | undefined;

export type EffectCommandOptions = Schema.Schema.AnyNoContext | undefined;

export type EffectCommandOptionsOf<O> = [O] extends [Schema.Schema.AnyNoContext]
  ? Schema.Schema.Type<O>
  : NoCommandOptions;

export type EffectConfigOf<C> = [C] extends [Schema.Schema.AnyNoContext]
  ? Schema.Schema.Type<C>
  : ConfigNotDeclared<"Declare config: Schema.Struct({ ... }) on this piece to read install config">;

export type EffectConfigNeed<C> = [C] extends [Schema.Schema.AnyNoContext]
  ? Schema.Schema.Type<C>
  : never;

export type AppConfigOf<C> = [C] extends [Schema.Schema.AnyNoContext]
  ? Schema.Schema.Type<C>
  : undefined;

export type YieldedErrors<Eff> = [Eff] extends [never]
  ? never
  : Eff extends YieldWrap<Effect.Effect<infer _A, infer E, infer _R>>
    ? E
    : never;

export type YieldedServices<Eff> = [Eff] extends [never]
  ? never
  : Eff extends YieldWrap<Effect.Effect<infer _A, infer _E, infer R>>
    ? R
    : never;

export type EffectHandlerResult<Out, E, R, Eff> =
  | Effect.Effect<Out, E, R>
  | Generator<Eff, Out, never>;

export type EffectInvocationResult<Out, E, R, Eff> =
  | EffectHandlerResult<Out, E, R, Eff>
  | Stream.Stream<Out, E, R>;

export type EffectWaitUntil = <E, R>(
  task: Effect.Effect<unknown, E, R>,
) => Effect.Effect<void, never, R>;

export interface EffectFamily {
  readonly "~family": "effect";
}

export interface EffectPieceMarks<E, R> extends EffectFamily {
  readonly "~errors": E;
  readonly "~services": R;
}

export type ServicesOf<P> = P extends { readonly "~services": infer S } ? S : never;
