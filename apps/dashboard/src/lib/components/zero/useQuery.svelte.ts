import type {
  MaterializeOptions,
  PullRow,
  ReadonlyJSONValue,
  Schema,
  Zero,
} from "@reintersect/database/zero";
import { useAuthContext } from "$lib/components/authGuard/context";
import {
  type MaybeGetter,
  type MaybeQueryGetter,
  useZeroQueryWithContext,
} from "$lib/components/zero/query.svelte";

/**
 * A query wrapper that provides a consistent interface for querying data from Zero.
 * @see {@link useZeroQuery}
 *
 * @example
 * ```svelte
 * <script lang="ts">
 *   import { useZeroQuery } from "$lib/components/zero";
 *   import { queries } from "@reintersect/backend/zero";
 *
 *   const q = useZeroQuery((ctx) =>
 *     queries.circles.postsInCircle({ memberId: ctx.memberId, circleSlug: data.slug })
 *   );
 * </script>
 *
 * {#if q.loading}
 *   <div>Loading...</div>
 * {/if}
 *
 * {#if q.notFound}
 *   <div>Not found</div>
 * {/if}
 *
 * {#if q.current}
 *   {#if q.incompleteWithData}
 *     <div>Loading more data...</div>
 *   {/if}
 *
 *   {#each q.current as item}
 *     <div>{item.title}</div>
 *   {/each}
 * {/if}
 *
 * {#if q.error}
 *   <div>Error</div>
 * {/if}
 * ```
 */
export const useZeroQuery = <
  TSchema extends Schema & {
    readonly enableLegacyQueries: false;
    readonly enableLegacyMutators: false;
  },
  TTable extends keyof TSchema["tables"] & string,
  TInput extends ReadonlyJSONValue | undefined,
  TOutput extends ReadonlyJSONValue | undefined,
  TReturn = PullRow<TTable, TSchema>,
  TContext extends {
    readonly memberId: string;
    readonly orgId: string;
    readonly userId: string;
  } = { readonly memberId: string; readonly orgId: string; readonly userId: string },
>(
  query: MaybeQueryGetter<TTable, TInput, TOutput, TSchema, TReturn, TContext>,
  options?: MaybeGetter<MaterializeOptions>,
  zeroOverride?: () => Zero<TSchema, undefined, TContext>,
) =>
  useZeroQueryWithContext<TSchema, TTable, TInput, TOutput, TReturn, TContext>(
    query,
    options,
    zeroOverride,
    () => useAuthContext() as unknown as TContext,
  );
