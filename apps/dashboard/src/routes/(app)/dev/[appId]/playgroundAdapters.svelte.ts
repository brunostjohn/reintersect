import type { IntegrationBlockPreview } from "@reintersect/backend/client";
import type {
  IntegrationBlockInputValue,
  IntegrationBlockRow,
  IntegrationBlockVoter,
} from "@reintersect/tiptap-svelte/integrationBlocks";
import type { QueryClient } from "@tanstack/svelte-query";
import {
  fromTanstackQuery,
  type ReactiveQuery,
  type TanstackQueryLike,
} from "@reintersect/tiptap-svelte";
import {
  setIntegrationBlockActionsAdapter,
  setIntegrationBlockDataAdapter,
} from "@reintersect/tiptap-svelte/integrationBlocks";
import { Array, Effect, Predicate } from "effect";
import { SvelteMap } from "svelte/reactivity";
import {
  dispatchIntegrationBlock,
  searchIntegrationBlockOptions,
} from "$lib/components/editor/adapters/integrationBlockActions";
import { ReintersectClientRuntime } from "$lib/effect";
import { readPlaygroundPreview } from "./playgroundQueries";

interface ProvidePlaygroundAdaptersOptions {
  readonly preview: TanstackQueryLike<IntegrationBlockPreview>;
  readonly queryKey: () => ReadonlyArray<unknown>;
  readonly queryClient: QueryClient;
  readonly viewer: () => IntegrationBlockVoter | undefined;
}

export const playgroundRowOf = (preview: IntegrationBlockPreview): IntegrationBlockRow => ({
  id: preview.blockId,
  revision: preview.revision,
  final: preview.final,
  tree: preview.tree,
  summary: preview.summary,
  reopenable: preview.reopenable,
  canReopen: false,
  audienceSlots: preview.audienceSlots,
  staleAfter: null,
});

const localQuery = <T>(read: () => T): ReactiveQuery<T> => ({
  get current() {
    return read();
  },
  status: "complete",
  stale: false,
  error: undefined,
  details: { source: "static" },
});

const valuesOf = (value: IntegrationBlockInputValue) =>
  Array.filter(Array.ensure<unknown>(value), Predicate.isString);

export const providePlaygroundAdapters = ({
  preview,
  queryKey,
  queryClient,
  viewer,
}: ProvidePlaygroundAdaptersOptions) => {
  const values = new SvelteMap<string, IntegrationBlockInputValue>();

  const refreshPreview = (blockId: string) =>
    ReintersectClientRuntime.runPromise(
      readPlaygroundPreview(blockId).pipe(
        Effect.tap((next) => Effect.sync(() => queryClient.setQueryData(queryKey(), next))),
        Effect.catchAll((error) =>
          Effect.logWarning("Reading the playground block failed", { error }),
        ),
      ),
    );

  setIntegrationBlockDataAdapter({
    get viewer() {
      return viewer();
    },
    useBlock: () => fromTanstackQuery(preview, { transformData: playgroundRowOf }),
    useViewerValues: () =>
      localQuery(() => Array.map([...values], ([input, value]) => ({ input, value }))),
    useTallies: () =>
      localQuery(() =>
        Array.flatMap([...values], ([input, value]) =>
          Array.map(valuesOf(value), (choice) => ({
            input,
            value: choice,
            count: 1,
            voters: Array.fromNullable(viewer()),
          })),
        ),
      ),
  });

  setIntegrationBlockActionsAdapter({
    dispatch: (options) =>
      ReintersectClientRuntime.runPromise(dispatchIntegrationBlock(options)).then((outcome) =>
        refreshPreview(options.blockId).then(() => outcome),
      ),
    setViewerValue: ({ input, value }) => {
      if (value === null) values.delete(input);
      else values.set(input, value);
    },
    reopen: (blockId) => void refreshPreview(blockId),
    searchOptions: (request) =>
      ReintersectClientRuntime.runPromise(searchIntegrationBlockOptions(request)),
  });
};
