import type {
  DefaultSchema,
  PullRow,
  QueryOrQueryRequest,
  ReadonlyJSONValue,
  Schema,
  TTL,
} from "@reintersect/database/zero";
import type { MaybeGetter } from "runed";
import { DEV } from "esm-env";
import { extract } from "runed";
import { preloadDebugCounter } from "./preloadDebug";
import { useZero } from "./query.svelte";

export const DEFAULT_PREFETCH_TTL: TTL = "10m";

const preloadName = (queries: object) =>
  "query" in queries &&
  typeof queries.query === "object" &&
  queries.query !== null &&
  "queryName" in queries.query
    ? String(queries.query.queryName)
    : "query";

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
  #completeResolved = $state<boolean | undefined>(false);
  #error = $state<unknown>();

  constructor(
    options: MaybeGetter<PrefetchOptions<TInput, TOutput, TTable, TSchema, TReturn, TContext>>,
  ) {
    this.#options = $derived(extract(options));
    const z = useZero<TSchema, undefined, TContext>();

    $effect(() => {
      const zero = z.current;
      const { queries } = this.#options;
      this.#error = undefined;
      if (!queries) {
        this.#completeResolved = undefined;
        return;
      }
      if (!zero) return;

      const { cleanup, complete } = zero.preload(queries, {
        ttl: this.#options.ttl ?? DEFAULT_PREFETCH_TTL,
      });
      const debug = DEV ? preloadDebugCounter().track(preloadName(queries)) : undefined;

      const lifetime = { done: false };

      this.#completeResolved = false;
      void complete.then(
        () => {
          debug?.complete();
          if (lifetime.done) return;
          this.#completeResolved = true;
        },
        (error: unknown) => {
          debug?.complete();
          if (lifetime.done) return;
          this.#error = error;
          this.#completeResolved = undefined;
        },
      );

      return () => {
        lifetime.done = true;
        this.#completeResolved = undefined;
        debug?.cleanup();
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

  get error() {
    return this.#error;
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
