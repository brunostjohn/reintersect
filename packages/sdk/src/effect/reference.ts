import type { YieldWrap } from "effect/Utils";
import type { AnyBlockDef } from "#app/blockBase";
import type { Scope } from "#app/catalogTypes";
import type { NoEnv } from "#app/needsTypes";
import type { PatternMatch, ValidPatterns } from "#app/patternTypes";
import type {
  AnyReferenceDef,
  ReferenceDef,
  ReferenceHandlerContext,
  ReferenceResolution,
  ReferenceSearchItem,
} from "#app/referenceTypes";
import type { RuntimeResolveContext, RuntimeSearchContext } from "#app/specTypes";
import type { EffectScopedClient } from "./clientTypes";
import type {
  CheckEffectEnv,
  ConfigSchemaOption,
  EffectConfigNeed,
  EffectConfigOf,
  EffectEnvOf,
  EffectEnvRecord,
  EffectHandlerResult,
  EffectPieceMarks,
  YieldedErrors,
  YieldedServices,
} from "./types";
import { Effect, Option, Predicate, Schema } from "effect";
import { defineReference as defineStandardReference } from "#app/reference";
import { markEffect, runEffectHandler } from "./handler";
import { effectEnvSpec } from "./needs";
import { optionalDecodingSchema } from "./schema";
import { encode, stateSchemaOf } from "./state";

export interface EffectReferenceContext<Sc extends Scope, Env, Config>
  extends Omit<ReferenceHandlerContext<Sc, Env, Config>, "reintersect"> {
  readonly reintersect: EffectScopedClient<Sc>;
}

export interface EffectReferenceDef<
  Kind extends string,
  Patterns,
  Sc extends Scope,
  Req extends string,
  EnvNeed,
  ConfigNeeded,
  E,
  R,
> extends ReferenceDef<Kind, Patterns, Sc, Req, EnvNeed, ConfigNeeded>,
    EffectPieceMarks<E, R> {}

export interface DefineEffectReferenceOptions<
  P,
  Sc extends Scope,
  B extends AnyBlockDef,
  ResolveErr,
  ResolveEff,
  ResolveR,
  SearchErr,
  SearchEff,
  SearchR,
  E,
  ConfigSchema,
> {
  readonly title?: string;
  readonly patterns: ValidPatterns<P>;
  readonly scopes?: ReadonlyArray<Sc>;
  readonly block?: B;
  readonly env?: E & CheckEffectEnv<E>;
  readonly config?: ConfigSchema;
  readonly resolve: (
    context: EffectReferenceContext<Sc, EffectEnvOf<E>, EffectConfigOf<ConfigSchema>> &
      PatternMatch<P> & { readonly url: URL },
  ) => EffectHandlerResult<ReferenceResolution<B>, ResolveErr, ResolveR, ResolveEff>;
  readonly search?: (
    context: EffectReferenceContext<Sc, EffectEnvOf<E>, EffectConfigOf<ConfigSchema>> & {
      readonly query: string;
      readonly limit: number;
    },
  ) => EffectHandlerResult<ReadonlyArray<ReferenceSearchItem>, SearchErr, SearchR, SearchEff>;
}

interface RuntimeEffectReferenceOptions {
  readonly title?: string;
  readonly patterns: Readonly<Record<string, string>>;
  readonly scopes?: ReadonlyArray<Scope>;
  readonly block?: AnyBlockDef;
  readonly env?: EffectEnvRecord;
  readonly config?: Schema.Schema.AnyNoContext;
  readonly resolve: (context: never) => unknown;
  readonly search?: (context: never) => unknown;
}

type StandardDefineReference = (kind: string, options: object) => AnyReferenceDef;

const PreviewSchema = Schema.Struct({
  block: Schema.Struct({
    props: Schema.Unknown,
    state: Schema.Unknown.pipe(Schema.filter(Predicate.isNotUndefined)),
  }),
});

const encodePreview = (block: AnyBlockDef | undefined) => (resolution: unknown) =>
  Option.match(
    Option.all([stateSchemaOf(block), Schema.decodeUnknownOption(PreviewSchema)(resolution)]),
    {
      onNone: () => Effect.succeed(resolution),
      onSome: ([state, preview]) =>
        Effect.map(encode(state, preview.block.state), (encoded) => ({
          ...(Predicate.isRecord(resolution) ? resolution : {}),
          block: { ...preview.block, state: encoded },
        })),
    },
  );

export function defineReference<
  const Kind extends string,
  const P extends Readonly<Record<string, string>>,
  const Sc extends Scope = never,
  B extends AnyBlockDef = never,
  ResolveErr = never,
  ResolveEff extends YieldWrap<Effect.Effect<unknown, unknown, unknown>> = never,
  ResolveR = never,
  SearchErr = never,
  SearchEff extends YieldWrap<Effect.Effect<unknown, unknown, unknown>> = never,
  SearchR = never,
  const E extends EffectEnvRecord = NoEnv,
  ConfigSchema extends ConfigSchemaOption = undefined,
>(
  kind: Kind,
  options: DefineEffectReferenceOptions<
    P,
    Sc,
    B,
    ResolveErr,
    ResolveEff,
    ResolveR,
    SearchErr,
    SearchEff,
    SearchR,
    E,
    ConfigSchema
  >,
): EffectReferenceDef<
  Kind,
  P,
  Sc,
  `block:${B["type"]}`,
  EffectEnvOf<E>,
  EffectConfigNeed<ConfigSchema>,
  ResolveErr | YieldedErrors<ResolveEff> | SearchErr | YieldedErrors<SearchEff>,
  ResolveR | YieldedServices<ResolveEff> | SearchR | YieldedServices<SearchEff>
>;
export function defineReference(kind: string, options: RuntimeEffectReferenceOptions): object {
  const define = defineStandardReference as StandardDefineReference;
  const { search } = options;

  return markEffect(
    define(kind, {
      ...options,
      env: effectEnvSpec(options.env, `Reference "${kind}"`),
      config: optionalDecodingSchema(options.config),
      resolve: (context: RuntimeResolveContext) =>
        runEffectHandler(options.resolve, context).pipe(
          Effect.flatMap(encodePreview(options.block)),
        ),
      search:
        search === undefined
          ? undefined
          : (context: RuntimeSearchContext) => runEffectHandler(search, context),
    }),
  );
}
