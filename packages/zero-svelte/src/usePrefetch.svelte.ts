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

      const lifetime = { done: false };

      this.#completeResolved = false;
      void complete.then(
        () => {
          if (lifetime.done) return;
          this.#completeResolved = true;
        },
        (error: unknown) => {
          if (lifetime.done) return;
          this.#error = error;
          this.#completeResolved = undefined;
        },
      );

      return () => {
        lifetime.done = true;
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
