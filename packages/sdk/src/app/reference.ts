import type { AnyBlockDef } from "./blockBase";
import type { Scope } from "./catalogTypes";
import type { CheckEnv, ConfigNeed, ConfigOf, EnvOf, EnvRecord, NoEnv } from "./needsTypes";
import type { PatternMatch, ValidPatterns } from "./patternTypes";
import type {
  ReferenceDef,
  ReferenceHandlerContext,
  ReferenceResolution,
  ReferenceSearchItem,
} from "./referenceTypes";
import type { CheckSchema } from "./schemaTypes";
import type { ReferenceSpec } from "./specTypes";
import { compileReferencePattern, fallbackPublicSuffixList } from "@reintersect/api/apps";
import { Either, Predicate, Record } from "effect";
import { assertName } from "./names";
import { envSpecOf } from "./needs";
import { optionalSchema } from "./schemaRuntime";

export interface DefineReferenceOptions<P, Sc, B, R, E, ConfigSchema, Env, Config> {
  readonly title?: string;
  readonly patterns: ValidPatterns<P>;
  readonly scopes?: ReadonlyArray<Sc>;
  readonly block?: B;
  readonly env?: E & CheckEnv<E>;
  readonly config?: CheckSchema<ConfigSchema>;
  readonly resolve: (
    context: ReferenceHandlerContext<Sc & Scope, Env, Config> &
      PatternMatch<P> & { readonly url: URL },
  ) => R | Promise<R>;
  readonly search?: (
    context: ReferenceHandlerContext<Sc & Scope, Env, Config> & {
      readonly query: string;
      readonly limit: number;
    },
  ) => ReadonlyArray<ReferenceSearchItem> | Promise<ReadonlyArray<ReferenceSearchItem>>;
}

interface RuntimeReferenceOptions {
  readonly title?: string;
  readonly patterns: Readonly<Record<string, string>>;
  readonly scopes?: ReadonlyArray<Scope>;
  readonly block?: AnyBlockDef;
  readonly env?: unknown;
  readonly config?: unknown;
  readonly resolve: (context: never) => unknown;
  readonly search?: (context: never) => unknown;
}

const checkPatterns = (kind: string, patterns: Readonly<Record<string, string>>) =>
  Record.map(patterns, (pattern, id) => {
    assertName("pattern id", id);
    return Either.match(
      compileReferencePattern(pattern, { publicSuffixes: fallbackPublicSuffixList }),
      {
        onLeft: (issue) => {
          throw new TypeError(`Reference "${kind}" pattern ${id}: ${issue.message}`);
        },
        onRight: () => pattern,
      },
    );
  });

const previewBlock = (kind: string, block: AnyBlockDef | undefined) => {
  if (block === undefined) return undefined;
  if (!Predicate.isFunction(block) || block["~kind"] !== "block") {
    throw new TypeError(`Reference "${kind}" block must come from defineBlock().`);
  }
  return block["~spec"];
};

const referenceSpec = (kind: string, options: RuntimeReferenceOptions): ReferenceSpec => {
  const label = `Reference "${kind}"`;

  if (Record.isEmptyRecord(options.patterns)) throw new TypeError(`${label} needs patterns.`);
  return {
    kind: assertName("reference kind", kind),
    title: options.title ?? kind,
    patterns: checkPatterns(kind, options.patterns),
    block: previewBlock(kind, options.block),
    resolve: options.resolve,
    search: options.search === undefined ? undefined : { search: options.search },
    scopes: options.scopes ?? [],
    env: envSpecOf(options.env, label),
    config: optionalSchema(options.config, `${label} config`),
  };
};

export function defineReference<
  const Kind extends string,
  const P extends Readonly<Record<string, string>>,
  const Sc extends Scope = never,
  B extends AnyBlockDef = never,
  const R extends ReferenceResolution<B> = ReferenceResolution<B>,
  const E extends EnvRecord = NoEnv,
  ConfigSchema = undefined,
>(
  kind: Kind,
  options: DefineReferenceOptions<P, Sc, B, R, E, ConfigSchema, EnvOf<E>, ConfigOf<ConfigSchema>>,
): ReferenceDef<Kind, P, Sc, `block:${B["type"]}`, EnvOf<E>, ConfigNeed<ConfigSchema>>;
export function defineReference(kind: string, options: RuntimeReferenceOptions): object {
  const spec = referenceSpec(kind, options);

  return Object.freeze({
    "~kind": "reference",
    kind: spec.kind,
    "~id": `reference:${spec.kind}`,
    "~spec": spec,
  });
}
