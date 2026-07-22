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
import { useZero } from "./query.svelte";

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
  queries?: QueryOrQueryRequest<TTable, TInput, TOutput, TSchema, TReturn, TContext>;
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
    const z = useZero<TSchema, undefined, TContext>();

    $effect(() => {
      const zero = z.current;
      const { queries } = this.#options;
      if (!queries) {
        this.#completeResolved = undefined;
        return;
      }
      if (!zero) return;

      const { cleanup, complete } = zero.preload(queries, {
        ttl: this.#options.ttl ?? DEFAULT_PREFETCH_TTL,
      });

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
