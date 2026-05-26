import type {
  DefaultSchema,
  PullRow,
  QueryOrQueryRequest,
  ReadonlyJSONValue,
  Schema,
  TTL,
} from "@reintersect/database/zero";
import type { MaybeGetter } from "runed";
import { extract } from "runed";
import { useZeroGeneric } from "$lib/components/zero";

export const DEFAULT_PREFETCH_TTL: TTL = "10m";

interface PrefetchOptions<
  TInput extends ReadonlyJSONValue | undefined,
  TOutput extends ReadonlyJSONValue | undefined,
  TTable extends keyof TSchema["tables"] & string,
  TSchema extends Schema = DefaultSchema,
  TReturn = PullRow<TTable, TSchema>,
  TContext extends {
    readonly memberId: string;
    readonly orgId: string;
    readonly userId: string;
  } = { readonly memberId: string; readonly orgId: string; readonly userId: string },
> {
  queries: QueryOrQueryRequest<TTable, TInput, TOutput, TSchema, TReturn, TContext>;
  ttl?: TTL;
}

export class PrefetchStore<
  TInput extends ReadonlyJSONValue | undefined,
  TOutput extends ReadonlyJSONValue | undefined,
  TTable extends keyof TSchema["tables"] & string,
  TSchema extends Schema & {
    readonly enableLegacyQueries: false;
    readonly enableLegacyMutators: false;
  } = DefaultSchema,
  TReturn = PullRow<TTable, TSchema>,
  TContext extends {
    readonly memberId: string;
    readonly orgId: string;
    readonly userId: string;
  } = { readonly memberId: string; readonly orgId: string; readonly userId: string },
> {
  #options: PrefetchOptions<TInput, TOutput, TTable, TSchema, TReturn, TContext>;
  #completeResolved: boolean | undefined = false;

  constructor(
    options: MaybeGetter<PrefetchOptions<TInput, TOutput, TTable, TSchema, TReturn, TContext>>,
  ) {
    this.#options = $derived(extract(options));
    const z = useZeroGeneric<TSchema, undefined>();

    $effect(() => {
      if (!z.current) return;

      // @ts-expect-error - this is an issue with type resolution that doesnt need fixing for now
      const { cleanup, complete } = z.current?.preload(this.#options.queries, {
        ttl: this.#options.ttl ?? DEFAULT_PREFETCH_TTL,
      }) ?? { cleanup: () => {}, complete: Promise.resolve() };

      let effectDone = false;

      this.#completeResolved = false;
      complete.then(() => {
        if (effectDone) return;
        this.#completeResolved = true;
      });

      return () => {
        effectDone = true;
        this.#completeResolved = undefined;
        cleanup();
      };
    });
  }

  get complete() {
    return this.#completeResolved;
  }

  get fetching() {
    return this.#completeResolved === false;
  }
}

export const usePrefetch = <
  TInput extends ReadonlyJSONValue | undefined,
  TOutput extends ReadonlyJSONValue | undefined,
  TTable extends keyof TSchema["tables"] & string,
  TSchema extends Schema & {
    readonly enableLegacyQueries: false;
    readonly enableLegacyMutators: false;
  } = DefaultSchema,
  TReturn = PullRow<TTable, TSchema>,
  TContext extends {
    readonly memberId: string;
    readonly orgId: string;
    readonly userId: string;
  } = { readonly memberId: string; readonly orgId: string; readonly userId: string },
>(
  options: MaybeGetter<PrefetchOptions<TInput, TOutput, TTable, TSchema, TReturn, TContext>>,
) => new PrefetchStore<TInput, TOutput, TTable, TSchema, TReturn, TContext>(options);
